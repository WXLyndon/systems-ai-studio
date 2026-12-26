"""CPU checks for the course environment (NumPy + PyTorch). Run separately from npm test."""
from contextlib import redirect_stdout
from copy import deepcopy
import io
from pathlib import Path
import unittest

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
            (3, "    optimizer.zero_grad(set_to_none=True)", "", "gradient clearing"),
            (3, "loss = criterion(model(x), y)", "loss = criterion(model(images), labels)", "batch arguments"),
            (3, "loss = criterion(model(x), y)", "loss = criterion(model(images), y)", "batch arguments"),
            (3, "loss = criterion(model(x), y)", "loss = criterion(model(x), labels)", "batch arguments"),
            (4, "    model.train()", "", "train mode"),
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
        ]:
            with self.subTest(cell=number, removed=old, replacement=new):
                code = reference[:number]
                self.assertEqual(code[-1].count(old), 1)
                code[-1] = code[-1].replace(old, new)
                with self.assertRaisesRegex(AssertionError, reason):
                    run(code)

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

    def test_adamw_comparison_preserves_custom_options(self):
        code = cells("l6/workshop.py")
        end = "\n])\n# END"
        self.assertEqual(code[-1].count(end), 1)
        code[-1] = code[-1].replace(end, "\n][::-1], lr=1e-4, eps=1e-7, betas=(0.8, 0.95))\n# END")
        scope = run(code)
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
