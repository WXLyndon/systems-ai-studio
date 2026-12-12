# %% NumPy · Scores and stable loss
import numpy as np

# Rows are samples. Columns of W are classes.
X = np.array([[1., 1.], [1., -1.]])
W = np.array([[1., 1., 1.], [1., 0., -1.]])
b = np.zeros(3)
y = np.array([0, 1])
N = len(y)
rows = np.arange(N)


def log_probs(scores):
    shifted = scores - scores.max(axis=1, keepdims=True)
    return shifted - np.log(np.exp(shifted).sum(axis=1, keepdims=True))


S = X @ W + b
log_p = log_probs(S)
P = np.exp(log_p)
loss = -log_p[rows, y].mean()
print("S =\n", S, "\nP =\n", P)
print("per sample =", -log_p[rows, y], "mean =", loss)
np.testing.assert_allclose(P.sum(axis=1), 1.)
np.testing.assert_allclose(log_probs(S + [[1000.], [-1000.]]), log_p)
assert np.isfinite(log_probs(np.array([[0., -1000.]]))).all()

# %% NumPy · Gradient and central difference
G = P.copy()
G[rows, y] -= 1
G /= N
dW = X.T @ G
db = G.sum(axis=0)
print("dS =\n", G, "\ndW =\n", dW, "\ndb =", db)
np.testing.assert_allclose(G.sum(axis=1), 0., atol=1e-14)


def objective(weights):
    return -log_probs(X @ weights + b)[rows, y].mean()


# Perturb just one weight while holding the others fixed.
h = 1e-5
delta = np.zeros_like(W)
delta[1, 0] = h
numeric = (objective(W + delta) - objective(W - delta)) / (2 * h)
print("dW[1, 0] analytic / numeric =", dW[1, 0], numeric)
np.testing.assert_allclose(dW[1, 0], numeric, atol=1e-9, rtol=0.)

# %% PyTorch · Check every derivative
import torch
import torch.nn.functional as F

weights = torch.tensor(W, requires_grad=True)
bias = torch.tensor(b, requires_grad=True)
logits = torch.tensor(X) @ weights + bias
logits.retain_grad()
ce = F.cross_entropy(logits, torch.tensor(y, dtype=torch.long))
ce.backward()
for result, expected in [(ce, loss), (logits.grad, G),
                         (weights.grad, dW), (bias.grad, db)]:
    np.testing.assert_allclose(result.detach().numpy(), expected, atol=1e-12)
print("PyTorch loss =", ce.item(), "· all gradients agree")
