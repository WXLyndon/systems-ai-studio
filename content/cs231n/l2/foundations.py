# %% Coin likelihood
import numpy as np

# Edit these inputs, then rerun this cell. 修改这里的参数，再运行本格。
p = .5
heads, tails = 3, 1  # HHTH, in this order

def coin(p, heads, tails):
    assert 0 <= p <= 1 and heads >= 0 and tails >= 0 and heads + tails > 0
    # An unobserved outcome adds no log term, even at p = 0 or 1.
    if (heads and p == 0) or (tails and p == 1):
        log_likelihood = -np.inf
    else:
        log_likelihood = (heads * np.log(p) if heads else 0) + (tails * np.log1p(-p) if tails else 0)
    return heads / (heads + tails), np.exp(log_likelihood), -log_likelihood / (heads + tails)

estimate, likelihood, nll = coin(p, heads, tails)
print("p, variance, likelihood, mean NLL", p, p*(1-p), likelihood, nll)
print("MLE, peak likelihood", estimate, coin(estimate, heads, tails)[1])
np.testing.assert_allclose(coin(.75, 3, 1)[:2], [.75, 27 / 256])
assert coin(0, 0, 4)[1] == coin(1, 4, 0)[1] == 1

# %% Outliers and loss gradients
import torch
from torch.nn import functional as F

residual = 4.
delta = 1.
outlier = 10.  # Try 100. 改为 100 再比较。

def compare_gradients(errors, delta):
    r = torch.tensor(errors, dtype=torch.float64, requires_grad=True)
    for loss, expected in [(F.mse_loss, 2*r), (F.l1_loss, r.sign()), (F.huber_loss, r.clamp(-delta, delta))]:
        options = {"delta": delta} if loss is F.huber_loss else {}
        values = loss(r, torch.zeros_like(r), reduction="none", **options)
        grad, = torch.autograd.grad(values.sum(), r)
        torch.testing.assert_close(grad, expected)
        print(loss.__name__, "values", values.tolist(), "gradients", grad.tolist())

def fits(outlier, delta):
    targets = torch.tensor([0., 0., 0., 0., outlier], dtype=torch.float64)
    # Four residuals equal the prediction. The fifth gradient saturates at ±delta.
    prediction = targets.mean().clamp(-delta/4, delta/4).requires_grad_()
    cost = F.huber_loss(prediction.expand_as(targets), targets, delta=delta, reduction="sum")
    cost.backward()
    torch.testing.assert_close(prediction.grad, torch.zeros_like(prediction), atol=1e-12, rtol=0)
    return targets.mean().item(), targets.median().item(), prediction.item()

compare_gradients([-4., -1., 0., 1., 4.], 1.)
print("Selected residual, delta", residual, delta)
compare_gradients([residual], delta)
print("Constant fits (MSE, MAE, Huber)", fits(outlier, delta))
assert fits(10., 1.) == (2., 0., .25)
assert fits(100., 1.) == (20., 0., .25)

# %% Two tags or one class
import torch
from torch.nn import functional as F

logits = [2., 1.]

def compare(pair):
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

for pair in ([2., 1.], [4., 4.], [-4., -4.], [-1000., 1000.]):
    compare(pair)
print("Selected logits")
compare(logits)

# %% Direction of KL
import numpy as np

p, q = .75, .5  # Heads probabilities, including 0 and 1. 可试端点。

def cross(source, model):
    used = source > 0
    if (model[used] == 0).any():
        return np.inf
    return -source[used] @ np.log(model[used])

def information(p, q):
    assert 0 <= p <= 1 and 0 <= q <= 1
    a, b = np.array([p, 1-p]), np.array([q, 1-q])
    h, ce = cross(a, a), cross(a, b)
    # Each direction uses its own source support. Never evaluate log(0) or 0/0.
    return h, ce, ce - h, cross(b, a) - cross(b, b)

h, ce, kl, reverse = information(p, q)
np.testing.assert_allclose(h + kl, ce)
print("H, CE, KL(p||q), KL(q||p)", h, ce, kl, reverse)
np.testing.assert_allclose(information(.75, .5), [.5623351446188083, np.log(2), .130812035941137, .143841036225891])
for endpoint in (0., 1.):
    assert information(endpoint, endpoint) == (0., 0., 0., 0.)
    np.testing.assert_allclose(information(endpoint, .5), [0., np.log(2), np.log(2), np.inf])
    assert information(endpoint, 1-endpoint)[2:] == (np.inf, np.inf)

# %% Thresholds and inspection cost
import numpy as np

threshold = .70
scores = np.array([.92, .82, .70, .60, .48, .40, .32, .21, .12, .04])
actual = np.array([1, 0, 1, 0, 0, 0, 0, 0, 0, 0], dtype=bool)

def inspect(threshold):
    assert 0 <= threshold <= 1
    flag = scores >= threshold
    tp, fp = (flag & actual).sum(), (flag & ~actual).sum()
    fn, tn = (~flag & actual).sum(), (~flag & ~actual).sum()
    precision = tp / (tp + fp) if flag.any() else None
    return tp, fp, fn, tn, precision, 5*fn + fp

tp, fp, fn, tn, precision, cost = inspect(threshold)
print(threshold, "TP FP FN TN", tp, fp, fn, tn, "accuracy", (tp+tn)/len(scores),
      "precision", precision, "recall", tp/(tp+fn), "F1", 2*tp/(2*tp+fp+fn), "cost", cost)
assert [inspect(t)[-1] for t in (.70, .90, 1.)] == [1, 5, 10]
assert inspect(1.)[4] is None

# %% Weight scale and symmetry
import numpy as np
import torch

fan_in, fan_out = 64, 32  # Try doubling fan_out. 只把输出宽度翻倍。

def sample_weights(inputs, outputs):
    assert inputs > 0 and outputs > 0
    # Same integer sequence as the browser, shared across methods.
    seed = 231
    draws = []
    for _ in range(inputs * outputs):
        seed = (seed * 16807) % 2147483647
        draws.append((2 * seed / 2147483647 - 1) * np.sqrt(3.))
    return np.array(draws).reshape(outputs, inputs)

def variances(inputs, outputs):
    return {"Zero": 0., "Small": .01**2, "Xavier": 2/(inputs+outputs), "He": 2/inputs}

sample = sample_weights(fan_in, fan_out)
for name, variance in variances(fan_in, fan_out).items():
    w = sample * np.sqrt(variance)
    print(name, "target, measured, first weights", variance, w.var(), w[0, :4])
reference = sample_weights(64, 32) * np.sqrt(variances(64, 32)["He"])
assert variances(64, 64)["He"] == variances(64, 32)["He"]
assert variances(64, 64)["Xavier"] < variances(64, 32)["Xavier"]
np.testing.assert_allclose(reference.var(), .03178048058918784)

# Tied rows and identical outgoing weights receive identical updates.
w = torch.ones(2, 3, requires_grad=True)
x = torch.tensor([1., 2., 3.])
(w @ x).relu().sum().backward()
torch.testing.assert_close(w.grad[0], w.grad[1])

# %% Follow the gradient through ReLU layers
import math
import torch

depth = 8
layer = 4  # Inspect up to the last layer. 最大取网络深度。
assert depth >= 1 and layer >= 0
layer = min(layer, depth)

def trace(variance, depth, width=32):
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
    activations, gradients = trace(v, depth)
    print(name, f"x[{layer}], g[{layer}] RMS", activations[layer], gradients[layer])
    print(name, f"x[{depth}], g[0] RMS", activations[-1], gradients[0])
ref_x, ref_g = trace(2/32, 8)
assert math.isclose(ref_x[-1], .8360347447064977, rel_tol=1e-10)
assert math.isclose(ref_g[0], 1.4775216406166582, rel_tol=1e-10)

# %% Training statistics and early stopping
import numpy as np

flip = False
patience = 2
log = [.92, .64, .46, .49, .47, .39, .41, .44, .50]

image = np.array([[0., 2.], [4., 6.]])
mu, sd = image.mean(), image.std()
assert sd > 0, "Standardization requires nonconstant pixels"
train = ((image[:, ::-1] if flip else image) - mu) / sd
print("Training pixels", train, "held-out pixel", (9 - mu) / sd)
np.testing.assert_allclose([train.mean(), train.std()], [0., 1.], atol=1e-12)

# Independent example validation log. No look-ahead at later epochs.
def select_epoch(losses, patience):
    assert len(losses) > 0 and patience >= 1
    best, lowest = 0, np.inf
    for epoch, value in enumerate(losses, 1):
        if value < lowest:
            best, lowest = epoch, value
        if epoch - best >= patience:
            return best, epoch
    return best, None

print("Patience, restore, stop", patience, *select_epoch(log, patience))
reference = [.92, .64, .46, .49, .47, .39, .41, .44, .50]
for k, expected in [(2, (3, 5)), (3, (6, 9)), (4, (6, None))]:
    assert select_epoch(reference, k) == expected
