# %% Fit · 训练与换序对照
def fresh_run():
    torch.manual_seed(231)
    net = TinyLM()
    return net, torch.optim.AdamW(net.parameters(), lr=0.005)

def token_loss(net, inputs, labels):
    scores = net(inputs)
    # Task: Compute mean cross-entropy for all positions. / 对全部位置的预测和目标计算平均交叉熵。
    return F.cross_entropy(scores.reshape(-1, V), labels.reshape(-1))
    # END

def train_batch(net, optimizer, inputs, labels):
    net.train()
    # Task: Clear gradients, set value to the loss BEFORE the update, backpropagate and step. / 清梯度，用 token_loss 得到更新前的 value，反传并更新一次。
    optimizer.zero_grad(set_to_none=True)
    value = token_loss(net, inputs, labels)
    value.backward()
    optimizer.step()
    # END
    return value.item()

# Automatic checks · 自动检查
def checked_loss(reported, expected):
    if isinstance(reported, torch.Tensor) and reported.ndim == 0:
        reported = reported.item()
    assert isinstance(reported, (int, float)) and not isinstance(reported, bool) and math.isfinite(reported), (
        "Return a finite scalar loss / 返回一个有限的损失标量，例如用 .item() 取值")
    torch.testing.assert_close(reported, expected.item(), msg="Report loss before updating / 返回更新前的损失")

def check_training():
    # Change the model, batch, labels and optimizer independently of the main run.
    with torch.random.fork_rng(devices=[]):
        probe = TinyLM()
    other = torch.optim.SGD(probe.parameters(), lr=0.1)
    inputs = x[2:5, :5]
    labels = ((y + 1) % V)[2:5, :5]  # Keep the slice strided, just like shifted targets.
    expected = -probe(inputs).log_softmax(-1).gather(-1, labels[..., None]).mean()
    try:
        actual = token_loss(probe, inputs, labels)
    except RuntimeError as error:
        if "view size" not in str(error):
            raise
        raise AssertionError("Use reshape for strided slices / 切片可能不连续，用 reshape 展平") from error
    torch.testing.assert_close(actual, expected, msg="Use the supplied inputs and labels / 使用传入的输入与目标")
    gradients = check_gradients(probe, expected)
    initial = [p.detach().clone() for p in probe.parameters()]
    for p in probe.parameters():
        p.grad = torch.ones_like(p)
    calls = []
    def verify(owner, args, kwargs):
        calls.append(1)
        for p, grad in zip(probe.parameters(), gradients):
            assert p.grad is not None, "Missing gradient: backpropagate before step / 更新前先反传，检查梯度是否中断"
            torch.testing.assert_close(p.grad, grad, msg="Clear gradients and backpropagate / 清旧梯度，再反传")
    with other.register_step_pre_hook(verify):
        reported = train_batch(probe, other, inputs, labels)
    assert len(calls) == 1, "Step the supplied optimizer once / 用传入的优化器更新一次"
    checked_loss(reported, expected)
    for p, old, grad in zip(probe.parameters(), initial, gradients):
        torch.testing.assert_close(p, old - other.param_groups[0]["lr"] * grad)

# Detect accidental use of global names instead of arguments.
basic, opt = fresh_run()
check_training()

# Lesson · 训练 80 步
basic, opt = fresh_run()
with torch.no_grad():
    before = token_loss(basic, x, y)
first = train_batch(basic, opt, x, y)
checked_loss(first, before)
print("step, loss before update", 1, first)
for step in range(2, 81):
    current = train_batch(basic, opt, x, y)
    if step in (10, 40, 80):
        print("step, loss before update", step, current)

basic.eval()
with torch.no_grad():
    after = token_loss(basic, x, y)
    reverse_x, reverse_y = batch("hgfe")
    reversed_loss = token_loss(basic, reverse_x, reverse_y)
    print("before, after, reversed", before.item(), after.item(), reversed_loss.item())

# Automatic checks · 自动检查
with torch.no_grad():
    for inputs, labels, measured in [(x, y, after), (reverse_x, reverse_y, reversed_loss)]:
        expected = -basic(inputs).log_softmax(-1).gather(-1, labels[..., None]).mean()
        torch.testing.assert_close(measured, expected, msg="Check label order / 核对目标的顺序")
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

# Lesson · 同一个 f，为什么下一字不同？ / Same f, different next token
# Predict first. Keep f at position 3 but remove its history. / 先猜，再保留 f 的位置、拿走前文。
with torch.no_grad():
    prefixes = torch.tensor([encode("aeaf"), encode("bebf")])
    full = basic(prefixes)[:, -1]
    last = basic.token(prefixes[:, -1:]) + basic.pos(torch.tensor([3]))
    for layer in basic.blocks:
        last = layer(last)
    isolated = basic.head(basic.norm(last))[:, 0]
    print("aeaf / bebf →", decode(full.max(-1).indices), " | f alone / 只看 f →", decode(isolated.max(-1).indices))

# Automatic checks · 自动检查
assert decode(full.max(-1).indices) == "ab"
torch.testing.assert_close(isolated[0], isolated[1])
check_decoder(greedy)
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
