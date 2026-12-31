import type { Pair } from './lessons'

// One ungraded variation per recap. L2 has its own loss and metric cases.
export type Variation = {
  topic:Pair
  section:number
  question:Pair
  choices:[Pair,Pair,Pair]
  correct:0|1|2
  feedback:[Pair,Pair,Pair]
}

export const variations:Partial<Record<number,Variation>>={
  1:{
    topic:['Predict the input size','预测输入大小'],section:2,
    question:['A camera switches from RGB to grayscale. Both images are 8 × 8. How many numbers now describe one image before any padding?',
      '相机从 RGB 彩色切到单通道灰度，图片仍是 8 × 8。现在一张图有多少个输入数值？'],
    choices:[['8','8'],['64','64'],['192','192']],correct:1,
    feedback:[
      ['Eight counts one row. How many rows are there?','8 只数了一行。整张图有几行？'],
      ['There are 64 pixels and one value per pixel. Keeping the resolution fixed still lets the channel count change.','64 个像素，每个只存一个灰度值。图像高宽没变，通道数却从 3 变成了 1。'],
      ['192 counts three values per pixel. Check how many channels the new image has.','192 是每个像素仍存三个数时的结果。灰度图还需要分别存红、绿、蓝吗？'],
    ],
  },
  3:{
    topic:['Predict the next update','预测下一次更新'],section:3,
    question:['At w = 2 the gradient is 6. Plain SGD with a learning rate of 0.5 gives −1. Starting again from 2, what would a rate of 0.25 give?',
      'w 从 2 出发，梯度是 6。普通 SGD 用学习率 0.5 会走到 −1。重新从 2 出发，把学习率减半，权重会走到哪里？'],
    choices:[['−0.5','−0.5'],['3.5','3.5'],['0.5','0.5']],correct:2,
    feedback:[
      ['Halve the distance moved, not the final weight. The first update moved 3 units.','减半的是移动距离。第一次从 2 走到 −1，走了 3 个单位。'],
      ['That adds the gradient step. A positive gradient tells SGD to decrease the weight.','这个结果把更新量加上去了。梯度为正，普通 SGD 应往权重减小的方向走。'],
      ['The new step is 0.25 × 6 = 1.5. Subtract 1.5 from 2 and the weight stays above zero.','新步长为 0.25 × 6 = 1.5。从 2 减去 1.5 得到 0.5，这次没有越过零点。'],
    ],
  },
  4:{
    topic:['Trace two gradient paths','追踪两条梯度路径'],section:2,
    question:['A temperature x feeds two branches. The loss changes by +3 per unit of x through one branch and −2 through the other. What gradient reaches x?',
      '同一个温度读数 x 送进两条分支。沿第一条路径，损失对 x 的梯度是 +3，沿第二条是 −2。传回 x 的总梯度是多少？'],
    choices:[['1','1'],['−6','−6'],['3','3']],correct:0,
    feedback:[
      ['Both effects happen together. They partly cancel, leaving 3 − 2 = 1.','改变同一个 x 会同时影响两条路径，两份影响部分抵消，3 − 2 = 1。'],
      ['Multiply local derivatives along a single chain. These two numbers already describe separate paths.','同一条链上的局部导数才逐段相乘。这里两条路径各自的贡献已经算好了。'],
      ['This ignores the second branch. Changing x also changes that branch.','这个结果只算了第一条路径。改变 x 时，第二条路径也会跟着变化。'],
    ],
  },
  5:{
    topic:['Keep track of location','保留位置信息'],section:8,
    question:['A scanner must tell left from right. Its final feature map is either [6, 0] or [0, 6]. What can still distinguish them before a linear classifier?',
      '扫描仪要区分亮点在左还是在右。最后一张特征图只有两个位置，分别可能是 [6, 0] 或 [0, 6]。交给线性分类器之前，怎样处理还能区分左右？'],
    choices:[['Global mean','全局平均'],['Global maximum','全局最大值'],['Keep both positions in order','按原顺序保留两个位置']],correct:2,
    feedback:[
      ['Both averages are 3. The classifier would receive the same input.','两张图的平均值都是 3，分类器收到的输入完全一样。'],
      ['Both maxima are 6. The size of the peak alone cannot tell you where it was.','最大值都是 6。只留下峰值大小，就丢掉了它的位置。'],
      ['The classifier can weigh left and right differently. Weights [1, −1] give scores of 6 and −6.','分类器可以给左右两个位置不同的权重。用 [1, −1] 打分，两张图分别得到 6 和 −6。'],
    ],
  },
  6:{
    topic:['Diagnose unstable predictions','排查预测波动'],section:4,
    question:['A fixed image changes predictions when its batch neighbors change. The only batch-dependent layer is standard BatchNorm with saved running statistics. What should you check first at validation time?',
      '同一张图换了同批的其他图片，预测就变了。唯一会用到同批数据的层是保存了运行统计量的标准 BatchNorm。验证时先检查什么？'],
    choices:[['Learning rate','学习率'],['Whether eval() was called','是否调用了 eval()'],['Whether gradients were cleared','梯度是否清零']],correct:1,
    feedback:[
      ['The learning rate affects updates. Here the weights are fixed during prediction.','学习率影响参数更新。这里做预测时权重保持不变。'],
      ['In training mode the layer uses this batch. With eval() it uses the saved statistics. Change only the neighbors and compare again.','训练模式会用当前批次的统计量。切到 eval() 后使用保存的统计量，再只换同批图片做一次对照。'],
      ['Clearing gradients affects the next update. It does not change which statistics BatchNorm uses.','清梯度影响下一次更新，不能切换 BatchNorm 使用的统计量。'],
    ],
  },
  7:{
    topic:['Align a sequence target','对齐序列目标'],section:2,
    question:['A sensor model predicts the next reading. Given the sequence [12, 15, 11, 14], which target goes with the input prefix [12, 15]?',
      '传感器模型要预测下一次读数。完整记录是 [12, 15, 11, 14]。模型刚读完 [12, 15]，这一步的训练目标是多少？'],
    choices:[['11','11'],['15','15'],['14','14']],correct:0,
    feedback:[
      ['The targets are [15, 11, 14] for inputs [12, 15, 11]. At the second step, compare the prediction with 11.','输入 [12, 15, 11] 对应目标 [15, 11, 14]，第二步用 11 检验预测。'],
      ['15 is already in the input. Predicting it would reward copying the current reading.','15 已经读到了。把它当作目标，模型照抄当前读数就能得分。'],
      ['14 is two steps ahead. Which reading comes immediately after 15?','14 是两步以后的值。紧挨在 15 后面的读数是什么？'],
    ],
  },
  8:{
    topic:['Test for future information','检验是否偷看未来'],section:4,
    question:['A decoder in deterministic evaluation scores the next token at each position. Only token 4 changes, yet the scores at position 2 change. Positions start at 1. What should you investigate?',
      '解码器在确定性推理下为每个位置计算下一词分数。位置从 1 开始，只改第 4 个词，第 2 个位置的分数却变了。先查什么？'],
    choices:[['Too few heads','注意力头太少'],['A path to future tokens','是否有路径能读到后面的词'],['Vocabulary too small','词表太小']],correct:1,
    feedback:[
      ['Each head should obey the same time boundary. Adding heads cannot repair a missing mask.','每个头都要遵守同一条时间边界。增加头数修不好漏掉的掩码。'],
      ['Position 2 may use only positions 1 and 2. Inspect the mask in every layer and compare the first three rows before and after the edit.','第 2 个位置只能读前两个词。检查每一层的掩码，再对比改词前后的前三行分数，它们都应保持不变。'],
      ['Vocabulary size affects the number of scores. It cannot explain a dependency on a future word.','词表大小决定输出多少个分数，解释不了为什么未来的词能影响前面的分数。'],
    ],
  },
  11:{
    topic:['Compare two training setups','对比两种训练配置'],section:1,
    question:['Two devices each process 8 images per update, without accumulation. You switch to four devices and want the same total per update. How many images per device?',
      '两台设备原来每台每次更新处理 8 张图，不做梯度累积。换成四台设备，每次更新的总图片数要保持不变。每台应处理几张？'],
    choices:[['16','16'],['8','8'],['4','4']],correct:2,
    feedback:[
      ['16 is the old total across devices. Split that total among the four devices.','16 是原来两台设备合起来的总数。现在要把它分给四台设备。'],
      ['Keeping 8 per device would double the total to 32.','每台仍然处理 8 张，总数就会翻倍到 32 张。'],
      ['2 × 8 and 4 × 4 both give 16 images per update.','原来 2 × 8，现在 4 × 4，每次更新都用 16 张图。'],
    ],
  },
}
