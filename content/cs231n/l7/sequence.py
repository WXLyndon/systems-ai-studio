# %% Recurrence · 展开三步
import numpy as np

x = np.array([0.2, -0.1, 0.3])
w = 0.8

def unroll(weight):
    states = [0.5]
    # Normally one shared w. For the check we can vary a single use of w.
    # 平时三步共享 w，验算时可以单独扰动其中一步。
    for wt, value in zip(np.broadcast_to(weight, x.shape), x):
        states.append(np.tanh(wt * states[-1] + value))
    return np.array(states)

h = unroll(w)
print("states", h)
np.testing.assert_allclose(h[1], np.tanh(0.6))

# %% BPTT · 共享梯度
dh = 1.0
dw = np.zeros_like(x)
for t in reversed(range(len(x))):
    delta = dh * (1 - h[t + 1] ** 2)
    dw[t] = delta * h[t]
    dh = delta * w

eps = 1e-6
numeric = (unroll(w + eps)[-1] - unroll(w - eps)[-1]) / (2 * eps)
print("contributions", dw, "total", dw.sum(), "numeric", numeric)
np.testing.assert_allclose(dw.sum(), numeric, atol=1e-9, rtol=0)

# Section 03 uses a loss rather than h₃ itself. / 第 03 节还要乘损失对末状态的导数。
loss_terms = (h[-1] - 1) * dw
def final_loss(weight):
    return (unroll(weight)[-1] - 1) ** 2 / 2

loss_fd = (final_loss(w + eps) - final_loss(w - eps)) / (2 * eps)
np.testing.assert_allclose(loss_terms.sum(), loss_fd, atol=1e-9, rtol=0)
# One row of the identity changes only one step. A sum alone misses swapped steps.
# 单位矩阵的每一行只选中一步。只核对总和看不出顺序颠倒。
for t, step in enumerate(eps * np.eye(len(x))):
    state_fd = (unroll(w + step)[-1] - unroll(w - step)[-1]) / (2 * eps)
    term_fd = (final_loss(w + step) - final_loss(w - step)) / (2 * eps)
    np.testing.assert_allclose([dw[t], loss_terms[t]], [state_fd, term_fd], atol=1e-9, rtol=0)
print("loss gradient, last to first", loss_terms[::-1], "sum", loss_terms.sum())

# %% Captions · 对齐目标与忽略填充
pad, bos, dog, eos = range(4)
tokens = np.array([[bos, dog, eos, pad], [bos, dog, dog, eos]])
inputs, targets = tokens[:, :-1], tokens[:, 1:]
valid = targets != pad
logits = np.zeros((*targets.shape, 4))

def loss(scores, labels):
    # Keep the same five positions when testing the wrong labels.
    rows = scores[valid]
    if len(rows) == 0:
        raise ValueError("No valid targets")
    rows = rows - rows.max(axis=1, keepdims=True)
    true_scores = rows[np.arange(len(rows)), labels[valid]]
    return (np.log(np.exp(rows).sum(axis=1)) - true_scores).mean()

np.testing.assert_array_equal(inputs[valid], [bos, dog, bos, dog, dog])
np.testing.assert_array_equal(targets[valid], [dog, eos, dog, dog, eos])
uniform = loss(logits, targets)
np.testing.assert_allclose([uniform, loss(logits, inputs)], np.log(4))

# Predict the next token independently of the slices under test.
logits[valid] = 4 * np.eye(4)[[dog, eos, dog, dog, eos]]
aligned = loss(logits, targets)
unshifted = loss(logits, inputs)
print("valid targets", valid.sum(), "uniform", uniform)
print("next token", aligned, "current token", unshifted)
np.testing.assert_allclose(aligned, np.log1p(3 * np.exp(-4)))
# Four of five labels change. The repeated dog is the only match.
np.testing.assert_allclose(unshifted - aligned, 4 * 4 / 5)

logits[~valid, bos] = 1000
np.testing.assert_allclose(loss(logits, targets), aligned)

# %% Embedding · 重复编号的梯度
ids = np.array([dog, eos, dog])
table = np.arange(8, dtype=float).reshape(4, 2)
one_hot = np.eye(len(table))[ids]
np.testing.assert_array_equal(table[ids], one_hot @ table)
upstream = np.array([[1., 2.], [0., 5.], [3., -1.]])
grad = np.zeros_like(table)
np.add.at(grad, ids, upstream)
np.testing.assert_array_equal(grad, one_hot.T @ upstream)
np.testing.assert_array_equal(grad[dog], [4, 1])
np.testing.assert_array_equal(grad[[pad, bos]], 0)
print("embedding gradient", grad)

# %% Perplexity · 按有效词元汇总
def perplexity(total_nll, count):
    if count <= 0:
        raise ValueError("No valid targets")
    return np.exp(total_nll / count)

def caption_ppl(labels):
    # Use the same valid positions for the correct and the shifted-label control.
    counts = valid.sum(axis=1)
    chosen = np.take_along_axis(logits, labels[..., None], axis=-1)[..., 0]
    nll = np.logaddexp.reduce(logits, axis=-1) - chosen
    sums = np.where(valid, nll, 0.).sum(axis=1)
    pooled = perplexity(sums.sum(), counts.sum())
    # Deliberately wrong for a corpus: each sentence gets equal weight after exp.
    sentence_mean = np.mean([perplexity(s, n) for s, n in zip(sums, counts) if n])
    return pooled, sentence_mean

ppl, tied = caption_ppl(targets)
current, wrong_mean = caption_ppl(inputs)
np.testing.assert_allclose(np.exp(uniform), 4)
np.testing.assert_allclose([ppl, tied], np.exp(aligned))
# With current-token labels, errors affect 2/2 and 2/3 positions respectively.
np.testing.assert_allclose(current, np.exp(unshifted))
np.testing.assert_allclose(wrong_mean, np.exp([aligned + 4, aligned + 8/3]).mean())
assert wrong_mean > current
with np.testing.assert_raises(ValueError):
    perplexity(0, 0)
print("PPL uniform, next, current", np.exp(uniform), ppl, current)
print("Current labels: pooled vs incorrect mean of sentence PPLs", current, wrong_mean)
