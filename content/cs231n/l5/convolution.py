# %% Sliding a kernel
import numpy as np
import torch
from torch import nn
import torch.nn.functional as F

image = np.array([[0, 0, 1, 1, 1],
                  [0, 0, 1, 2, 1],
                  [0, 0, 1, 1, 1],
                  [0, 0, 0, 1, 1],
                  [0, 0, 0, 1, 1]], dtype=np.float64)
kernel = np.tile([-1., 0., 1.], (3, 1))
patches = np.lib.stride_tricks.sliding_window_view(image, (3, 3))
scores = (patches * kernel).sum(axis=(-2, -1))
print("Feature map", scores, sep="\n")
assert scores[0, 0] == 3

# One shared weight, upstream gradient 1 at each output.
step = np.zeros_like(kernel)
step[0, 2] = 1e-5
def loss(w):
    return (patches * w).sum()

numeric = (loss(kernel + step) - loss(kernel - step)) / (2 * step[0, 2])
analytic = patches[:, :, 0, 2].sum()
np.testing.assert_allclose(numeric, analytic)
print("dK[0, 2]", analytic)

# %% PyTorch and pooling
x = torch.tensor(image)[None, None]
k = torch.tensor(kernel)[None, None].requires_grad_()
out = F.conv2d(x, k)
np.testing.assert_allclose(out[0, 0].detach().numpy(), scores)
out.sum().backward()
np.testing.assert_allclose(k.grad[0, 0].numpy(), patches.sum(axis=(0, 1)))

grid = torch.tensor([[1., 2., 3.], [4., 9., 6.], [7., 8., 5.]])
for operation, expected in [(F.max_pool2d, 4.), (F.avg_pool2d, 1.)]:
    a = grid[None, None].clone().requires_grad_()
    pooled = operation(a, kernel_size=2, stride=1)
    pooled.sum().backward()
    print(operation.__name__, a.grad[0, 0], sep="\n")
    assert a.grad[0, 0, 1, 1].item() == expected
    assert a.grad.sum().item() == 4

# %% A small CNN
torch.manual_seed(5)
model = nn.Sequential(
    nn.Conv2d(3, 8, 3, padding=1), nn.ReLU(),
    nn.MaxPool2d(2),
    nn.Conv2d(8, 16, 3, padding=1), nn.ReLU(),
    nn.AdaptiveAvgPool2d(1), nn.Flatten(1), nn.Linear(16, 10),
)
count = sum(p.numel() for p in model.parameters())
print("Parameters", count)
assert count == 1562
for side in (32, 48):
    features = torch.randn(4, 3, side, side)
    for layer in model:
        features = layer(features)
        print(type(layer).__name__, tuple(features.shape))
    assert features.shape == (4, 10)
    objective = F.cross_entropy(features, torch.arange(4))
    model.zero_grad(set_to_none=True)
    objective.backward()
    assert all(torch.isfinite(p.grad).all() for p in model.parameters())
