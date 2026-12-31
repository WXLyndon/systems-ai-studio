import type { Card, Question } from '../chapter'

export const checks:Question[]=[
  {ask:['Five independent tosses give two heads. Which p maximizes the likelihood?','五次独立抛掷出现两次正面，哪一个 p 使似然最大？'],
    options:['0.2','0.4','0.6'],correct:1,why:['Set 2/p − 3/(1−p) to zero to get 2/5.','令 2/p − 3/(1−p) 为零，得到 2/5。']},
  {ask:['A delivery was predicted to take 16 minutes but took 20. If the prediction increases by one minute, what is the change in absolute error (new minus old)?',
      '预计送达用时 16 分钟，实际用时 20 分钟。把预测值提高 1 分钟，绝对误差的变化量（新值减旧值）是多少？'],
    options:['−8','−4','−1'],correct:2,why:['The absolute error falls from 4 to 3 minutes. Its change is 3 − 4 = −1.','原来差 4 分钟，现在差 3 分钟。绝对误差的变化量是 3 − 4 = −1。']},
  {ask:['A photo can have any subset of five tags. Which output fits?','一张照片能同时拥有五个标签的任意子集，用哪种输出？'],
    options:['5 × Sigmoid','Softmax(5)','1 × Sigmoid'],correct:0,why:['One binary prediction per tag allows zero, one or many tags.','每个标签单独做二元预测，可以选零个、一个或多个。']},
  {ask:['If p = q = (0.5, 0.5), what are cross-entropy and KL in that order?','若 p = q = (0.5, 0.5)，依次写出交叉熵和 KL。'],
    options:['0, 0','ln 2, 0','0, ln 2'],correct:1,why:['The extra cost vanishes. The source still has entropy ln 2.','额外代价为零，真实分布仍有 ln 2 的熵。']},
  {ask:['TP = 3, FP = 1, FN = 2. What is F1?','已知 TP = 3、FP = 1、FN = 2，F1 是多少？'],
    options:['3/4','3/5','2/3'],correct:2,why:['Twice TP divided by 2TP + FP + FN gives 6/9.','将 2TP 除以 2TP + FP + FN，得到 6/9。']},
  {ask:['A ReLU layer has 128 inputs. What is the He standard deviation?','ReLU 层有 128 个输入，He 初始化的标准差是多少？'],
    options:['1/8','1/64','1/128'],correct:0,why:['Variance is 2/128. Its square root is 1/8.','方差为 2/128，开平方得到 1/8。']},
  {ask:['With equal widths and Xavier gain 1, how much second moment remains after four ReLU layers in the estimate?','等宽网络使用增益为 1 的 Xavier 初始化，按估计经过四层 ReLU 还剩多少二阶矩？'],
    options:['1/4','1/16','1'],correct:1,why:['Each layer contributes a factor of one half. RMS would scale by one quarter.','每层乘 1/2，四层后为 1/16，对应均方根变为 1/4。']},
  {ask:['Validation losses are 0.6, 0.4, 0.4, 0.5, 0.3. Save a new best checkpoint only for a strictly lower loss. Ties count toward patience. If training stops after two consecutive epochs without improvement, which epoch is restored?',
    '验证损失依次为 0.6、0.4、0.4、0.5、0.3。只有损失严格低于历史最低值才更新最佳检查点，持平也算未改善。连续两轮未改善就早停，应恢复第几轮？'],
    options:['4','5','2'],correct:2,why:['The tie counts as one miss. Stop at 4 before seeing 5. The first minimum was at 2.','相等也算未改善。第 4 轮停止，尚未看到第 5 轮，最早的最小值出现在第 2 轮。']},
]

export const cards:Card[]=[
  {front:['What stays fixed when comparing likelihoods?','比较似然时固定了什么？'],back:['Keep observations fixed and vary the model parameter. Logs turn products into sums.','固定观测，改变模型参数。取对数把乘积化成求和。']},
  {front:['What changes when Gaussian errors acquire heavy tails?','误差出现重尾时该重新考虑什么？'],back:['Large errors dominate squared loss. Try the median via MAE or bound the gradient with Huber.','大误差会主导平方损失。可用 MAE 估计中位数，或用 Huber 限制单样本对预测值的梯度。']},
  {front:['How do the targets for a main subject and for all tags differ?','主角分类和全标签标注的目标有何不同？'],back:['One class index per image versus a binary vector per image. Feed raw logits to either fused loss.','前者每图一个类别索引，后者每图一个二元向量。两种融合损失都接收原始分数。']},
  {front:['What does the direction of KL tell you?','KL 的方向表示什么？'],back:['The first distribution weights the log ratio. Removing support needed by it makes the cost infinite.','第一个分布决定对数比的权重。第二个分布若漏掉前者有正概率的事件，代价会无穷大。']},
  {front:['Which denominator changes when a false alarm is added?','多一次误报会改变哪个指标的分母？'],back:['Precision counts all alerts in its denominator. Recall counts actual positives.','精确率的分母是所有报警数，召回率的分母是真实正例数。']},
  {front:['Why can zero biases work with random weights?','随机权重为什么可以配合零偏置？'],back:['Different weights already distinguish hidden units. Randomness alone still leaves the scale to choose.','不同的权重已经让隐藏单元有所区别，仍需要选好随机权重的尺度。']},
  {front:['What should you log at every layer before changing the learning rate?','调整学习率前，可以逐层记录哪些量？'],back:['Inspect activation and gradient RMS and the fraction of open ReLU gates. Locate where the signal first disappears.','记录激活与梯度的均方根、ReLU 开门比例，定位信号最先消失的位置。']},
  {front:['What may the training, validation and test sets each decide?','训练、验证和测试集各自能决定什么？'],back:['Fit parameters and normalization statistics on training data, select settings and checkpoints on validation data, then estimate performance on the untouched test set.','用训练集拟合参数和标准化统计量，用验证集选择设置和检查点，最后通过未参与选择的测试集估计表现。']},
]
