# %% Make batches · 组成批次
import io
import math
from copy import deepcopy
import torch
from torch import nn
from torch.utils.data import DataLoader, TensorDataset

torch.manual_seed(231)
torch.set_num_threads(1)

def stripes(n, seed):
    rng = torch.Generator().manual_seed(seed)
    x = 0.08 * torch.randn(n, 1, 8, 8, generator=rng)
    y = torch.arange(n) % 2
    for i in range(n):
        j = int(torch.randint(2, 5, (), generator=rng))
        if y[i] == 0:
            x[i, 0, :, j:j+2] += 1
        else:
            x[i, 0, j:j+2, :] += 1
    return TensorDataset(x, y)

# Task: Batch stripes(64, 1) into a shuffled loader called train, eight at a time. / 建立 train，每批八张，打乱训练集。
train = DataLoader(stripes(64, 1), batch_size=8, shuffle=True)
# END
valid = DataLoader(stripes(18, 2), batch_size=8)
images, labels = next(iter(train))
print(images.shape, labels.shape, labels.dtype)
print((images[0, 0] > 0.5).int(), "label", labels[0].item())
# Automatic checks · 自动检查
assert len(train.dataset) == 64 and len(train) == 8, "Use the 64 training images in batches of 8"
assert images.shape == (8, 1, 8, 8) and labels.shape == (8,) and labels.dtype == torch.long
assert [len(y) for x, y in valid] == [8, 8, 2]
assert isinstance(train.sampler, torch.utils.data.RandomSampler), "Set shuffle=True for training"
def pairs(x, y):
    return [(tuple(a.flatten().tolist()), int(b)) for a, b in zip(x, y)]

assert sorted(pairs(*train.dataset.tensors)) == sorted(pairs(*stripes(64, 1).tensors)), (
    "Use stripes(64, 1) with the original labels / 核对训练集种子和每张图的标签")
assert not any(torch.equal(a, b) for a, _ in train.dataset for b, _ in valid.dataset), "Training and validation images overlap"

# %% Two scores per image · 一张图两个分数
def make_model():
    # Task: Return Conv(1→8, 3×3, padding 1, no bias), BN, ReLU, global average, flatten and Linear(8→2). / 依次连接无偏置的 3×3 卷积（1→8，填充 1）、BN、ReLU、全局平均池化、展平和线性层（8→2）。
    return nn.Sequential(
        nn.Conv2d(1, 8, 3, padding=1, bias=False),
        nn.BatchNorm2d(8), nn.ReLU(),
        nn.AdaptiveAvgPool2d(1), nn.Flatten(1),
        nn.Linear(8, 2),
    )
    # END

model = make_model()
criterion = nn.CrossEntropyLoss()
model.eval()
with torch.no_grad():
    scores = model(images)
print(scores.shape, "initial loss", criterion(scores, labels).item())
# Automatic checks · 自动检查
assert scores.shape == (8, 2), "Return two raw logits per image / 每张图返回两个原始分数"
assert sum(p.numel() for p in model.parameters()) == 106, "Check convolution bias, BN and classifier width"

@torch.no_grad()
def check_classifier(net):
    bn = next((m for m in net.modules() if isinstance(m, nn.BatchNorm2d)), None)
    head = next((m for m in net.modules() if isinstance(m, nn.Linear)), None)
    assert bn is not None and head is not None, "Include BatchNorm2d and Linear / 检查归一化层和分类头"
    seen = {}
    def capture(layer, args, result):
        seen[layer] = (args[0].clone(), result.clone())
    # A negative bias makes clipping the logits visible even with lucky initialization.
    head.bias.fill_(-10)
    with bn.register_forward_hook(capture), head.register_forward_hook(capture):
        result = net(images)
    assert bn in seen and head in seen, "Run both BN and the classifier / 检查前向路径"
    assert seen[bn][0].shape == (len(images), bn.num_features, 8, 8), (
        "Keep 8×8 features before BN. Check padding=1 / 卷积后应保留 8×8 空间尺寸，请检查填充")
    conv = next((m for m in net.modules() if isinstance(m, nn.Conv2d)), None)
    if conv is not None:
        # Check the effect of padding, including equivalent explicit zero padding.
        expected = torch.nn.functional.conv2d(images, conv.weight, padding=1)
        torch.testing.assert_close(seen[bn][0], expected,
                                   msg="Check 3×3 convolution and padding=1 / 核对卷积核、步幅和填充")
    pooled = seen[bn][1].clamp_min(0).mean((2, 3))
    torch.testing.assert_close(seen[head][0], pooled, msg="Check ReLU and global average pooling / 检查激活与池化")
    torch.testing.assert_close(result, seen[head][1], msg="Return raw logits / 分类头后不要再加激活")

check_classifier(deepcopy(model).eval())
initial_model = model  # Train a copy in step 3. / 第 3 步在副本上训练。

# %% One update · 一次更新
def update(net, opt, x, y):
    # Task: Start with clean gradients. Compute loss, backpropagate, then update. / 清梯度，前向计算 loss，再反传并更新。
    opt.zero_grad(set_to_none=True)
    scores = net(x)
    loss = criterion(scores, y)
    loss.backward()
    opt.step()
    # END
    return loss.item()

model = deepcopy(initial_model).train()
optimizer = torch.optim.Adam(model.parameters(), lr=0.03)
curve = [update(model, optimizer, images, labels) for _ in range(40)]
print("Same batch", curve[0], "->", curve[-1])

# Automatic checks · 自动检查
def check_update():
    # Compare a fresh step against the gradient for a different batch.
    probe = make_model().train()
    opt = torch.optim.Adam(probe.parameters(), lr=0.03)
    x, y = images.transpose(2, 3).contiguous(), 1 - labels
    clean = deepcopy(probe)
    objective = criterion(clean(x), y)
    expected = torch.autograd.grad(objective, tuple(clean.parameters()))
    for p in probe.parameters():
        p.grad = torch.ones_like(p)
    before = [p.detach().clone() for p in probe.parameters()]

    calls = []
    def verify(optimizer, args, kwargs):
        calls.append(1)
        for p, grad in zip(probe.parameters(), expected):
            assert p.grad is not None, "Call backward() before step() / 更新前先反传"
            torch.testing.assert_close(p.grad, grad,
                msg="Check zero_grad(), raw logits, x and y / 清掉旧梯度，使用当前批次的原始分数和标签")

    with opt.register_step_pre_hook(verify):
        value = update(probe, opt, x, y)
    assert len(calls) == 1, "Call step() once per batch / 每批更新一次"
    assert any(not torch.equal(a, b) for a, b in zip(before, probe.parameters())), "Check step() and learning rate"
    torch.testing.assert_close(float(value), objective.item(), msg="Use the current batch and raw logits")

check_update()
assert curve[-1] < curve[0], "Check step(), learning rate and gradients"

# %% Validate and save · 验证并保存
@torch.no_grad()
def evaluate(net, batches):
    # Task: Set eval mode. Count total loss, hits and n over all samples. / 切换推理模式，按样本累加总损失 total、正确数 hits 和总数 n。
    net.eval()
    total, hits, n = 0., 0, 0
    for x, y in batches:
        scores = net(x)
        total += criterion(scores, y).item() * len(y)
        hits += (scores.argmax(1) == y).sum().item()
        n += len(y)
    # END
    return float(total) / n, float(hits) / n

def train_epoch(model, optimizer, train, update):
    # Task: In training mode use update once per training batch. / 切回训练模式，用传入的 update 把训练集走一遍。
    model.train()
    for x, y in train:
        update(model, optimizer, x, y)
    # END

torch.manual_seed(231)
model = make_model()
optimizer = torch.optim.Adam(model.parameters(), lr=0.03)
best_loss = float("inf")
for epoch in range(1, 7):
    train_epoch(model, optimizer, train, update)
    loss, accuracy = evaluate(model, valid)
    if not math.isfinite(loss) or not math.isfinite(accuracy):
        raise ValueError("Non-finite validation result / 验证结果出现 NaN 或无穷大，检查损失和样本数")
    print(epoch, "validation CE", round(float(loss), 4), "accuracy", round(float(accuracy), 3))
    if loss < best_loss:
        best_loss, best_epoch = loss, epoch
        best = deepcopy(model.state_dict())

buffer = io.BytesIO()
torch.save(best, buffer)
buffer.seek(0)
saved = make_model()
saved.load_state_dict(torch.load(buffer, weights_only=True))
restored_loss, accuracy = evaluate(saved, valid)
torch.testing.assert_close(restored_loss, best_loss)

# Automatic checks · 自动检查
def check_epoch():
    # Rehearse one epoch separately. Account for the image AND its class.
    probe = make_model().eval()
    opt = torch.optim.Adam(probe.parameters(), lr=0.03)
    seen = []
    def checked(net, owner, x, y):
        assert net is probe and owner is opt, "Use this epoch's model and optimizer"
        seen.extend(pairs(x, y))
        return update(net, owner, x, y)

    train_epoch(probe, opt, train, checked)
    assert sorted(seen) == sorted(pairs(*train.dataset.tensors)), (
        "Pass each training image with its own label to update once / 逐批更新，每张训练图和标签恰好用一次")
    bn = next(layer for layer in probe.modules() if isinstance(layer, nn.BatchNorm2d))
    assert bn.num_batches_tracked.item() == len(train), "Use train mode for every batch"
    assert all(opt.state[p]["step"].item() == len(train) for p in probe.parameters()), "Check optimizer step count"

@torch.inference_mode()
def check_validation():
    probe = deepcopy(saved).eval()
    xv, _ = valid.dataset.tensors
    scores = probe(xv)
    # Only the final two predictions are wrong in this control.
    targets = scores.argmax(1)
    targets[-2:] = 1 - targets[-2:]
    state = deepcopy(probe.state_dict())
    def require_eval(module, args):
        assert not module.training, "Use eval() before validation / 验证前切换推理模式"
    for offset in (0, 5):
        batches = DataLoader(TensorDataset(xv[offset:], targets[offset:]), batch_size=8)
        with probe.register_forward_pre_hook(require_eval):
            loss, acc = evaluate(probe.train(), batches)
        torch.testing.assert_close(probe.state_dict(), state, msg="Switch to eval() before the forward pass")
        expected = criterion(scores[offset:], targets[offset:]).item()
        torch.testing.assert_close(float(loss), expected, rtol=1e-5, atol=1e-7,
                                   msg="Weight batch losses by sample count / 按样本数加权")
        n = len(batches.dataset)
        torch.testing.assert_close(float(acc), (n - 2) / n, rtol=1e-5, atol=1e-7,
                                   msg="Count hits over all supplied samples / 按实际样本数算准确率")

check_epoch()
check_validation()
assert accuracy >= 0.9, "Check training labels and updates / 核对训练标签与更新，条纹验证准确率应达 90%"
print("Best epoch", best_epoch, "reloaded accuracy", accuracy)
