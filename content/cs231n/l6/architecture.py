# %% Normalization axes
import torch
from torch import nn

torch.manual_seed(6)
x = torch.tensor([[[[1., 3.]], [[4., 6.]]],
                  [[[5., 7.]], [[8., 10.]]]])
bn = nn.BatchNorm2d(2, affine=False)
axes = (0, 2, 3)
mean = x.mean(axes, keepdim=True)
var = x.var(axes, unbiased=False, keepdim=True)
train_y = bn(x)
torch.testing.assert_close(train_y, (x - mean) / (var + bn.eps).sqrt())
torch.testing.assert_close(bn.running_mean, mean.flatten() * 0.1)
torch.testing.assert_close(bn.running_var, 0.9 + 0.1 * x.var(axes, unbiased=True))
bn.eval()
eval_y = bn(x)
print("Running", bn.running_mean, bn.running_var)
print("BN train / eval", train_y[0, 0, 0, 0], eval_y[0, 0, 0, 0])
assert not torch.allclose(train_y, eval_y)
ln = nn.LayerNorm(x.shape[1:], elementwise_affine=False)
changed = x.clone()
changed[1] += 4
torch.testing.assert_close(ln(x)[0], ln(changed)[0])
assert not torch.allclose(train_y[0], bn.train()(changed)[0])

# %% Residual paths
class Block(nn.Module):
    def __init__(self, cin, cout, stride=1):
        super().__init__()
        self.skip = (nn.Identity() if cin == cout and stride == 1
                     else nn.Conv2d(cin, cout, 1, stride=stride, bias=False))
        self.branch = nn.Sequential(
            nn.Conv2d(cin, cout, 3, stride=stride, padding=1, bias=False),
            nn.BatchNorm2d(cout), nn.ReLU(),
            nn.Conv2d(cout, cout, 3, padding=1, bias=False))
        nn.init.zeros_(self.branch[-1].weight)

    def forward(self, inputs):
        short, residual = self.skip(inputs), self.branch(inputs)
        assert short.shape == residual.shape
        return short + residual

features = torch.randn(2, 16, 32, 32, requires_grad=True)
identity = Block(16, 16)
y = identity(features)
torch.testing.assert_close(y, features)
y.sum().backward()
torch.testing.assert_close(features.grad, torch.ones_like(features))
projected = Block(16, 32, 2)
z = projected(features)
assert z.shape == (2, 32, 16, 16)
torch.testing.assert_close(z, projected.skip(features))
print("Identity / projection", y.shape, z.shape)

# %% Freeze a backbone
# Exercise the freezing mechanics with local weights, no download.
backbone = nn.Sequential(projected, nn.AdaptiveAvgPool2d(1), nn.Flatten(1))
backbone.requires_grad_(False)
head = nn.Linear(32, 2)
net = nn.Sequential(backbone, head)
opt = torch.optim.SGD(head.parameters(), lr=0.1)
net.train()
backbone.eval()
before = {k: v.clone() for k, v in backbone.state_dict().items()}
old_weight = head.weight.detach().clone()
loss = nn.CrossEntropyLoss()(net(features.detach()), torch.tensor([0, 1]))
opt.zero_grad(set_to_none=True)
loss.backward()
opt.step()
for name, value in backbone.state_dict().items():
    torch.testing.assert_close(before[name], value)
assert not torch.equal(head.weight, old_weight)
print("Frozen parameters and buffers unchanged, head updated")
