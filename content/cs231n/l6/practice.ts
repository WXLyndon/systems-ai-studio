import type { Card, Question } from '../chapter'

export const questions:Question[] = [
  {ask:['If F′(x) = −0.3, what is the derivative of x + F(x)?','若 F′(x) = −0.3，x + F(x) 的导数是多少？'],options:['−0.3','1.3','0.7'],correct:2,
    why:['The identity path contributes 1. Add −0.3.','恒等路径贡献 1，再加上 −0.3。']},
  {ask:['Two stride-one 3 × 3 convolutions at constant width C use how many weights without bias?','两个等宽 C、步幅为 1、无偏置的 3 × 3 卷积共有多少权重？'],options:['18C²','25C²','9C²'],correct:0,
    why:['Each layer uses nine spatial taps for each channel pair.','每层的每对输入输出通道有 9 个空间权重。']},
  {ask:['For input (4,8,6,6), how many values determine one BatchNorm2d channel mean?','输入为 (4,8,6,6)，BatchNorm2d 每个通道的均值由多少个值决定？'],options:['36','144','288'],correct:1,
    why:['Reduce over N, H and W. 4 × 6 × 6 = 144.','沿 N、H、W 统计。4 × 6 × 6 = 144。']},
  {ask:['For [1,3,5,7], what variance enters the training normalization denominator before epsilon?','对 [1,3,5,7]，训练归一化在加 ε 之前采用的方差为几？'],options:['20/3','20','5'],correct:2,
    why:['Divide the sum of squared deviations by four. The buffer update uses 20/3.','离差平方和除以 4。更新运行缓冲区时才用 20/3。']},
  {ask:['For (B,T,D), which axes does LayerNorm(D) reduce?','形状为 (B,T,D) 时，LayerNorm(D) 沿哪些轴统计？'],options:['D','B, T','T, D'],correct:0,
    why:['Each token has an independent set of statistics over its features.','每个词元在自己的特征维上单独统计。']},
  {ask:['With p = 0.5, what value replaces a retained input of 3 in training Dropout?','训练时 p = 0.5，Dropout 保留下来的输入 3 会变成多少？'],options:['1.5','3','6'],correct:2,
    why:['Divide by the keep probability 0.5 so the expected output remains 3.','除以保留概率 0.5，输出期望仍为 3。']},
  {ask:['To map (N,16,32,32) to (N,32,16,16), which shortcut fits?','从 (N,16,32,32) 到 (N,32,16,16)，哪种捷径满足形状要求？'],options:['Identity','Conv 1×1, 16→32, S=2','Pool 2×2, S=2'],correct:1,
    why:['Pooling halves spatial size but keeps 16 channels. The projection also changes width.','池化只会减半空间尺寸，通道仍为 16。投影还能改变通道数。']},
  {ask:['Frozen backbone weights, drifting BN buffers. What should follow model.train() to keep the backbone fixed?','已冻结骨干参数，但 BN 缓冲区仍在变化。model.train() 之后还需要哪一步？'],options:['backbone.eval()','optimizer.zero_grad()','loss.detach()'],correct:0,
    why:['Changing the backbone mode prevents BN updates. Parameter gradients and buffer updates are separate.','切换骨干模式可以阻止 BN 更新。参数梯度与缓冲区更新互相独立。']},
  {ask:['Only one output has nonzero dy. Which inputs can receive dx in training BN on N × D?','对 N × D 的训练态 BN，只有一个输出的 dy 非零，哪些输入可能收到梯度？'],options:['Same row','Same feature across samples','All features'],correct:1,why:['Mean and variance link the samples in that feature.','同一特征的均值与方差连接不同样本。']},
  {ask:['A unit survives inverted dropout with drop rate 0.25 and dy = 3. What is dx?','丢弃率 0.25 的反向缩放式 Dropout 保留了一个单元，dy = 3。dx 是多少？'],options:['3','0','4'],correct:2,why:['Reuse the mask and divide by 0.75.','复用掩码并除以保留率 0.75。']},
]

export const cards:Card[] = [
  {front:['How do Inception and ResNet merge branches?','Inception 和 ResNet 分别如何合并分支？'],back:['Inception concatenates channels. ResNet adds aligned tensors.','Inception 拼接通道，ResNet 把对齐的张量相加。']},
  {front:['Why put 1 × 1 before 3 × 3?','为什么在 3 × 3 前使用 1 × 1？'],back:['Reducing width lowers the cost of spatial mixing. Check the projection cost too.','压低通道数以降低空间混合的成本，同时别漏掉投影本身的代价。']},
  {front:['Which axes are shared by BatchNorm2d?','BatchNorm2d 统计哪些轴？'],back:['Each channel pools N × H × W values.','每个通道汇集 N × H × W 个值。']},
  {front:['What changes between train and eval?','训练与推理模式有何不同？'],back:['Default BN switches to running statistics. Dropout becomes identity. Gradient recording is independent.','默认 BN 改用运行统计量，Dropout 变为恒等映射，梯度记录单独控制。']},
  {front:['How do you normalize each token independently?','如何独立归一化每个词元？'],back:['Use LayerNorm(D) on a tensor with the hidden dimension D last.','将隐藏维 D 放在最后，使用 LayerNorm(D)。']},
  {front:['Can a residual gradient vanish?','残差块的梯度能消失吗？'],back:['Yes. The branch can cancel the shortcut or a subsequent gate can close.','可以。分支可能与捷径抵消，后续激活也可能截断梯度。']},
  {front:['What happens when a projection block has zero residual?','投影块的残差为零时，输出是什么？'],back:['The pre-activation output is P(x), with the projected shape.','激活前输出为 P(x)，形状取决于投影。']},
  {front:['What must you check after unfreezing a stage?','解冻一个阶段后要检查什么？'],back:['Gradients, module modes, optimizer membership and learning rate.','检查梯度、模块模式、优化器参数组和学习率。']},
  {front:['Which reductions change between BN and LN on N × D?','N × D 的 BN 与 LN 反传有哪些归约轴不同？'],back:['For dx, average g and g·z across N for BN and D for LN. Sum dy·z and dy across N for both affine gradients.','求 dx 时，BN 沿 N、LN 沿 D 平均 g 和 g·z。两者的仿射梯度都沿 N 累加 dy·z 和 dy。']},
  {front:['Why freeze a dropout mask during gradient checks?','检查 Dropout 梯度时为什么要固定掩码？'],back:['Both perturbations and backward must use the same sampled function. A dropped input gets zero gradient.','两次扰动和反传必须使用同一个抽样函数。被丢弃的输入梯度为零。']},
]
