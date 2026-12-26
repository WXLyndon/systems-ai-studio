# %% Token weighting · 有效词元权重
import numpy as np

# Each scalar stands for one token's contribution to a gradient.
def ddp_mean(shards):
    count = sum(len(s) for s in shards)
    if count == 0:
        raise ValueError("Skip the update on every rank")
    scaled = [len(shards) * np.sum(s) / count for s in shards]
    return np.mean(scaled)

shards = [[1., 3.], [8.]]
naive = np.mean([np.mean(s) for s in shards])
reference = np.mean(np.concatenate(shards))
print("rank mean, token mean", naive, reference)
np.testing.assert_allclose([naive, reference], [5., 4.])
for parts in (shards, [[], [1., 3., 8.]]):
    np.testing.assert_allclose(ddp_mean(parts), reference)
with np.testing.assert_raises(ValueError):
    ddp_mean([[], []])

# %% State and ring · 常驻显存与环形通信
# Decimal MB and GB. Only persistent state, no activations or temporary gathers.
parameters = 1_000_000
state_mb = parameters * np.array([2, 2, 4, 4, 4]) / 1e6
print("replica, full shard (MB)", state_mb.sum(), state_mb.sum() / 4)
np.testing.assert_allclose([state_mb.sum(), state_mb.sum() / 4], [16, 4])

# A separate buffer, simulated in chunks. No real GPU or network traffic.
def ring(ranks, size_mb, gb_per_s, launch_us):
    chunk = size_mb / ranks
    sent = elapsed_ms = 0.
    for phase in ("reduce-scatter", "all-gather"):
        for _ in range(ranks - 1):
            sent += chunk
            elapsed_ms += launch_us / 1000 + chunk / gb_per_s
    return sent, elapsed_ms

print("sent MB, time ms", ring(4, 400, 25, 5))
np.testing.assert_allclose(ring(4, 400, 25, 5), [600, 24.03])
np.testing.assert_allclose(ring(1, 400, 25, 5), [0, 0])

# %% Recovery · 恢复动量
# The cursor indexes a fixed sequence of gradients. Compare one update after restart.
gradients = [2., 3.]
def update(snapshot):
    weight, velocity, cursor = snapshot
    velocity = 0.9 * velocity + gradients[cursor]
    return weight - 0.1 * velocity, velocity, cursor + 1

start = (1., 0., 0)
continuous = update(update(start))
snapshot = update(start)
w, v, step = snapshot
restored = update((w, v, step))
incomplete = update((w, 0., step))
print("continuous, restored, missing velocity", continuous, restored, incomplete)
np.testing.assert_allclose(restored, continuous)
np.testing.assert_allclose(continuous, [0.32, 4.8, 2])
np.testing.assert_allclose(incomplete[0] - restored[0], 0.18)

# %% Roofline · 单卡的吞吐上界
def roofline(n, gb_s, peak_tf=128):
    work, traffic = 2 * n**3, 3 * n**2 * 2  # FLOP, HBM bytes
    compute_s = work / (peak_tf * 1e12)
    transfer_s = traffic / (gb_s * 1e9)
    return work / traffic, work / max(compute_s, transfer_s) / 1e12

for n in (192, 384, 768):
    print("n, FLOP/B, TFLOP/s ceiling", n, *roofline(n, 1000))
np.testing.assert_allclose([roofline(n, 1000) for n in (192, 384, 768)],
                           [[64, 64], [128, 128], [256, 128]])
np.testing.assert_allclose(roofline(192, 500), [64, 32])

# %% Precision · 量化与梯度缩放
# Emulate BF16 rounding of positive, normal FP32 values in this short example.
values = np.array([1e-8, 1.001, 1e5], dtype=np.float32)
bits = values.view(np.uint32)
bf = ((bits + 0x7fff + ((bits >> 16) & 1)) & 0xffff0000).view(np.float32)
with np.errstate(over="ignore", under="ignore"):
    half = values.astype(np.float16)
    scale = 2.**16
    recovered = (values[:1] * scale).astype(np.float16).astype(np.float32) / scale
print("FP16, BF16, unscaled gradient", half, bf, recovered)
assert half[0] == 0 and np.isinf(half[2]) and half[1] > 1
assert bf[0] > 0 and np.isfinite(bf[2]) and bf[1] == 1
np.testing.assert_allclose(recovered, values[:1], rtol=.001)
