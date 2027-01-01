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

# Lesson · 从文件读取或生成模拟图片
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
    path = Path(path).expanduser()
    if path.is_dir():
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
            raise ValueError("Store both images and labels in the NPZ / NPZ 需同时包含 images 和 labels")
        images, labels = data["images"], data["labels"]
    if images.dtype != np.uint8 or images.ndim != 4 or not len(images) or images.shape[1:] != (32, 32, 3):
        raise ValueError("Expected RGB uint8 images (N,32,32,3)")
    if labels.shape != (len(images),) or not np.issubdtype(labels.dtype, np.integer):
        raise ValueError("Expected integer labels (N,)")
    if np.any((labels < 0) | (labels > 9)):
        raise ValueError("Expected class IDs 0 to 9")
    return images, labels.astype(np.int64)

def partition(labels, n_train, n_val, *, pixels=None):
    if not all(isinstance(n, (int, np.integer)) and not isinstance(n, bool) and n > 0 for n in (n_train, n_val)):
        raise ValueError("Use positive integers in sizes / 每类训练和验证的张数都要填正整数")
    rng = np.random.default_rng(seed)
    groups = []
    seen = set()
    for k in range(10):
        ids = rng.permutation(np.flatnonzero(labels == k))
        if pixels is not None:
            # Keep original image IDs. Replace exact duplicates from the same shuffled pool.
            unique = []
            for i in ids:
                image = pixels[i].tobytes()
                if image not in seen:
                    unique.append(i)
                    seen.add(image)
                if len(unique) == n_train + n_val:
                    break
            ids = np.asarray(unique, dtype=np.int64)
        if len(ids) < n_train + n_val:
            raise ValueError(f"Need {n_train + n_val} distinct images for class {k} / 去重后样本不足，请减小 sizes")
        groups.append(ids[:n_train + n_val])
    ids = np.stack(groups)
    return rng.permutation(ids[:, :n_train].flatten()), rng.permutation(ids[:, n_train:].flatten())

# Lesson · 继续实践
images, labels = load_images(path)
sizes = (12, 4) if path is None else (100, 25)  # Per class / 每类
train_ids, val_ids = partition(labels, *sizes, pixels=images)
assert not np.intersect1d(train_ids, val_ids).size
train_pixels = {images[i].tobytes() for i in train_ids}
assert not any(images[i].tobytes() in train_pixels for i in val_ids), (
    "Identical images on both sides / 训练与验证存在相同图片，请在划分前去重")
del train_pixels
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
    # Task: Return 10 raw logits for RGB images. Try 4×4 pooling to keep patch locations. / 输入三通道，输出十个原始分数。试用 4×4 池化保留色块位置。
    return nn.Sequential(
        nn.Conv2d(3, 12, 3, padding=1), nn.ReLU(), nn.MaxPool2d(2),
        nn.Conv2d(12, 16, 3, padding=1), nn.ReLU(), nn.AdaptiveAvgPool2d(4),
        nn.Flatten(), nn.Linear(16 * 4 * 4, 10),
    )
    # END

criterion = nn.CrossEntropyLoss()

def update(net, opt, x, y):
    # Task: Switch to train() before the forward pass, clear gradients, backpropagate CE and step once. / 前向前切回 train()，清梯度、计算交叉熵、反传并更新一次。
    net.train()
    opt.zero_grad(set_to_none=True)
    loss = criterion(net(x), y)
    loss.backward()
    opt.step()
    # END

@torch.no_grad()
def measure(net, x, y):
    # Task: In eval mode concatenate logits for batches of up to 64. Return mean CE and accuracy as scalars, then probabilities as a torch.Tensor. / 用推理模式每批最多 64 张，拼齐分数，返回平均交叉熵、准确率（两个标量）和概率张量。
    net.eval()
    scores = torch.cat([net(part) for part in x.split(64)])
    loss = criterion(scores, y).item()
    accuracy = (scores.argmax(1) == y).float().mean().item()
    return loss, accuracy, scores.softmax(1)
    # END

# Automatic checks · 自动检查
def measure_checked(net, x, y):
    # Keep only plain numbers in charts and checkpoints, even for scalar tensor results.
    loss, acc, probs = measure(net, x, y)
    def scalar(value):
        if isinstance(value, (torch.Tensor, np.ndarray, np.generic)) and value.ndim == 0:
            value = value.item()
        if isinstance(value, bool) or not isinstance(value, (float, int)) or not np.isfinite(value):
            raise ValueError("Expected a finite scalar metric (number or 0-D tensor) / 损失和准确率各返回一个有限数值或零维张量")
        return float(value)
    loss, acc = scalar(loss), scalar(acc)
    if loss < 0 or not 0 <= acc <= 1:
        raise ValueError("Expected CE ≥ 0 and accuracy in [0, 1] / 检查损失和准确率的范围")
    assert isinstance(probs, torch.Tensor) and probs.shape == (len(y), 10), (
        "Return probabilities as a torch.Tensor of shape (N, 10) / 第三个返回值应为每张图的十类概率张量")
    return loss, acc, probs

# First check 32 fixed images. Discard these weights. / 先用 32 张自检，正式训练时重新初始化。
torch.manual_seed(seed)
probe = network()
probe_opt = torch.optim.AdamW(probe.parameters(), lr=0.003, weight_decay=0)
tiny_x, tiny_y = train_x[:32], train_y[:32]
# Check the evaluation function against a single forward pass.
# 用一次完整前向核对验证函数，特意让末批只剩一张。
# Cycle through small training splits only for these checks. Never borrow validation images.
check_ids = torch.arange(65) % len(train_y)
x, y = train_x[check_ids], train_y[check_ids]
assert any(isinstance(m, nn.Conv2d) for m in probe.modules()), "Include a convolution for RGB images"

def check_batch_size(net, args):
    assert not net.training, "Use eval() before each validation forward"
    assert len(args[0]) <= 64, "Use validation batches of at most 64 / 验证每批最多 64 张"

with probe.register_forward_pre_hook(check_batch_size):
    loss, acc, probs = measure_checked(probe, x, y)
probe.eval()
with torch.no_grad():
    # Compare the output with the raw classification scores, including functional activations.
    head = next((m for m in reversed(list(probe.modules())) if isinstance(m, nn.Linear)), None)
    captured = []
    if head is None:
        scores = probe(x)
    else:
        with head.register_forward_hook(lambda m, args, out: captured.append(out.clone())):
            scores = probe(x)
        if captured and captured[-1].shape == scores.shape:
            torch.testing.assert_close(scores, captured[-1], msg="Return raw logits / 分类头后不要加 ReLU 或 Softmax")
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
    sample, target = x[32:64], y[32:64]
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

    def check_mode(module, args):
        if torch.is_grad_enabled():
            assert module.training, "Switch to train() before the forward pass / 验证后先切回训练模式，再计算分数"

    with net.register_forward_pre_hook(check_mode), optimizer.register_step_pre_hook(check_gradients):
        update(net, optimizer, sample, target)
    assert len(calls) == 1, "Call step() once per batch / 每批更新一次"

check_step()
# Lesson · 先尝试记住 32 张图
start = measure_checked(probe, tiny_x, tiny_y)[0]
for _ in range(60):
    update(probe, probe_opt, tiny_x, tiny_y)
end, accuracy, _ = measure_checked(probe, tiny_x, tiny_y)
print(len(tiny_y), "images · CE", start, "->", end, "accuracy", accuracy)
assert end < start, "Check label pairing, gradients, optimizer parameters and step()"

if accuracy < 0.9:
    print("Review · 这批图尚未记住，先查样本和标签、模型容量与学习率 / Inspect labels, capacity and learning rate")
    if path is None:
        print("Try 4×4 instead of 1×1 pooling. Adjust the classifier input. / 同色块位置不同，试试保留 4×4 并调整分类头输入。")

# %% A vs B · 从同一起点出发
torch.manual_seed(seed)
initial = network()
order = torch.Generator().manual_seed(seed)
batches = [torch.randperm(len(train_y), generator=order).split(32) for _ in range(epochs)]

checkpoints = {}

def fit(name, flip=False, decay=0.):
    if not batches:
        raise ValueError("Train at least one epoch / 至少训练一轮")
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
        train_loss, train_acc, _ = measure_checked(net, train_x, train_y)
        val_loss, val_acc, _ = measure_checked(net, val_x, val_y)
        history.append((train_loss, train_acc, val_loss, val_acc))
        print(name, epoch, "train / val (CE, acc)", np.round(history[-1], 4))
        if val_loss < best_loss:
            best_loss, best_epoch = val_loss, epoch
            best = deepcopy(net.state_dict())
    net.load_state_dict(best)
    loss, accuracy, probs = measure_checked(net, val_x, val_y)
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
    replay = measure_checked(restore(snapshot), prepare(images[val_ids], snapshot), val_y)
    np.testing.assert_allclose(replay[2].numpy(), probs, atol=1e-6)
