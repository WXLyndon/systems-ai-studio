# %% NumPy
import numpy as np

X = np.array([[1., -2.], [-1., 1.]])
y = np.array([0, 1])
params = {
    "W1": np.array([[1., -1., .5], [.5, 1., -.5]]),
    "b1": np.array([.25, 0., -.25]),
    "W2": np.array([[1., 0.], [0., .5], [.6, 0.]]),
    "b2": np.zeros(2),
}


def loss_and_grad(p):
    # Forward / 前向。Each row is one example.
    a = X @ p["W1"] + p["b1"]
    h = np.maximum(0., a)
    scores = h @ p["W2"] + p["b2"]
    shifted = scores - scores.max(axis=1, keepdims=True)
    logp = shifted - np.log(np.exp(shifted).sum(axis=1, keepdims=True))
    rows = np.arange(len(y))
    loss = -logp[rows, y].mean()

    # Backward / 反向。Apply the batch mean only once.
    ds = np.exp(logp)
    ds[rows, y] -= 1
    ds /= len(y)
    dh = ds @ p["W2"].T
    da = dh * (a > 0)
    return loss, {
        "W2": h.T @ ds, "b2": ds.sum(axis=0),
        "W1": X.T @ da, "b1": da.sum(axis=0),
    }


loss, grads = loss_and_grad(params)
print(f"loss = {loss:.6f}")
print(f"dW2[2, 0] = {grads['W2'][2, 0]:.6f}")
updated = {k: v - 0.1 * grads[k] for k, v in params.items()}
print(f"after SGD = {loss_and_grad(updated)[0]:.6f}")

# %% PyTorch
import torch
from torch.nn.functional import cross_entropy

inputs = torch.tensor(X, dtype=torch.float64)
labels = torch.tensor(y, dtype=torch.long)
weights = {
    k: torch.tensor(v, dtype=torch.float64, requires_grad=True)
    for k, v in params.items()
}


def objective(W1, b1, W2, b2):
    hidden = torch.relu(inputs @ W1 + b1)
    logits = hidden @ W2 + b2
    return cross_entropy(logits, labels)


for value in weights.values():
    value.grad = None
objective_value = objective(**weights)
objective_value.backward()
np.testing.assert_allclose(objective_value.item(), loss, atol=1e-12)
for name, value in weights.items():
    np.testing.assert_allclose(value.grad.numpy(), grads[name], atol=1e-12)
print("Autograd agrees with NumPy")

# %% Gradient check
def numerical_gradient(name, index, step=1e-5):
    # Work on copies / 使用副本，避免改变训练参数
    def evaluate(delta):
        changed = params[name].copy()
        changed[index] += delta
        return loss_and_grad({**params, name: changed})[0]

    return (evaluate(step) - evaluate(-step)) / (2 * step)


errors = []
for name, value in params.items():
    for index in np.ndindex(value.shape):
        numeric = numerical_gradient(name, index)
        analytic = grads[name][index]
        errors.append(abs(analytic - numeric))
        np.testing.assert_allclose(analytic, numeric, rtol=1e-6, atol=1e-9)
print(f"{len(errors)} parameters, max absolute error = {max(errors):.2e}")

ok = torch.autograd.gradcheck(objective, tuple(weights.values()))
print("torch.gradcheck:", ok)
