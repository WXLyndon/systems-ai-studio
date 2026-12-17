# %% Attention · 逐行归一化
import numpy as np

q = np.array([[1., 0.], [0., 1.], [1., 1.]])
k = q.copy()
v = np.array([[2., 0.], [0., 8.], [4., 4.]])

def attend(q, k, v, allowed):
    scores = q @ k.T / np.sqrt(q.shape[-1])
    if not allowed.any(axis=-1).all():
        raise ValueError("Empty attention row")
    scores = np.where(allowed, scores, -np.inf)
    weights = np.exp(scores - scores.max(axis=1, keepdims=True))
    weights /= weights.sum(axis=1, keepdims=True)
    return weights, weights @ v

full = np.ones((3, 3), dtype=bool)
causal = np.tril(full)
a, out = attend(q, k, v, causal)
print(a, out)
np.testing.assert_allclose(a.sum(axis=1), 1)
np.testing.assert_allclose(out[0], v[0])
assert (a[~causal] == 0).all()
invalid = causal.copy()
invalid[1] = False
with np.testing.assert_raises(ValueError):
    attend(q, k, v, invalid)

# %% Leakage · 扰动未来
k2, v2 = k.copy(), v.copy()
k2[-1] += 5
v2[-1] += 10
for mask in (causal, full):
    baseline = attend(q, k, v, mask)[1]
    changed = attend(q, k2, v2, mask)[1]
    delta = np.abs(changed[:2] - baseline[:2]).max()
    print("prefix change", delta)
    if mask is causal:
        assert delta == 0
    else:
        assert delta > 1

# %% Heads and cache · 拆头与增量解码
B, T, H, d = 2, 3, 4, 2
x = np.arange(B * T * H * d).reshape(B, T, H * d)
heads = x.reshape(B, T, H, d).transpose(0, 2, 1, 3)
np.testing.assert_array_equal(heads[0, 1, 0], x[0, 0, 2:4])
merged = heads.transpose(0, 2, 1, 3).reshape(B, T, -1)
np.testing.assert_array_equal(merged, x)
print(heads.shape, merged.shape)
for t in range(T):
    visible = np.ones((1, t + 1), dtype=bool)
    cached = attend(q[t:t+1], k[:t+1], v[:t+1], visible)[1]
    np.testing.assert_allclose(cached[0], out[t])
    print(t, cached[0])
