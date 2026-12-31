# %% Fit · 训练与换序对照
# Continue from cells 1–3 of tiny.py. / 平台导出时会在前面接上 tiny.py 的前三格。
torch.manual_seed(231)
basic = TinyLM()
opt = torch.optim.AdamW(basic.parameters(), lr=0.005)

def token_loss(net, inputs, labels):
    scores = net(inputs)
    # Task: Compute mean cross-entropy for all positions. / 对全部位置的预测和目标计算平均交叉熵。
    return F.cross_entropy(scores.reshape(-1, V), labels.reshape(-1))
    # END

def train_batch(net, optimizer, inputs, labels):
    net.train()
    # Task: Clear gradients, set value = token_loss(...), backpropagate and update. / 清梯度，用 token_loss 得到 value，反传并更新一次。
    optimizer.zero_grad(set_to_none=True)
    value = token_loss(net, inputs, labels)
    value.backward()
    optimizer.step()
    # END
    return value.item()

with torch.no_grad():
    before = token_loss(basic, x, y)
    expected = -basic(x).log_softmax(-1).gather(-1, y[..., None]).mean()
    torch.testing.assert_close(before, expected)
    assert before > 1

# Check one update against a clean step, even if old gradients are present.
# 先留下旧梯度再对照一次干净的更新，检查是否忘了清零。
probe = copy.deepcopy(basic)
probe_opt = torch.optim.AdamW(probe.parameters(), lr=0.005)
token_loss(probe, x, y).backward()
probe_opt.step()
for param in basic.parameters():
    param.grad = torch.ones_like(param)
first = train_batch(basic, opt, x, y)
for actual, expected_param in zip(basic.parameters(), probe.parameters()):
    torch.testing.assert_close(actual, expected_param)
print("step, loss before update", 1, first)
for step in range(2, 81):
    current = train_batch(basic, opt, x, y)
    if step in (10, 40, 80):
        print("step, loss before update", step, current)

basic.eval()
with torch.no_grad():
    after = token_loss(basic, x, y)
    reversed_loss = token_loss(basic, *batch("hgfe"))
    print("before, after, reversed", before.item(), after.item(), reversed_loss.item())
    assert after < 0.05 and after < before / 10
    assert reversed_loss > after + 1

# %% Decode · 从前缀生成
@torch.no_grad()
def greedy(net, prompt, count):
    if not prompt or count < 0 or len(prompt) + count > T + 1 or len(prompt) > T:
        raise ValueError("Check prefix and context length / 请检查前缀和上下文长度")
    net.eval()
    ids = torch.tensor([encode(prompt)])
    for _ in range(count):
        # Task: Choose the best next token from the last row and append it. / 用末行分数选出下一个词元，追加到输入。
        token = net(ids)[:, -1, :].argmax(-1, keepdim=True)
        ids = torch.cat((ids, token), dim=1)
        # END
    return decode(ids[0])

print("greedy", greedy(basic, "a", 8))
for i, cue in enumerate(vocab):
    target = cue + decode(y[i])
    for length in (1, 2, 5, 8):
        assert greedy(basic, target[:length], T + 1 - length) == target
assert greedy(basic, "be", 0) == "be"

# Test the trained model, too. / 训练后再次检查因果性。
with torch.no_grad():
    changed = x.clone()
    changed[:, 4:] = (changed[:, 4:] + 1) % V
    delta = (basic(x) - basic(changed)).abs()
    assert delta[:, :4].max() == 0 and delta[:, 4:].max() > 0
    print("prefix change, suffix change", delta[:, :4].max().item(), delta[:, 4:].max().item())
