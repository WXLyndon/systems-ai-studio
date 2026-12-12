# %% NumPy · From L2 to the first SGD step
import numpy as np

# Same mini-batch as Lecture 2 / 沿用 L2 的两行样本
X = np.array([[1., 1.], [1., -1.]])
y = np.array([0, 1])
W0 = np.array([[1., 1., 1.], [1., 0., -1.]])
b0 = np.zeros(3)
lam = 0.1


def objective(W, b, strength):
    scores = X @ W + b
    z = scores - scores.max(axis=1, keepdims=True)
    logp = z - np.log(np.exp(z).sum(axis=1, keepdims=True))
    rows = np.arange(len(y))
    data_loss = -logp[rows, y].mean()
    penalty = 0.5 * strength * np.sum(W**2)
    G = np.exp(logp)
    G[rows, y] -= 1
    G /= len(y)
    return data_loss + penalty, X.T @ G + strength * W, G.sum(axis=0)


J, dW, db = objective(W0, b0, lam)
print("data loss, objective =", objective(W0, b0, 0.)[0], J)
print("dW[1, 0] =", dW[1, 0])
delta = np.zeros_like(W0)
h = 1e-5
delta[1, 0] = h
num = (objective(W0 + delta, b0, lam)[0] - objective(W0 - delta, b0, lam)[0]) / (2*h)
np.testing.assert_allclose(num, dW[1, 0], atol=1e-9, rtol=0.)
W1, b1 = W0 - 0.1 * dW, b0 - 0.1 * db
print("W1[1, 0], next objective =", W1[1, 0], objective(W1, b1, lam)[0])

# %% NumPy · Ten updates from identical weights
# Four synthetic validation rows / 四行独立构造的验证样本
X_val = np.array([[.8, .35], [.8, -.35], [1.1, .8], [1.1, -.8]])
y_val = np.array([0, 1, 0, 1])


def train(rate):
    W, b = W0.copy(), b0.copy()
    history = []
    for step in range(1, 11):
        _, grad, bias_grad = objective(W, b, lam)
        W -= rate * grad
        b -= rate * bias_grad
        value = objective(W, b, lam)[0]
        accuracy = np.mean((X_val @ W + b).argmax(axis=1) == y_val)
        history.append((value, accuracy))
        print(f"rate={rate:.2f} step={step:2} J={value:.6f} val={accuracy:.0%}")
    return history


slow = train(.05)
fast = train(.5)
assert np.isfinite([slow, fast]).all()

# %% PyTorch · Compare optimizer paths with NumPy
import torch

# J(u, v) = (u² + 10v²) / 2. Same settings as the interactive plot.
def compare(name, lr=.1, steps=12):
    x = np.array([3., 2.])
    m = np.zeros_like(x)
    v = np.zeros_like(x)
    p = torch.tensor(x, dtype=torch.float64, requires_grad=True)
    if name == "SGD":
        opt = torch.optim.SGD([p], lr=lr)
    elif name == "Momentum":
        opt = torch.optim.SGD([p], lr=lr, momentum=.9)
    elif name == "RMSprop":
        opt = torch.optim.RMSprop([p], lr=lr, alpha=.99, eps=1e-8)
    elif name == "Adam":
        opt = torch.optim.Adam([p], lr=lr, betas=(.9, .999), eps=1e-8)
    elif name == "AdamW":
        opt = torch.optim.AdamW([p], lr=lr, betas=(.9, .999), eps=1e-8, weight_decay=.1)
    else:
        raise ValueError(name)

    for t in range(1, steps + 1):
        g = x * [1., 10.]
        if name == "SGD":
            direction = g
        elif name == "Momentum":
            m = .9 * m + g
            direction = m
        elif name == "RMSprop":
            v = .99 * v + .01 * g**2
            direction = g / (np.sqrt(v) + 1e-8)
        else:
            m = .9 * m + .1 * g
            v = .999 * v + .001 * g**2
            direction = (m / (1 - .9**t)) / (np.sqrt(v / (1 - .999**t)) + 1e-8)
            if name == "AdamW":
                direction += .1 * x
        x -= lr * direction
        opt.zero_grad(set_to_none=True)
        loss = (p[0]**2 + 10*p[1]**2) / 2
        loss.backward()
        opt.step()
        np.testing.assert_allclose(p.detach().numpy(), x, rtol=1e-10, atol=1e-10,
                                   err_msg=f"{name}, step {t}")
    print(name, "step", steps, "point =", x)
    return x


paths = {name: compare(name) for name in ("SGD", "Momentum", "RMSprop", "Adam", "AdamW")}
