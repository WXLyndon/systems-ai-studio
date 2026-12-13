import type { ChapterSection, Question } from '../chapter'

export const steps:ChapterSection[] = [
  {
    label:['Data','数据'], heading:['Build two independent splits','先分数据，再组成批次'],
    intro:['Train on noisy vertical and horizontal stripes. Everything runs on CPU. Start a fresh Colab notebook from the download and execute all five cells in order. Only PyTorch and the Python standard library are used.',
      '训练一个识别带噪声横条与竖条的分类器。下载 Notebook 后上传 Colab，使用 CPU 顺序运行五格。只用 PyTorch 和 Python 标准库。'],
    blocks:[{text:['A Dataset supplies an image and a class index. DataLoader stacks these into NCHW inputs and a length-N vector of integer targets. Use different random seeds for training and validation. Keep the final small validation batch.',
      'Dataset 每次提供一张图和一个类别编号。DataLoader 把图组成 NCHW，把标签组成长度为 N 的整数向量。训练和验证使用不同的随机种子。保留验证集最后的小批次。']}],
    tip:['Run cell 1. Print one 8 × 8 image and its label. Read the stripe orientation before checking the class. Label 0 is vertical.',
      '运行第 1 格。打印一张 8 × 8 图和标签，先判断条纹方向，再核对类别。0 表示竖条。'],
  },
  {
    label:['Model','模型'], heading:['Predict the output shape and loss input','先推形状，再接损失函数'],
    intro:['Trace Conv → BatchNorm → ReLU → global pooling → Flatten → Linear. One image becomes a pair of logits. The target is a class index in {0,1}.',
      '逐层追踪卷积、BatchNorm、ReLU、全局池化、展平和线性层。一张图变成两个 logits，标签是 0 或 1。'],
    blocks:[{math:String.raw`8\cdot1\cdot3^2+2\cdot8+(8\cdot2+2)=106`,text:['The convolution has no bias. BN learns a scale and an offset per channel. The final head maps eight features to two scores. CrossEntropyLoss already applies log-softmax internally for class indices.',
      '卷积没有偏置。BN 每通道学习缩放和平移。分类头将八个特征映射为两个分数。对类别索引标签，CrossEntropyLoss 内部已包含 log-softmax。']}],
    tip:['Run cell 2. Expect logits (8, 2). Change the width to 12 in all three affected layers, predict the new count and update the assertion. Restore width 8 for the remaining steps.',
      '运行第 2 格，确认 logits 为 (8, 2)。把相关三层的宽度改成 12，重新计算参数量并更新断言。继续前恢复宽度 8。'],
  },
  {
    label:['Update','更新'], heading:['Overfit one fixed batch','先让一个固定批次过拟合'],
    intro:['Repeat one update 40 times on the same eight examples. This isolates the training loop from data order and augmentation. The aim here is to make the training loss fall.',
      '对同一批八个样本反复更新 40 次，排除数据顺序与增强的影响。这里的目标是让训练损失明显下降。'],
    blocks:[{text:['Clear old gradients, run the model, compute loss, backpropagate, then call step(). Compare a parameter before and after. If gradients exist but weights stay still, inspect optimizer ownership and learning rate. Reinitialize both model and optimizer after this diagnostic.',
      '清空历史梯度，前向计算，求损失，反向传播，再调用 step()。对比更新前后的权重。如果有梯度却没变化，检查优化器是否包含该参数及其学习率。诊断后重新初始化模型和优化器。']}],
    tip:['Run cell 3. Compare the first and last losses. Try a learning rate of zero and explain the failing assertion. Restore 0.03, then rerun from cell 1.',
      '运行第 3 格，对比首尾损失。试着将学习率设为零，解释断言为什么失败。恢复 0.03，再从第 1 格顺序重跑。'],
  },
  {
    label:['Validate','验证'], heading:['Weight validation loss by sample count','按样本数加权验证指标'],
    intro:['After each epoch, switch to evaluation mode and suspend gradient recording. Use all 18 validation examples. Inspect the BN counter before and after evaluation.',
      '每轮训练后进入推理模式并暂停梯度记录。用全部 18 个验证样本评估，对照验证前后的 BN 批次数计数器。'],
    blocks:[{math:String.raw`L_{\rm val}=\frac{8L_1+8L_2+2L_3}{18}`,text:['Each batch returns its mean loss. A small final batch should contribute in proportion to its size. Sum correct predictions and divide by the number of examples. Validation accuracy on these simple stripes only tests this pipeline.',
      '各批输出的是平均损失。最后的小批应按其实际大小贡献。正确数先累加，再除以总样本数。简单条纹上的验证准确率只用于检查这套流程。']}],
    tip:['Run cell 4. Verify that num_batches_tracked stays fixed during validation. Train for another epoch and confirm that it increases again.',
      '运行第 4 格。验证时 num_batches_tracked 应保持不变。再训练一轮，确认它重新增加。'],
  },
  {
    label:['Restore','恢复'], heading:['Reproduce the next optimizer step','验证能否接着训练'],
    intro:['Save a checkpoint in memory. Restore it into fresh model and optimizer instances. First check evaluation logits, then compare one more update on the same batch.',
      '把检查点保存在内存中，恢复到新建的模型和优化器。先核对推理分数，再让两边在相同批次上各训练一步。'],
    blocks:[{text:['The model state contains parameters and BN buffers. Adam also tracks moments and a step counter. For exact replay with shuffling, dropout or a scheduler, also preserve random generator, sampler and scheduler states. This example fixes the next batch and has no stochastic layer.',
      '模型状态含参数和 BN 缓冲区。Adam 还记录矩估计与步数。若使用洗牌、Dropout 或调度器，精确重放还要保存随机数、采样器和调度器状态。此例固定下一批且无随机层。']}],
    tip:['Run cell 5. Remove the optimizer restore in a scratch copy. Explain why matching logits no longer guarantees matching updates. Then apply these checks to A2 Q4 on CIFAR-10.',
      '运行第 5 格。在实验副本中略去优化器恢复，解释为什么预测一致却不能保证更新一致。再把检查方法用到 A2 Q4 的 CIFAR-10 训练。'],
  },
]

export const checks:Question[] = [
  {ask:['What is the last validation input shape?','验证集最后一批输入的形状是什么？'],options:['(8,1,8,8)','(2,1,8,8)','(2,8,8)'],correct:1,why:['18 = 8 + 8 + 2. The single channel stays.','18 = 8 + 8 + 2。单通道维仍然保留。']},
  {ask:['What should the loss receive?','损失函数应该接收什么？'],options:['logits + int64 labels','softmax + int64 labels','argmax + int64 labels'],correct:0,why:['Pass raw scores so the loss can compute log-softmax stably.','传入原始分数，让损失函数稳定地计算 log-softmax。']},
  {ask:['Which call actually changes the parameters?','哪一步真正更新参数？'],options:['zero_grad()','backward()','step()'],correct:2,why:['Backward fills gradients. The optimizer applies the update.','反向传播计算梯度，优化器执行更新。']},
  {ask:['The three mean losses are 1, 1 and 4. What is their sample mean?','三批平均损失为 1、1、4，全部样本的平均损失是多少？'],options:['2','4/3','1'],correct:1,why:['(8 + 8 + 2 × 4) / 18 = 4/3.','按样本数加权得 (8 + 8 + 2 × 4) / 18 = 4/3。']},
  {ask:['Which state holds Adam moments?','Adam 的矩估计保存在哪里？'],options:['optimizer.state_dict()','model.state_dict()','model.training'],correct:0,why:['Matching network weights leaves Adam history unspecified.','只恢复模型参数无法找回 Adam 的历史统计量。']},
]
