import type { Question } from '../chapter'

// The two PyTorch notebooks share the first four checks.
export const torchCore=[0,1,2,3]

export const checks:Question[] = [
  {ask:['The validation set has 18 single-channel 8 × 8 images in NCHW format. Use batches of 8 and keep the final partial batch. What is its input shape?',
    '验证集有 18 张单通道 8 × 8 图像，输入按 NCHW 排列。每批 8 张，保留最后不足一批的样本。最后一批输入的形状是什么？'],
    options:['(8,1,8,8)','(2,1,8,8)','(2,8,8)'],correct:1,why:['18 = 8 + 8 + 2. The single channel stays.','18 = 8 + 8 + 2。单通道维仍然保留。']},
  {ask:['When using PyTorch CrossEntropyLoss with class indices as targets, which inputs should you pass?',
    '使用 PyTorch 的 CrossEntropyLoss，以类别索引为目标时，应传入哪一组输入？'],
    options:['logits + int64 labels','softmax + int64 labels','argmax + int64 labels'],correct:0,why:['Pass raw scores so the loss can compute log-softmax stably.','传入原始分数，让损失函数稳定地计算 log-softmax。']},
  {ask:['Which call actually changes the parameters?','哪一步真正更新参数？'],options:['zero_grad()','backward()','step()'],correct:2,why:['zero_grad clears old gradients. backward computes new ones. Only step uses them to update weights.','zero_grad 清旧梯度，backward 计算新梯度。到 step 才用梯度改权重。']},
  {ask:['Three batches contain 8, 8 and 2 samples, with mean losses of 1, 1 and 4 respectively. What is the mean loss over all samples?',
    '三批样本数分别为 8、8、2，对应的平均损失为 1、1、4。全部样本的平均损失是多少？'],
    options:['2','4/3','1'],correct:1,why:['A plain mean gives the last two images a third of the weight. Use (8 + 8 + 2 × 4) / 18 = 4/3.','直接平均会让最后两张占三分之一。按样本数加权得 (8 + 8 + 2 × 4) / 18 = 4/3。']},
  {ask:['Which state holds Adam moments?','Adam 的矩估计保存在哪里？'],options:['optimizer.state_dict()','model.state_dict()','model.training'],correct:0,why:['Matching network weights leaves Adam history unspecified.','只恢复模型参数无法找回 Adam 的历史统计量。']},
  {ask:['Validation accuracy is 90%, 95%, 95%, 95%. With patience two and strict improvement, which epochs are best and last?','验证准确率依次为 90%、95%、95%、95%，严格提升且耐心值为二。最佳和最后轮次分别是？'],options:['2 / 4','3 / 4','4 / 4'],correct:0,why:['The two ties count as misses after epoch two.','第 2 轮后两次平局都算未提升。']},
  {ask:['A replacement head has gradients but its weights never change. What should you inspect first?','换头后新层有梯度，权重却一直不变。先检查什么？'],options:['Batch size','Optimizer parameter IDs','Input stride'],correct:1,why:['The optimizer may still hold the old head.','优化器可能仍持有旧头的参数。']},
]
