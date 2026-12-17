# %% Recurrence · 展开三步
import numpy as np

x = np.array([0.2, -0.1, 0.3])
w = 0.8

def unroll(weight):
    states = [0.5]
    for value in x:
        states.append(np.tanh(weight * states[-1] + value))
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

# %% Captions · 忽略填充
pad, bos, dog, eos = range(4)
tokens = np.array([[bos, dog, eos, pad], [bos, dog, dog, eos]])
inputs, targets = tokens[:, :-1], tokens[:, 1:]
valid = targets != pad
logits = np.zeros((*targets.shape, 4))

def loss(scores):
    rows = scores[valid]
    if len(rows) == 0:
        raise ValueError("No valid targets")
    rows = rows - rows.max(axis=1, keepdims=True)
    true_scores = rows[np.arange(len(rows)), targets[valid]]
    return (np.log(np.exp(rows).sum(axis=1)) - true_scores).mean()

before = loss(logits)
logits[~valid, 0] = 1000
print(inputs, targets, valid.sum(), loss(logits))
assert valid.sum() == 5
np.testing.assert_allclose([before, loss(logits)], np.log(4))
