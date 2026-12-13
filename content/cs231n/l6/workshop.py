# %% DataLoader and labels
import io
import torch
from torch import nn
from torch.utils.data import DataLoader, TensorDataset

torch.manual_seed(231)
torch.set_num_threads(1)

def stripes(n, seed):
    rng = torch.Generator().manual_seed(seed)
    labels = torch.arange(n) % 2
    images = 0.08 * torch.randn(n, 1, 8, 8, generator=rng)
    for i, label in enumerate(labels.tolist()):
        offset = int(torch.randint(2, 5, (), generator=rng))
        if label == 0:
            images[i, 0, :, offset:offset+2] += 1
        else:
            images[i, 0, offset:offset+2, :] += 1
    return TensorDataset(images, labels)

train = DataLoader(stripes(64, 1), batch_size=8, shuffle=True)
valid = DataLoader(stripes(18, 2), batch_size=8)
images, labels = next(iter(train))
print(images.shape, labels.shape, labels.dtype)
assert images.shape == (8, 1, 8, 8)
assert labels.dtype == torch.long and labels.shape == (8,)
assert [len(y) for _, y in valid] == [8, 8, 2]

# %% Model and loss
def classifier():
    return nn.Sequential(
        nn.Conv2d(1, 8, 3, padding=1, bias=False),
        nn.BatchNorm2d(8), nn.ReLU(), nn.AdaptiveAvgPool2d(1),
        nn.Flatten(1), nn.Linear(8, 2),
    )

model = classifier()
criterion = nn.CrossEntropyLoss()
logits = model(images)
assert logits.shape == (8, 2)
print("Logits", logits.shape, "CE", criterion(logits, labels).item())
assert sum(p.numel() for p in model.parameters()) == 106

# %% Overfit one fixed batch
optimizer = torch.optim.Adam(model.parameters(), lr=0.03)

def update(x, y):
    optimizer.zero_grad(set_to_none=True)
    loss = criterion(model(x), y)
    loss.backward()
    assert torch.isfinite(loss) and model[0].weight.grad is not None
    optimizer.step()
    return loss.item()

model.train()
curve = [update(images, labels) for _ in range(40)]
print("Fixed batch", curve[0], "->", curve[-1])
assert curve[-1] < curve[0]
# Start fresh for the full training run.
model = classifier()
optimizer = torch.optim.Adam(model.parameters(), lr=0.03)

# %% Train and validate
@torch.no_grad()
def evaluate(net, batches):
    net.eval()
    correct, total, loss_sum = 0, 0, 0.
    for x, y in batches:
        scores = net(x)
        loss_sum += criterion(scores, y).item() * len(y)
        correct += (scores.argmax(1) == y).sum().item()
        total += len(y)
    return loss_sum / total, correct / total

for epoch in range(1, 7):
    model.train()
    for xb, yb in train:
        update(xb, yb)
    tracked = model[1].num_batches_tracked.clone()
    val_loss, accuracy = evaluate(model, valid)
    assert torch.equal(tracked, model[1].num_batches_tracked)
    print(epoch, round(val_loss, 4), round(accuracy, 3))
assert accuracy >= 0.9

# %% Restore and compare
# Only load the checkpoint this notebook created.
buffer = io.BytesIO()
torch.save({"model": model.state_dict(), "optimizer": optimizer.state_dict(),
            "epoch": epoch}, buffer)
buffer.seek(0)
state = torch.load(buffer, map_location="cpu", weights_only=True)
restored = classifier()
restored.load_state_dict(state["model"])
restored_opt = torch.optim.Adam(restored.parameters(), lr=0.03)
restored_opt.load_state_dict(state["optimizer"])
model.eval()
restored.eval()
with torch.no_grad():
    torch.testing.assert_close(restored(images), model(images))
# The same next step should also agree when Adam moments are restored.
for net, opt in [(model, optimizer), (restored, restored_opt)]:
    net.train()
    opt.zero_grad(set_to_none=True)
    criterion(net(images), labels).backward()
    opt.step()
for a, b in zip(model.parameters(), restored.parameters()):
    torch.testing.assert_close(a, b)
print("Restored epoch", state["epoch"], "and verified the same next step")
