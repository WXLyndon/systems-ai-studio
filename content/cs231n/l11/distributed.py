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
