# %% Make batches · 组成批次
import io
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
assert len(train.dataset) == 64 and len(train) == 8, "Use the 64 training images in batches of 8"
assert images.shape == (8, 1, 8, 8) and labels.shape == (8,) and labels.dtype == torch.long
assert [len(y) for x, y in valid] == [8, 8, 2]
assert isinstance(train.sampler, torch.utils.data.RandomSampler), "Set shuffle=True for training"
assert not any(torch.equal(a, b) for a, _ in train.dataset for b, _ in valid.dataset), "Training and validation images overlap"

# %% Two scores per image · 一张图两个分数
def make_model():
    # Task: Return Conv(1→8, 3×3, padding 1, no bias), BN, ReLU, global average, flatten and Linear(8→2). / 依次连接卷积、BN、ReLU、全局平均池化、展平和分类头。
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
assert scores.shape == (8, 2)
assert sum(p.numel() for p in model.parameters()) == 106, "Check convolution bias, BN and classifier width"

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

model.train()
optimizer = torch.optim.Adam(model.parameters(), lr=0.03)
before = model[-1].weight.detach().clone()
# Deliberate leftover gradients. Clearing them makes the first step finite.
# 故意留下无效旧梯度。正确清理后，第一次更新应得到有限值。
for p in model.parameters():
    p.grad = torch.full_like(p, float("nan"))
curve = [update(model, optimizer, images, labels)]
assert torch.isfinite(model[-1].weight).all(), "Clear old gradients with zero_grad() before backward"
assert not torch.equal(before, model[-1].weight), "Check backward(), step(), optimizer parameters and learning rate"
curve.extend(update(model, optimizer, images, labels) for _ in range(39))
print("Same batch", curve[0], "->", curve[-1])
assert curve[-1] < curve[0], "Check the scores, targets and gradient reset"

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
    return total / n, hits / n

model = make_model()
optimizer = torch.optim.Adam(model.parameters(), lr=0.03)
best_loss = float("inf")
for epoch in range(1, 7):
    # Task: In training mode use update once per training batch. / 切回训练模式，用 update 把训练集走一遍。
    model.train()
    for x, y in train:
        update(model, optimizer, x, y)
    # END
    trained = model[1].num_batches_tracked.item()
    assert trained == epoch * len(train), "Use train mode once per batch, even after validation"
    loss, accuracy = evaluate(model, valid)
    assert not model.training and model[1].num_batches_tracked.item() == trained, "Use eval() before validation"
    with torch.no_grad():
        xv, yv = valid.dataset.tensors
        whole = model(xv)
        torch.testing.assert_close(float(loss), criterion(whole, yv).item(), rtol=1e-5, atol=1e-7,
                                   msg="Weight batch losses by sample count, including the last two images")
        torch.testing.assert_close(float(accuracy), (whole.argmax(1) == yv).float().mean().item(),
                                   rtol=1e-5, atol=1e-7, msg="Count correct predictions over all validation images")
    print(epoch, "validation CE", round(loss, 4), "accuracy", round(accuracy, 3))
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
print("Best epoch", best_epoch, "reloaded accuracy", accuracy)
