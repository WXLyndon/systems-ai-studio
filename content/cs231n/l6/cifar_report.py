chart(0)
chart(1)
show_details = False  # Optional P/R/F1 · 选学
for name, (_, _, val_probs) in runs.items():
    counts, metrics, wrong = error_analysis(val_labels, val_probs)
    print(name, "true rows × predicted columns", counts, sep="\n")
    print("Class IDs", dict(enumerate(names)))
    print("Most common (true, predicted)", most_common_confusions(counts))
    if show_details:
        print("P / R / F1", metrics.round(3), "Macro-F1", metrics[:, 2].mean())
    # Keep confidence order. Never count the same mistake twice.
    cut = min(5, (len(wrong)+1)//2)
    groups = [("Higher confidence · 较高", wrong[:cut]), ("Lower confidence · 较低", wrong[max(cut, len(wrong)-5):])]
    for title, indices in groups:
        if not len(indices):
            continue
        print(title, "· Original ID / truth / top two predictions")
        gallery(val_ids[indices], val_probs[indices])
        for i in indices:
            top = np.argsort(-val_probs[i], kind="stable")[:2]
            print(val_ids[i], names[val_labels[i]], [(names[k], round(float(val_probs[i,k]), 3)) for k in top])

# %% Keep the winner · 保存与重载
winner = min(runs, key=lambda name: checkpoints[name]["validation_ce"])
snapshot = checkpoints[winner]
print("Selected by validation CE", winner, snapshot["epoch"])
filename = None  # Optional new file, e.g. "cnn.pt" / 填一个未使用的文件名可落盘
if filename:
    filename = Path(filename).expanduser()
    with open(filename, "xb") as stream:
        torch.save(snapshot, stream)
    snapshot = torch.load(filename, map_location="cpu", weights_only=True)
selected = restore(snapshot)
with torch.no_grad():
    example = prepare(images[val_ids[:1]], snapshot)
    prediction = selected(example).softmax(1)[0]
np.testing.assert_allclose(prediction.numpy(), runs[winner][2][0], atol=1e-6)
print("Predicted", names[int(prediction.argmax())], "truth", names[val_labels[0]])

# %% Final test · 方案固定后再评估一次
test_path = None  # Separate test NPZ or the original binary folder / 独立测试 NPZ 或原二进制目录
if test_path is not None:
    test_path = Path(test_path).expanduser()
    if path is None:
        raise ValueError("Train on real images first / 请先用真实数据训练")
    try:
        test_images, test_labels = load_images(test_path, test=True)
    except FileNotFoundError as error:
        raise FileNotFoundError(f"Check test_path / 请核对测试文件路径 {error.filename}") from error

    # Compare against the entire loaded source, even if it has since moved.
    # 文件名和标签可能改变，按原始像素排除训练源中的重复图像。
    overlap = {row.tobytes() for row in test_images}.intersection(row.tobytes() for row in images)
    if overlap:
        keep = np.array([row.tobytes() not in overlap for row in test_images])
        if not keep.any():
            raise ValueError("All test images occur in training data. Use a separate test set. / "
                             "所有测试图都出现在训练源中，请换用独立测试集。")
        print("Excluded exact duplicates / 排除与训练源重复的图像", (~keep).sum(), "/", len(keep))
        test_images, test_labels = test_images[keep], test_labels[keep]
        print("Filtered test size / 去重后评估张数", len(test_labels))
    del overlap
    # Process a bounded number at once so the full split fits on a CPU machine.
    totals = np.zeros(2)
    for i in range(0, len(test_labels), 64):
        x = prepare(test_images[i:i+64], snapshot)
        y = torch.from_numpy(test_labels[i:i+64])
        totals += np.array(measure_checked(selected, x, y)[:2]) * len(y)
    print("Final test CE / accuracy", totals / len(test_labels))
