# %% Training data only · 只从训练集划分
from copy import deepcopy
from time import perf_counter
from pathlib import Path
import numpy as np
import torch
from torch import nn

torch.set_num_threads(1)
seed = 231
path = None  # Training NPZ or extracted CIFAR-10 binary folder / 训练集 NPZ 或解压后的二进制目录
epochs = 4

classes = ("airplane", "automobile", "bird", "cat", "deer", "dog", "frog", "horse", "ship", "truck")
names = classes if path is not None else tuple(f"patch {i}" for i in range(10))

# Automatic checks · 自动检查
def load_images(path, *, test=False):
    if test and path is None:
        raise ValueError("Choose a separate test NPZ or the CIFAR-10 binary folder")
    if path is None:
        # Ten noisy color patches for wiring checks only. / 模拟色块仅用于试跑。
        rng = np.random.default_rng(seed)
        labels = np.repeat(np.arange(10), 16)
        images = rng.integers(0, 160, (len(labels), 32, 32, 3), dtype=np.uint8)
        for i, label in enumerate(labels):
            row = 4 + 6 * (label // 3)
            images[i, row:row+6, 8:24, label % 3] += 90
        return images, labels
    if Path(path).is_dir():
        files = ["test_batch.bin"] if test else [f"data_batch_{i}.bin" for i in range(1, 6)]
        parts = []
        for file in files:
            raw = np.fromfile(Path(path) / file, dtype=np.uint8)
            if not raw.size or raw.size % 3073:
                raise ValueError(f"Expected one label and 3072 pixels per image in {file}")
            parts.append(raw.reshape(-1, 3073))
        rows = np.concatenate(parts)
        if (rows[:, 0] > 9).any():
            raise ValueError("Expected CIFAR-10 IDs from 0 through 9")
        return rows[:, 1:].reshape(-1, 3, 32, 32).transpose(0, 2, 3, 1), rows[:, 0].astype(np.int64)
    with np.load(path, allow_pickle=False) as data:
        if not {"images", "labels"}.issubset(data.files):
            raise ValueError("Store both images and labels in the training NPZ")
        images, labels = data["images"], data["labels"]
    if images.dtype != np.uint8 or images.ndim != 4 or not len(images) or images.shape[1:] != (32, 32, 3):
        raise ValueError("Expected RGB uint8 images (N,32,32,3)")
    if labels.shape != (len(images),) or not np.issubdtype(labels.dtype, np.integer):
        raise ValueError("Expected integer labels (N,)")
    if np.any((labels < 0) | (labels > 9)):
        raise ValueError("Expected class IDs 0 to 9")
    return images, labels.astype(np.int64)

def partition(labels, n_train, n_val):
    rng = np.random.default_rng(seed)
    groups = []
    for k in range(10):
        ids = rng.permutation(np.flatnonzero(labels == k))
        if len(ids) < n_train + n_val:
            raise ValueError(f"Need {n_train + n_val} training-source images for class {k}")
        groups.append(ids[:n_train + n_val])
    ids = np.stack(groups)
    return rng.permutation(ids[:, :n_train].flatten()), rng.permutation(ids[:, n_train:].flatten())

# Lesson · 继续实践
images, labels = load_images(path)
sizes = (12, 4) if path is None else (100, 25)  # Per class / 每类
train_ids, val_ids = partition(labels, *sizes)
assert not np.intersect1d(train_ids, val_ids).size
train_pixels = {images[i].tobytes() for i in train_ids}
assert not any(images[i].tobytes() in train_pixels for i in val_ids), (
    "Identical images on both sides / 训练与验证存在相同图片，请在划分前去重")
print("SIMULATION · 仅试跑" if path is None else "Local CIFAR-10", seed, len(train_ids), len(val_ids))

def batch(ids):
    x = torch.from_numpy(images[ids]).permute(0, 3, 1, 2).float() / 255
    return x, torch.from_numpy(labels[ids])

train_x, train_y = batch(train_ids)
val_x, val_y = batch(val_ids)
std, mean = torch.std_mean(train_x, dim=(0, 2, 3), keepdim=True, correction=0)
std = std.clamp_min(1e-6)
train_x = (train_x - mean) / std
val_x = (val_x - mean) / std

# %% Write a small CNN · 独立写网络、训练和验证
def network():
    # Task: Build a small CNN taking RGB images to 10 logits. / 自己搭小 CNN，输入三通道，输出十个分数。
    return nn.Sequential(
        nn.Conv2d(3, 12, 3, padding=1), nn.ReLU(), nn.MaxPool2d(2),
        nn.Conv2d(12, 16, 3, padding=1), nn.ReLU(), nn.AdaptiveAvgPool2d(4),
        nn.Flatten(), nn.Linear(16 * 4 * 4, 10),
    )
    # END

criterion = nn.CrossEntropyLoss()

def update(net, opt, x, y):
    # Task: Train on this batch. / 在这一批上训练一步。
    net.train()
    opt.zero_grad(set_to_none=True)
    loss = criterion(net(x), y)
    loss.backward()
    opt.step()
    # END

@torch.no_grad()
def measure(net, x, y):
    # Task: In eval mode concatenate logits for batches of up to 64. Return mean CE and accuracy as floats, then probabilities. / 用推理模式每批最多 64 张，拼齐分数，返回平均交叉熵、准确率（浮点数）和概率张量。
    net.eval()
    scores = torch.cat([net(part) for part in x.split(64)])
    loss = criterion(scores, y).item()
    accuracy = (scores.argmax(1) == y).float().mean().item()
    return loss, accuracy, scores.softmax(1)
    # END

# Automatic checks · 自动检查
# First check 32 fixed images. Discard these weights. / 先用 32 张自检，正式训练时重新初始化。
torch.manual_seed(seed)
probe = network()
probe_opt = torch.optim.AdamW(probe.parameters(), lr=0.003, weight_decay=0)
tiny_x, tiny_y = train_x[:32], train_y[:32]
# Check the evaluation function against a single forward pass.
# 用一次完整前向核对验证函数，特意让末批只剩一张。
x, y = train_x[:65], train_y[:65]
assert any(isinstance(m, nn.Conv2d) for m in probe.modules()), "Include a convolution for RGB images"
assert not isinstance(list(probe.modules())[-1], (nn.Softmax, nn.LogSoftmax)), "Return raw logits / 分类头直接输出分数"

def check_batch_size(net, args):
    assert not net.training, "Use eval() before each validation forward"
    assert len(args[0]) <= 64, "Use validation batches of at most 64 / 验证每批最多 64 张"

with probe.register_forward_pre_hook(check_batch_size):
    loss, acc, probs = measure(probe, x, y)
assert not probe.training, "Call eval() for validation"
with torch.no_grad():
    scores = probe(x)
    assert scores.shape == (len(x), 10), "Return one row of ten scores per image"
    assert not (torch.all(scores >= 0) and torch.allclose(scores.sum(1), torch.ones(len(scores)))), (
        "Return raw logits, not Softmax probabilities")
    torch.testing.assert_close(probs, scores.softmax(1), rtol=1e-4, atol=1e-6,
                               msg="Return probabilities in the original image order")
    torch.testing.assert_close(float(loss), criterion(scores, y).item(), rtol=1e-5, atol=1e-6,
                               msg="Average cross-entropy over all images, including the final batch")
    torch.testing.assert_close(float(acc), (scores.argmax(1) == y).float().mean().item(),
                               rtol=1e-5, atol=1e-6, msg="Count hits across all images")

def check_step():
    # A different batch reveals stale labels and code tied to the first 32 images.
    net = deepcopy(probe)
    optimizer = torch.optim.AdamW(net.parameters(), lr=0.003, weight_decay=0)
    sample, target = train_x[32:64], train_y[32:64]
    reference = deepcopy(net).train()
    with torch.random.fork_rng(devices=[]):
        objective = criterion(reference(sample), target)
        expected = torch.autograd.grad(objective, tuple(reference.parameters()))
    for p in net.parameters():
        p.grad = torch.ones_like(p)
    calls = []

    def check_gradients(owner, args, kwargs):
        calls.append(1)
        for p, grad in zip(net.parameters(), expected):
            assert p.grad is not None, "Call backward() before step()"
            torch.testing.assert_close(p.grad, grad, msg=(
                "Check zero_grad(), logits and current labels / 清梯度，用这批图的原始分数和标签计算损失"))

    with optimizer.register_step_pre_hook(check_gradients):
        update(net, optimizer, sample, target)
    assert len(calls) == 1, "Call step() once per batch / 每批更新一次"

check_step()
start = measure(probe, tiny_x, tiny_y)[0]
for _ in range(60):
    update(probe, probe_opt, tiny_x, tiny_y)
    assert probe.training, "Call train() at the start of an update"
end, accuracy, _ = measure(probe, tiny_x, tiny_y)
print("32 images · CE", start, "->", end, "accuracy", accuracy)
assert end < start, "Check label pairing, gradients, optimizer parameters and step()"

if accuracy < 0.9:
    print("Review · 32 张尚未记住，先查样本和标签、模型容量与学习率 / Inspect labels, capacity and learning rate")

# %% A vs B · 从同一起点出发
torch.manual_seed(seed)
initial = network()
order = torch.Generator().manual_seed(seed)
batches = [torch.randperm(len(train_y), generator=order).split(32) for _ in range(epochs)]

checkpoints = {}

def fit(name, flip=False, decay=0.):
    torch.manual_seed(seed)
    net = deepcopy(initial)
    opt = torch.optim.AdamW(net.parameters(), lr=0.003, weight_decay=decay)
    aug = torch.Generator().manual_seed(seed + 1)
    best_loss = float("inf")
    history = []
    clock = perf_counter()
    for epoch, parts in enumerate(batches, 1):
        for ids in parts:
            x = train_x[ids].clone()
            if flip:
                mask = torch.rand(len(x), generator=aug) < 0.5
                x[mask] = x[mask].flip(-1)
            update(net, opt, x, train_y[ids])
        # Compare the same model on clean train and validation images.
        train_loss, train_acc, _ = measure(net, train_x, train_y)
        val_loss, val_acc, _ = measure(net, val_x, val_y)
        history.append((train_loss, train_acc, val_loss, val_acc))
        print(name, epoch, "train / val (CE, acc)", np.round(history[-1], 4))
        if val_loss < best_loss:
            best_loss, best_epoch = val_loss, epoch
            best = deepcopy(net.state_dict())
    net.load_state_dict(best)
    loss, accuracy, probs = measure(net, val_x, val_y)
    torch.testing.assert_close(loss, best_loss)
    checkpoints[name] = {"weights": best, "mean": mean.clone(), "std": std.clone(),
                         "epoch": best_epoch, "seed": seed, "validation_ce": best_loss}
    print(name, "best epoch", best_epoch, "seconds", round(perf_counter() - clock, 2))
    return best_epoch, history, probs.numpy()

runs = {"A": fit("A"), "B": fit("B", flip=True)}
# Optional C vs A, without flips. / 选学，只相对 A 改权重衰减。
# runs["C"] = fit("C", decay=0.01)

# %% Compare at minimum validation CE · 比较各组最佳轮
def restore(snapshot):
    net = network()
    net.load_state_dict(snapshot["weights"])
    return net.eval()

def prepare(raw, snapshot):
    rgb = torch.from_numpy(raw).permute(0, 3, 1, 2).float() / 255
    return (rgb - snapshot["mean"]) / snapshot["std"]

val_labels = val_y.numpy()
for name, (epoch, history, probs) in runs.items():
    print(name, "epoch", epoch, "train / val (CE, acc)", history[epoch - 1])
    assert probs.shape == (len(val_ids), 10)
    np.testing.assert_allclose(probs.sum(1), 1, atol=1e-6)
    snapshot = checkpoints[name]
    replay = measure(restore(snapshot), prepare(images[val_ids], snapshot), val_y)
    np.testing.assert_allclose(replay[2].numpy(), probs, atol=1e-6)
