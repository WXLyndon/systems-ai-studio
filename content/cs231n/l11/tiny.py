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
print("input, target", decode(x[0]), decode(y[0]))

# Automatic checks · 自动检查
assert x.shape == y.shape == (B, T)
assert decode(x[0]) == "aeafagah" and decode(y[0]) == "eafagaha"
torch.testing.assert_close(x[:, 1:], y[:, :-1])
for i, cue in enumerate(vocab):
    assert decode(x[i]) + decode(y[i, -1:]) == cue + "".join(m + cue for m in "efgh")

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

def attention(q, k, v, valid_keys=None):
    t = q.size(-2)
    if valid_keys is not None:
        if valid_keys.dtype != torch.bool or valid_keys.shape != (q.size(0), t):
            raise ValueError("Expected a boolean (batch, time) mask / 需要布尔矩阵（批大小，位置数）")
    if valid_keys is not None and not valid_keys[:, 0].all():
        raise ValueError("A causal row needs a visible first key. Use nonempty right-padded inputs.")
    # Task: Scale QKᵀ, block future and invalid keys, normalize over keys. / 缩放点积，遮住未来与填充键，再沿键轴归一化。
    scores = q @ k.transpose(-2, -1) / math.sqrt(q.size(-1))
    future = torch.ones(t, t, dtype=torch.bool, device=q.device).triu(1)
    if valid_keys is not None:
        future = future | ~valid_keys[:, None, None, :]
    weights = scores.masked_fill(future, -torch.inf).softmax(dim=-1)
    # END
    return weights @ v, weights

class CausalAttention(nn.Module):
    def __init__(self):
        super().__init__()
        self.qkv = nn.Linear(D, 3 * D, bias=False)
        self.out = nn.Linear(D, D, bias=False)

    def forward(self, z, valid_keys=None):
        q, k, v = map(split_heads, self.qkv(z).chunk(3, dim=-1))
        return self.out(merge_heads(attention(q, k, v, valid_keys)[0]))

# Automatic checks · 自动检查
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
# A different head width catches a divisor fixed at √8.
small = q[..., :3]
torch.testing.assert_close(attention(small, k[..., :3], v)[0],
                           F.scaled_dot_product_attention(small, k[..., :3], v, is_causal=True))
# Check the intersection on padded queries too. Their outputs are discarded by the loss.
valid_keys = torch.arange(5)[None, :] < torch.tensor([[3], [5]])
masked_out, masked = attention(q, k, v, valid_keys)
assert torch.count_nonzero(masked[0, :, :, 3:]) == 0
assert torch.count_nonzero(masked.triu(1)) == 0
torch.testing.assert_close(masked.sum(-1), torch.ones_like(masked[..., 0]))
torch.testing.assert_close(masked[1], weights[1])
# Compare each row with a shorter, unmasked list of keys.
for row, length in enumerate((3, 5)):
    for pos in range(5):
        end = min(pos + 1, length)
        expected = F.scaled_dot_product_attention(q[row, :, pos:pos+1], k[row, :, :end], v[row, :, :end])
        torch.testing.assert_close(masked_out[row, :, pos:pos+1], expected)
print("heads", q.shape, "future mass", weights.triu(1).sum().item())

# %% Decoder · 前置归一化
class Block(nn.Module):
    def __init__(self):
        super().__init__()
        self.ln1, self.ln2 = nn.LayerNorm(D), nn.LayerNorm(D)
        self.attn = CausalAttention()
        self.ff = nn.Sequential(nn.Linear(D, F_WIDTH, bias=False), nn.GELU(),
                                nn.Linear(F_WIDTH, D, bias=False))

    def forward(self, z, valid_keys=None):
        # Task: Add both pre-norm residuals, passing valid_keys into attention. / 依次加上前置归一化残差，把 valid_keys 传给注意力。
        u = z + self.attn(self.ln1(z), valid_keys)
        return u + self.ff(self.ln2(u))
        # END

class TinyLM(nn.Module):
    def __init__(self):
        super().__init__()
        self.token, self.pos = nn.Embedding(V, D), nn.Embedding(T, D)
        self.blocks = nn.ModuleList(Block() for _ in range(L))
        self.norm = nn.LayerNorm(D)
        self.head = nn.Linear(D, V, bias=False)

    def forward(self, ids, valid_keys=None):
        t = ids.size(1)
        assert 0 < t <= T
        positions = torch.arange(t, device=ids.device)
        z = self.token(ids) + self.pos(positions)
        for layer in self.blocks:
            z = layer(z, valid_keys)
        return self.head(self.norm(z))

model = TinyLM()

# Automatic checks · 自动检查
@torch.no_grad()
def check_block(block, keys):
    # Observe the two sums without supplying a second implementation of forward().
    seen = {}
    def capture(layer, args, result):
        seen[layer] = (args[0].clone(), result.clone())

    with block.ln1.register_forward_hook(capture), block.attn.register_forward_hook(capture), \
         block.ln2.register_forward_hook(capture), block.ff.register_forward_hook(capture):
        result = block(z, keys)
    assert len(seen) == 4, "Run both pre-norm branches / 检查两条分支和两次归一化"
    start, norm1 = seen[block.ln1]
    middle, norm2 = seen[block.ln2]
    torch.testing.assert_close(start, z)
    torch.testing.assert_close(seen[block.attn][0], norm1)
    torch.testing.assert_close(seen[block.ff][0], norm2)
    torch.testing.assert_close(middle - start, seen[block.attn][1], msg="Check the first residual / 检查第一条残差")
    torch.testing.assert_close(result - middle, seen[block.ff][1], msg="Check the second residual / 检查第二条残差")
    torch.testing.assert_close(seen[block.attn][1], block.attn(norm1, keys), msg="Pass valid_keys / 传入填充掩码")

for keys in (None, valid_keys):
    check_block(model.blocks[0], keys)

def check_gradients(net, objective):
    gradients = torch.autograd.grad(objective, tuple(net.parameters()), allow_unused=True)
    for (name, _), grad in zip(net.named_parameters(), gradients):
        assert grad is not None and torch.isfinite(grad).all() and grad.abs().max() > 0, (
            f"{name}: missing, zero or invalid gradient. Check detach(). / 检查梯度是否中断、全零或非有限")
        # Q, K and V share a single weight matrix. A live V path can hide a detached Q or K.
        if name.endswith("attn.qkv.weight"):
            for part, rows in zip("QKV", grad.chunk(3)):
                assert rows.abs().max() > 0, f"{name}: {part} has zero gradient / 检查 {part} 的梯度是否被切断"
    return gradients

check_gradients(model, model(x).square().mean())
untrained = model  # Step 4 trains a copy. / 保留未训练的模型供第 4 步重试。

def check_decoder(decode_fn):
    # A second model always predicts the successor of each input character.
    class Successor(nn.Module):
        def forward(self, ids):
            assert not torch.is_grad_enabled()
            return F.one_hot((ids + 1) % V, V).float()
    assert decode_fn(Successor(), "be", 3) == "befgh", (
        "Use the supplied model on each longer prefix / 用传入的模型逐次预测并延长前缀")

with torch.no_grad():
    logits = model(x)
    assert logits.shape == (B, T, V)
    changed = x.clone()
    changed[:, T//2:] = (changed[:, T//2:] + 1) % V
    delta = (logits - model(changed)).abs()
    assert delta[:, :T//2].max() == 0 and delta[:, T//2:].max() > 0
    print("logits", logits.shape, "prefix change", delta[:, :T//2].max().item())

# Control: change a future value only. / 对照实验，只改变最后一个值。
future_v = v.clone()
future_v[:, :, -1] += 1
torch.testing.assert_close(attention(q, k, future_v)[0][:, :, :-1], out[:, :, :-1])
full_change = (F.scaled_dot_product_attention(q, k, future_v)
               - F.scaled_dot_product_attention(q, k, v))[:, :, :-1].abs().max()
assert full_change > 0
print("without a mask, earlier outputs changed by up to", full_change.item())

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

IGNORE = -100  # Target sentinel only. Never index the token table with it.

def loss(net, inputs, targets):
    valid = targets != IGNORE
    keep = valid.any(dim=1)
    if not keep.any():
        raise ValueError("No valid targets")
    # Each example is a right-padded pair of equally long, shifted windows.
    scores = net(inputs[keep], valid[keep])
    labels = targets[keep]
    # Task: Mean CE on labels, skipping IGNORE. / 对 labels 求交叉熵均值，忽略 IGNORE。
    return F.cross_entropy(scores.reshape(-1, V), labels.reshape(-1), ignore_index=IGNORE)
    # END

def optimizer(net):
    return torch.optim.AdamW(net.parameters(), lr=PEAK, weight_decay=0.01, foreach=False)

def apply_step(net, opt, step):
    torch.nn.utils.clip_grad_norm_(net.parameters(), 1.0)
    for group in opt.param_groups:
        group["lr"] = rate(step)
    opt.step()

# Automatic checks · 自动检查
for step, target in [(1, 0.002), (WARM, PEAK), (30, 0.75 * PEAK), (N, 0.)]:
    assert math.isclose(rate(step), target, rel_tol=1e-6, abs_tol=1e-9), (
        f"Check the learning rate at step {step} / 核对第 {step} 次更新的学习率")
manual = -logits.log_softmax(-1).gather(-1, y[..., None]).mean()
torch.testing.assert_close(loss(untrained, x, y), manual)
# First AdamW update for a scalar, with bias correction and decoupled decay.
p = nn.Parameter(torch.tensor(2.0, dtype=torch.float64))
probe = torch.optim.AdamW([p], lr=rate(1), weight_decay=0.01, foreach=False)
p.grad = torch.tensor(0.5, dtype=p.dtype)
probe.step()
expected = 2 * (1 - rate(1) * 0.01) - rate(1) * 0.5 / (0.5 + 1e-8)
assert math.isclose(p.item(), expected, abs_tol=1e-12)

# Lesson · 训练与换序对照
torch.manual_seed(231)
model = copy.deepcopy(untrained)
opt = optimizer(model)
initial = loss(model, x, y).item()
for step in range(1, N + 1):
    opt.zero_grad(set_to_none=True)
    loss(model, x, y).backward()
    apply_step(model, opt, step)
    if step == WARM:
        # Keep the early state for a nontrivial next-step comparison.
        early = copy.deepcopy((model.state_dict(), opt.state_dict()))
        early_rng = torch.get_rng_state()
model.eval()
with torch.no_grad():
    final = loss(model, x, y).item()
    shifted = loss(model, *batch("hgfe")).item()
print("train before / after", initial, final, "reversed markers", shifted)
assert final < 0.05 and final < initial / 10

# %% Accumulate and resume · 梯度累积与恢复
def backward_chunks(net, inputs, targets, micro):
    net.zero_grad(set_to_none=True)
    total = (targets != IGNORE).sum().item()
    if not total:
        raise ValueError("No valid targets")
    for start in range(0, len(inputs), micro):
        a, b = inputs[start:start+micro], targets[start:start+micro]
        # Task: Skip empty groups and weight the mean by valid count / total. / 跳过空组，按有效词元占比缩放局部均值并累积。
        count = (b != IGNORE).sum().item()
        if count:
            (loss(net, a, b) * (count / total)).backward()
        # END

# Automatic checks · 自动检查
def warm_branch():
    # Rebuild both objects on every retry. Adam can reuse tensors from a CPU checkpoint.
    net = TinyLM()
    net.load_state_dict(early[0])
    adam = optimizer(net)
    adam.load_state_dict(copy.deepcopy(early[1]))
    torch.set_rng_state(early_rng)
    return net, adam

branch, branch_opt = warm_branch()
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

# Right padding. Compare with a full batch and with physically truncated examples.
for tail in ((1, 1), (0, 0), (1, 0), (0, 1), (1, 5)):
    lengths = torch.tensor([8, 8, 8, 8, 8, 8, *tail])
    valid = torch.arange(T) < lengths[:, None]
    targets = y.masked_fill(~valid, IGNORE)
    inputs = x.masked_fill(~valid, 0)  # Any in-vocabulary filler works here.
    counts = [int(chunk.sum()) for chunk in valid.split(3)]
    assert counts == [24, 24, sum(tail)]
    with torch.no_grad():
        cropped = sum(F.cross_entropy(branch(x[i:i+1, :n])[0], y[i, :n], reduction="sum")
                      for i, n in enumerate(lengths.tolist()) if n)
        expected_mean = cropped / valid.sum()
        for filler in (0, V - 1):
            torch.testing.assert_close(loss(branch, x.masked_fill(~valid, filler), targets), expected_mean)
    branch.zero_grad(set_to_none=True)
    loss(branch, inputs, targets).backward()
    full = [p.grad.clone() for p in branch.parameters()]
    backward_chunks(branch, inputs, targets, 3)
    for p, ref in zip(branch.parameters(), full):
        torch.testing.assert_close(p.grad, ref, rtol=1e-4, atol=2e-6,
                                   msg=f"Count every valid token in the group with lengths {tail}")
    print("tail", tail, "valid counts", counts, "weights", [n / sum(counts) for n in counts])
    if tail == (1, 1):
        # Negative controls: neither equal groups nor sample shares match the token objective.
        for shares in ([1/3]*3, [3/8, 3/8, 2/8]):
            branch.zero_grad(set_to_none=True)
            for a, b, share in zip(inputs.split(3), targets.split(3), shares):
                (loss(branch, a, b) * share).backward()
            gap = max((p.grad - ref).abs().max().item() for p, ref in zip(branch.parameters(), full))
            assert gap > 1e-4
            print("wrong weights", shares, "max gradient error", gap)
try:
    backward_chunks(branch, x, torch.full_like(y, IGNORE), 3)
except ValueError as error:
    print("Expected:", error)
else:
    raise AssertionError("An empty batch has no token mean")

# Lesson · 从第 5 步恢复
# One fixed batch, no stochastic layers, saved at the end of update 5.
# Restart from update 5 each time. / 每次重试都从第 5 次更新后的状态开始。
branch, branch_opt = warm_branch()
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
next_step = None
# Task: Restore a deep copy of AdamW state, RNG and the next schedule index. / 用深拷贝恢复 AdamW 状态，恢复随机状态和下一步编号。
resumed_opt.load_state_dict(copy.deepcopy(saved["adam"]))
torch.set_rng_state(saved["rng"])
next_step = saved["step"] + 1
# END
# Automatic checks · 自动检查
assert saved["step"] == WARM and next_step == WARM + 1, "Check the next step / 从保存点的下一步继续"
for p in resumed.parameters():
    assert resumed_opt.state[p].get("step") == WARM, "Restore AdamW at step 5 / 请恢复第 5 步的 AdamW 状态"
torch.testing.assert_close(torch.get_rng_state(), saved["rng"])
backward_chunks(resumed, x, y, 2)
apply_step(resumed, resumed_opt, next_step)
for a, b in zip(resumed.parameters(), branch.parameters()):
    assert resumed_opt.state[a]["step"].item() == next_step
    torch.testing.assert_close(a, b, rtol=1e-5, atol=1e-7)
    for key in ("step", "exp_avg", "exp_avg_sq"):
        torch.testing.assert_close(resumed_opt.state[a][key], branch_opt.state[b][key])
assert all(state["step"].item() == WARM for state in early[1]["state"].values())
torch.testing.assert_close(saved["adam"]["state"], early[1]["state"], rtol=0, atol=0,
                           msg="Resume changed the Adam snapshot. Load a deep copy of the optimizer state.")
print("resume verified at step", next_step)

# %% Generate and count · 生成与资源核算
@torch.no_grad()
def generate(net, prompt, count):
    if not prompt or count < 0 or len(prompt) + count > T + 1 or len(prompt) > T:
        raise ValueError("Check prefix and context length / 请检查前缀和上下文长度")
    net.eval()
    ids = torch.tensor([encode(prompt)])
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
# Automatic checks · 自动检查
check_decoder(generate)
assert params == sum(p.numel() for p in model.parameters())
# Count linear weights independently and add the two dense attention products.
linear = sum(m.weight.numel() for m in model.modules() if isinstance(m, nn.Linear))
assert flops == 2 * B * T * linear + 4 * L * B * H * T**2 * (D // H)
# Count actual FP32 parameters, gradients, first and second moments only.
state_bytes = sum(t.numel() * t.element_size() for p in model.parameters()
                  for t in (p, p.grad, opt.state[p]["exp_avg"], opt.state[p]["exp_avg_sq"]))
assert state_bytes == 16 * params
print("parameters, training state bytes, dense forward FLOPs", params, state_bytes, flops)

# Lesson · 选做采样对照
# Optional sampling control: the web lab uses the same logits and draws.
def distribution(scores, mode, temperature=1., k=3, top_p=0.8):
    if temperature <= 0 or not 1 <= k <= len(scores) or not 0 < top_p <= 1:
        raise ValueError("Invalid sampling settings")
    probs = (scores.double() / temperature).softmax(0)
    order = scores.argsort(descending=True, stable=True)
    if mode == "greedy":
        keep = 1
    elif mode == "temperature":
        keep = len(scores)
    elif mode == "top-k":
        keep = k
    elif mode == "top-p":
        # Retain the first token that reaches or crosses the mass threshold.
        cumulative = probs[order].cumsum(0)
        keep = len(scores) if top_p == 1 else 1 + int((cumulative[:-1] < top_p).sum())
    else:
        raise ValueError(mode)
    probs[order[keep:]] = 0
    return probs / probs.sum()

def draws(seed=231):
    # Park–Miller gives the same eight uniform draws in Python and JavaScript.
    for _ in range(T):
        seed = seed * 16807 % 2147483647
        yield seed / 2147483647

def pick(probs, u):
    # Inverse CDF in vocabulary order after filtering.
    if not 0 <= u < 1:
        raise ValueError("Expected a draw in [0, 1)")
    ids = torch.where(probs > 0)[0]
    if not len(ids):
        raise ValueError("No candidates")
    cdf = probs[ids].cumsum(0)
    # Leave any rounding gap to the last retained token, even with trailing zeros.
    return int(ids[(cdf[:-1] <= u).sum()])

edge = torch.tensor([0., .25, 0., .75 - 2**-52, 0.], dtype=torch.float64)
assert [pick(edge, u) for u in (0., .25, 1 - 2**-53)] == [1, 3, 3]

fixed = torch.tensor([2., 1., 1.5, 0., 0.5, -1., -0.5, -1.5])
for mode in ("greedy", "temperature", "top-k", "top-p"):
    probs = distribution(fixed, mode)
    assert math.isclose(probs.sum().item(), 1.)
    samples = decode([pick(probs, u) for u in draws()])
    # A separate run recomputes scores from the growing prefix.
    prefix = [encode("a")[0]]
    with torch.no_grad():
        for u in draws():
            scores = model(torch.tensor([prefix]))[0, -1]
            prefix.append(pick(distribution(scores, mode), u))
    print(mode, "fixed draws", samples, "model", decode(prefix))
    if mode == "greedy":
        assert decode(prefix) == sample
assert distribution(fixed, "top-k").nonzero().flatten().tolist() == [0, 1, 2]
assert distribution(fixed, "top-p").nonzero().flatten().tolist() == [0, 1, 2, 4]
assert distribution(torch.zeros(V), "top-p", top_p=0.25).count_nonzero() == 2
torch.testing.assert_close(distribution(fixed, "top-p", top_p=1), fixed.double().softmax(0))
