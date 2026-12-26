import type { ChapterSection } from '../chapter'
import type { Pair } from '../lessons'

export const topics:(ChapterSection & {answer:Pair})[]=[
  {
    label:['BPE','BPE'],heading:['From bytes to a vocabulary','字节对编码与词表成本'],
    intro:['Tiny uses eight character IDs. Byte-level BPE starts with all 256 bytes. A UTF-8 character may span several bytes. Merge adjacent tokens within each pre-token, never across its boundaries.',
      'Tiny 用八个字符编号。字节级 BPE 从全部 256 个字节起步，一个 UTF-8 字符可能占多个字节。先预分词，再在每个片段内部合并相邻词元。'],
    blocks:[
      {text:['Train on banana. Pick the most frequent pair, breaking ties by the larger byte tuple. Merge non-overlapping occurrences left to right. Try one round at a time. To encode new text, follow the learned merge priorities without recounting.',
        '用 banana 训练。每轮取最高频的相邻对，并列时选字节对的字典序较大者，从左到右合并互不重叠的出现位置。逐轮预测。编码新文本时沿用学到的合并优先级，无需重新统计。']},
      {math:String.raw`\begin{aligned}P_{\rm untied}&=2Vd\\ F_{\rm head}&=2TdV\\ F_{\rm attn}&=4LT^2d\end{aligned}`,
        text:['Repeat the same piece with boundaries preserved. V includes merges and optional entries learned elsewhere. T counts tokens. Use d = 32 and L = 2 as a cost model, ignoring the Tiny context limit. Count dense attention products and a full output projection at every position. Two-byte MHA caches use 4LTd bytes per sequence.',
          '重复同一片段，保留分界。V 含已合并词条和可选的其他语料词条，T 为总词元数。借用 d = 32、L = 2 估算成本，忽略 Tiny 的窗口上限。只计稠密注意力的两次矩阵乘和每个位置的完整输出投影。每元素两字节时，多头注意力的 KV 缓存每条序列占 4LTd 字节。']},
    ],
    tip:['Keep T fixed. What changes when you tie embedding and output weights?','保持 T 不变，共享嵌入和输出权重会改变哪些成本？'],
    answer:['Two V × d tables become one. The output projection still scores V tokens. Attention and KV storage are unchanged.','两张 V × d 表变成一张。输出投影仍要为 V 个词元打分。注意力计算和 KV 缓存都不变。'],
  },
  {
    label:['RMSNorm','RMSNorm'],heading:['What does centering remove?','减均值会去掉什么？'],
    intro:['Tiny applies LayerNorm before each branch. Compare it with RMSNorm across the features of one token. Set gain to one, LayerNorm bias to zero and ε to 10⁻⁵.',
      'Tiny 在每个支路前做 LayerNorm。取一个词元的特征，与 RMSNorm 比较。缩放系数设为 1，LayerNorm 偏置设为 0，ε 取 10⁻⁵。'],
    blocks:[
      {math:String.raw`\begin{gathered}r(x)=\frac{x}{\sqrt{\operatorname{mean}(x^2)+\epsilon}}\\ {\rm LN}(x)=r(x-\bar x)\end{gathered}`,
        text:['RMSNorm multiplies r(x) by a learned gain per feature. It skips mean subtraction. Accumulating squares in FP32 helps avoid overflow. First shift the entire vector. Then set the scale to zero.',
          'RMSNorm 把 r(x) 逐维乘以可学习的缩放参数，省去减均值。用 FP32 计算平方和有助于防止溢出。先平移整个向量，再把输入尺度调到零。']},
    ],
    tip:['Predict both outputs for [3, 3, 3, 3]. Why is neither undefined?','输入 [3, 3, 3, 3] 时，两种输出分别是什么？为什么都能计算？'],
    answer:['LayerNorm centers to zero. RMSNorm gives about one per feature. ε keeps both denominators positive.','LayerNorm 减均值后全为零。RMSNorm 每维接近 1。ε 保证两个分母都为正。'],
  },
  {
    label:['RoPE','RoPE'],heading:['Rotate queries and keys','旋转查询和键'],
    intro:['Tiny adds a learned position vector to each embedding. RoPE rotates feature pairs in Q and K before the dot product. V stays unchanged. Use q = (1, 0) and k = (0, 1).',
      'Tiny 把学到的位置向量加到嵌入上。RoPE 在点积前把 Q、K 的特征两两旋转，V 保持不变。取 q = (1, 0)、k = (0, 1)。'],
    blocks:[
      {math:String.raw`(R_{m\omega}q)^\top R_{n\omega}k=q^\top R_{(n-m)\omega}k`,
        text:['R is a planar rotation. Choose one of the two frequencies of a four-dimensional head with base 10000. Shift both positions by the same amount. In cached decoding the new query must continue from the correct position offset.',
          'R 表示平面旋转。对基数 10000、维度为 4 的头，任选一对分量的频率。把两个位置一起平移。使用 KV 缓存时，新查询的位置要接着已缓存的长度计数。']},
    ],
    tip:['With these vectors, what happens to the raw dot product when you exchange m and n?','对这里的两个向量，交换 m 和 n，原始点积怎样变化？'],
    answer:['Here the dot product is sin((m−n)ω), so its sign reverses. For arbitrary q and k the relative rotation still holds, but this sign rule need not.','此例点积为 sin((m−n)ω)，交换后变号。一般的 q 和 k 仍满足相对旋转关系，但未必变号。'],
  },
  {
    label:['SwiGLU','SwiGLU'],heading:['Budget a gated feed-forward layer','门控前馈层的参数预算'],
    intro:['Tiny uses two bias-free matrices around GELU. SwiGLU adds a second input projection. Inspect one hidden coordinate before the final projection.',
      'Tiny 的 GELU 前馈层有两块无偏置权重。SwiGLU 增加一条输入投影。先观察最终投影前的一个隐藏分量。'],
    blocks:[
      {math:String.raw`\begin{gathered}g=W_gx,\quad u=W_ux\\ \operatorname{SiLU}(g)=g\,\sigma(g)\\ y=W_d(\operatorname{SiLU}(g)\odot u)\end{gathered}`,
        text:['Gate and up each map d to h. Multiply elementwise, then project h back to d. Compare 3dh parameters with 2df for GELU at d = 32 and f = 64. Vary h independently of the example values.',
          '门投影和上投影分别把 d 维映射到 h 维，逐元素相乘后再投影回 d 维。固定 d = 32、f = 64，对比 SwiGLU 的 3dh 与 GELU 的 2df 个参数。调节 h 只影响参数估算。']},
    ],
    tip:['Which integer h comes closest to the original parameter count? Can the SiLU gate be negative?','哪个整数 h 最接近原来的参数量？SiLU 门值能为负吗？'],
    answer:['h ≈ 2f/3, so 43 gives 4128 versus 4096. For negative g the sigmoid is positive and SiLU is negative.','h 约为 2f/3，取 43 时是 4128，对照原来的 4096。g 为负时，sigmoid 为正，SiLU 为负。'],
  },
]
