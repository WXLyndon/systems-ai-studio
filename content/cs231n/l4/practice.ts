import type {Pair} from '../lessons'

export type Question = { ask:Pair; options:[string,string,string]; correct:number; why:Pair }
export const questions: Question[] = [
  {ask:['If f = (x + y)z, x = 2 and y = 5, what is ∂f/∂z?', 'f = (x + y)z，x = 2、y = 5 时，∂f/∂z 是多少？'],
    options:['7','5','2'], correct:0, why:['The coefficient of z is x + y.', 'z 的系数为 x + y，即 7。']},
  {ask:['For g = (x + y)z + x, what is ∂g/∂x when z = −1?', 'g = (x + y)z + x，z = −1 时 ∂g/∂x 是多少？'],
    options:['−1','1','0'],correct:2,why:['Add the branch contributions −1 and 1.','汇合处的两项贡献为 −1 和 1，正好抵消。']},
  {ask:['Which derivative is largest at zero?', '以下哪一项在零点的导数最大？'],
    options:['Sigmoid(x)','tanh(x)','0.5x'],correct:1,why:['The slopes are 0.25, 1 and 0.5 respectively.','三项斜率依次为 0.25、1、0.5。']},
  {ask:['A = XW + b. X is 5 × 3, G = ∂L/∂A is 5 × 7. Which expression gives dW?', 'A = XW + b。X 的形状为 5 × 3，G = ∂L/∂A 为 5 × 7。哪项给出 dW？'],
    options:['GᵀX','XᵀG','XGᵀ'],correct:1,why:['XᵀG sums over the five samples and gives 3 × 7, the shape of W.', 'XᵀG 沿五个样本求和，结果是 3 × 7，与 W 同形。']},
  {ask:['G has rows [2, 1] and [−3, 4]. What is the shared bias gradient?', 'G 的两行为 [2, 1] 和 [−3, 4]。共享偏置的梯度是多少？'],
    options:['[−1, 5]','[3, 1]','[−0.5, 2.5]'],correct:0,why:['Sum along the sample axis. Any mean reduction is already included in G.', '沿样本轴求和。损失中的平均系数已包含在 G 中。']},
  {ask:['Mean cross-entropy, N = 4. The true class has probability 0.6. What is the gradient of its logit?', '平均交叉熵，N = 4。真实类别的预测概率为 0.6。损失对这个分数的梯度是多少？'],
    options:['−0.4','0.15','−0.1'],correct:2,why:['Subtract one at the true class, then divide by four.', '真实类别位置先减一，再除以四，即 (0.6 − 1) / 4。']},
  {ask:['A leaf already has grad = 3. A new forward pass contributes −1 via backward without clearing it. What is grad now?', '叶张量已有 grad = 3。没有清空梯度，新一轮前向和反向又贡献 −1。现在 grad 是多少？'],
    options:['−1','2','3'],correct:1,why:['Backward accumulates into the leaf gradient.', '反向传播会累加到已有的叶张量梯度上。']},
  {ask:['What does a symmetric central difference of ReLU at exactly zero return for h > 0?', '在 ReLU 的零点做对称中心差分，h > 0 时得到什么？'],
    options:['0.5','0','1'],correct:0,why:['The two values are h and 0. The quotient is h/(2h), even though there is no ordinary derivative at zero.', '两端取值分别为 h 和 0，所以商为 h/(2h)。零点处普通导数仍不存在。']},
]

export const cards: {front:Pair; back:Pair}[] = [
  {front:['Why do we need a nonlinear activation?','为什么需要非线性激活？'],back:['Two affine maps compose into another affine map. A nonlinear gate lets the active features vary with the input.','两个仿射变换可以合并为一个。非线性门控让不同输入开启不同的特征。']},
  {front:['What do addition and multiplication send backward?','加法与乘法分别怎样反传？'],back:['Addition copies the upstream derivative. Multiplication scales it by the opposite input.','加法复制上游梯度。乘法把上游梯度乘以另一个输入。']},
  {front:['When a value is used twice, what happens on the reverse pass?','同一个量被用了两次，反向时怎么办？'],back:['Add the contributions from both paths. For xz + x the derivative with respect to x is z + 1.','把两条路径的贡献相加。例如 xz + x 对 x 的导数为 z + 1。']},
  {front:['Why does a saturated Sigmoid slow learning?','Sigmoid 饱和为什么会减慢学习？'],back:['Near either tail, σ(1 − σ) approaches zero and suppresses the upstream gradient.','在两端，σ(1 − σ) 接近零，上游梯度被压小。']},
  {front:['Derive the three affine gradients given G.','已知 G，写出仿射层的三个梯度。'],back:['With row samples, dX = GWᵀ, dW = XᵀG and db = sum(G, axis=0).','样本按行放置时，dX = GWᵀ，dW = XᵀG，db = sum(G, axis=0)。']},
  {front:['Where is the mean applied in Softmax cross-entropy?','Softmax 交叉熵的平均系数加在哪里？'],back:['Start from G = (P − Y) / N. All earlier layers inherit this factor.','使用 G = (P − Y) / N。前面各层自然继承该因子。']},
  {front:['Does backward() update the weights?','backward() 会更新权重吗？'],back:['It accumulates gradients. The optimizer uses them to update weights in a separate step.','它负责累加梯度，优化器再单独使用这些梯度更新权重。']},
  {front:['Why can a correct gradient fail a numerical check?','正确的梯度为什么可能通不过数值检查？'],back:['Check float precision, step size, randomness and ReLU crossings before changing the derivative.','先检查数值精度、步长、随机性和扰动是否跨过 ReLU 零点。']},
]
