# %% Shifted tokens · 错位标签
import copy
import io
import math

import torch
from torch import nn
from torch.nn import functional as F

torch.manual_seed(231)
torch.set_num_threads(1)  # Small, deterministic CPU exercise.
B, T, D, H, L = 8, 8, 32, 4, 2
F_WIDTH = 2 * D
vocab = "abcdefgh"
V = len(vocab)

def encode(text):
    return [vocab.index(c) for c in text]

def decode(ids):
    return "".join(vocab[int(i)] for i in ids)

# Each cue alternates with the ordered markers e, f, g, h.
def batch(markers):
    rows = [cue + "".join(m + cue for m in markers) for cue in vocab]
    ids = torch.tensor([encode(s) for s in rows], dtype=torch.long)
    # Task: Return two length-T windows offset by one. / 返回相差一位的两个窗口。
    return ids[:, :-1], ids[:, 1:]
    # END

x, y = batch("efgh")
assert x.shape == y.shape == (B, T)
assert decode(x[0]) == "aeafagah" and decode(y[0]) == "eafagaha"
torch.testing.assert_close(x[:, 1:], y[:, :-1])
print("input, target", decode(x[0]), decode(y[0]))

# %% Causal attention · 多头与掩码
def split_heads(z):
    b, t, d = z.shape
    assert d % H == 0
    # Task: Split D, then swap token and head axes. / 先拆特征轴，再交换时间与头轴。
    return z.reshape(b, t, H, d // H).transpose(1, 2)
    # END

def merge_heads(z):
    b, h, t, d = z.shape
    return z.transpose(1, 2).reshape(b, t, h * d)

def attention(q, k, v):
    t = q.size(-2)
    # Task: Scale QKᵀ, mask future keys and normalize over keys. / 缩放点积，遮住未来，再沿键轴归一化。
    scores = q @ k.transpose(-2, -1) / math.sqrt(q.size(-1))
    future = torch.ones(t, t, dtype=torch.bool, device=q.device).triu(1)
    weights = scores.masked_fill(future, -torch.inf).softmax(dim=-1)
    # END
    return weights @ v, weights

class CausalAttention(nn.Module):
    def __init__(self):
        super().__init__()
        self.qkv = nn.Linear(D, 3 * D, bias=False)
        self.out = nn.Linear(D, D, bias=False)

    def forward(self, z):
        q, k, v = map(split_heads, self.qkv(z).chunk(3, dim=-1))
        return self.out(merge_heads(attention(q, k, v)[0]))

z = torch.randn(2, 5, D)
q = split_heads(z)
assert q.shape == (2, H, 5, D // H)
torch.testing.assert_close(q[1, 2, 3], z[1, 3, 16:24])
torch.testing.assert_close(merge_heads(q), z)
k, v = torch.randn_like(q), torch.randn_like(q)
out, weights = attention(q, k, v)
assert torch.count_nonzero(weights.triu(1)) == 0
torch.testing.assert_close(weights.sum(-1), torch.ones_like(weights[..., 0]))
torch.testing.assert_close(out, F.scaled_dot_product_attention(q, k, v, is_causal=True))
print("heads", q.shape, "future mass", weights.triu(1).sum().item())

# %% Decoder · 前置归一化
class Block(nn.Module):
    def __init__(self):
        super().__init__()
        self.ln1, self.ln2 = nn.LayerNorm(D), nn.LayerNorm(D)
        self.attn = CausalAttention()
        self.ff = nn.Sequential(nn.Linear(D, F_WIDTH, bias=False), nn.GELU(),
                                nn.Linear(F_WIDTH, D, bias=False))

    def forward(self, z):
        # Task: Add two pre-norm residual branches in sequence. / 依次加上两条前置归一化残差支路。
        u = z + self.attn(self.ln1(z))
        return u + self.ff(self.ln2(u))
        # END

class TinyLM(nn.Module):
    def __init__(self):
        super().__init__()
        self.token, self.pos = nn.Embedding(V, D), nn.Embedding(T, D)
        self.blocks = nn.Sequential(*(Block() for _ in range(L)))
        self.norm = nn.LayerNorm(D)
        self.head = nn.Linear(D, V, bias=False)

    def forward(self, ids):
        t = ids.size(1)
        assert 0 < t <= T
        positions = torch.arange(t, device=ids.device)
        z = self.token(ids) + self.pos(positions)
        return self.head(self.norm(self.blocks(z)))

model = TinyLM()
block = model.blocks[0]
u = z + block.attn(block.ln1(z))
torch.testing.assert_close(block(z), u + block.ff(block.ln2(u)))
with torch.no_grad():
    logits = model(x)
    assert logits.shape == (B, T, V)
    changed = x.clone()
    changed[:, T//2:] = (changed[:, T//2:] + 1) % V
    delta = (logits - model(changed)).abs()
    assert delta[:, :T//2].max() == 0 and delta[:, T//2:].max() > 0
    print("logits", logits.shape, "prefix change", delta[:, :T//2].max().item())

# %% Overfit · 单批训练
N, WARM, PEAK = 80, 5, 0.01

def rate(step):
    assert 1 <= step <= N
    if step <= WARM:
        return PEAK * step / WARM
    phase = (step - WARM) / (N - WARM)
    # Task: Decay smoothly to zero with a half cosine. / 半个余弦周期衰减到零。
    return PEAK * (1 + math.cos(math.pi * phase)) / 2
    # END

def loss(net, inputs, targets):
    scores = net(inputs)
    # Task: Cross entropy over all token positions. / 对所有位置的原始分数计算平均交叉熵。
    return F.cross_entropy(scores.reshape(-1, V), targets.reshape(-1))
    # END

def optimizer(net):
    return torch.optim.AdamW(net.parameters(), lr=PEAK, weight_decay=0.01, foreach=False)

def apply_step(net, opt, step):
    torch.nn.utils.clip_grad_norm_(net.parameters(), 1.0)
    for group in opt.param_groups:
        group["lr"] = rate(step)
    opt.step()

assert math.isclose(rate(1), 0.002) and rate(5) == PEAK and rate(80) == 0
assert math.isclose(rate(30), 0.75 * PEAK)
manual = -logits.log_softmax(-1).gather(-1, y[..., None]).mean()
torch.testing.assert_close(loss(model, x, y), manual)
# First AdamW update for a scalar, with bias correction and decoupled decay.
p = nn.Parameter(torch.tensor(2.0, dtype=torch.float64))
probe = torch.optim.AdamW([p], lr=rate(1), weight_decay=0.01, foreach=False)
p.grad = torch.tensor(0.5, dtype=p.dtype)
probe.step()
expected = 2 * (1 - rate(1) * 0.01) - rate(1) * 0.5 / (0.5 + 1e-8)
assert math.isclose(p.item(), expected, abs_tol=1e-12)

opt = optimizer(model)
initial = loss(model, x, y).item()
for step in range(1, N + 1):
    opt.zero_grad(set_to_none=True)
    loss(model, x, y).backward()
    apply_step(model, opt, step)
    if step == WARM:
        # Keep the early state for a nontrivial next-step comparison.
        early = copy.deepcopy((model.state_dict(), opt.state_dict()))
model.eval()
with torch.no_grad():
    final = loss(model, x, y).item()
    shifted = loss(model, *batch("hgfe")).item()
print("train before / after", initial, final, "reversed markers", shifted)
assert final < 0.05 and final < initial / 10

# %% Accumulate and resume · 梯度累积与恢复
def backward_chunks(net, inputs, targets, micro):
    net.zero_grad(set_to_none=True)
    for start in range(0, len(inputs), micro):
        a, b = inputs[start:start+micro], targets[start:start+micro]
        # Task: Weight the local mean by its fraction of valid tokens. / 用本微批的词元占比缩放局部均值并累积。
        (loss(net, a, b) * (b.numel() / targets.numel())).backward()
        # END

branch = TinyLM()
branch.load_state_dict(early[0])
branch_opt = optimizer(branch)
branch_opt.load_state_dict(early[1])
branch.zero_grad(set_to_none=True)
loss(branch, x, y).backward()
large = [p.grad.clone() for p in branch.parameters()]
for micro in (2, 3):  # Also test a short final microbatch.
    backward_chunks(branch, x, y, micro)
    errors = []
    for p, ref in zip(branch.parameters(), large):
        torch.testing.assert_close(p.grad, ref, rtol=1e-4, atol=2e-6)
        errors.append((p.grad - ref).abs().max().item())
    print("micro", micro, "max gradient error", max(errors))

# One fixed batch, no stochastic layers, saved at the end of update 5.
# Simulate a restart entirely in memory. No external checkpoint is read.
branch.zero_grad(set_to_none=True)
buffer = io.BytesIO()
torch.save(dict(weights=branch.state_dict(), adam=branch_opt.state_dict(),
                step=WARM, rng=torch.get_rng_state()), buffer)
backward_chunks(branch, x, y, 2)
apply_step(branch, branch_opt, WARM + 1)

buffer.seek(0)
saved = torch.load(buffer, map_location="cpu", weights_only=True)
resumed = TinyLM()
resumed_opt = optimizer(resumed)
resumed.load_state_dict(saved["weights"])
# Task: Restore optimizer moments, RNG and the next schedule index. / 恢复优化器、随机状态和下一步编号。
resumed_opt.load_state_dict(saved["adam"])
torch.set_rng_state(saved["rng"])
next_step = saved["step"] + 1
# END
assert next_step == 6
torch.testing.assert_close(torch.get_rng_state(), saved["rng"])
backward_chunks(resumed, x, y, 2)
apply_step(resumed, resumed_opt, next_step)
for a, b in zip(resumed.parameters(), branch.parameters()):
    torch.testing.assert_close(a, b, rtol=1e-5, atol=1e-7)
    for key in ("step", "exp_avg", "exp_avg_sq"):
        torch.testing.assert_close(resumed_opt.state[a][key], branch_opt.state[b][key])
print("resume verified at step", next_step)

# %% Generate and count · 生成与资源核算
@torch.no_grad()
def generate(net, prompt, count):
    ids = torch.tensor([encode(prompt)])
    assert 1 <= ids.size(1) and ids.size(1) + count <= T + 1
    for _ in range(count):
        # Task: Append the greedy prediction at the last position. / 取末位最大分数的词元，追加到前缀。
        token = net(ids)[:, -1, :].argmax(dim=-1, keepdim=True)
        ids = torch.cat((ids, token), dim=1)
        # END
    return decode(ids[0])

sample = generate(model, "a", T)
print("greedy", sample)
assert sample == "aeafagaha"

# No linear biases, untied embeddings, two LayerNorms per block, one final norm.
# Task: Count parameters and dense forward matrix FLOPs (multiply-add counts as two). / 计参数和前向矩阵乘 FLOPs。
params = (2 * V + T) * D + L * (4 * D**2 + 2 * D * F_WIDTH + 4 * D) + 2 * D
flops = 2 * B * T * (L * (4 * D**2 + 2 * D * F_WIDTH + 2 * T * D) + D * V)
# END
assert params == sum(p.numel() for p in model.parameters())
# Count linear weights independently and add the two dense attention products.
linear = sum(m.weight.numel() for m in model.modules() if isinstance(m, nn.Linear))
assert flops == 2 * B * T * linear + 4 * L * B * H * T**2 * (D // H)
# Count actual FP32 parameters, gradients, first and second moments only.
state_bytes = sum(t.numel() * t.element_size() for p in model.parameters()
                  for t in (p, p.grad, opt.state[p]["exp_avg"], opt.state[p]["exp_avg_sq"]))
assert state_bytes == 16 * params
print("parameters, training state bytes, dense forward FLOPs", params, state_bytes, flops)
