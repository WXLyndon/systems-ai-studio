# %% DataLoader and labels
import io
from copy import deepcopy
import torch
from torch import nn
from torch.utils.data import DataLoader, TensorDataset

torch.manual_seed(231)
torch.set_num_threads(1)

def stripes(n, seed):
    rng = torch.Generator().manual_seed(seed)
    labels = torch.arange(n) % 2
    images = 0.08 * torch.randn(n, 1, 8, 8, generator=rng)
    for i, label in enumerate(labels.tolist()):
        offset = int(torch.randint(2, 5, (), generator=rng))
        if label == 0:
            images[i, 0, :, offset:offset+2] += 1
        else:
            images[i, 0, offset:offset+2, :] += 1
    return TensorDataset(images, labels)

# Automatic checks · 自动检查
def sample_pairs(x, y):
    # Exact comparisons are practical for these tiny, unaugmented images.
    return zip(map(tuple, x.flatten(1).tolist()), y.tolist())

def check_splits(training, validation):
    pairs = sorted(sample_pairs(*training.tensors))
    images = {image for image, _ in pairs}
    assert images.isdisjoint(image for image, _ in sample_pairs(*validation.tensors)), "Train and validation images overlap"
    assert pairs == sorted(sample_pairs(*stripes(64, 1).tensors)), "Use the specified training split and labels"

# Lesson · 组装训练和验证批次
# Task: Set train to a shuffled DataLoader for stripes(64, 1), batch size 8. / 用 stripes(64, 1) 建立 train，打乱，每批八张。
train = DataLoader(stripes(64, 1), batch_size=8, shuffle=True)
# END
valid = DataLoader(stripes(18, 2), batch_size=8)
images, labels = next(iter(train))
print(images.shape, labels.shape, labels.dtype)
# Automatic checks · 自动检查
check_splits(train.dataset, valid.dataset)
assert len(train.dataset) == 64 and isinstance(train.sampler, torch.utils.data.RandomSampler)
assert images.shape == (8, 1, 8, 8)
assert labels.dtype == torch.long and labels.shape == (8,)
assert [len(y) for _, y in valid] == [8, 8, 2]

# %% Model and loss
def classifier():
    # Task: Build the 106-parameter CNN described above. / 按讲解实现 106 参数的模型。
    return nn.Sequential(
        nn.Conv2d(1, 8, 3, padding=1, bias=False),
        nn.BatchNorm2d(8), nn.ReLU(), nn.AdaptiveAvgPool2d(1),
        nn.Flatten(1), nn.Linear(8, 2),
    )
    # END
model = classifier()
criterion = nn.CrossEntropyLoss()
logits = model(images)
assert logits.shape == (8, 2)
print("Logits", logits.shape, "CE", criterion(logits, labels).item())
assert sum(p.numel() for p in model.parameters()) == 106

# Automatic checks · 自动检查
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

# %% Overfit one fixed batch
model = deepcopy(initial_model)
optimizer = torch.optim.Adam(model.parameters(), lr=0.03)

def check_train_mode(net, inputs):
    # A separate no-grad pass may measure accuracy after the update.
    if torch.is_grad_enabled():
        assert net.training, "Switch to train mode before the training forward pass"

def update(x, y):
    # Check at forward time. The hook is removed even if the exercise raises.
    with model.register_forward_pre_hook(check_train_mode):
        # Task: Clear gradients, compute CE loss, backpropagate and step. / 清梯度、计算交叉熵 loss、反传并更新。
        optimizer.zero_grad(set_to_none=True)
        loss = criterion(model(x), y)
        loss.backward()
        optimizer.step()
        # END
    assert torch.isfinite(loss), "Non-finite training loss / 检查训练损失"
    return loss.item()

# Automatic checks · 自动检查
def check_update(x, y, message):
    # Use batch statistics even if the previous update ended in eval mode.
    clean = deepcopy(model).train()
    expected = torch.autograd.grad(criterion(clean(x), y), tuple(clean.parameters()))
    # Deliberate stale gradients to test zero_grad(). / 故意留下旧梯度，检查清零。
    for p in model.parameters():
        p.grad = torch.ones_like(p)
    # Inspect gradients at the step. Clearing them immediately afterward is valid.
    calls = []
    def verify(owner, args, kwargs):
        calls.append(1)
        for p, grad in zip(model.parameters(), expected):
            torch.testing.assert_close(p.grad, grad, msg=message)
    with optimizer.register_step_pre_hook(verify):
        loss = update(x, y)
    assert len(calls) == 1, "Call step() once per batch / 每批只更新一次"
    return loss

# Lesson · 记住一批图
model.train()
curve = [check_update(images, labels, "Check gradient clearing before backward")]
curve.extend(update(images, labels) for _ in range(39))
print("Fixed batch", curve[0], "->", curve[-1])
if optimizer.param_groups[0]["lr"] == 0:
    print("Expected · 预期现象 → lr=0 freezes weights even with gradients. Restore 0.03 and restart / 有梯度但权重不动，恢复 0.03 后从头重跑")
    torch.testing.assert_close(curve[-1], curve[0])
else:
    assert curve[-1] < curve[0], "Check the learning rate, gradients and step()"
# Transposing swaps vertical and horizontal stripes. Both inputs must change.
check_update(images.transpose(2, 3).contiguous(), 1 - labels, "Use both batch arguments x and y")

# %% Train and validate
@torch.no_grad()
def evaluate(net, batches):
    # Task: In eval mode accumulate loss_sum, correct and total by sample. / 切换推理模式，按样本累加 loss_sum、correct 和 total。
    net.eval()
    correct, total, loss_sum = 0, 0, 0.
    for x, y in batches:
        scores = net(x)
        loss_sum += criterion(scores, y).item() * len(y)
        correct += (scores.argmax(1) == y).sum().item()
        total += len(y)
    # END
    # The accumulators may be Python numbers or scalar tensors.
    total = float(total)
    assert total > 0, "Count the samples in the supplied batches"
    accuracy = float(correct) / total
    assert 0 <= accuracy <= 1, "Expected accuracy in [0, 1]. Check correct and total."
    return float(loss_sum) / total, accuracy

def train_batches(model, train, update):
    # Task: Train one epoch with update. / 用 update 遍历训练集，确保前向时处于训练模式。
    model.train()
    for xb, yb in train:
        update(xb, yb)
    # END

# Automatic checks · 自动检查
def check_epoch():
    seen = []
    def record_update(x, y):
        seen.extend(sample_pairs(x, y))
        return update(x, y)

    expected = sorted(sample_pairs(*train.dataset.tensors))
    bn = next(m for m in model.modules() if isinstance(m, nn.BatchNorm2d))
    tracked_before = bn.num_batches_tracked.item()
    steps_before = [int(optimizer.state.get(p, {}).get("step", 0)) for p in model.parameters()]
    train_batches(model, train, record_update)
    tracked = bn.num_batches_tracked.clone()
    assert tracked.item() - tracked_before == len(train), "Expected one training BN pass per batch"
    for p, previous in zip(model.parameters(), steps_before):
        assert int(optimizer.state[p].get("step", 0)) - previous == len(train), "Expected one Adam step per batch"
    assert sorted(seen) == expected, "Pass each training sample with its label to update exactly once"
    return bn, tracked

def check_eval_mode(module, args):
    assert not module.training, "Use eval() before validation / 验证前切到推理模式"

# Lesson · 每轮验证
# Start fresh on every attempt. / 每次重试都从头训练。
torch.manual_seed(231)
model = classifier()
optimizer = torch.optim.Adam(model.parameters(), lr=0.03)
for epoch in range(1, 7):
    bn, tracked = check_epoch()
    # evaluate must switch modes even if train_batches already called eval().
    with model.register_forward_pre_hook(check_eval_mode):
        val_loss, accuracy = evaluate(model.train(), valid)
    assert torch.equal(tracked, bn.num_batches_tracked)
    print(epoch, round(val_loss, 4), round(accuracy, 3))
assert accuracy >= 0.9

# Automatic checks · 自动检查
@torch.no_grad()
def check_controls():
    # Check the short final batch against one full pass over this tiny dataset.
    model.eval()
    xv, yv = valid.dataset.tensors
    scores = model(xv)
    torch.testing.assert_close(val_loss, criterion(scores, yv).item(), rtol=1e-5, atol=1e-7,
                               msg="Weight validation loss by sample count")
    torch.testing.assert_close(accuracy, (scores.argmax(1) == yv).sum().item() / len(yv))

    # Only the final two labels disagree with the predictions. Vary the size
    # (8 + 5 and 8 + 8 + 2) to expose a fixed denominator or equal batch weights.
    for size in (13, 18):
        control_labels = scores[:size].argmax(1)
        control_labels[-2:] = 1 - control_labels[-2:]
        control = DataLoader(TensorDataset(xv[:size], control_labels), batch_size=8, generator=torch.Generator())
        control_loss, control_accuracy = evaluate(model, control)
        torch.testing.assert_close(control_accuracy, (size - 2) / size,
                                   msg=f"Compute validation accuracy over the {size} supplied samples")
        torch.testing.assert_close(control_loss, criterion(scores[:size], control_labels).item(),
                                   rtol=1e-5, atol=1e-7,
                                   msg=f"Compute validation loss over the {size} supplied samples")

check_controls()
print("Control passed · 对照通过 → last two labels deliberately flipped / 仅对照组翻转最后两个标签")

# %% Restore and compare
# Automatic checks · 自动检查
def check_snapshot(snapshot, buffer):
    def compare(actual, saved, path):
        message = f"Replay changed the checkpoint at {path}"
        assert type(actual) is type(saved), message
        if isinstance(saved, dict):
            assert actual.keys() == saved.keys(), message
            for key in saved:
                compare(actual[key], saved[key], f"{path}[{key!r}]")
        elif isinstance(saved, (list, tuple)):
            assert len(actual) == len(saved), message
            for i, value in enumerate(saved):
                compare(actual[i], value, f"{path}[{i}]")
        elif torch.is_tensor(saved):
            torch.testing.assert_close(actual, saved, rtol=0, atol=0, msg=message)
        else:
            assert actual == saved, message

    buffer.seek(0)
    original = torch.load(buffer, map_location="cpu", weights_only=True)
    compare(snapshot, original, "snapshot")

# Lesson · 保存模型并恢复优化器
# Only load the checkpoint this notebook created.
buffer = io.BytesIO()
torch.save({"model": model.state_dict(), "optimizer": optimizer.state_dict(),
            "epoch": epoch}, buffer)
buffer.seek(0)
state = torch.load(buffer, map_location="cpu", weights_only=True)
restored = classifier()
restored.load_state_dict(state["model"])
restored_opt = torch.optim.Adam(restored.parameters(), lr=0.03)
# Task: Restore Adam from a deep copy to keep the snapshot intact. / 用深拷贝恢复 Adam，保留原快照。
restored_opt.load_state_dict(deepcopy(state["optimizer"]))
# END

# Automatic checks · 自动检查
# Keep the end of step 4 intact for another attempt.
control, control_opt = deepcopy((model, optimizer))
control.eval()
restored.eval()
with torch.no_grad():
    torch.testing.assert_close(restored(images), control(images))
# The same next step should also agree when Adam moments are restored.
for net, opt in [(control, control_opt), (restored, restored_opt)]:
    net.train()
    opt.zero_grad(set_to_none=True)
    criterion(net(images), labels).backward()
    opt.step()
for a, b in zip(control.parameters(), restored.parameters()):
    torch.testing.assert_close(a, b)
check_snapshot(state, buffer)
print("Restored epoch", state["epoch"], "and verified the same next step")

# %% Select for inference, resume from the latest epoch
# Notebook helpers · 准备模型和训练循环
def fresh():
    net = classifier()
    opt = torch.optim.Adam(net.parameters(), lr=0.03)
    schedule = torch.optim.lr_scheduler.StepLR(opt, step_size=2, gamma=0.5)
    return net, opt, schedule

def train_epoch(net, opt, batches):
    net.train()
    for x, y in batches:
        opt.zero_grad(set_to_none=True)
        criterion(net(x), y).backward()
        opt.step()

# Lesson · 选出验证表现最好的模型
def select_best(model, history, previous):
    best_acc, best_epoch, best_weights, stale = previous
    epoch = len(history)
    train_metrics, valid_metrics = history[-1][:2], history[-1][2:]  # (CE, accuracy)
    # Task: On strict validation accuracy improvement update best_acc, best_epoch and best_weights (deep copy). Reset or increment stale. / 验证准确率严格提升才更新最佳准确率、轮次与权重深拷贝。同步重置或递增 stale。
    if valid_metrics[1] > best_acc:
        best_acc, best_epoch, stale = valid_metrics[1], epoch, 0
        best_weights = deepcopy(model.state_dict())
    else:
        stale += 1
    # END
    return best_acc, best_epoch, best_weights, stale

initial_selection = (-1., 0, None, 0)
patience = 2
# Automatic checks · 自动检查
# Training keeps improving. Validation dips, recovers, ties and falls.
trial, selection = [], initial_selection
trial_model = classifier()
for train_acc, valid_acc, winner, misses in [
        (.80, .70, 1, 0), (.85, .60, 1, 1), (.90, .80, 3, 0),
        (.95, .80, 3, 1), (.99, .75, 3, 2)]:
    trial.append((None, train_acc, None, valid_acc))
    # Mark every parameter and BN buffer with the trial epoch.
    for value in trial_model.state_dict().values():
        value.fill_(len(trial))
    selection = select_best(trial_model, trial, selection)
    assert selection[:2] == (trial[winner-1][3], winner), "Check validation accuracy and ties"
    assert selection[3] == misses, "Check the patience counter after an improvement"
    expected = {k: torch.full_like(v, winner) for k, v in trial_model.state_dict().items()}
    torch.testing.assert_close(selection[2], expected, msg="Save the winning state including BN buffers on each improvement")

# Lesson · 早停和最新检查点
torch.manual_seed(231)
model, optimizer, scheduler = fresh()
history, selection = [], initial_selection
for epoch in range(1, 13):
    train_epoch(model, optimizer, train)
    train_metrics = evaluate(model, train)
    valid_metrics = evaluate(model, valid)
    history.append((*train_metrics, *valid_metrics))
    print(epoch, "train / valid (CE, acc)", train_metrics, valid_metrics)
    scheduler.step()
    selection = select_best(model, history, selection)
    best_acc, best_epoch, best_weights, stale = selection
    if stale >= patience:
        break

# Serialize the latest state separately, including the selection history.
buffer = io.BytesIO()
# Task: Save model, optimizer, scheduler, epoch, stale, best_epoch, best_weights and best_acc to buffer under those keys. / 用这些键把续训状态保存到 buffer，前三项取 state_dict()。
torch.save(dict(model=model.state_dict(), optimizer=optimizer.state_dict(),
                scheduler=scheduler.state_dict(), epoch=epoch, stale=stale,
                best_epoch=best_epoch, best_weights=best_weights, best_acc=best_acc), buffer)
# END

# Automatic checks · 自动检查
buffer.seek(0)
last = torch.load(buffer, map_location="cpu", weights_only=True)
selected = classifier()
selected.load_state_dict(last["best_weights"])
assert last["best_epoch"] == best_epoch == 1 + max(range(len(history)), key=lambda i: history[i][3])
assert last["best_acc"] == history[best_epoch-1][3]
assert last["epoch"] == epoch == best_epoch + patience and last["stale"] == patience
torch.testing.assert_close(evaluate(selected, valid), history[best_epoch-1][2:])
print("Best / stopped", best_epoch, epoch)

def resume_training(snapshot):
    net, adam, schedule = fresh()
    net.load_state_dict(snapshot["model"])
    adam.load_state_dict(snapshot["optimizer"])
    return net, adam, schedule

# Lesson · 从停止的轮次继续
resume, opt, schedule = resume_training(deepcopy(last))
# Task: Restore the LR schedule at the same epoch. / 恢复学习率调度进度。
schedule.load_state_dict(last["scheduler"])
# END
# Automatic checks · 自动检查
assert schedule.state_dict() == scheduler.state_dict(), "Restore the schedule / 请核对调度器的恢复位置"
# Continue deliberately past the stop for a replay test on fixed batches.
control, control_opt, control_schedule = deepcopy((model, optimizer, scheduler))
for net, optim, sched in [(control, control_opt, control_schedule), (resume, opt, schedule)]:
    train_epoch(net, optim, [(images, labels)])
    sched.step()
assert opt.param_groups[0]["lr"] == control_opt.param_groups[0]["lr"]
torch.testing.assert_close(resume.state_dict(), control.state_dict())
torch.testing.assert_close(opt.state_dict(), control_opt.state_dict())
check_snapshot(last, buffer)
print("Replay OK, next LR", schedule.get_last_lr())

# %% Diagnostic bench · reproduce a failure before fixing it
def expect_error(action, message, fix):
    try:
        action()
    except RuntimeError as error:
        if message not in str(error).lower():
            raise
        print("Expected · 预期故障 →", fix, "|", str(error).splitlines()[0])
    else:
        raise AssertionError("The negative control unexpectedly passed")

t = torch.arange(6).reshape(2, 3).T
expect_error(lambda: t.view(-1), "stride", "reshape or contiguous / 先处理非连续布局")
torch.testing.assert_close(t.reshape(-1), t.contiguous().view(-1))
expect_error(lambda: criterion(logits, labels.float()), "long", "use long class IDs / 类别编号转 long")
device = next(selected.parameters()).device
# A device guard also works on a CPU-only machine.
def checked_forward(x):
    if x.device != device:
        raise RuntimeError(f"input {x.device}, model {device}")
    return selected(x)

expect_error(lambda: checked_forward(torch.empty_like(images, device="meta")), "input meta, model",
             "match devices / 输入与模型放在同一设备")
scores = checked_forward(images.to(device))
assert torch.isfinite(criterion(scores, labels.to(device=device, dtype=torch.long)))

# Notebook helpers · 独立的排障模型
# This bench swaps a layer by index. Keep it independent of how classifier() is packaged.
# 这个排障实验按下标换层，单独准备一个模型，前面的分类器也可以用自定义模块封装。
def diagnostic_model():
    return nn.Sequential(nn.Conv2d(1, 8, 1, bias=False), nn.BatchNorm2d(8), nn.ReLU(),
                         nn.AdaptiveAvgPool2d(1), nn.Flatten(), nn.Linear(8, 2))

# Lesson · 换分类头后检查优化器
probe = diagnostic_model()
old_opt = torch.optim.AdamW(probe.parameters())
probe[-1] = nn.Linear(8, 2)
features = probe[:-1](images)
criterion(probe[-1](features.detach()), labels).backward()
assert probe[0].weight.grad is None and probe[-1].weight.grad is not None
owned = {id(p) for group in old_opt.param_groups for p in group["params"]}
assert id(probe[-1].weight) not in owned
before = probe[-1].weight.detach().clone()
old_opt.step()
assert torch.equal(probe[-1].weight, before)
print("Expected · 预期故障 → detach blocks the backbone, old optimizer misses the new head / 梯度截断，旧优化器漏掉新头")
# Task: Build grouped = AdamW with each probe parameter exactly once and one shared positive learning rate. Decay matrices and kernels at 0.01, vectors at zero. / 为 probe 构建 grouped，每个参数恰好加入一次，共用正学习率。矩阵和卷积核衰减 0.01，向量不衰减。
grouped = torch.optim.AdamW([
    {"params": [p for p in probe.parameters() if p.ndim > 1], "weight_decay": 0.01},
    {"params": [p for p in probe.parameters() if p.ndim == 1], "weight_decay": 0.0},
])
# END

# Automatic checks · 自动检查
assert isinstance(grouped, torch.optim.AdamW), "Use AdamW for the decay comparison"
rates = {}
for group in grouped.param_groups:
    for p in group["params"]:
        assert id(p) not in rates, "Include each probe parameter exactly once"
        rates[id(p)] = group["weight_decay"]
assert rates.keys() == {id(p) for p in probe.parameters()}, "Check parameter coverage / 请核对参数是否齐全"
for p in probe.parameters():
    expected_decay = 0. if p.ndim == 1 else 0.01
    assert rates[id(p)] == expected_decay, "Check weight decay by dimension / 请按参数维度核对衰减系数"
grouped.zero_grad(set_to_none=True)
criterion(probe(images), labels).backward()
assert probe[0].weight.grad is not None
lr = grouped.param_groups[0]["lr"]
assert lr > 0 and all(g["lr"] == lr for g in grouped.param_groups), "Use one positive learning rate to isolate decay"
# A small user LR can round 1 - lr * decay to 1 in FP32. Use a controlled
# rate for this single comparison after validating the submitted groups.
comparison_lr = 1e-3
for group in grouped.param_groups:
    group["lr"] = comparison_lr
# Copy together so the optimizer owns the copied parameters and retains
# all group settings (including eps and betas). Only decay should differ.
uniform, uniform_opt = deepcopy((probe, grouped))
for a, b in zip(uniform.parameters(), probe.parameters()):
    a.grad = b.grad.clone()
for group in uniform_opt.param_groups:
    group["weight_decay"] = 0.01
uniform_opt.step()
grouped.step()
assert not torch.equal(probe[-1].weight, before)
torch.testing.assert_close(probe[0].weight, uniform[0].weight)
gap = (probe[1].weight - uniform[1].weight).detach()
torch.testing.assert_close(gap, torch.full_like(gap, comparison_lr * 0.01), atol=2e-7, rtol=0)  # BN scales started at one.
print("BN scale difference (grouped - uniform)", gap)

# Lesson · FP16 的数值范围
tiny = torch.tensor(1e-8)
assert torch.isinf(torch.tensor(1e5).half()) and tiny.half() == 0
assert (tiny * 1024).half().float() / 1024 > 0
print("Device, labels, gradient path, optimizer and FP16 checks passed")
