import type { Card, Question } from '../chapter'

export const questions: Question[] = [
  {ask:['With column inputs of length 3,072 and ten classes, what is the shape of W in s = Wx + b?', '输入是长度为 3,072 的列向量，共 10 类。s = Wx + b 中 W 的形状是什么？'],
    options:['3,072 × 10','10 × 3,072','10 × 10'], correct:1,
    why:['Each class needs a row with 3,072 weights. For row batches XW, the weight matrix is transposed.', '每类一行，每行 3,072 个权重。换成按行存放的批次 XW，权重矩阵也要转置。']},
  {ask:['The query is (0, 0). A is at (3, 0) and B at (2, 2). Who wins 1-NN under L1 and L2, respectively?', '查询点是 (0, 0)。A 在 (3, 0)，B 在 (2, 2)。按 L1 和 L2 做 1 近邻，依次谁获胜？'],
    options:['A / A','B / A','A / B'], correct:2, why:['L1 compares 3 to 4. L2 compares 3 to √8.', 'L1 比较 3 与 4，L2 比较 3 与 √8。']},
  {ask:['Validation accuracies for k = 1, 3, 5 are 72%, 79%, 75%. Training accuracies are 100%, 95%, 90%. Which k should you select?', 'k = 1、3、5 的验证准确率依次为 72%、79%、75%，训练准确率依次为 100%、95%、90%。应选哪个 k？'],
    options:['3','1','5'],correct:0, why:['Select the highest validation score. Save the test set for the final estimate.', '选择验证准确率最高的 k。把测试集留到最后评估。']},
  {ask:['For scores 2x + 1 and −x + 4, where is the binary decision boundary?', '两个类别的分数为 2x + 1 和 −x + 4，决策边界在哪？'],
    options:['x = 0','x = 1','x = 3'],correct:1,why:['Set the scores equal. Solving 3x = 3 gives x = 1.', '令两个分数相等。解 3x = 3 得 x = 1。']},
  {ask:['Scores are [2, 1, 0] and T = 0.5. What is the ratio of the first probability to the second?', '分数为 [2, 1, 0]，温度 T = 0.5。第一类概率与第二类概率的比值是多少？'],
    options:['e²','e','2'],correct:0,why:['The denominator cancels. The ratio is exp((2 − 1) / 0.5).', '分母相消，比值为 exp((2 − 1) / 0.5)。']},
  {ask:['Rows have true-class probabilities 0.8 and 0.2. Which expression is the mean cross-entropy?', '两行的真实类别概率为 0.8 和 0.2。平均交叉熵是哪一个？'],
    options:['−ln(0.5)','−ln(0.16)','−ln(0.16) / 2'], correct:2,why:['Average the two negative logs. Adding logs multiplies their arguments.', '先取各自的负对数，再平均。两个对数相加等于乘积的对数。']},
  {ask:['One row has P = [0.1, 0.3, 0.6], y = 1, N = 2 and T = 1. What is its row in dS for mean loss?', '一行的 P = [0.1, 0.3, 0.6]，真实标签索引 y = 1，N = 2，T = 1。平均损失对应的 dS 这一行是多少？'],
    options:['[0.1, −0.7, 0.6]','[0.05, −0.35, 0.3]','[−0.45, 0.15, 0.3]'], correct:1,why:['Subtract one in the second position, then divide the entire row by two.', '在第二个位置减一，再把整行除以二。']},
  {ask:['X is 8 × 4 and G is 8 × 3. Which product gives the weight gradient for S = XW + b?', 'X 是 8 × 4，G 是 8 × 3。在 S = XW + b 中，权重梯度用哪个乘积？'],
    options:['GᵀX','XGᵀ','XᵀG'], correct:2,why:['Sum over the eight samples. The result has the same shape as W, namely 4 × 3.', '沿八个样本求和。结果与 W 同形，为 4 × 3。']},
  {ask:['For scores [0, −1000] with the second class correct, what does stable cross-entropy give approximately?', '分数为 [0, −1000]，第二类为真实类别。用稳定公式计算，交叉熵约为多少？'],
    options:['1000','∞','0'],correct:0,why:['The log normalizer is near zero. Subtracting the true score yields 1000, even if its exponential rounds to zero.', '对数归一化项接近零。减去真实类别分数得到 1000，即使它的指数下溢为零。']},
  {ask:['S contains raw scores. Which first argument matches our NumPy loss when calling F.cross_entropy with integer labels?', 'S 保存原始分数。使用整数标签调用 F.cross_entropy，第一个参数传什么，才能匹配这章的 NumPy 损失？'],
    options:['softmax(S, dim=1)','S','argmax(S, dim=1)'],correct:1,why:['The function handles log-softmax internally. Passing probabilities normalizes twice.', '函数内部已经处理 log-softmax。传入概率会重复归一化。']},
]

export const cards: Card[] = [
  {front:['Why can two photos of the same cat be far apart in pixel space?', '为什么同一只猫的两张照片在像素空间中可能很远？'],back:['A shift, lighting change or new background can alter many coordinates without changing the label.', '平移、光照或背景变化都能改变大量像素，而类别不变。']},
  {front:['Which two choices shape a k-NN boundary?', '哪些选择会改变 k 近邻的边界？'],back:['The metric determines the neighbors. The value of k determines how many vote. Feature scaling can also change distances.', '距离度量决定谁更近，k 决定多少人投票。特征缩放也会改变距离。']},
  {front:['Where do we fit the mean and choose k?', '在哪个数据集拟合均值，在哪个数据集选 k？'],back:['Fit preprocessing on training data, choose k on validation data, and evaluate the fixed procedure on the test set.', '在训练集拟合预处理参数，用验证集选 k，在测试集评估确定好的方案。']},
  {front:['Write the shapes for a batch of N images with D features and C classes.', 'N 张图、D 个特征、C 个类别，各个矩阵的形状是什么？'],back:['X is N × D, W is D × C and b has length C. Each row of XW + b contains C scores.', 'X 为 N × D，W 为 D × C，b 的长度是 C。XW + b 每行有 C 个分数。']},
  {front:['When is an equal-score line a decision boundary?', '等分线什么时候才是决策边界？'],back:['The tied classes must both be on top. A third class can hide part of their line by scoring higher.', '并列的两个分数要同时最高。第三类可能以更高分遮住一段等分线。']},
  {front:['Compare shifting logits with changing temperature.', '统一平移分数与改变温度有什么区别？'],back:['A shift leaves probabilities unchanged. Dividing by positive T changes gaps and generally changes confidence while preserving order.', '统一平移不影响概率。除以正温度会缩放分差，通常会改变置信度，排序不变。']},
  {front:['Why does maximizing likelihood lead to cross-entropy?', '最大化似然为什么能得到交叉熵？'],back:['Take the log of the product of correct-class probabilities, negate it and divide by N. This gives mean one-hot cross-entropy.', '对真实类别概率的乘积取对数、取负并除以 N，就得到独热标签下的平均交叉熵。']},
  {front:['Derive the first gradient for backpropagation at T = 1.', '温度为 1 时，反传的第一步梯度怎样推导？'],back:['Differentiate −sᵧ + log Σ exp(s). The two terms give −one_hot(y) and p. For a batch mean, G = (P − Y) / N.', '对 −sᵧ + log Σ exp(s) 求导。两项分别给出 −one_hot(y) 和 p。批次取平均后 G = (P − Y) / N。']},
  {front:['How do you keep the loss finite when the true probability underflows?', '真实类别的概率下溢时，如何得到有限损失？'],back:['Shift by each row maximum. Use log Σ exp(z) − zᵧ directly on the shifted logits z.', '每行减去自己的最大值，得到 z。直接计算 log Σ exp(z) − zᵧ。']},
  {front:['How would you debug a mismatch with PyTorch?', '手推结果与 PyTorch 不一致，怎样排查？'],back:['Match logits, labels, precision and reduction. Compare loss, dS, dW and db in that order. Check one coordinate by central difference.', '统一原始分数、标签、精度和平均方式。依次核对损失、dS、dW、db，再用中心差分抽查一个坐标。']},
]
