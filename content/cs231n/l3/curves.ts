import type { Pair } from '../lessons'

export const patterns = {
  improving: ['Both improving','同步改善'],
  stalled: ['Stalled','高位停滞'],
  overfit: ['Overfitting','过拟合'],
  unstable: ['Unstable','训练不稳'],
} satisfies Record<string,Pair>

type Trace = {train:number[]; validation:number[]; pattern:keyof typeof patterns; next:Pair}

// Illustrative three-class runs, indexed from the initial checkpoint at step zero.
export const curves:Trace[] = [
  {
    train:[1.1,.87,.69,.54,.43,.34,.26,.19,.14],
    validation:[1.1,.93,.8,.72,.68,.71,.77,.85,.96],
    pattern:'overfit',
    next:['Training loss keeps falling after the validation minimum. Check that preprocessing matches. Keep the best checkpoint and rerun with just a stronger penalty to see whether the gap shrinks without raising validation loss.',
      '验证损失触底后，训练损失还在下降。先核对两边的预处理。保留最佳检查点，只增强正则再跑一次，看差距能否缩小，同时验证损失不升高。'],
  },
  {
    train:[1.1,1.07,1.06,1.06,1.05,1.05,1.04,1.04,1.04],
    validation:[1.1,1.09,1.08,1.08,1.07,1.07,1.07,1.07,1.07],
    pattern:'stalled',
    next:['Both stay near the uniform baseline ln 3 ≈ 1.10. This could be underfitting or a broken update. Try memorizing a tiny clean batch and inspect parameter changes before increasing capacity.',
      '两条线都接近均匀预测的基线 ln 3 ≈ 1.10。可能欠拟合，也可能更新出了问题。先试着记住一小批干净样本，检查参数是否变化，再考虑增大容量。'],
  },
  {
    train:[1.1,.94,.81,.71,.62,.54,.47,.41,.36],
    validation:[1.1,.99,.89,.8,.73,.67,.61,.56,.52],
    pattern:'improving',
    next:['Validation loss is still falling with training loss. Extend the run without changing the settings and track validation loss. A small gap alone cannot establish generalization.',
      '验证损失还在随训练损失下降。保持配置不变，延长训练并继续观察验证损失。仅凭差距小还不能断定泛化良好。'],
  },
  {
    train:[1.1,.83,1.25,.78,1.68,1.12,2.31,1.59,3.38],
    validation:[1.1,.95,1.36,.89,1.82,1.21,2.57,1.74,3.61],
    pattern:'unstable',
    next:['Both losses swing with growing peaks. Check for nonfinite gradients. Replay the same batches from the same weights at a lower rate. Smaller swings would support a step-size problem.',
      '两边都在振荡，峰值越来越高。检查梯度是否有限。固定初始权重和批次顺序，仅调低学习率重跑。若振幅变小，就更支持步长过大的假设。'],
  },
]
