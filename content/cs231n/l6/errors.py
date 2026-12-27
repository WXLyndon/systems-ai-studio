# %% CIFAR-10 validation errors · 验证集错例分析
import numpy as np

def error_analysis(y_true, probabilities):
    """One row per validation image, one column per class, including absent classes."""
    y = np.asarray(y_true)
    p = np.asarray(probabilities, dtype=float)
    if p.ndim != 2 or y.shape != (len(p),) or not p.size:
        raise ValueError("Expected labels (N,) and probabilities (N, C)")
    classes = p.shape[1]
    if not np.issubdtype(y.dtype, np.integer) or np.any((y < 0) | (y >= classes)):
        raise ValueError("Expected integer class indices in [0, C)")
    if not np.isfinite(p).all() or np.any((p < 0) | (p > 1)) or not np.allclose(p.sum(axis=1), 1):
        raise ValueError("Use softmax probabilities, one distribution per image")

    pred = p.argmax(axis=1)
    counts = np.zeros((classes, classes), dtype=int)
    np.add.at(counts, (y, pred), 1)  # true rows, predicted columns, repeated pairs add up
    tp = counts.diagonal()
    actual, predicted = counts.sum(axis=1), counts.sum(axis=0)

    def ratio(a, b):
        return np.divide(a, b, out=np.zeros(classes), where=b != 0)

    metrics = np.column_stack((ratio(tp, predicted), ratio(tp, actual),
                               ratio(2 * tp, actual + predicted)))
    wrong = np.flatnonzero(pred != y)
    confidence = p[wrong, pred[wrong]]
    return counts, metrics, wrong[np.argsort(-confidence, kind="stable")]

def most_common_confusions(counts):
    """Return all tied (true, predicted) pairs from the full validation counts."""
    errors = counts.copy()
    np.fill_diagonal(errors, 0)
    return np.argwhere((errors > 0) & (errors == errors.max()))

# Toy example only. For CIFAR-10 concatenate all validation batches in the same
# order, keeping image IDs. Use model.eval(), torch.no_grad() and convert logits
# with logits.float().softmax(dim=1).cpu().numpy() to get all 10 columns.
# 三类模拟数据。实作时按同一顺序收集全部验证标签、十列概率和图像编号。
y_true = np.repeat([0, 1, 2], [10, 8, 4])  # cat, dog, bird
guess = np.repeat([0, 1, 0, 1, 2, 1, 2], [8, 2, 1, 5, 2, 1, 3])
probs = np.full((len(guess), 3), .05)
probs[np.arange(len(guess)), guess] = .90
probs[8] = [.01, .98, .01]
probs[18] = [.29, .39, .32]
counts, metrics, wrong = error_analysis(y_true, probs)
print("True rows × predicted columns\n", counts)
print("Most frequent errors (true, predicted)", most_common_confusions(counts))
print("Precision, recall, F1\n", metrics.round(4))
print("Accuracy", counts.trace() / counts.sum(), "Macro-F1", metrics[:, 2].mean())
print("Errors by confidence (row, true, predicted, probability)")
# Use confidence extremes to investigate causes. Estimate frequencies from counts.
# 用全量混淆矩阵统计频次，抽查置信度两端的错例来分析原因。
review = wrong if len(wrong) <= 10 else np.concatenate((wrong[:5], wrong[-5:]))
for i in review:
    print(i, y_true[i], probs[i].argmax(), probs[i].max())
np.testing.assert_array_equal(counts, [[8, 2, 0], [1, 5, 2], [0, 1, 3]])
np.testing.assert_allclose(metrics[0], [8/9, 8/10, 16/19])
# In a new cell, run error_analysis(val_labels, val_probs) on the full validation set.
