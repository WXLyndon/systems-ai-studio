import type { Question } from '../chapter'

// Saved indices 0–5 belong to the original six-cell notebook. The basic
// notebook shares its first three cells and has two independent final checks.
export const tinyCore=[0,1,2,6,7]
export const tinyEngineering=[3,4,5]

export const checks:Question[] = [
  {ask:["A sequence starts with cue a and alternates that cue with the markers e, f, g, h in order. Which target follows the input prefix aeaf?",
    "序列从提示字符 a 开始，提示字符与标记交替出现，标记依次为 e、f、g、h。输入前缀 aeaf 的下一个目标是什么？"],
    options:["f","a","g"], correct:1,
    why:["The next character repeats the cue. The last input is f.","目标重复提示字符 a，当前输入末位为 f。"]},
  {ask:["At query index 3, how many keys may one causal head read, with no padding?","没有填充时，因果注意力下标 3 的查询可读取几个键？"],
    options:["3","5","4"], correct:2,
    why:["Indices 0 through 3 are visible, including the current token.","从 0 到 3 都可见，包括当前词元。"]},
  {ask:["In a pre-norm decoder block, the first residual sum is U = X + Attn(LN₁(X)). Which tensor enters the second LayerNorm?",
    "前置归一化解码块中，第一次残差相加得到 U = X + Attn(LN₁(X))。第二个 LayerNorm 接收什么输入？"],
    options:["U","X","LN₁(X)"], correct:0,
    why:["Both paths of the second residual start at the first residual sum U.","第二次残差相加的两条路径都从第一次相加的结果 U 出发。"]},
  {ask:["The learning rate peaks at 0.01 at step 5, then follows a cosine decay to zero at step 80. What is the rate at step 30?",
    "学习率在第 5 步达到峰值 0.01，随后按余弦曲线衰减，到第 80 步降为零。第 30 步的学习率是多少？"],
    options:["0.005","0.0075","0.01"], correct:1,
    why:["The decay phase is 25/75. The cosine of π/3 is 0.5, giving 75% of peak.","衰减进度为 25/75，π/3 的余弦为 0.5，学习率为峰值的 75%。"]},
  {ask:["Split eight equal-length examples into 3, 3 and 2. Which weight belongs to the last mean loss?","八个等长样本分成 3、3、2。最后一组的平均损失应乘多少？"],
    options:["1/3","3/8","1/4"], correct:2,
    why:["Each equal-length example contributes the same number of valid tokens. The last group has 2 of 8 examples, so its weight is 2/8 = 1/4. Giving each group 1/3 would overweight the last group.",
      "等长样本贡献的有效词元数相同。末组占八个样本中的两个，权重为 2/8 = 1/4。若三组各占 1/3，就会高估末组的权重。"]},
  {ask:["Which part of dense attention quadruples when T doubles at fixed batch, width and depth?","固定批次、宽度和深度，T 翻倍时哪部分计算量变为四倍？"],
    options:["QKᵀ, AV","QKV projection / 投影","FFN"], correct:0,
    why:["Both products involve all pairs of positions. Token-wise projections and FFN work scale linearly in T.","两次矩阵乘覆盖所有位置对。逐词元投影和前馈层计算量随 T 线性增长。"]},
  {ask:["Training loss drops on eight strings. Loss rises when the marker order is reversed. What does this establish?",
    "八条训练串的损失下降，反转标记顺序后损失变大。能得出什么结论？"],
    options:["Generalizes to any order / 任意顺序都能泛化","Fits the original order / 拟合了原顺序","Reads future tokens / 读到了未来词元"],correct:1,
    why:["The model fits the observed order. A new order tests a different pattern. Use the separate prefix check to detect leakage.",
      "训练结果说明模型能拟合见过的顺序。换序在检验另一种模式。判断有没有偷看未来，还得用前缀干预实验。"]},
  {ask:["After reading the prefix be, which scores should choose the next token in greedy generation?",
    "贪心生成已读入前缀 be，要用哪一行分数选择下一个词元？"],
    options:["First row / 第一行","Mean over rows / 各行均值","Last row / 末行"],correct:2,
    why:["The row for e sees the whole prefix. Append its highest-scoring token, then run the longer prefix again.",
      "e 对应的末行能读到整个前缀。把这一行得分最高的词元接到末尾，再输入加长的前缀。"]},
]
