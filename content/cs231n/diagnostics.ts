import type { Pair } from './lessons'

export type Diagnostic = {
  lessons:number[]
  title:Pair
  problem:Pair
  check:Pair
  followUp:Pair
}

export const diagnostics:Diagnostic[]=[
  {
    lessons:[1,2],
    title:['Same shape, different pixels','形状相同，像素错位'],
    problem:['A linear image classifier works in training but fails after export. Both paths flatten a 2 × 2 RGB image to 12 values. Training uses HWC, serving uses CHW. Design a single-pixel test before touching the weights.',
      '线性图像分类器训练正常，导出后预测却变了。两边都把 2 × 2 的 RGB 图像展平成 12 个数，训练用 HWC，推理用 CHW。先不动权重，怎样用一个像素定位问题？'],
    check:['Light up only the top-right red channel. Its zero-based index is 3 in HWC and 1 in CHW. This pairs the same pixel with different weights (rows of W in XW, columns in Wx). Transpose to the training layout before flattening and compare logits on identical normalized input.',
      '只点亮右上角像素的红色通道。从零开始计数，HWC 的下标是 3，CHW 是 1。同一像素对应的权重变了，在 XW 写法中换了 W 的行，在 Wx 写法中换了 W 的列。展平前先转回训练布局，用相同的归一化输入逐项核对 logits。'],
    followUp:['Why might a solid gray test image hide this bug?','为什么纯灰色测试图可能漏掉这个错误？'],
  },
  {
    lessons:[3,4],
    title:['Eight examples refuse to fit','八个样本都拟合不了'],
    problem:['A two-layer network passes a gradient check but cannot memorize eight fixed examples with consistent labels. The classifier was replaced after building the optimizer. How can one update distinguish a broken graph from a stale optimizer?',
      '两层网络通过梯度检查，却记不住标签一致的固定八样本。分类头在创建优化器后被替换了。如何用一次更新区分计算图断开和优化器仍持有旧参数？'],
    check:['Clear model gradients, clone the new weights and run backward once. A missing gradient suggests a disconnected path or frozen parameter. If the gradient is nonzero, check the learning rate and identity of each optimizer parameter, then measure the weight delta. Rebuild the groups with the new head and repeat the same step.',
      '清空模型梯度，复制新权重，再反传一次。梯度缺失时查断图和冻结参数。梯度非零时核对学习率和优化器参数对象的身份，再测量更新前后的权重差。让参数组包含新分类头，用同一批数据重试。'],
    followUp:['Why might two parameters with identical shapes still be different optimizer targets?','两个同形状的参数为什么仍可能指向不同的更新对象？'],
  },
  {
    lessons:[3,6],
    title:['Validation loss drifts upward','验证损失持续升高'],
    problem:['Training accuracy climbs while validation loss rises. Repeated evaluation of one fixed batch also gives different logits. Which test comes before stronger regularization?',
      '训练准确率持续上升，验证损失却越来越高。同一批验证样本重复推理，logits 也会变。加强正则化之前，先做什么对照？'],
    check:['Freeze the inputs and checkpoint. Call eval(), disable gradient recording and repeat the forward pass. Check that dropout is off and BatchNorm running statistics stay fixed. Then compare checkpoints on the same validation set and inspect high-confidence mistakes.',
      '固定输入与检查点，调用 eval() 并关闭梯度记录，重复前向。确认 Dropout 关闭、BatchNorm 的运行统计量不再更新。再用同一验证集比较多个检查点，检查高置信度错例。'],
    followUp:['Would disabling gradient recording alone freeze dropout?','单独关闭梯度记录能关掉 Dropout 吗？'],
  },
  {
    lessons:[7,8],
    title:['Low loss, poor generation','损失很低，生成很差'],
    problem:['A decoder has near-zero training loss but repeats the prompt during generation. How would you test label alignment and future leakage separately, before changing temperature?',
      '解码器训练损失接近零，生成时却只会重复提示词。调整温度前，如何分别排查标签错位与未来信息泄漏？'],
    check:['Print input and target IDs for a short nonrepeating sequence. Check the one-token shift and valid positions against hand-written targets using nonuniform scores. In evaluation mode perturb only the suffix and compare prefix logits. A change at earlier positions exposes a path to future tokens.',
      '打印一条无重复短序列的输入和目标编号。手写下一词标签，用非均匀分数核对错位切片与有效位置。在评估模式下只改后缀，对比前缀 logits。较早位置的输出若随之改变，说明存在读取未来信息的路径。'],
    followUp:['Why would uniform logits fail to expose the wrong targets?','为什么均匀 logits 发现不了标签错位？'],
  },
  {
    lessons:[6,11],
    title:['One batch, two updates','同一批数据，两种更新'],
    problem:['A single GPU and two data replicas start from identical weights and use the same global batch. Gradient averaging is correct, yet a CNN with BatchNorm takes a different first step. What would you compare before the optimizer runs?',
      '单卡和两个数据副本从同一组权重出发，使用相同的全局批次。梯度平均没错，含 BatchNorm 的 CNN 第一步更新却不同。优化器执行前先比较什么？'],
    check:['Match data order, reduction and random layers. Compare activations around BatchNorm. In training, each replica uses local batch statistics even at momentum=0. For a control, set just the BN layers to eval() with identical running statistics and keep gradients enabled. Alternatively, synchronize training batch statistics across replicas. Compare gradients again.',
      '对齐数据顺序、损失归约和随机层，比较 BatchNorm 前后的激活。训练时即便设 momentum=0，各副本仍用局部批统计量。做对照时让两边的 BN 层使用相同的运行统计量，只将这些层切到 eval()，保持梯度记录。也可以在训练时跨副本同步批统计量，再比较梯度。'],
    followUp:['Why does averaging gradients after backward fail to reconstruct the original forward pass?','为什么反传后平均梯度无法还原原来的前向过程？'],
  },
  {
    lessons:[8,11],
    title:['Longer sequences run out of memory','序列翻倍后显存不足'],
    problem:['At fixed batch size and width, doubling sequence length causes an out-of-memory error in dense attention training. Which tensors grow fourfold? Which intervention would you test first?',
      '批大小和宽度固定，序列长度翻倍后，稠密注意力训练出现显存不足。哪些张量会变为四倍？先验证哪一种改法？'],
    check:['A materialized T × T score matrix per head grows fourfold. Per-token activations double and parameter state stays fixed. Measure the peak around attention. Test a tiled attention implementation if scores dominate. If other saved activations dominate, try checkpointing or a smaller microbatch with accumulation.',
      '显式保存的每头 T × T 分数矩阵增至四倍，按词元存的激活约翻倍，参数状态不变。先测注意力前后的显存峰值。若分数矩阵占主导，试用分块注意力。若其他留存激活占主导，试用重算，或减小微批并累积梯度。'],
    followUp:['Does avoiding a full score matrix also eliminate quadratic arithmetic?','避免保存整张分数矩阵，能同时消除平方级计算量吗？'],
  },
]
