import type { ChapterSection } from '../chapter'
import type { Pair } from '../lessons'

export const basics:ChapterSection[]=[
  {
    label:['Batch','批次'],heading:['What does one batch contain?','一次喂给网络什么？'],
    intro:['Read the printed grid of zeros and ones. Two bright columns mean vertical (0), two bright rows mean horizontal (1). Predict the label before checking it.',
      '看第 1 步打印的 0 和 1。两列亮起来是竖条（0），两行亮起来是横条（1）。先猜标签，再核对。'],
    blocks:[],tip:['Each image keeps its own label when shuffled. A separate seed creates 18 new images for validation.',
      '打乱顺序时，每张图片和标签一起移动。另用一个种子生成 18 张新图，留作验证。'],
  },{
    label:['Scores','分数'],heading:['How do pixels turn into a decision?','像素怎样变成分类分数？'],
    intro:['Follow one image. The network looks for local patterns, then combines eight clues to score the two directions.',
      '跟着一张图走。网络先找局部图案，再综合八种线索，分别给横竖两个方向打分。'],
    blocks:[],tip:['Step 2 checks for 8 × 2 scores and 106 parameters. If you see only 8 numbers, look for an early argmax.',
      '第 2 步应输出 8 × 2 个分数，模型共 106 个参数。若只剩 8 个数，检查是否过早取了 argmax。'],
  },{
    label:['Update','更新'],heading:['Which line changes the weights?','哪一行让模型学了一步？'],
    intro:['Repeat one batch 40 times. This checks whether the model can learn these eight images. What would happen if you skipped step()?',
      '把同一批图练 40 次，检查模型能否学会这 8 张图。猜猜跳过 step() 会怎样。'],
    blocks:[],tip:['Expect the final loss below the first. If weights stay put, check gradients, the parameters passed to Adam and step(). Generalization needs new images.',
      '第 3 步最后一次损失应低于第一次。权重没动就查梯度、交给 Adam 的参数和 step()。能否举一反三还要用新图检验。'],
  },{
    label:['Validate','验证'],heading:['Which weights would you keep?','训练完该留哪一轮？'],
    intro:['Start fresh and train on all 64 images for six epochs. Rank snapshots by validation cross-entropy (CE). Accuracy can stay flat while correct predictions become more confident.',
      '重新初始化，用全部 64 张图练六轮。按验证交叉熵（CE）最低选模型。即使准确率不变，正确类别的概率提高也能让损失下降。'],
    blocks:[],tip:['Step 4 reloads the best weights from memory and checks the loss. To keep a file, run torch.save(best, "stripes.pt") with an unused filename. Full training recovery is optional.',
      '第 4 步从内存重载最佳权重，核对损失。要留文件，可换一个未使用的文件名执行 torch.save(best, "stripes.pt")。断点续训放在选学。'],
  },
]

// Match the actual notebook lines so the walkthrough and download stay together.
export const walkthrough:{line:string;explain:Pair}[][]=[
  [
    {line:'train = DataLoader',explain:['The dataset pairs images and labels. Shuffle the 64 pairs and pack eight at a time.','把 64 对图像和标签打乱，每次取 8 对，一轮有 8 批。']},
    {line:'valid = DataLoader',explain:['Keep validation in a fixed order. Leave the short batch in.','验证时保持固定顺序，最后不够一批也留下。']},
    {line:'images, labels =',explain:['One batch gives [8,1,8,8] (images, channels, height, width) and [8] integer labels.','这一批有 [8,1,8,8] 的图像（张数、通道、高、宽）和 [8] 的整数标签。']},
  ],[
    {line:'nn.Conv2d',explain:['Eight filters scan each image. Padding keeps the grid at 8 × 8. Output [8,8,8,8].','8 个滤波器分别扫过图像。填充让宽高不变，输出 [8,8,8,8]。']},
    {line:'nn.BatchNorm2d',explain:['Normalize each channel, then clip negative values to zero. Shape stays fixed.','按通道归一化，再把负数截成零。形状不变。']},
    {line:'nn.AdaptiveAvgPool2d',explain:['Average each map to one value, then flatten [8,8,1,1] to [8,8].','每张特征图取一个均值，再把 [8,8,1,1] 展成 [8,8]。']},
    {line:'nn.Linear',explain:['Turn eight features into two raw scores per image. Output [8,2].','每张图的 8 个特征变成 2 个原始分数，输出 [8,2]。']},
    {line:'criterion =',explain:['Cross-entropy takes these scores and the correct class IDs. A lower probability for the correct class costs more.','交叉熵接收原始分数和正确类别编号。正确类别的概率越低，惩罚越大。']},
  ],[
    {line:'optimizer =',explain:['Create Adam once for this model. The learning rate 0.03 controls the update scale. Inside update, net and opt refer to this model and optimizer.','为当前模型创建一次 Adam，学习率 0.03 控制更新幅度。传入 update 后，模型叫 net，优化器叫 opt。']},
    {line:'opt.zero_grad',explain:['Clear the previous gradients. Otherwise backward adds to them.','清掉上次的梯度。否则这次反传会在旧梯度上累加。']},
    {line:'scores = net',explain:['Forward pass. The current weights produce two scores per image.','前向计算。用当前权重给每张图打两个分。']},
    {line:'loss = criterion',explain:['Compare scores [8,2] with labels [8]. The batch mean is a single number.','把 [8,2] 的分数与 [8] 的标签对照，得到一个批平均损失。']},
    {line:'loss.backward',explain:['Work backwards from loss. Each trainable weight receives its gradient in .grad.','从损失往回算，每个参与计算的可训练权重在 .grad 中收到梯度。']},
    {line:'opt.step',explain:['Adam uses these gradients and its history to update the parameters it owns.','Adam 用这些梯度和历史记录，更新交给它管理的参数。']},
  ],[
    {line:'model.train()',explain:['At the start of every epoch switch BN back to batch statistics and update its running estimates.','每轮开头切回训练模式，让 BN 使用当前批统计量并更新运行统计量。']},
    {line:'update(model, optimizer',explain:['Use each training batch once. A full pass gives eight updates.','每批训练图和标签一起送入 update。走完一轮，共更新八次。']},
    {line:'@torch.no_grad',explain:['Skip recording a gradient graph during evaluation. This alone leaves BN in its current mode.','验证时省去梯度记录。此操作不会切换 BN 的模式。']},
    {line:'net.eval()',explain:['Use stored BN statistics and stop updating them. This also disables dropout in models that use it.','BN 改用积累的统计量，并停止更新。若模型里有 Dropout，也会在这里关掉。']},
    {line:'total +=',explain:['Undo the batch mean before summing. Divide by all 18 images so each has equal weight.','把每批平均值乘回张数再累加，最后除以 18，每张图才占一样的权重。']},
    {line:'hits +=',explain:['Pick the highest scoring class in each row and count correct labels.','每行找分数最高的类别，数一数猜对了几张。']},
    {line:'best = deepcopy',explain:['Copy the weights and BN buffers when validation loss improves. Later steps would change a shallow snapshot.','验证损失创新低就复制当时的权重和 BN 统计量。浅拷贝里的张量还会随训练改变。']},
    {line:'torch.save',explain:['Serialize that snapshot into a memory buffer, then rewind it before loading.','把快照写进内存缓冲区。读取前先把指针移回开头。']},
    {line:'saved.load_state_dict',explain:['Load it into a fresh copy of the same architecture. Rerun validation and compare with the best loss.','把快照载入结构相同的新模型，再次验证，核对能否复现最低损失。']},
  ],
]
