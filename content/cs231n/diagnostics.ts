import type { Pair } from './lessons'

export type Diagnostic = {
  lessons:[number,number]
  sections:[number,number|'assignment'] // One-based destinations, in lesson order.
  needs?:'metrics'|'memory'|'scaling'
  requiresCode?:number
  title:Pair
  problem:Pair
  check:Pair
  followUp:Pair
}

export const diagnostics:Diagnostic[]=[
  {
    lessons:[1,2],sections:[3,4],
    title:['Same shape, different pixels','形状相同，像素错位'],
    problem:['A linear image classifier works in training but fails after export. Both paths flatten a 2 × 2 RGB image to 12 values. Training uses HWC, serving uses CHW. Design a single-pixel test before touching the weights.',
      '线性图像分类器训练正常，导出后预测却变了。两边都把 2 × 2 的 RGB 图像展平成 12 个数，训练用 HWC，推理用 CHW。先不动权重，怎样用一个像素定位问题？'],
    check:['Light up only the top-right red channel. Its zero-based index is 3 in HWC and 1 in CHW. This pairs the same pixel with different weights (rows of W in XW, columns in Wx). Transpose to the training layout before flattening and compare logits on identical normalized input.',
      '只点亮右上角像素的红色通道。从零开始计数，HWC 的下标是 3，CHW 是 1。同一像素对应的权重变了，在 XW 写法中换了 W 的行，在 Wx 写法中换了 W 的列。展平前先转回训练布局，用相同的归一化输入逐项核对 logits。'],
    followUp:['Why might a solid gray test image hide this bug?','为什么纯灰色测试图可能漏掉这个错误？'],
  },
  {
    lessons:[3,4],sections:[5,7],requiresCode:4,
    title:['Eight examples refuse to fit','八个样本都拟合不了'],
    problem:['A two-layer network passes a gradient check but cannot memorize eight fixed examples with consistent labels. The optimizer tracks the parameter objects it was given. You then replaced the classifier. How can one update distinguish a broken graph from a stale optimizer?',
      '两层网络通过梯度检查，却记不住标签一致的固定八样本。优化器记住的是创建时交给它的那组参数。之后你换了分类头。如何用一次更新区分计算图断开和优化器仍持有旧参数？'],
    check:['Clear model gradients, clone the new weights and run backward once. A missing gradient suggests a disconnected path or frozen parameter. If the gradient is nonzero, check the learning rate and identity of each optimizer parameter, then measure the weight delta. Rebuild the groups with the new head and repeat the same step.',
      '清空模型梯度，复制新权重，再反传一次。梯度缺失时查断图和冻结参数。梯度非零时核对学习率和优化器参数对象的身份，再测量更新前后的权重差。让参数组包含新分类头，用同一批数据重试。'],
    followUp:['Why might two parameters with identical shapes still be different optimizer targets?','两个同形状的参数为什么仍可能指向不同的更新对象？'],
  },
  {
    lessons:[3,6],sections:[9,4],
    title:['Validation loss drifts upward','验证损失持续升高'],
    problem:['Training accuracy climbs while validation loss rises. Repeated evaluation of one fixed batch also gives different logits. Which test comes before stronger regularization?',
      '训练准确率持续上升，验证损失却越来越高。同一批验证样本重复推理，logits 也会变。加强正则化之前，先做什么对照？'],
    check:['Freeze the inputs and checkpoint. Call eval(), disable gradient recording and repeat the forward pass. Check that dropout is off and BatchNorm running statistics stay fixed. Then compare checkpoints on the same validation set and inspect high-confidence mistakes.',
      '固定输入与检查点，调用 eval() 并关闭梯度记录，重复前向。确认 Dropout 关闭、BatchNorm 的运行统计量不再更新。再用同一验证集比较多个检查点，检查高置信度错例。'],
    followUp:['Would disabling gradient recording alone freeze dropout?','单独关闭梯度记录能关掉 Dropout 吗？'],
  },
  {
    lessons:[7,8],sections:[2,4],
    title:['Low loss, poor generation','损失很低，生成很差'],
    problem:['A decoder has near-zero training loss but repeats the prompt during generation. How would you test label alignment and future leakage separately, before changing temperature?',
      '解码器训练损失接近零，生成时却只会重复提示词。调整温度前，如何分别排查标签错位与未来信息泄漏？'],
    check:['Print input and target IDs for a short nonrepeating sequence. Check the one-token shift and valid positions against hand-written targets using nonuniform scores. In evaluation mode perturb only the suffix and compare prefix logits. A change at earlier positions exposes a path to future tokens.',
      '打印一条无重复短序列的输入和目标编号。手写下一词标签，用非均匀分数核对错位切片与有效位置。在评估模式下只改后缀，对比前缀 logits。较早位置的输出若随之改变，说明存在读取未来信息的路径。'],
    followUp:['Why would uniform logits fail to expose the wrong targets?','为什么均匀 logits 发现不了标签错位？'],
  },
  {
    lessons:[6,11],sections:[3,2],
    title:['One batch, two updates','同一批数据，两种更新'],
    problem:['A single GPU and two data replicas start from identical weights and use the same global batch. Gradient averaging is correct, yet a CNN with BatchNorm takes a different first step. What would you compare before the optimizer runs?',
      '单卡和两个数据副本从同一组权重出发，使用相同的全局批次。梯度平均没错，含 BatchNorm 的 CNN 第一步更新却不同。优化器执行前先比较什么？'],
    check:['Match data order, reduction and random layers. Compare activations around BatchNorm. In training, each replica uses local batch statistics even at momentum=0. For a control, set just the BN layers to eval() with identical running statistics and keep gradients enabled. Alternatively, synchronize training batch statistics across replicas. Compare gradients again.',
      '对齐数据顺序、损失归约和随机层，比较 BatchNorm 前后的激活。训练时即便设 momentum=0，各副本仍用局部批统计量。做对照时让两边的 BN 层使用相同的运行统计量，只将这些层切到 eval()，保持梯度记录。也可以在训练时跨副本同步批统计量，再比较梯度。'],
    followUp:['Why does averaging gradients after backward fail to reconstruct the original forward pass?','为什么反传后平均梯度无法还原原来的前向过程？'],
  },
  {
    lessons:[8,11],sections:[9,8],needs:'memory',
    title:['Longer sequences run out of memory','序列翻倍后显存不足'],
    problem:['At fixed batch size and width, doubling sequence length causes an out-of-memory error in dense attention training. Which tensors grow fourfold? Which intervention would you test first?',
      '批大小和宽度固定，序列长度翻倍后，稠密注意力训练出现显存不足。哪些张量会变为四倍？先验证哪一种改法？'],
    check:['A materialized T × T score matrix per head grows fourfold. Per-token activations double and parameter state stays fixed. Measure the peak around attention. Test a tiled attention implementation if scores dominate. If other saved activations dominate, try checkpointing or a smaller microbatch with accumulation.',
      '显式保存的每头 T × T 分数矩阵增至四倍，按词元存的激活约翻倍，参数状态不变。先测注意力前后的显存峰值。若分数矩阵占主导，试用分块注意力。若其他留存激活占主导，试用重算，或减小微批并累积梯度。'],
    followUp:['Does avoiding a full score matrix also eliminate quadratic arithmetic?','避免保存整张分数矩阵，能同时消除平方级计算量吗？'],
  },
  {
    lessons:[4,5],sections:[2,7],requiresCode:5,
    title:['A shared pixel loses a gradient','重叠窗口漏掉了一份梯度'],
    problem:['Slide a width-two window over [1, 3, 2] at stride one, without padding. Try a convolution with kernel [1, 1], then try max pooling on the same input. Sum the two outputs in each experiment. Both backward passes report a gradient of 1 at the middle pixel. How would you check it?',
      '在 [1, 3, 2] 上用宽度为 2 的窗口，步幅为 1，不填充。分别对原输入做卷积核为 [1, 1] 的卷积和最大池化，每次把两个输出相加。两次反传都得到中间像素的梯度为 1。怎样核对？'],
    check:['The middle pixel contributes to both convolution outputs and wins both pooling windows. Each path contributes 1, so both input gradients at the center should be 2. Perturb the center by ±0.01 and check the central difference. If it gives 2, trace the writes to that pixel and accumulate overlapping contributions.',
      '中间像素参与两次卷积，也在两个池化窗口中胜出。每条路径贡献 1，两次实验的中心梯度都应为 2。对中间值做 ±0.01 扰动，计算中心差分。如果得到 2，逐次检查写回这个像素的操作，重叠处应累加贡献。'],
    followUp:['Replace 3 with 0. Which of the two center gradients changes, and why?','把 3 换成 0。哪种操作的中心梯度会改变？为什么？'],
  },
  {
    lessons:[2,6],sections:[7,'assignment'],needs:'metrics',
    title:['High accuracy, no positives found','高准确率却漏掉所有正例'],
    problem:['A binary classifier predicts negative for all 100 validation images, including five positives. The team reports 95% accuracy and standardized the images before splitting the data. How would you separate a misleading metric from possible leakage?',
      '二分类器把 100 张验证图全部判为负类，其中有 5 张正例。团队报告准确率为 95%，还在划分数据前做了标准化。怎样分别检查指标误导和数据泄漏？'],
    check:['The all-negative baseline also gets 95% accuracy. Positive recall is 0/5. Inspect the confusion matrix and the scores near the threshold. Check which images determined the normalization statistics. With the split fixed, perturb only validation pixels and refit preprocessing. If training inputs change, fit statistics on training data alone and rerun both splits with those statistics.',
      '全部猜负也能达到 95% 准确率，正类召回率为 0/5。先查混淆矩阵和阈值附近的分数。再查归一化统计量来自哪些图。固定划分，只改变验证图的像素，重新拟合预处理。若训练输入随之改变，改为只用训练集估计统计量，再用同一组统计量重新处理两边并复跑。'],
    followUp:['If the preprocessing check passes, which split should you use to select a new threshold?','若预处理检查通过，该用哪个数据集选择新阈值？'],
  },
  {
    lessons:[3,11],sections:[3,12],needs:'scaling',
    title:['Clipping depends on the loss scale','裁剪结果随损失缩放倍数改变'],
    problem:['Two equally sized microbatches form one optimizer step. With a fixed scale of 128, the accumulated gradient norm is 256 before unscaling. Clipping at 1 and then unscaling gives a norm near 0.008. What should you compare with an FP32 run?',
      '两个等大的微批组成一次更新。固定损失缩放倍数为 128，累积后、还原前的梯度范数为 256。先按上限 1 裁剪再还原，范数约为 0.008。该怎样和 FP32 对照？'],
    check:['Use identical weights and examples with stochastic layers off. Give each microbatch mean half the weight and keep the scale fixed. After both backward passes, unscale once and compare the norm of 2 with FP32. Then clip to 1. Clipping first leaves only 1/128. Advance a per-update schedule only when the optimizer actually steps.',
      '固定权重和样本，关闭随机层。两个微批的平均损失各占一半，累积期间保持缩放倍数不变。两次反传完成后统一还原一次，先核对范数 2 与 FP32 结果，再裁剪到 1。先裁剪再还原只剩 1/128。按更新次数计的学习率调度器应在优化器实际更新后才前进一步。'],
    followUp:['How should you weight the two means if the batches contain different numbers of valid tokens?','如果两个微批的有效词元数不同，两个均值应怎样加权？'],
  },
]
