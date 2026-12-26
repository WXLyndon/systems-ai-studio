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
    def test_workshop_rejects_incorrect_solutions(self):
        reference = cells("l6/workshop.py")
        for number, old, new, reason in [
            (3, "    optimizer.zero_grad(set_to_none=True)", "", "gradient clearing"),
            (4, "    model.train()", "", "train mode"),
            (4, "        update(xb, yb)", "        update(xb, yb)\n        break", "BN pass"),
            (6, "if valid_metrics[1] > best_acc:", "if train_metrics[1] > best_acc:", "validation accuracy"),
            (6, "best_acc, best_epoch, stale = valid_metrics[1], epoch, 0",
             "best_acc, best_epoch = valid_metrics[1], epoch", "patience counter"),
            (6, "if valid_metrics[1] > best_acc:", "if valid_metrics[1] >= best_acc:", "ties"),
        ]:
            with self.subTest(cell=number, removed=old, replacement=new):
                code = reference[:number]
                self.assertEqual(code[-1].count(old), 1)
                code[-1] = code[-1].replace(old, new)
                with self.assertRaisesRegex(AssertionError, reason):
                    run(code)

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
