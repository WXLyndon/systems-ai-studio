# %% Attention · 逐行归一化
import numpy as np

q = np.array([[1., 0.], [0., 1.], [1., 1.]])
k = q.copy()
v = np.array([[2., 0.], [0., 8.], [4., 4.]])

def attend(q, k, v, allowed):
    # True lets a query read a key. For the lesson's 0/−∞ mask M, use M == 0.
    # True 表示可读。正文的 0/−∞ 加法掩码 M 要先转换为 M == 0。
    allowed = np.asarray(allowed)
    if allowed.dtype != np.bool_:
        raise TypeError("Use a boolean mask (True = visible) / 请传入布尔掩码，True 表示可读")
    if allowed.shape != (len(q), len(k)):
        raise ValueError("Expected mask shape (queries, keys) / 每个查询一行，每个键一列")
    scores = q @ k.T / np.sqrt(q.shape[-1])
    if not allowed.any(axis=-1).all():
        raise ValueError("Empty attention row")
    scores = np.where(allowed, scores, -np.inf)
    weights = np.exp(scores - scores.max(axis=1, keepdims=True))
    weights /= weights.sum(axis=1, keepdims=True)
    return weights, weights @ v

# Check the hand calculation with scalar values. / 用标量值核对课末手算。
pair = np.eye(2)
shares, mixed = attend(pair, pair, np.array([[2.], [8.]]), np.ones((2, 2), dtype=bool))
p = 1 / (1 + np.exp(-1 / np.sqrt(2)))
np.testing.assert_allclose(shares, [[p, 1-p], [1-p, p]])
np.testing.assert_allclose(mixed, [[2*p + 8*(1-p)], [2*(1-p) + 8*p]])
print("two rows", shares, mixed)

# Same dot products, four features. / 点积仍为 1 和 0，头宽改为 4，分数变成 0.5 和 0。
wide = np.eye(2, 4)
wide_weights, _ = attend(wide, wide, pair, np.ones((2, 2), dtype=bool))
p4 = 1 / (1 + np.exp(-0.5))
np.testing.assert_allclose(wide_weights, [[p4, 1-p4], [1-p4, p4]])

full = np.ones((3, 3), dtype=bool)
causal = np.tril(full)
a, out = attend(q, k, v, causal)
print(a, out)
np.testing.assert_allclose(a.sum(axis=1), 1)
np.testing.assert_allclose(out[0], v[0])
assert (a[~causal] == 0).all()
# Left padding, then causality. Skip the padded query to avoid an empty row.
# 左侧补位后再限制未来。跳过没有可见键的填充查询。
keep = np.array([False, True, True])
allowed = causal[keep] & keep[None, :]
padded, valid_out = attend(q[keep], k, v, allowed)
# Last query has dot products 1 and 2 on the two valid keys.
# 末行与两个有效键的点积分别为 1 和 2，缩放后分差还是 1/√2。
np.testing.assert_array_equal(allowed, [[False, True, False], [False, True, True]])
expected = np.array([[0., 1., 0.], [0., 1-p, p]])
np.testing.assert_allclose(padded, expected)
np.testing.assert_allclose(valid_out, expected @ v)
# This implementation rejects empty rows. / 本函数对空行报错，网页演示则显式返回零。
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

# %% Cross-attention · 两个词查询三个图像区域
queries = q[:2]
visible = np.ones((2, 3), dtype=bool)
regions = v.copy()
regions[2, 0] += 6
for hide in (False, True):
    visible[:, 2] = not hide
    weights, base = attend(queries, k, v, visible)
    updated, result = attend(queries, k, regions, visible)
    assert weights.shape == (2, 3) and result.shape == (2, 2)
    np.testing.assert_allclose(updated, weights)
    np.testing.assert_allclose(result[:, 0] - base[:, 0], weights[:, 2] * 6)
    np.testing.assert_allclose(result[:, 1], base[:, 1])
    if hide:
        np.testing.assert_allclose(result, attend(queries, k[:2], v[:2], full[:2, :2])[1])
    else:
        assert (weights[:, 2] > 0).all()
    print("last region hidden", hide, weights, result)

# %% Positions · 固定位置与交换词元
def positions(t, width):
    angles = np.asarray(t)[:, None] * 10000. ** (-np.arange(0, width, 2) / width)
    return np.stack((np.sin(angles), np.cos(angles)), axis=-1).reshape(len(t), width)

pe = positions(np.arange(3), 4)
np.testing.assert_allclose(pe[0], [0, 1, 0, 1])
for start in (1, 6):
    left, right = positions([start, start + 2], 4)
    np.testing.assert_allclose(left @ right, np.cos(2) + np.cos(0.02))

def mix(z):
    return attend(z, z, z, full)[1]

tokens = np.eye(4)[:3]
swap = [1, 0, 2]
for z in (tokens, tokens + pe):
    np.testing.assert_allclose(mix(z[swap]), mix(z)[swap])
gap = np.abs(mix(tokens[swap] + pe) - mix(tokens + pe)[swap]).max()
print("fixed slot swap gap", gap)
assert gap > 0.1
