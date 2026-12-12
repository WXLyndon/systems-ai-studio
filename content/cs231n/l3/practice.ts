import type { Card, Question } from '../chapter'

export const questions: Question[] = [
  {ask:['If w = 4, the gradient is −2 and the learning rate is 0.1, what is the new w?', 'w = 4，梯度为 −2，学习率为 0.1，新权重是多少？'],
    options:['3.8','4.0','4.2'], correct:2, why:['Subtracting a negative step adds 0.2 to the weight.', '4 − 0.1 × (−2) = 4.2，权重增加 0.2。']},
  {ask:['The mean data gradient is −0.4. Add a penalty λw²/2 with λ = 0.1 and w = 3. What is the total gradient?', '平均数据梯度为 −0.4。加入 λw²/2，λ = 0.1、w = 3。总梯度是多少？'],
    options:['−0.1','0.2','−0.7'], correct:0, why:['The penalty contributes λw = 0.3. The mean is already included in the data gradient.', '惩罚项贡献 λw = 0.3。数据梯度已经取过平均。']},
  {ask:['For J(w) = w² and w₀ = 3, which rate flips the sign while strictly decreasing the loss at every finite step in exact arithmetic?', 'J(w) = w²、w₀ = 3。精确计算时，哪个学习率让权重每步变号且损失严格下降？'],
    options:['0.5','0.8','1.0'], correct:1, why:['The multiplier at 0.8 is −0.6. At 0.5 it is zero, and at 1 the magnitude stays fixed.', '0.8 对应倍率 −0.6。0.5 会直接到零，1 则保持绝对值不变。']},
  {ask:['There are 1,000 examples and 64 per batch. Keep the last partial batch. How many updates in three epochs with one step per batch?', '1,000 个样本，每批 64，保留最后不足一批的样本。每批更新一次，三轮共更新多少次？'],
    options:['45','47','48'], correct:2, why:['Each epoch has fifteen full batches and one partial batch. Multiply sixteen by three.', '每轮有十五个完整批次和一个不完整批次，16 × 3 = 48。']},
  {ask:['With mₜ = 0.9mₜ₋₁ + gₜ, mₜ₋₁ = 4, gₜ = 0 and η = 0.1, what is Δw?', 'mₜ = 0.9mₜ₋₁ + gₜ。若前一步缓冲量为 4，当前梯度为 0，η = 0.1，Δw 是多少？'],
    options:['−0.36','0','+0.36'], correct:0, why:['The buffer still contains 3.6. Δw is minus the learning rate times this value.', '缓冲量还剩 3.6。权重变化量为 −0.1 × 3.6。']},
  {ask:['RMSprop starts with r₀ = 0, ρ = 0.99 and g₁ = 20. What is r₁ before the square root?', 'RMSprop 初始 r₀ = 0，ρ = 0.99，g₁ = 20。开方前的 r₁ 是多少？'],
    options:['2','4','400'], correct:1, why:['The new squared gradient gets weight 0.01, giving 0.01 × 400 = 4.', '新梯度平方的系数是 0.01，得到 0.01 × 400 = 4。']},
  {ask:['At AdamW step 1 use w = 3, g = 3, η = 0.1 and decay = 0.1. With bias correction and negligible ε, what is the result?', 'AdamW 第一步，w = 3、g = 3、η = 0.1、衰减系数为 0.1。做偏差修正且忽略极小的 ε，结果是多少？'],
    options:['2.90','2.97','2.87'], correct:2, why:['The normalized direction is 1. The update subtracts both 0.1 and the separate decay 0.03.', '归一化方向为 1。减去 0.1 的梯度更新，还要减去 0.03 的独立衰减。']},
  {ask:['The cosine phase starts at step 4 with rate 0.1 and ends at step 20 at 0.01. What rate is used at step 12?', '余弦段第 4 步为 0.1，第 20 步为 0.01。第 12 步的学习率是多少？'],
    options:['0.055','0.05','0.01'], correct:0, why:['Halfway through the phase the cosine is zero. The rate is the midpoint of the two endpoints.', '余弦段中点的余弦值为零，学习率是两端的算术平均值。']},
  {ask:['For J = u² − v² at (0, 0), what are the two eigenvalues of the Hessian?', 'J = u² − v²，在 (0, 0) 处 Hessian 的两个特征值是多少？'],
    options:['0, 0','2, −2','2, 2'], correct:1, why:['The two axes have opposite curvature. Zero gradient here indicates a stationary saddle.', '两个方向的曲率符号相反。这里是梯度为零的鞍点。']},
  {ask:['With one update per batch and no accumulation across steps, what is the correct PyTorch order?', '每批更新一次且不跨步累积梯度，哪种 PyTorch 顺序正确？'],
    options:['step → clear → forward → backward','clear → forward → step → backward','clear → forward → backward → step'],correct:2,
    why:['Clear stale gradients, build the current loss, compute its gradients and use them in the optimizer.', '清空旧梯度、计算当前损失、反传得到梯度，最后用优化器更新参数。']},
]

export const cards: Card[] = [
  {front:['Can two classifiers predict identical probabilities but have different regularized losses?', '两个模型的概率完全相同，正则化后的损失能不同吗？'],back:['Yes. A shared logit shift preserves probabilities but the weights producing it can have different norms.', '可以。共同平移分数保持概率不变，产生平移的权重却可能有不同的范数。']},
  {front:['How do you check one weight gradient?', '如何核对一个权重的梯度？'],back:['Hold everything else fixed and evaluate both perturbations. Divide their loss difference by 2h. Include the same regularization in both calculations.', '固定其余条件，对该权重做正负扰动。用两次损失之差除以 2h。两边的正则项必须一致。']},
  {front:['For J = cw²/2 with c > 0, which rates contract w?', 'J = cw²/2 且 c > 0，哪些学习率能让 w 的绝对值缩小？'],back:['Solve |1 − ηc| < 1 to get 0 < η < 2/c. The steeper the curvature, the smaller the stable interval.', '解 |1 − ηc| < 1 得 0 < η < 2/c。曲率越大，稳定区间越小。']},
  {front:['Why can SGD move away from the full-data minimum?', 'SGD 为什么会离开完整目标的最低点？'],back:['Individual batch gradients can be nonzero even when the full mean is zero. Smaller late learning rates reduce the size of these moves.', '完整平均梯度为零时，单批梯度仍可能不为零。后期降低学习率能减小这种移动。']},
  {front:['If the current gradient vanishes, can momentum still move the weight?', '当前梯度为零时，动量还能更新权重吗？'],back:['Yes. The old gradient buffer is multiplied by μ and can remain nonzero.', '可以。旧缓冲量乘 μ 后仍可能非零。']},
  {front:['What distinguishes AdaGrad from RMSprop?', 'AdaGrad 与 RMSprop 的主要区别是什么？'],back:['AdaGrad sums all squared gradients. RMSprop exponentially discounts older ones.', 'AdaGrad 累加所有梯度平方。RMSprop 让较早的项按指数衰减。']},
  {front:['Why does AdamW keep decay out of the gradient?', 'AdamW 为什么把衰减与梯度分开？'],back:['It shrinks parameters directly so that the decay term does not change either estimated moment or acquire adaptive rescaling.', '直接缩小参数，衰减项就不会进入两个矩的估计，也不会被自适应缩放。']},
  {front:['Which counter advances a per-update schedule during gradient accumulation?', '累积梯度时，按更新调度的学习率随什么计数？'],back:['Count optimizer steps. Several microbatches can contribute to a single update.', '计数优化器更新次数。多个微批次可以共同贡献一次更新。']},
  {front:['What would you test if training loss falls but validation loss rises?', '训练损失下降、验证损失上升，先检查什么？'],back:['Compare the same loss definition, inspect splits and preprocessing, then try earlier checkpoints or stronger regularization.', '先统一损失定义，检查划分和预处理，再比较更早的检查点或更强的正则化。']},
  {front:['What does backward do, and what does step do?', 'backward 和 step 分别做什么？'],back:['Backward accumulates gradients. Step consumes them and updates parameters using the optimizer state.', 'backward 累加梯度。step 使用梯度与优化器状态更新参数。']},
]
