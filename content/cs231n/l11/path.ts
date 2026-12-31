import type { LecturePath } from '../chapter'

export const path:LecturePath={
  goal:['Optional after L8. Compare a slow training step with a model that cannot fit. Try the batch and precision controls. The Tiny project runs on CPU without this lecture.',
    'L8 后选修。先分清训练太慢和模型装不下，再动手试批大小和精度。Tiny 基础实践在 CPU 上就能完成，可直接跳过本讲。'],
  flow:[['Copies','分样本'],['Sync','同步梯度'],['Memory','显存'],['Split','分工'],['Precision','精度']],
  checks:[
    {section:1,question:['Two copies each read three examples in two rounds. How many examples per update?','两份模型各自每轮读 3 个样本，累积两轮。一次更新用几个样本？'],
      answer:['Twelve. Two devices splitting one matrix would still count as one copy.','2 × 3 × 2 = 12。若两卡只在合算同一块矩阵，则只算一份模型。']},
    {section:2,question:['Equal batches give gradients 1 and 5. What should each copy use?','等大批次的平均梯度分别为 1 和 5。两边各用什么更新？'],
      answer:['Both use the synchronized mean 3. Starting from the same state keeps them aligned.','都用同步后的平均梯度 3。从相同状态出发，更新后仍一致。']},
    {section:5,question:['Weights alone exceed memory. Will a batch of one solve it?','单是权重就超出显存。把批大小降到 1 能解决吗？'],
      answer:['No. That mostly reduces activations. Try distributing the weights.','不能。这样主要减少激活，可以考虑分摊权重。']},
    {section:6,question:['One layer is too wide. Would you split images, layers or that matrix?','单独一层就太宽。该分图片、分层还是分这层的矩阵？'],
      answer:['Split the matrix with tensor parallelism. A pipeline can separate groups of layers.','用张量并行拆矩阵。按层分组则适合流水线并行。']},
    {section:12,question:['Can scaling recover a gradient already rounded to zero?','已经舍入成 0 的梯度还能靠放大恢复吗？'],
      answer:['Zero stays zero. Scale the loss before backward and undo the scale before clipping.','零乘多少仍是零。应在反传前放大损失，裁剪前还原梯度。']},
  ],
  recall:['Explain how to speed up a job, what the devices share and how to cope with a memory limit.','说说怎样给训练提速、设备之间要交换什么、显存不足时可以怎么做。'],
  summary:[
    {term:['Data','数据并行'],text:['Copies process different inputs and share gradients before stepping.','副本处理不同输入，同步梯度后再更新。']},
    {term:['Memory','显存'],text:['Separate weights, gradients, optimizer state and activations. Split operations or layers if needed.','分清权重、梯度、优化器状态和激活。需要时可拆算子或分层。']},
    {term:['Precision','精度'],text:['Lower precision saves space but can lose small numbers.','低精度能省空间，也可能丢失小数值。']},
  ],
  next:['Stop here or choose a systems topic from the outline. L12 and L13 are optional.','到这里可以结束。需要时再从目录挑系统专题。L12、L13 均为选修。'],
}
