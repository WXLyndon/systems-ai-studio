"""CPU checks for the course environment (NumPy + PyTorch). Run separately from npm test."""
from contextlib import redirect_stdout
from copy import deepcopy
import io
from pathlib import Path
import unittest
from unittest.mock import patch
from xml.etree import ElementTree
from tempfile import TemporaryDirectory

import numpy as np
import torch


def cells(path):
    source = (Path(__file__).resolve().parents[1] / "content/cs231n" / path).read_text(encoding="utf-8")
    return [part.split("\n", 1)[1] for part in source.split("# %% ")[1:]]


def run(code, scope=None):
    scope = {} if scope is None else scope
    with redirect_stdout(io.StringIO()):
        for cell in code:
            exec(cell, scope)
    return scope


class NotebookChecks(unittest.TestCase):
    def test_error_report_uses_true_rows_and_ranks_only_mistakes(self):
        report = run(cells("l6/errors.py"))
        np.testing.assert_array_equal(report["wrong"], [8, 9, 10, 16, 17, 18])
        np.testing.assert_allclose(report["metrics"], [[8/9, .8, 16/19], [5/8]*3, [.6, .75, 2/3]])
        analyze = report["error_analysis"]
        # Simulate a validation subset with both missing true and missing predicted classes.
        y = [0, 0, 0, 1, 1, 2, 9]
        p = np.eye(10)[[0, 1, 1, 1, 2, 3, 0]]
        p[1] = .6 * p[1] + .4 * p[0]
        matrix, metrics, mistakes = analyze(y, p)
        self.assertEqual(matrix.shape, (10, 10))
        self.assertEqual((matrix.sum(), matrix[0, 1], matrix[1, 0], matrix[9, 0]), (7, 2, 0, 1))
        np.testing.assert_allclose(metrics[:2], [[.5, 1/3, .4], [1/3, .5, .4]])
        np.testing.assert_array_equal(metrics[2:], 0)
        self.assertAlmostEqual(metrics[:, 2].mean(), .08)
        np.testing.assert_array_equal(mistakes, [2, 4, 5, 6, 1])
        self.assertEqual(analyze([0], p[:1])[2].size, 0)

    def test_error_report_rejects_misaligned_labels_and_invalid_probabilities(self):
        analyze = run(cells("l6/errors.py"))["error_analysis"]
        for labels, scores in [([0, 1], [[.1, .9]]), ([-1], [[.1, .9]]), ([2], [[.1, .9]]),
                               ([.5], [[.1, .9]]), ([0], [[1.2, -.2]]), ([0], [[2, 3]]),
                               ([0], [[np.nan, .9]]), ([], np.empty((0, 10)))]:
            with self.subTest(labels=labels, scores=scores), self.assertRaises(ValueError):
                analyze(labels, scores)

    def test_most_common_confusions_use_all_validation_rows(self):
        report = run(cells("l6/errors.py"))
        # The ten confidence extremes all miss the most frequent error (3 → 5).
        y = np.repeat([3, 2, 0], [30, 10, 50])
        p = np.zeros((len(y), 10))
        p[:30, 5] = .75
        p[30:35, 0] = .95
        p[35:40, 0] = .6
        p[40:, 0] = 1
        p[:, 1] = 1 - p.sum(axis=1)
        counts, _, wrong = report["error_analysis"](y, p)
        sample = np.concatenate((wrong[:5], wrong[-5:]))
        np.testing.assert_array_equal(y[sample], 2)
        most_common = report["most_common_confusions"]
        np.testing.assert_array_equal(most_common(counts), [[3, 5]])
        self.assertEqual(counts[0, 0], 50)
        np.testing.assert_array_equal(most_common(report["counts"]), [[0, 1], [1, 2]])
        self.assertEqual(len(most_common(np.eye(3, dtype=int))), 0)

    def test_first_run_reloads_best_weights_and_handles_short_batches(self):
        scope = run(cells("l6/first_run.py"))
        self.assertLess(scope["curve"][-1], scope["curve"][0])
        self.assertGreaterEqual(scope["accuracy"], .9)
        saved = scope["saved"]
        self.assertFalse(saved.training)
        x, y = scope["valid"].dataset.tensors
        with torch.no_grad():
            scores = saved(x)
            targets = scores.argmax(1)
            targets[-2:] = 1 - targets[-2:]
            expected = scope["criterion"](scores, targets).item()
        loss, acc = scope["evaluate"](saved, [(x[:16], targets[:16]), (x[16:], targets[16:])])
        self.assertAlmostEqual(loss, expected, places=5)
        self.assertAlmostEqual(acc, 16/18)
        with torch.no_grad():
            scope["model"][-1].weight.zero_()
        self.assertGreater(scope["best"]["5.weight"].abs().sum().item(), 0)
        torch.testing.assert_close(saved.state_dict(), scope["best"])

    def test_first_run_gives_specific_feedback_for_training_errors(self):
        for cell, old, reason in [
                (0, ", shuffle=True", "shuffle"),
                (2, "    opt.zero_grad(set_to_none=True)", "zero_grad"),
                (2, "    loss.backward()", "backward"),
                (2, "    opt.step()", "step"),
                (3, "    net.eval()", "eval"),
                (3, "    model.train()", "train mode"),
                (3, " * len(y)", "Weight batch losses")]:
            with self.subTest(old=old):
                code = cells("l6/first_run.py")
                self.assertEqual(code[cell].count(old), 1)
                code[cell] = code[cell].replace(old, "")
                with self.assertRaisesRegex(AssertionError, reason):
                    run(code[:cell+1])

    def test_stripe_exercise_checks_real_updates_pairing_and_short_batch(self):
        step = "update(model, optimizer, x, y)"
        for index, old, new, reason in [
                (2, "criterion(scores, y)", "criterion(scores.softmax(1), y)", "logits"),
                (2, "criterion(scores, y)", "criterion(scores, 1-y)", "logits"),
                (3, step, "model(x)", "each training image"),
                (3, step, "update(model, optimizer, images, labels)", "each training image"),
                (3, step, "update(model, optimizer, x, labels)", "each training image"),
                (3, step, "update(model, optimizer, *valid.dataset.tensors)", "each training image"),
                (3, "hits += (scores.argmax(1) == y).sum().item()",
                 "hits += (scores.argmax(1) == y).float().mean().item() * len(batches.dataset) / len(batches)",
                 "Count hits")]:
            with self.subTest(change=new):
                code = cells("l6/first_run.py")
                self.assertEqual(code[index].count(old), 1)
                code[index] = code[index].replace(old, new)
                with self.assertRaisesRegex(AssertionError, reason):
                    run(code)

    def test_stripe_pairing_activations_step_count_and_variable_validation_size(self):
        for index, old, new, reason in [
                (0, "train = DataLoader(stripes(64, 1),",
                 "bad = stripes(64, 1)\nbad.tensors[1].zero_()\ntrain = DataLoader(bad,", "original labels"),
                (1, "nn.ReLU(),", "", "ReLU"),
                (1, "nn.Linear(8, 2),", "nn.Linear(8, 2), Probabilities(),", "raw logits"),
                (2, "    opt.step()", "    opt.step()\n    opt.step()", "once per batch"),
                (3, "float(total) / n", "float(total) / 18", "Weight batch losses")]:
            with self.subTest(change=new):
                code = cells("l6/first_run.py")
                self.assertEqual(code[index].count(old), 1)
                code[index] = code[index].replace(old, new)
                code[1] = ("class Probabilities(nn.Module):\n"
                           "    def forward(self, x): return torch.nn.functional.softmax(x, dim=1)\n" + code[1])
                with self.assertRaisesRegex(AssertionError, reason):
                    run(code[:index+1])

    def test_first_run_explains_nonfinite_loss_before_saving(self):
        code = cells("l6/first_run.py")
        code[3] = code[3].replace("return float(total) / n", "return float('nan')")
        with self.assertRaisesRegex(ValueError, "Non-finite validation"):
            run(code)

    def test_stripes_accept_custom_class_gradient_cleanup_and_mode_restoration(self):
        for path, end in [("first_run", "    return float(total) / n"),
                          ("workshop", "    total = float(total)")]:
            with self.subTest(path=path):
                code = cells(f"l6/{path}.py")
                if path == "workshop":
                    code[1] = code[1].replace("def classifier():", "def sequential():").replace(
                        "model = classifier()", "class Custom(nn.Module):\n"
                        "    def __init__(self):\n        super().__init__()\n        self.net = sequential()\n"
                        "    def forward(self, x): return self.net(x)\n"
                        "def classifier(): return Custom()\nmodel = classifier()", 1)
                    code[2] = code[2].replace("        optimizer.step()",
                                              "        optimizer.step()\n        optimizer.zero_grad()")
                self.assertIn(end, code[3])
                code[3] = code[3].replace("    net.eval()", "    prior = net.training\n    net.eval()", 1)
                code[3] = code[3].replace(end, "    net.train(prior)\n" + end, 1)
                run(code)

    def test_stripes_accept_nested_layers_and_tensor_metrics(self):
        code = cells("l6/first_run.py")
        code[1] = code[1].replace("nn.Conv2d(", "nn.Sequential(nn.Conv2d(").replace(
            "nn.BatchNorm2d(8),", "nn.BatchNorm2d(8)),").replace("nn.Linear(8, 2)", "nn.Sequential(nn.Linear(8, 2))")
        code[3] = code[3].replace("criterion(scores, y).item()", "criterion(scores, y)").replace(
            ".sum().item()", ".sum()")
        self.assertGreaterEqual(run(code)["accuracy"], .9)

    def test_stripes_require_spatial_size_and_independent_eval_mode(self):
        for path in ["first_run", "workshop"]:
            code = cells(f"l6/{path}.py")
            self.assertIn("padding=1, bias=False", code[1])
            with self.subTest(path=path), self.assertRaisesRegex(AssertionError, "padding"):
                run([code[0], code[1].replace("padding=1, bias=False", "bias=False")])
            with self.subTest(dilation=path), self.assertRaisesRegex(AssertionError, "padding"):
                run([code[0], code[1].replace("padding=1, bias=False", "padding=2, dilation=2, bias=False")])
            run([code[0], code[1].replace("padding=1, bias=False", "padding='same', bias=False")])
            padded = code[1].replace("nn.Conv2d(1, 8, 3, padding=1,", "nn.ZeroPad2d(1), nn.Conv2d(1, 8, 3,")
            self.assertNotEqual(padded, code[1])
            run([code[0], padded])
        code = cells("l6/workshop.py")
        code[3] = code[3].replace("        update(xb, yb)", "        update(xb, yb)\n    model.eval()")
        with self.assertRaisesRegex(AssertionError, "eval"):
            run(code[:3] + [code[3].replace("    net.eval()", "")])

    def test_workshop_width_experiment_only_changes_layers_and_parameter_count(self):
        data, model = cells("l6/workshop.py")[:2]
        wider = model.replace("nn.Conv2d(1, 8,", "nn.Conv2d(1, 12,")
        wider = wider.replace("nn.BatchNorm2d(8)", "nn.BatchNorm2d(12)")
        wider = wider.replace("nn.Linear(8,", "nn.Linear(12,").replace("== 106", "== 158")
        scope = run([data, wider])
        self.assertEqual(scope["model"][0].out_channels, 12)

    def test_stripe_training_restarts_after_invalid_gradients(self):
        for path in ["first_run", "workshop"]:
            with self.subTest(path=path):
                code = cells(f"l6/{path}.py")
                scope = run(code[:2])
                bad = code[2].replace("loss.backward()", "(loss * float('nan')).backward()")
                with self.assertRaises(AssertionError):
                    run([bad], scope)
                run([code[2]], scope)
                self.assertLess(scope["curve"][-1], scope["curve"][0])
                first = scope["curve"].copy()
                run([code[2]], scope)
                self.assertEqual(scope["curve"], first)
                run([code[3]], scope)
                trained = deepcopy(scope["model"].state_dict())
                run([code[3]], scope)
                torch.testing.assert_close(scope["model"].state_dict(), trained, rtol=0, atol=0)

    def test_zero_lr_is_an_expected_workshop_control(self):
        code = cells("l6/workshop.py")[:3]
        code[2] = code[2].replace("lr=0.03", "lr=0.")
        curve = run(code)["curve"]
        self.assertEqual(curve[0], curve[-1])

    def test_debug_bench_never_swallows_an_unrelated_runtime_error(self):
        check = run(cells("l6/workshop.py"))["expect_error"]

        def unrelated():
            raise RuntimeError("unrelated failure")

        with self.assertRaisesRegex(RuntimeError, "unrelated failure"):
            check(unrelated, "stride", "layout")
        with self.assertRaisesRegex(AssertionError, "unexpectedly passed"):
            check(lambda: None, "stride", "layout")

    def test_cifar_final_test_checks_pixels_even_after_training_file_moves(self):
        with TemporaryDirectory() as folder:
            root = Path(folder)
            source, test = root / "source.npz", root / "test.npz"
            rgb = np.random.default_rng(3).integers(0, 256, (40, 32, 32, 3), dtype=np.uint8)
            labels = np.arange(40) % 10
            np.savez(source, images=rgb, labels=labels)
            code = cells("l6/cifar.py")
            code[0] = code[0].replace("path = None", f"path = {str(source)!r}").replace("(100, 25)", "(2, 1)")
            scope = run(code)
            saved, final = cells("l6/cifar_report.py")
            run([saved], scope)
            def evaluate(path):
                exec(final.replace("test_path = None", f"test_path = {str(path)!r}"), scope)
            with self.assertRaisesRegex(ValueError, "separate"):
                evaluate(source)
            with self.assertRaisesRegex(FileNotFoundError, "test_path"):
                evaluate(test)
            source.rename(test)
            with self.assertRaisesRegex(ValueError, "separate"):
                evaluate(test)
            # Change order and labels, or substitute a training batch in the binary directory.
            ids = [scope["val_ids"][0], scope["train_ids"][0]]
            # Also reject images in the source that the small split did not select.
            unused = np.setdiff1d(np.arange(len(rgb)), np.r_[scope["train_ids"], scope["val_ids"]])
            np.savez(test, images=rgb[unused], labels=labels[unused])
            with self.assertRaisesRegex(ValueError, "separate"):
                evaluate(test)
            rows = rgb[ids]
            np.savez(test, images=rows, labels=[9, 9])
            with self.assertRaisesRegex(ValueError, "separate"):
                evaluate(test)
            binary = np.column_stack(([1, 2], rows.transpose(0, 3, 1, 2).reshape(2, -1))).astype(np.uint8)
            binary.tofile(root / "test_batch.bin")
            with self.assertRaisesRegex(ValueError, "separate"):
                evaluate(root)
            independent = 255 - rows
            np.savez(test, images=np.concatenate([rows, independent]), labels=[9, 9, 3, 4])
            with redirect_stdout(io.StringIO()) as log:
                evaluate(test)
            self.assertIn("2 / 4", log.getvalue())
            np.testing.assert_array_equal(scope["test_images"], independent)
            np.testing.assert_array_equal(scope["test_labels"], [3, 4])
            prepared = scope["prepare"](independent, scope["snapshot"])
            expected = scope["measure"](scope["selected"], prepared, torch.tensor([3, 4]))[:2]
            np.testing.assert_allclose(scope["totals"]/2, expected)

    def test_cifar_rejects_boolean_counts_and_explains_invalid_probabilities(self):
        scope = run(cells("l6/cifar.py")[:2])
        for counts in [(True, 1), (1, True), (np.bool_(True), 1)]:
            with self.subTest(counts=counts), self.assertRaisesRegex(ValueError, "sizes"):
                scope["partition"](scope["labels"], *counts)
        scope["measure"] = lambda *args: (1., .5, np.ones((32, 10)))
        with self.assertRaisesRegex(AssertionError, "torch.Tensor"):
            scope["measure_checked"](scope["probe"], scope["tiny_x"], scope["tiny_y"])

    def test_cifar_single_epoch_shows_both_metrics_and_wraps_legends(self):
        source = Path(__file__).resolve().parents[1] / "content/cs231n/l6/cifar_display.py"
        scope = run([cells("l6/cifar.py")[0], source.read_text()])
        scope["runs"] = {f"A & B <{i}>": (1, [[1., .5, 1., .5]], None) for i in range(6)}
        rendered = []
        scope["show"] = rendered.append
        scope["chart"](1)
        html = rendered[0]
        self.assertIn("A &amp; B &lt;5&gt;", html.split("<svg")[0])
        chart = ElementTree.fromstring(html[html.index("<svg"):])
        self.assertEqual(len(chart.findall("circle")), 6)
        self.assertEqual(len(chart.findall("rect")), 6)
        self.assertEqual([t.text for t in chart.findall("text") if t.get("y") == "212"].count("1"), 1)

    def test_cifar_local_input_split_statistics_and_rejections(self):
        source = cells("l6/cifar.py")[0]
        with TemporaryDirectory() as folder:
            path = Path(folder) / "train.npz"
            labels = np.repeat(np.arange(10), 125)
            images = np.random.default_rng(19).integers(0, 256, (1250, 32, 32, 3), dtype=np.uint8)
            np.savez(path, images=images, labels=labels)
            scope = run([source.replace("path = None", f"path = {str(path)!r}")])
            ids, val = scope["train_ids"], scope["val_ids"]
            self.assertEqual(len(np.union1d(ids, val)), 1250)
            np.testing.assert_array_equal(np.bincount(labels[ids]), [100]*10)
            np.testing.assert_array_equal(np.bincount(labels[val]), [25]*10)
            mean = images[ids].mean((0, 1, 2)) / 255
            std = images[ids].std((0, 1, 2)) / 255
            np.testing.assert_allclose(scope["val_x"].permute(0, 2, 3, 1), (images[val]/255-mean)/std, atol=1e-6)
            np.testing.assert_array_equal(scope["val_y"], labels[val])
            for x, y in [(images[:2].astype(float), labels[:2]), (images[:2], labels[:1]),
                         (images[:2], [-1, 0]), (images[:2], [1, 10]), (images[:2], [.1, 1.]),
                         (images[:2, :, :, 0], labels[:2]), (np.array(0, dtype=np.uint8), [1])]:
                np.savez(path, images=x, labels=y)
                with self.assertRaises(ValueError):
                    scope["load_images"](path)
            with self.assertRaisesRegex(ValueError, "class 9"):
                scope["partition"](labels[:-1], 100, 25)

    def test_cifar_binary_input_and_separate_final_evaluation(self):
        with TemporaryDirectory() as folder:
            root = Path(folder)
            rgb = np.random.default_rng(23).integers(0, 256, (1250, 3, 32, 32), dtype=np.uint8)
            data = np.column_stack((np.arange(len(rgb)) % 10, rgb.reshape(len(rgb), -1))).astype(np.uint8)
            for i, rows in enumerate(np.split(data, 5), 1):
                rows.tofile(root / f"data_batch_{i}.bin")
            code = cells("l6/cifar.py")
            code[0] = code[0].replace("path = None", f"path = {folder!r}")
            scope = run(code)
            np.testing.assert_array_equal(scope["images"], rgb.transpose(0, 2, 3, 1))
            # No test file was needed to select checkpoints.
            test = data[:71].copy()
            test[:, 1:] = 255 - test[:, 1:]
            test.tofile(root / "test_batch.bin")
            for name, snapshot in scope["checkpoints"].items():
                self.assertEqual(snapshot["epoch"], scope["runs"][name][0])
                torch.testing.assert_close(snapshot["mean"], scope["mean"])
            final = cells("l6/cifar_report.py")
            saved = root / "cnn.pt"
            run([final[0].replace("filename = None", f"filename = {str(saved)!r}"),
                 final[1].replace("test_path = None", f"test_path = {folder!r}")], scope)
            values = scope["prepare"](scope["test_images"], scope["snapshot"])
            truth = torch.tensor(test[:, 0], dtype=torch.long)
            expected = scope["measure"](scope["selected"], values, truth)[:2]
            np.testing.assert_allclose(scope["totals"]/len(truth), expected, atol=1e-6)
            # Replacing the test file with a complete training batch must fail.
            data[:250].tofile(root / "test_batch.bin")
            with self.assertRaisesRegex(ValueError, "separate"):
                run([final[1].replace("test_path = None", f"test_path = {folder!r}")], scope)
            with self.assertRaises(FileExistsError):
                run([final[0].replace("filename = None", f"filename = {str(saved)!r}")], scope)

    def test_cifar_controls_replay_and_exclude_validation_from_training(self):
        code = cells("l6/cifar.py")
        scope = run(code[:2])
        train, val = scope["train_x"].clone(), scope["val_x"].clone()
        run(code[2:], scope)
        torch.testing.assert_close(scope["train_x"], train)
        torch.testing.assert_close(scope["val_x"], val)
        for batches in scope["batches"]:
            torch.testing.assert_close(torch.cat(batches).sort().values, torch.arange(len(train)))
        for name, (epoch, history, probs) in scope["runs"].items():
            self.assertEqual(epoch, 1 + np.argmin([row[2] for row in history]))
            expected = probs[np.arange(len(probs)), scope["val_labels"]]
            self.assertAlmostEqual(-np.log(expected).mean().item(), history[epoch-1][2], places=5)
            self.assertAlmostEqual((probs.argmax(1) == scope["val_labels"]).mean(), history[epoch-1][3])
            with redirect_stdout(io.StringIO()):
                replay = scope["fit"](name, flip=name == "B")
            self.assertEqual(replay[:2], (epoch, history))
            np.testing.assert_array_equal(replay[2], probs)
        scope["val_y"] = (scope["val_y"] + 1) % 10
        with redirect_stdout(io.StringIO()):
            changed = scope["fit"]("A")[1]
        np.testing.assert_array_equal(np.array(changed)[:, :2], np.array(scope["runs"]["A"][1])[:, :2])

    def test_cifar_only_flips_training_images_horizontally(self):
        code = cells("l6/cifar.py")
        scope = run(code[:2])
        original = scope["update"]
        steps = []
        optimizers = set()

        def observe(net, opt, x, y):
            group = opt.param_groups[0]
            steps.append((x.clone(), y.clone(), group["lr"], group["weight_decay"]))
            if opt not in optimizers:
                optimizers.add(opt)
                torch.testing.assert_close(net.state_dict(), scope["initial"].state_dict())
            original(net, opt, x, y)

        scope["update"] = observe
        run(code[2:], scope)
        order = [ids for epoch in scope["batches"] for ids in epoch]
        self.assertEqual(len(optimizers), 2)
        self.assertEqual(len(steps), 2 * len(order))
        flips = 0
        for i, ids in enumerate(order):
            a, labels_a, *settings = steps[i]
            b, labels_b, *other = steps[i+len(order)]
            self.assertEqual(settings, other)
            torch.testing.assert_close(a, scope["train_x"][ids])
            torch.testing.assert_close(labels_a, scope["train_y"][ids])
            torch.testing.assert_close(labels_b, labels_a)
            changed = (a != b).flatten(1).any(1)
            torch.testing.assert_close(b[changed], a[changed].flip(-1))
            flips += int(changed.sum())
        self.assertGreater(flips, 0)
        self.assertLess(flips, len(scope["train_x"]) * scope["epochs"])

    def test_cifar_transfer_from_stripes_keeps_position_and_restores_train_mode(self):
        code = cells("l6/cifar.py")[:2]
        model = cells("l6/first_run.py")[1].split("    # END")[0]
        model = model.replace("make_model", "network").replace("Conv2d(1, 8", "Conv2d(3, 8")
        model = model.replace("Linear(8, 2)", "Linear(8, 10)")
        rest = code[1][code[1].index("    # END"):]
        with self.assertRaisesRegex(AssertionError, "Switch to train"):
            run([code[0], model + rest.replace("    net.train()\n", "")])
        global_pool = run([code[0], model + rest])
        spatial = model.replace("AdaptiveAvgPool2d(1)", "AdaptiveAvgPool2d(4)").replace(
            "Linear(8, 10)", "Linear(8 * 4 * 4, 10)")
        retained = run([code[0], spatial + rest])
        self.assertGreaterEqual(retained["accuracy"], .9)
        self.assertGreater(retained["accuracy"], global_pool["accuracy"])

    def test_cifar_partition_resamples_duplicate_pixels_or_explains_shortage(self):
        scope = run(cells("l6/cifar.py")[:1])
        images, labels = scope["images"].copy(), scope["labels"]
        images[0] = images[1]
        train, val = scope["partition"](labels, 12, 3, pixels=images)
        self.assertEqual(len({images[i].tobytes() for i in np.r_[train, val]}), 150)
        with self.assertRaisesRegex(ValueError, "distinct images"):
            scope["partition"](labels, 12, 4, pixels=images)
        for sizes in [(0, 4), (12, 0), (4.5, 2)]:
            with self.assertRaisesRegex(ValueError, "sizes"):
                scope["partition"](labels, *sizes, pixels=images)

    def test_cifar_small_training_split_still_checks_short_batches(self):
        code = cells("l6/cifar.py")[:2]
        code[0] = code[0].replace("(12, 4)", "(3, 2)")
        self.assertEqual(len(run(code)["tiny_y"]), 30)
        code[1] = code[1].replace("x.split(64)", "x.split(128)")
        with self.assertRaisesRegex(AssertionError, "at most 64"):
            run(code)

    def test_cifar_full_charts_gallery_and_checkpoint_with_scalar_metrics(self):
        root = Path(__file__).resolve().parents[1] / "content/cs231n/l6"
        code = cells("l6/cifar.py")
        code[1] = code[1].replace("    net.eval()", "    prior = net.training\n    net.eval()").replace(
            "    return loss, accuracy,", "    net.train(prior)\n    return np.float64(loss), torch.tensor(accuracy),")
        code.insert(1, (root / "cifar_display.py").read_text(encoding="utf-8"))
        report = (root / "errors.py").read_text(encoding="utf-8").split("# Toy example only.")[0]
        report += (root / "cifar_report.py").read_text(encoding="utf-8")
        rendered = []
        scope = run(code, {"display": lambda fig: rendered.append(fig._repr_html_())})
        for _, history, probs in scope["runs"].values():
            self.assertTrue(all(type(v) is float for row in history for v in row))
            # Guarantee an error for the gallery without touching the reload probe at index 0.
            probs[1] = np.eye(10)[(scope["val_labels"][1] + 1) % 10]
        with TemporaryDirectory() as folder, patch.dict("os.environ", {"HOME": folder}):
            run([report.replace("filename = None", 'filename = "~/winner.pt"')], scope)
            self.assertTrue((Path(folder) / "winner.pt").is_file())
        self.assertTrue(callable(scope["measure_checked"]))
        charts = [ElementTree.fromstring(html[html.index("<svg"):]) for html in rendered if "<svg" in html]
        self.assertEqual(len(charts), 2)
        for chart in charts:
            lines = chart.findall("polyline")
            self.assertEqual([line.get("stroke-dasharray") for line in lines], ["none", "5 4"] * 2)
            for line in lines:
                xy = np.array([point.split(",") for point in line.get("points").split()], dtype=float)
                self.assertEqual(xy.shape, (scope["epochs"], 2))
                self.assertTrue(np.isfinite(xy).all())
        self.assertGreaterEqual(sum("data:image/png;base64," in html for html in rendered), 3)

    def test_cifar_rejects_incorrect_evaluation_and_update(self):
        for old, new, reason in [
                ("    opt.zero_grad(set_to_none=True)", "", "zero_grad"),
                ("criterion(net(x), y)", "criterion(net(tiny_x), tiny_y)", "current labels"),
                ("nn.Linear(16 * 4 * 4, 10),", "nn.Linear(16 * 4 * 4, 10), nn.Softmax(1),", "raw logits"),
                ("nn.Linear(16 * 4 * 4, 10),", "nn.Linear(16 * 4 * 4, 10), nn.ReLU(),", "raw logits"),
                ("x.split(64)", "x.split(128)", "at most 64"),
                ("net.eval()", "net.train()", "eval"),
                ("net.train()", "net.eval()", "train"),
                ("return loss, accuracy, scores.softmax(1)", "return loss, accuracy, scores", "probabilities"),
                ("loss = criterion(scores, y).item()", "loss = criterion(scores[:64], y[:64]).item()", "Average"),
                ("    opt.step()", "", "step")]:
            with self.subTest(old=old):
                code = cells("l6/cifar.py")[:2]
                self.assertEqual(code[1].count(old), 1)
                code[1] = code[1].replace(old, new)
                with self.assertRaisesRegex(AssertionError, reason):
                    run(code)

    def test_cifar_rejects_invalid_metrics_before_selecting_a_checkpoint(self):
        scope = run(cells("l6/cifar.py")[:2])
        for value in [float("nan"), float("inf"), torch.ones(2), True, "0.5"]:
            with self.subTest(value=value), self.assertRaisesRegex(ValueError, "finite scalar"):
                scope["measure"] = lambda *args: (value, 0., None)
                scope["measure_checked"](scope["probe"], scope["tiny_x"], scope["tiny_y"])

    def test_workshop_accepts_tensor_metric_accumulators(self):
        code = cells("l6/workshop.py")
        expected = run(code)
        for expression in ("criterion(scores, y)", "(scores.argmax(1) == y).sum()"):
            self.assertEqual(code[3].count(expression + ".item()"), 1)
            code[3] = code[3].replace(expression + ".item()", expression)
        result = run(code)
        for key in ("accuracy", "val_loss"):
            self.assertIsInstance(result[key], float)
            self.assertAlmostEqual(result[key], expected[key], places=6)
        torch.testing.assert_close(result["history"], expected["history"], rtol=1e-5, atol=1e-7)

    def test_workshop_accepts_train_inside_update_and_learner_sample_counts(self):
        reference = cells("l6/workshop.py")[:4]
        expected = run(reference)
        clear = "        optimizer.zero_grad(set_to_none=True)"
        train = "    model.train()\n"
        loop = "    for xb, yb in train:\n        update(xb, yb)"
        self.assertEqual(reference[2].count(clear), 1)
        self.assertEqual(reference[3].count(train), 1)
        self.assertEqual(reference[3].count(loop), 1)
        for variant in ("train inside update", "epoch_samples counter"):
            with self.subTest(variant=variant):
                code = reference.copy()
                if variant == "train inside update":
                    code[2] = code[2].replace(clear, "        model.train()\n" + clear)
                    code[3] = code[3].replace(train, "")
                else:
                    code[3] = code[3].replace(loop, """    epoch_loss = epoch_samples = 0
    for xb, yb in train:
        epoch_loss += update(xb, yb) * len(yb)
        epoch_samples += len(yb)
    assert epoch_samples == len(train.dataset) and epoch_loss > 0""")
                actual = run(code)
                for name in ("model", "optimizer"):
                    torch.testing.assert_close(actual[name].state_dict(), expected[name].state_dict(), rtol=0, atol=0)

    def test_workshop_accepts_inference_and_local_training_loop_variables(self):
        reference = cells("l6/workshop.py")[:4]
        expected = run(reference)
        clear = "        optimizer.zero_grad(set_to_none=True)"
        step = "        optimizer.step()"
        train = "    model.train()\n"
        for variant, edits in [
            ("measure accuracy after a step", [
                (3, step, step + """
        model.eval()
        with torch.no_grad():
            accuracy = (model(x).argmax(1) == y).float().mean().item()
        model.train()"""),
            ]),
            ("rebind model and loader", [(4, train, "    model = model.train()\n    train = iter(train)\n")]),
            ("leave each update in eval mode", [
                (3, clear, "        model.train()\n" + clear),
                (3, step, step + "\n        model.eval()"),
                (4, train, ""),
            ]),
        ]:
            with self.subTest(variant=variant):
                code = reference.copy()
                for number, old, new in edits:
                    self.assertEqual(code[number-1].count(old), 1)
                    code[number-1] = code[number-1].replace(old, new)
                actual = run(code)
                self.assertEqual(actual["curve"], expected["curve"])
                for name in ("model", "optimizer"):
                    torch.testing.assert_close(actual[name].state_dict(), expected[name].state_dict(), rtol=0, atol=0)

    def test_workshop_training_guard_is_removed_after_a_failed_forward(self):
        code = cells("l6/workshop.py")
        scope = run(code[:3])
        model = scope["model"]
        model.eval()
        with self.assertRaisesRegex(AssertionError, "train mode"):
            scope["update"](scope["images"], scope["labels"])
        # Keep gradients enabled so a leaked training hook would still reject this call.
        with torch.enable_grad():
            self.assertTrue(torch.isfinite(model(scope["images"])).all())

    def test_workshop_accepts_eval_immediately_after_the_training_loop(self):
        code = cells("l6/workshop.py")[:4]
        expected = run(code)
        step = "        update(xb, yb)"
        self.assertEqual(code[3].count(step), 1)
        code[3] = code[3].replace(step, step + "\n    model.eval()")
        actual = run(code)
        for name in ("model", "optimizer"):
            torch.testing.assert_close(actual[name].state_dict(), expected[name].state_dict())

    def test_workshop_rejects_incorrect_solutions(self):
        reference = cells("l6/workshop.py")
        for number, old, new, reason in [
            (1, "DataLoader(stripes(64, 1)", "DataLoader(stripes(64, 2)", "overlap"),
            (1, "DataLoader(stripes(64, 1)", "DataLoader(stripes(64, 3)", "training split"),
            (3, "        optimizer.zero_grad(set_to_none=True)", "", "gradient clearing"),
            (3, "loss = criterion(model(x), y)", "loss = criterion(model.eval()(x), y)", "train mode"),
            (3, "loss = criterion(model(x), y)", "loss = criterion(model(images), labels)", "batch arguments"),
            (3, "loss = criterion(model(x), y)", "loss = criterion(model(images), y)", "batch arguments"),
            (3, "loss = criterion(model(x), y)", "loss = criterion(model(x), labels)", "batch arguments"),
            (4, "    model.train()", "", "train mode"),
            (4, "for x, y in batches:", "for x, y in valid:", "validation accuracy"),
            (4, "        total += len(y)", "    total = len(valid.dataset)", "validation accuracy"),
            (4, "        total += len(y)",
             "        total += len(y)\n    loss_sum *= total / len(valid.dataset)", "validation loss"),
            (4, "correct += (scores.argmax(1) == y).sum().item()",
             "correct += (scores.argmax(1) == y).float().mean().item() * len(batches.dataset) / len(batches)",
             "validation accuracy"),
            (4, "criterion(scores, y).item() * len(y)",
             "criterion(scores, y).item() * len(batches.dataset) / len(batches)", "validation loss"),
            (4, "        update(xb, yb)", "        update(xb, yb)\n        break", "BN pass"),
            (4, "update(xb, yb)", "update(images, labels)", "training sample"),
            (4, "    for xb, yb in train:",
             "    xb, yb = next(iter(train))\n    for _ in range(len(train)):", "training sample"),
            (4, "update(xb, yb)", "update(xb, yb.roll(1))", "training sample"),
            (6, "if valid_metrics[1] > best_acc:", "if train_metrics[1] > best_acc:", "validation accuracy"),
            (6, "best_acc, best_epoch, stale = valid_metrics[1], epoch, 0",
             "best_acc, best_epoch = valid_metrics[1], epoch", "patience counter"),
            (6, "if valid_metrics[1] > best_acc:", "if valid_metrics[1] >= best_acc:", "ties"),
            (6, "        best_weights = deepcopy(model.state_dict())",
             "        if epoch == 1:\n            best_weights = deepcopy(model.state_dict())", "winning state"),
            (6, "best_weights = deepcopy(model.state_dict())", "best_weights = model.state_dict()", "winning state"),
            (6, "best_weights = deepcopy(model.state_dict())",
             "best_weights = deepcopy(model.state_dict())\n        best_weights['1.running_mean'].zero_()", "winning state"),
            (7, "grouped = torch.optim.AdamW(", "grouped = torch.optim.Adam(", "Use AdamW"),
            (7, "[p for p in probe.parameters() if p.ndim > 1]", "[probe[0].weight]", "coverage"),
            (7, '"weight_decay": 0.0}', '"weight_decay": 0.01}', "decay"),
        ]:
            with self.subTest(cell=number, removed=old, replacement=new):
                code = reference[:number]
                self.assertEqual(code[-1].count(old), 1)
                code[-1] = code[-1].replace(old, new)
                with self.assertRaisesRegex(AssertionError, reason):
                    run(code)

    def test_workshop_checks_accuracy_bounds_also_on_training_data(self):
        reference = cells("l6/workshop.py")[:6]
        step = "        total += len(y)"
        self.assertEqual(reference[3].count(step), 1)
        for bad in ("-1", "total + 1"):
            with self.subTest(correct=bad):
                code = reference.copy()
                code[3] = code[3].replace(step, step + f"\n    if batches is train:\n        correct = {bad}")
                with self.assertRaisesRegex(AssertionError, "accuracy.*0.*1"):
                    run(code)

    def test_workshop_validation_preserves_learner_width_for_checkpoint_restore(self):
        code = cells("l6/workshop.py")
        # Use a shared notebook variable for all three layers in classifier().
        for layer in ("nn.Conv2d(1, 8, 3", "nn.BatchNorm2d(8)", "nn.Linear(8, 2)"):
            self.assertEqual(code[1].count(layer), 1)
            code[1] = code[1].replace(layer, layer.replace("8", "size"))
        scope = run(code[:4], {"size": 8})
        self.assertEqual(scope["size"], 8)
        run(code[4:], scope)
        self.assertEqual(scope["restored"][0].out_channels, 8)

    def test_workshop_retries_only_the_optimizer_and_schedule_cells(self):
        code = cells("l6/workshop.py")
        scope = run(code[:4])
        for i, marker, restore in [(4, "保存模型并恢复优化器", 'restored_opt.load_state_dict(deepcopy(state["optimizer"]))'),
                                   (5, "从停止的轮次继续", 'schedule.load_state_dict(last["scheduler"])')]:
            setup, rest = code[i].split("# Lesson · " + marker)
            task, checks = rest.split("# Automatic checks · 自动检查")
            self.assertIn(restore, task)
            run([setup], scope)
            saved = deepcopy(scope["optimizer"].state_dict())
            with self.assertRaises(AssertionError):
                run([task.replace(restore, "pass"), checks], scope)
            for _ in range(2):
                run([task, checks], scope)
                torch.testing.assert_close(scope["optimizer"].state_dict(), saved, rtol=0, atol=0)

    def test_workshop_replay_keeps_both_adam_snapshots_intact(self):
        code = cells("l6/workshop.py")
        scope = run(code[:4])
        for cell, snapshot, optimizer in [(4, "state", "restored_opt"), (5, "last", "opt")]:
            with self.subTest(snapshot=snapshot):
                run([code[cell]], scope)
                scope["buffer"].seek(0)
                saved = torch.load(scope["buffer"], map_location="cpu", weights_only=True)["optimizer"]
                torch.testing.assert_close(scope[snapshot]["optimizer"], saved, rtol=0, atol=0)
                replayed = scope[optimizer].state_dict()["state"]
                for key, values in saved["state"].items():
                    self.assertEqual(replayed[key]["step"].item(), values["step"].item() + 1)

    def test_workshop_snapshot_checks_tensors_and_nested_metadata(self):
        code = cells("l6/workshop.py")[:6]
        field = "scheduler=scheduler.state_dict(), epoch=epoch"
        self.assertEqual(code[-1].count(field), 1)
        code[-1] = code[-1].replace(field, field + ', dataset="stripes", meta={"tags": [("cpu", 1), None]}')
        scope = run(code)
        for changed in ("string", "nested", "missing key", "extra item", "tensor"):
            with self.subTest(changed=changed):
                snapshot = deepcopy(scope["last"])
                if changed == "string":
                    snapshot["dataset"] = "other"
                elif changed == "nested":
                    snapshot["meta"]["tags"][0] = ("cuda", 1)
                elif changed == "missing key":
                    del snapshot["meta"]
                elif changed == "extra item":
                    snapshot["meta"]["tags"].append(None)
                else:
                    snapshot["optimizer"]["state"][0]["step"].add_(1)
                with self.assertRaisesRegex(AssertionError, "Replay changed the checkpoint"):
                    scope["check_snapshot"](snapshot, scope["buffer"])

    def test_adamw_rejects_duplicate_parameters_before_stepping(self):
        code = cells("l6/workshop.py")
        end = "\n# END"
        self.assertEqual(code[-1].count(end), 1)
        scope = run(code[:6])
        # Append after construction so the check is independent of PyTorch's duplicate warning.
        for group, param in [(0, "probe[0].weight"), (0, "probe[-1].weight"), (1, "probe[1].bias"),
                             (1, "probe[0].weight")]:
            with self.subTest(param=param):
                duplicate = f'\ngrouped.param_groups[{group}]["params"].append({param})'
                trial = code[-1].replace(end, duplicate + end)
                with self.assertRaisesRegex(AssertionError, "exactly once"):
                    run([trial], scope)
                self.assertFalse(scope["grouped"].state)

    def test_adamw_comparison_preserves_custom_options(self):
        code = cells("l6/workshop.py")
        end = "\n])\n# END"
        self.assertEqual(code[-1].count(end), 1)
        code[-1] = code[-1].replace(end, "\n][::-1], lr=1e-4, eps=1e-7, betas=(0.8, 0.95))\n# END")
        scope = run(code)
        for param in scope["probe"].parameters():
            self.assertEqual(scope["grouped"].state[param]["step"].item(), 1)
        for group in scope["uniform_opt"].param_groups:
            self.assertEqual(group["eps"], 1e-7)
            self.assertEqual(group["betas"], (0.8, 0.95))
            self.assertEqual(group["weight_decay"], 0.01)

    def test_adamw_comparison_accepts_small_shared_rates_and_rejects_mixed_rates(self):
        code = cells("l6/workshop.py")
        run(code)
        for rates in [(1e-6, 1e-6), (1e-6, 1e-3)]:
            with self.subTest(rates=rates):
                trial = code.copy()
                for decay, rate in zip(("0.01", "0.0"), rates):
                    field = '"weight_decay": ' + decay + '}'
                    self.assertEqual(trial[-1].count(field), 1)
                    trial[-1] = trial[-1].replace(field, '"lr": ' + str(rate) + ', ' + field)
                if rates[0] == rates[1]:
                    run(trial)
                else:
                    with self.assertRaisesRegex(AssertionError, "learning rate"):
                        run(trial)

    def test_tiny_basic_checks_strided_labels_and_loss_before_training(self):
        shared = cells("l11/tiny.py")[:3]
        fit = cells("l11/tiny_basic.py")[0].split("# Lesson · 训练 80 步")[0]
        for old, new, reason in [
            ("labels.reshape(-1)", "labels.view(-1)", "reshape"),
            ("return value.item()", "return None", "scalar"),
            ("return value.item()", "return '1'", "scalar"),
            ("return value.item()", "return value.repeat(2)", "scalar"),
            ("    value.backward()", "    pass", "backpropagate"),
        ]:
            with self.subTest(change=new), self.assertRaisesRegex(AssertionError, reason):
                run(shared + [fit.replace(old, new)])
        run(shared + [cells("l11/tiny_basic.py")[0].replace("return value.item()", "return value.detach()")])

    def test_tiny_engineering_retries_each_exported_training_and_resume_cell(self):
        code = cells("l11/tiny.py")
        scope = run(code[:4])
        initial = scope["initial"]
        snapshot = deepcopy(scope["early"])
        run([code[3]], scope)
        run([code[3].split("# Lesson · 训练与换序对照")[1]], scope)
        self.assertEqual(initial, scope["initial"])
        torch.testing.assert_close(scope["early"], snapshot, rtol=0, atol=0)
        setup, resume = code[4].split("# Lesson · 从第 5 步恢复")
        run([setup], scope)
        task, checks = resume.split("# Automatic checks ·")
        with self.assertRaises(NotImplementedError):
            run([task.split("# Task:")[0] + "raise NotImplementedError()"], scope)
        rng = scope["saved"]["rng"].clone()
        checks = checks.split("\n", 1)[1]
        for _ in range(2):
            run([task, checks], scope)
            torch.testing.assert_close(scope["early"], snapshot)
            self.assertTrue(torch.equal(scope["saved"]["rng"], rng))
            for opt in ("branch_opt", "resumed_opt"):
                self.assertTrue(all(v["step"].item() == 6 for v in scope[opt].state.values()))
        # A value left by the previous run must not mask an omitted assignment.
        with self.assertRaisesRegex(AssertionError, "next step"):
            run([task.replace('next_step = saved["step"] + 1', ''), checks], scope)

    def test_tiny_rate_accepts_fp32_and_cosine_squared_but_rejects_wrong_decay(self):
        code = cells("l11/tiny.py")
        formula = "PEAK * (1 + math.cos(math.pi * phase)) / 2"
        self.assertIn(formula, code[3])
        for equivalent in ("PEAK * math.cos(math.pi * phase / 2) ** 2",
                           "PEAK * (1 + torch.tensor(math.pi * phase).cos().item()) / 2"):
            with self.subTest(equivalent=equivalent):
                run(code[:3] + [code[3].replace(formula, equivalent)])
        for wrong in ("PEAK * (1 - phase)", formula + " + 1e-5"):
            with self.assertRaises(AssertionError):
                run(code[:3] + [code[3].replace(formula, wrong)])

    def test_tiny_basic_without_engineering_cells(self):
        shared = cells("l11/tiny.py")[:3]
        fit, generate = cells("l11/tiny_basic.py")
        scope = run(shared + [fit, generate])
        self.assertLess(scope["after"].item(), .05)
        self.assertEqual(scope["greedy"](scope["basic"], "be", 3), "bebfb")
        for prompt, count in [("", 1), ("a", 9), ("abc", -1)]:
            with self.assertRaises(ValueError):
                scope["greedy"](scope["basic"], prompt, count)
        for old, bad in [("math.sqrt(q.size(-1))", "math.sqrt(8)"),
                         ("future, -torch.inf", "future, 0.")]:
            self.assertIn(old, shared[1])
            with self.assertRaises(AssertionError):
                run([shared[0], shared[1].replace(old, bad)])
        for old, bad in [("optimizer.zero_grad(set_to_none=True)", "pass"),
                         ("labels.reshape(-1)", "inputs.reshape(-1)"),
                         ("optimizer.step()", "pass")]:
            self.assertIn(old, fit)
            with self.assertRaises(AssertionError):
                run(shared + [fit.replace(old, bad)])
        with self.assertRaises(AssertionError):
            run([generate.replace("[:, -1, :]", "[:, 0, :]")], scope)

    def test_tiny_checks_gradient_flow_and_uses_arguments_in_training_and_decoding(self):
        code = cells("l11/tiny.py")[:3] + cells("l11/tiny_basic.py")
        for index, old, new, reason in [
                (1, ".transpose(1, 2)", ".transpose(1, 2).detach()", "gradient"),
                (1, "scores = q @ k", "scores = q.detach() @ k", "Q has zero gradient"),
                (2, "return u + self.ff", "return z + self.ff", "second residual"),
                (2, "self.ln1(z), valid_keys", "self.ln1(z), None", "Pass valid_keys"),
                (3, "labels.reshape(-1)", "y[:inputs.size(0), :inputs.size(1)].reshape(-1)", "supplied inputs"),
                (3, "    return value.item()", "    return token_loss(net, inputs, labels).item()", "before updating"),
                (3, "    net.train()", "    net, optimizer, inputs, labels = basic, opt, x, y\n    net.train()",
                 "supplied optimizer"),
                (4, "net(ids)", "basic(ids)", "supplied model")]:
            with self.subTest(change=new):
                self.assertIn(old, code[index])
                mutated = code[:max(3, index + 1)]
                mutated[index] = mutated[index].replace(old, new, 1)
                with self.assertRaisesRegex(AssertionError, reason):
                    run(mutated)

    def test_tiny_rejects_mixed_length_errors_and_mutable_resume_state(self):
        code = cells("l11/tiny.py")
        scope = run(code[:4])
        for old, new, reason in [
            ("count = (b != IGNORE).sum().item()",
             "count = (b[0] != IGNORE).sum().item() * len(b)", "valid token"),
            ("count = (b != IGNORE).sum().item()",
             "count = (b != IGNORE).sum(1).max().item() * (b != IGNORE).any(1).sum().item()", "valid token"),
            ("if count:", "if (b != IGNORE).any(dim=1).all():", "valid token"),
            ('copy.deepcopy(saved["adam"])', 'saved["adam"]', "Adam snapshot"),
        ]:
            with self.subTest(replacement=new):
                self.assertEqual(code[4].count(old), 1)
                with self.assertRaisesRegex(AssertionError, reason):
                    run([code[4].replace(old, new)], scope)

        end = 'next_step = saved["step"] + 1'
        self.assertEqual(code[4].count(end), 1)
        for key in ("step", "exp_avg", "exp_avg_sq"):
            mutation = f'next(iter(saved["adam"]["state"].values()))["{key}"].zero_()'
            with self.subTest(field=key), self.assertRaisesRegex(AssertionError, "Adam snapshot"):
                run([code[4].replace(end, end + "\n" + mutation)], scope)

    def test_tiny_cell_five_is_repeatable(self):
        code = cells("l11/tiny.py")
        scope = run(code[:4])
        snapshot = deepcopy(scope["early"])
        for _ in range(2):
            run([code[4]], scope)
            torch.testing.assert_close(scope["early"], snapshot)
            torch.testing.assert_close(scope["saved"]["adam"], snapshot[1])
            for state in scope["resumed_opt"].state.values():
                self.assertEqual(state["step"].item(), 6)
        run(code[5:], scope)

    def test_shared_weight_receives_earlier_steps_and_the_loss_derivative(self):
        code = cells("l7/sequence.py")[:2]
        scope = run(code)
        self.assertAlmostEqual(scope["dw"].sum(), .67815465)
        self.assertLess(scope["loss_terms"].sum(), 0)
        for old, bad in (("dh = delta * w", "dh = 0"),
                         ("dw[t] =", "dw[-t - 1] ="),
                         ("(h[-1] - 1) * dw", "(h[-1] - 1) * dw[::-1]"),
                         ("(h[-1] - 1) * dw", "dw")):
            self.assertEqual(code[1].count(old), 1)
            with self.subTest(bad=bad), self.assertRaises(AssertionError):
                run([code[0], code[1].replace(old, bad)])

    def test_attention_requires_a_boolean_mask_per_query_and_key(self):
        scope = run(cells("l8/attention.py")[:1])
        attend, q, k, v = (scope[name] for name in ("attend", "q", "k", "v"))
        mask = np.array([[-np.inf, 0., 0.]] * 2)
        with self.assertRaisesRegex(TypeError, "bool"):
            attend(q[1:], k, v, mask)
        with self.assertRaisesRegex(TypeError, "bool"):
            attend(q[1:], k, v, np.zeros_like(mask, dtype=int))
        for shape in [(3,), (1, 3), (3, 2), (2, 1), (2, 3, 1)]:
            with self.subTest(shape=shape), self.assertRaisesRegex(ValueError, "shape"):
                attend(q[1:], k, v, np.ones(shape, dtype=bool))
        allowed = mask == 0
        weights, _ = attend(q[1:], k, v, allowed)
        np.testing.assert_allclose(weights[0], [0., .5, .5])
        allowed[1] = False
        with self.assertRaisesRegex(ValueError, "Empty attention row"):
            attend(q[1:], k, v, allowed)

    def test_attention_rows_catch_scaling_masks_and_mixed_head_axes(self):
        code = cells("l8/attention.py")
        scope = run(code)
        np.testing.assert_allclose(scope["mixed"], [[3.98143], [6.01857]], atol=1e-5)
        for i, old, bad in (
            (0, "/ np.sqrt(q.shape[-1])", "/ q.shape[-1]"),
            (0, "/ np.sqrt(q.shape[-1])", "/ np.sqrt(2)"),
            (0, "scores, -np.inf", "scores, 0."),
            (0, "causal[keep] & keep[None, :]", "causal[keep]"),
            (0, "causal[keep] & keep[None, :]", "full[keep] & keep[None, :]"),
            (0, "allowed = causal[keep] & keep[None, :]",
             "allowed = causal[keep] & keep[None, :]\nallowed[1, 2] = False"),
            (2, "x.reshape(B, T, H, d).transpose(0, 2, 1, 3)", "x.reshape(B, H, T, d)"),
        ):
            self.assertEqual(code[i].count(old), 1)
            with self.subTest(bad=bad), self.assertRaises(AssertionError):
                run([*code[:i], code[i].replace(old, bad)])

    def test_caption_ppl_distinguishes_pooling_from_averaging(self):
        scope = run(cells("l7/sequence.py"))
        self.assertAlmostEqual(scope["current"], 25.88051708946)
        self.assertAlmostEqual(scope["wrong_mean"], 36.39042877132)
        scope["valid"][0] = False
        pooled, single = scope["caption_ppl"](scope["inputs"])
        self.assertAlmostEqual(pooled, single)
        scope["valid"][:] = False
        with self.assertRaisesRegex(ValueError, "No valid targets"):
            scope["caption_ppl"](scope["inputs"])

    def test_bn_control_uses_running_statistics_and_preserves_gradients(self):
        x = torch.tensor([[1.], [3.], [5.], [7.]])
        bn = torch.nn.BatchNorm1d(1, momentum=0.)
        self.assertFalse(torch.allclose(bn(x), torch.cat([bn(part) for part in x.chunk(2)])))
        bn.eval()
        split = torch.cat([bn(part) for part in x.chunk(2)])
        torch.testing.assert_close(bn(x), split)
        split.sum().backward()
        self.assertIsNotNone(bn.weight.grad)


if __name__ == "__main__":
    unittest.main()
