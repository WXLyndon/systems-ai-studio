# %% Coin likelihood
import numpy as np

p = np.linspace(0, 1, 101)
likelihood = p**3 * (1 - p)  # HHTH, in this order
estimate = p[likelihood.argmax()]
assert estimate == 0.75
np.testing.assert_allclose(likelihood.max(), 27 / 256)
print("MLE, variance, mean NLL", estimate, estimate*(1-estimate), -np.log(likelihood.max()) / 4)

# %% Outliers and loss gradients
import torch
from torch.nn import functional as F

r = torch.tensor([-4., -1., 0., 1., 4.], dtype=torch.float64, requires_grad=True)
for loss, expected in [(F.mse_loss, 2*r), (F.l1_loss, r.sign()), (F.huber_loss, r.clamp(-1, 1))]:
    values = loss(r, torch.zeros_like(r), reduction="none")
    grad, = torch.autograd.grad(values.sum(), r)
    torch.testing.assert_close(grad, expected)
    print(loss.__name__, values.tolist(), grad.tolist())

targets = torch.tensor([0., 0., 0., 0., 10.])
prediction = torch.tensor(0.25, requires_grad=True)
cost = F.huber_loss(prediction.expand_as(targets), targets, delta=1., reduction="sum")
cost.backward()
assert prediction.grad.item() == 0
print("Constant fits", targets.mean().item(), targets.median().item(), prediction.item())

# %% Two tags or one class
import torch
from torch.nn import functional as F

for pair in ([2., 1.], [4., 4.], [-4., -4.], [-1000., 1000.]):
    z = torch.tensor([pair], dtype=torch.float64, requires_grad=True)
    tags = torch.ones_like(z)
    bce = F.binary_cross_entropy_with_logits(z, tags, reduction="sum")
    ce = F.cross_entropy(z, torch.tensor([0]))
    grad, = torch.autograd.grad(bce, z)
    torch.testing.assert_close(grad, z.sigmoid() - tags)
    torch.testing.assert_close(ce, F.softplus(z[0, 1] - z[0, 0]))
    assert torch.isfinite(bce + ce)
    print(pair, "sigmoid", z.sigmoid().tolist(), "softmax", z.softmax(1).tolist(),
          "BCE sum, CE", bce.item(), ce.item())

# %% Direction of KL
import numpy as np

def cross(p, q):
    used = p > 0
    if (q[used] == 0).any():
        return np.inf
    return -p[used] @ np.log(q[used])

p, q = np.array([.75, .25]), np.array([.5, .5])
h, ce = cross(p, p), cross(p, q)
kl = p @ np.log(p/q)
np.testing.assert_allclose(h + kl, ce)
print("H, CE, KL(p||q), KL(q||p)", h, ce, kl, cross(q, p) - cross(q, q))
sure = np.array([1., 0.])
assert cross(sure, sure) == 0 and np.isinf(cross(q, sure))

# %% Thresholds and inspection cost
import numpy as np

scores = np.array([.92, .82, .70, .60, .48, .40, .32, .21, .12, .04])
actual = np.array([1, 0, 1, 0, 0, 0, 0, 0, 0, 0], dtype=bool)
for threshold, cost in [(.70, 1), (.90, 5), (1., 10)]:
    flag = scores >= threshold
    tp, fp = (flag & actual).sum(), (flag & ~actual).sum()
    fn, tn = (~flag & actual).sum(), (~flag & ~actual).sum()
    precision = tp / (tp + fp) if flag.any() else None
    assert 5*fn + fp == cost
    print(threshold, "TP FP FN TN", tp, fp, fn, tn, "accuracy", (tp+tn)/len(flag),
          "precision", precision, "recall", tp/(tp+fn), "F1", 2*tp/(2*tp+fp+fn), "cost", cost)

# %% Weight scale and symmetry
import numpy as np
import torch

# The same integer sequence is used in the browser for comparisons.
seed = 231
draws = []
for _ in range(64*32):
    seed = (seed * 16807) % 2147483647
    draws.append((2 * seed / 2147483647 - 1) * np.sqrt(3.))
for variance in (0., .01**2, 2/(64+32), 2/64):
    w = np.array(draws).reshape(32, 64) * np.sqrt(variance)
    print("Target, measured, first weights", variance, w.var(), w[0, :4])
np.testing.assert_allclose(w.var(), .03178048058918784)

# Tied rows and identical outgoing weights receive identical updates.
w = torch.ones(2, 3, requires_grad=True)
x = torch.tensor([1., 2., 3.])
(w @ x).relu().sum().backward()
torch.testing.assert_close(w.grad[0], w.grad[1])

# %% Follow the gradient through eight layers
import math
import torch

def trace(variance, depth=8, width=32):
    def draws(seed):
        while True:
            seed = (seed * 16807) % 2147483647
            yield (2 * seed / 2147483647 - 1) * math.sqrt(3.)

    def sample(stream, count):
        return torch.tensor([next(stream) for _ in range(count)], dtype=torch.float64)

    stream = draws(231)
    xs = [sample(stream, width).requires_grad_()]
    weights = []
    for _ in range(depth):
        w = sample(stream, width**2).view(width, width) * math.sqrt(variance)
        weights.append(w)
        xs.append((w @ xs[-1]).relu())
    u = sample(draws(42), width)
    grad = torch.autograd.grad(u @ xs[-1], xs)
    for i in reversed(range(depth)):
        manual = weights[i].T @ (grad[i+1] * (xs[i+1] > 0))
        torch.testing.assert_close(manual, grad[i], atol=1e-15, rtol=1e-10)

    def rms(rows):
        return [row.square().mean().sqrt().item() for row in rows]
    return rms(xs), rms(grad)

for name, v in [("Zero", 0.), ("Small", .0001), ("Xavier", 1/32), ("He", 2/32)]:
    activations, gradients = trace(v)
    print(name, "x[8], g[0] RMS", activations[-1], gradients[0])
assert math.isclose(activations[-1], .8360347447064977, rel_tol=1e-10)
assert math.isclose(gradients[0], 1.4775216406166582, rel_tol=1e-10)

# %% Training statistics and early stopping
import numpy as np

image = np.array([[0., 2.], [4., 6.]])
mu, sd = image.mean(), image.std()
flipped = (image[:, ::-1] - mu) / sd
print("Flipped training pixels", flipped, "held-out pixel", (9 - mu) / sd)
np.testing.assert_allclose([flipped.mean(), flipped.std()], [0., 1.], atol=1e-12)

# Independent example validation log. No look-ahead at later epochs.
def select_epoch(losses, patience):
    best, lowest = 0, np.inf
    for epoch, value in enumerate(losses, 1):
        if value < lowest:
            best, lowest = epoch, value
        if epoch - best >= patience:
            return best, epoch
    return best, None

log = [.92, .64, .46, .49, .47, .39, .41, .44, .50]
for patience, expected in [(2, (3, 5)), (3, (6, 9)), (4, (6, None))]:
    result = select_epoch(log, patience)
    assert result == expected
    print("Patience, restore, stop", patience, *result)
