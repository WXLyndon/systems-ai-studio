import type { ChapterSection } from '../chapter'

export const sections: ChapterSection[] = [
  {
    label:["Retrieval","信息检索"], heading:["Look back at the image","生成每个词时重新看图"],
    intro:["A caption decoder needs different evidence for “red” and “bike”. Instead of squeezing every detail through a single state, keep one vector per region.","描述“红色自行车”时，颜色和物体需要的证据不同。可以为每个图像区域保留一个向量，缓解单一隐藏状态的信息瓶颈。"],
    blocks:[
      {math:"o_i=\\sum_{j=1}^{S}a_{ij}v_j",
        text:["Query i asks a question. A key advertises a match. Its value carries the information to retrieve. Changing just a value changes the result without changing the matching weights.","查询 i 提出问题，键参与匹配，值提供要取回的内容。只修改值会改变输出，匹配权重保持不变。"]},
      {math:"a_{ij}\\ge0,\\quad\\sum_j a_{ij}=1",
        text:["Before dropout each valid row mixes its values as a convex combination. For scalar values 2 and 8, weights 0.75 and 0.25 give 3.5.","应用 dropout 之前，每个有效行的输出是值向量的凸组合。数值 2 和 8 按 0.75 和 0.25 混合，结果为 3.5。"]},
    ],
    tip:["If every value is identical, can sharpening the attention change the output?","若所有值相同，让权重分布更尖锐能改变输出吗？"],
  },
  {
    label:["Q/K/V","投影与形状"], heading:["Keep the query and source lengths separate","分清查询长度和来源长度"],
    intro:["Take a single head and omit the batch dimension. X contains T queries before projection. Y contains S source tokens.","先看一个头，省略批次轴。X 含 T 个待投影的查询位置，Y 含 S 个源词元。"],
    blocks:[
      {math:"Q=XW_Q,\\quad K=YW_K,\\quad V=YW_V",
        text:["Self-attention takes X and Y from the same sequence. In cross-attention a caption prefix can supply X and image regions supply Y. Each projection has its own learned weights.","自注意力的 X 和 Y 来自同一序列。交叉注意力可以用描述前缀作 X，用图像区域作 Y。各个投影矩阵分别学习。"]},
      {math:"(T,d_k)(d_k,S)\\to(T,S),\\quad (T,S)(S,d_v)\\to(T,d_v)",
        text:["The dot product requires matching query and key widths. The output has one row per query. With T = 3 and S = 49, each of three words attends over 49 locations.","点积要求查询和键的宽度相等。每个查询产生一行输出。T = 3、S = 49 时，三个词各自在 49 个位置上做注意力。"]},
    ],
    tip:["Which dimension disappears when the attention matrix multiplies V?","注意力矩阵乘 V 时，哪个维度被求和消去？"],
  },
  {
    label:["Scaling","缩放点积"], heading:["Why divide by a square root?","为什么除以平方根？"],
    intro:["A large dot product can make Softmax nearly one-hot before learning even starts. Compare one row with and without scaling.","过大的点积可能让训练初期的 Softmax 就接近独热分布。比较同一行缩放前后的结果。"],
    blocks:[
      {math:"\\operatorname{Var}(q^\\top k)=d_k,\\quad S=QK^\\top/\\sqrt{d_k}",
        text:["Under independent, zero-mean, unit-variance components, each product has variance one. Adding dₖ independent terms gives standard deviation √dₖ. Scaling controls this typical magnitude.","假设各分量独立、零均值、单位方差，每个乘积的方差为 1。相加 dₖ 项后标准差为 √dₖ。缩放用来控制这一典型量级。"]},
      {math:"a_j=\\frac{\\exp(s_j-m)}{\\sum_k\\exp(s_k-m)},\\quad m=\\max_k s_k",
        text:["Normalize over keys. Subtracting a row maximum avoids overflow and preserves the distribution. Dividing by a larger positive number actually changes it.","沿键所在的轴归一化。逐行减最大值能避免溢出并保持分布，除以更大的正数则会改变分布。"]},
    ],
    tip:["For q = [1,0] and keys [1,0], [0,1], compare the first weight to 0.5.","查询为 [1,0]，两个键分别为 [1,0] 和 [0,1]。第一项权重与 0.5 相比如何？"],
  },
  {
    label:["Mask","因果掩码"], heading:["Which tokens may influence this row?","哪些位置可以影响这一行？"],
    intro:["In left-to-right generation position i predicts the next token. It may read the current input at i but cannot see future input tokens.","从左向右生成时，位置 i 预测下一个词。它可以读取 i 处当前输入，但不能看到后续输入。"],
    blocks:[
      {math:"A=\\operatorname{softmax}_{j}(S+M),\\quad M_{ij}=\\begin{cases}0&j\\le i\\\\-\\infty&j>i\\end{cases}",
        text:["Apply this triangle to aligned self-attention before Softmax. Zeroing forbidden logits can leave positive probability. Masking after normalization without renormalizing loses probability mass.","对齐的自注意力在 Softmax 之前加三角掩码。把禁止项分数改成零仍会分到概率。归一化后直接抹掉权重则会丢失概率质量。"]},
      {text:["Padding masks exclude invalid keys independently. A row with no valid key has no mathematical Softmax distribution. Avoid it or define explicit zero output. For functional PyTorch SDPA, Boolean True permits attention. Check conventions at each API boundary.","填充掩码另外排除无效键。全被屏蔽的行在数学上没有 Softmax 分布，要避免这种行或显式定义零输出。PyTorch 函数式 SDPA 的布尔 True 表示允许关注。换接口时核对语义。"]},
    ],
    tip:["Why is a triangular mask usually inappropriate between caption queries and image patches?","为什么描述词和图像块之间通常不应使用三角掩码？"],
  },
  {
    label:["Heads","多头注意力"], heading:["Split features, keep tokens","拆分特征，保留词元"],
    intro:["Let model width D be divisible by H heads. In ordinary multi-head attention each head sees all eligible positions with its own projections.","令模型宽度 D 能被 H 个头整除。普通多头注意力中，各头使用各自的投影访问所有允许的位置。"],
    blocks:[
      {math:"(B,T,D)\\to(B,T,H,d)\\to(B,H,T,d),\\quad d=D/H",
        text:["Reshape first, then transpose the token and head axes. A direct reshape to (B,H,T,d) can silently mix positions. For D = 512 and H = 8 the divisor is 8.","先变形再交换词元轴和头轴。直接 reshape 到 (B,H,T,d) 可能悄悄打乱位置。D = 512、H = 8 时，缩放除数为 8。"]},
      {math:"O=\\operatorname{Concat}(O_1,\\ldots,O_H)W_O",
        text:["Undo the transpose before joining features. W_O mixes head outputs. Four dense D × D projections use 4D² weights excluding biases. At fixed D more heads increase the number of score entries.","合并特征前先逆转置。输出投影混合各头结果。四个 D × D 稠密投影共 4D² 个权重，忽略偏置。固定 D 时增加头数会增加分数矩阵的元素数。"]},
    ],
    tip:["Test a layout with B = 2, T = 3 and H = 4. Why use unequal sizes?","试 B = 2、T = 3、H = 4。为何故意选不同的长度？"],
  },
  {
    label:["Position","位置编码"], heading:["Can attention tell order?","注意力如何辨别顺序？"],
    intro:["Without positions or an order-dependent mask, self-attention with shared projections is permutation equivariant. Reorder the input rows and the output rows follow.","没有位置信息和依赖顺序的掩码时，共享投影的自注意力具有置换等变性。重新排列输入行，输出跟着重排。"],
    blocks:[
      {math:"Q'K'^\\top=P QK^\\top P^\\top,\\quad O'=PO",
        text:["A permutation P rearranges both axes of the scores. Row Softmax respects that permutation. Multiplying by PV cancels the source reordering.","置换 P 同时重排分数的两个轴。逐行 Softmax 保持这种对应，乘上 PV 后，来源轴的置换相消。"]},
      {math:"x_t=e_t+p_t",
        text:["Learned or sinusoidal position vectors can be added to token embeddings. In a rotary scheme, rotating query and key coordinate pairs by position makes their dot product depend on relative offsets.","可将可学习或正弦位置向量加到词嵌入上。旋转位置编码则按位置旋转查询和键的坐标对，让点积含有相对位移信息。"]},
    ],
    tip:["What changes if tokens move but position vectors stay in their original slots?","如果只换词元，位置向量留在原来的槽位，会发生什么？"],
  },
  {
    label:["Block","网络模块"], heading:["Build a pre-norm decoder block","搭建前置归一化模块"],
    intro:["Trace a decoder-only block. Attention mixes positions. A feed-forward network transforms each position independently with shared weights.","跟踪只含解码器的模块。注意力混合位置，前馈网络用共享权重独立变换每个位置。"],
    blocks:[
      {math:"U=X+\\operatorname{MHA}(\\operatorname{LN}(X)),\\quad Y=U+\\operatorname{FFN}(\\operatorname{LN}(U))",
        text:["These two LayerNorms have separate parameters. Each normalizes features within a token. Residual addition requires the branch to return to width D.","两次层归一化各有独立参数，都在每个词元内部沿特征归一化。为了残差相加，每条分支都要回到宽度 D。"]},
      {math:"D\\to D_{\\rm ff}\\to D",
        text:["A typical FFN expands the width, applies a nonlinearity and projects back. An encoder-decoder captioner also inserts cross-attention to image features. The original Transformer used post-norm.","常见前馈网络先扩维，经过非线性再投影回来。编码器与解码器组合的描述模型还会插入对图像特征的交叉注意力。原始 Transformer 使用后置归一化。"]},
    ],
    tip:["Which two paths in this block can pass a signal through when the learned branches are zero?","当学习分支为零，哪两条路径仍能传递信号？"],
  },
  {
    label:["ViT","图像分块"], heading:["Turn pixels into tokens","把图像变成词元"],
    intro:["Cut an image into nonoverlapping square patches with side P. Assume both dimensions divide evenly and use no padding.","把图像切成边长 P 的不重叠方块。这里假定高宽都能整除，不补零。"],
    blocks:[
      {math:"N=(H/P)(W/P),\\quad x_{\\rm patch}\\in\\mathbb R^{P^2C}",
        text:["Project each flattened patch to width D. A convolution with kernel and stride P implements the same shared projection with appropriate weight ordering.","把展平的图像块投影到 D 维。按对应顺序排列权重后，核和步幅都为 P 的卷积可实现同一个共享投影。"]},
      {math:"T=N+1",
        text:["For 224 × 224 RGB and P = 16, get 196 patches of 768 numbers each. Prepending a classification token yields 197 positions. An encoder can let all patches attend to one another.","224 × 224 RGB 图像用 16 像素的块，得到 196 个块，每块 768 个数。前置分类词元后共 197 个位置。编码器允许各块双向关注。"]},
    ],
    tip:["Halve P. Why do attention scores grow much faster than the number of patches?","把 P 减半。为什么分数矩阵的增长远快于图像块的增长？"],
  },
  {
    label:["Cache","推理缓存"], heading:["Separate training and decoding costs","区分训练与逐词生成成本"],
    intro:["A full sequence can process all query rows together during teacher forcing. At inference each new token depends on previously sampled tokens.","教师强制训练可以一起计算整段的查询行。推理时新词依赖前面实际生成的词。"],
    blocks:[
      {math:"\\mathrm{scores}=BHT^2,\\qquad \\mathrm{KV\\ bytes}=2LBTD\\,s",
        text:["For ordinary multi-head attention, each of L layers caches keys and values at s bytes per element. With caching, one new query reads T keys. Per-token attention work still grows linearly with context.","普通多头注意力的 L 层都缓存键和值，每元素 s 字节。有了缓存，一个新查询仍需读 T 个键。每个新词的注意力工作量仍随上下文线性增长。"]},
      {text:["FlashAttention tiles attention and updates normalization statistics online to reduce memory traffic. Exact dense attention still has quadratic pairwise work. A KV cache avoids recomputing past projections during generation. These optimizations solve different problems.","FlashAttention 分块计算并在线更新归一化统计量，减少显存读写。精确稠密注意力的两两计算量仍是平方级。KV 缓存在生成时复用过去的投影，两者解决不同问题。"]},
    ],
    tip:["When decoding one position after a prefix, how would you align the query’s absolute index with cached keys?","已有前缀时只解码一个位置，怎样把查询的绝对位置与缓存键对齐？"],
  },
  {
    codeCells:true,
    label:["Check","代码核对"], heading:["Prove the prefix stays unchanged","验证前缀不受未来影响"],
    intro:["Use a three-token, two-feature example before working on captioning. Keep dropout off for comparisons.","用三个词元、两个特征的小例子准备图像描述练习。对照时关闭 dropout。"],
    blocks:[
      {text:["Build a stable masked Softmax in NumPy. Verify that each allowed row sums to one and that the first causal output copies the first value. Expect row 1 ≈ [0.66048, 5.35809] with zero-based indexing.","在 NumPy 里构造稳定的掩码 Softmax。检查每个有效行的和为一，因果输出首行等于第一个值。下标从 0 开始，第 1 行约为 [0.66048, 5.35809]。"]},
      {text:["Change both the key and value of the final token. Compare the first two outputs with and without a mask. Expect maximum changes of 0 and about 11.44376, respectively.","同时修改末词的键和值。比较开关掩码时前两行的结果，有掩码时最大变化为 0，关闭掩码时约为 11.44376。"]},
      {text:["A3 Q1 involves image captioning. Verify (2, 3, 8) → (2, 4, 3, 2) → (2, 3, 8). At each position t use keys 0 through t and compare the cached output to row t of full causal attention.","A3 Q1 涉及图像描述。核对拆头与合并 (2, 3, 8) → (2, 4, 3, 2) → (2, 3, 8)。每个位置 t 用第 0 至 t 个键，将单行缓存解码的结果与完整因果注意力的第 t 行对照。"]},
      {text:["Send two caption queries to three image keys. Mask the final key, then perturb its value. Compare both outputs with the unmasked control.","让两个描述词查询三个图像区域。遮住最后一个键再扰动它的值，与未遮蔽时的两个输出对照。"]},
      {reading:11,text:["Build four sinusoidal channels. Compare a token swap before and after adding position vectors at fixed slots. Check the dot product at a fixed relative offset.","生成四个正弦与余弦通道。在固定槽位加位置向量前后分别交换词元。检查相对间隔不变时的点积。"]},
    ],
    tip:["Why would applying a top-left one-row triangular mask to a long cache return only the first token?","对长缓存应用左上对齐的单行三角掩码，为什么只会读到第一个词元？"],
  },
  {
    label:["Sinusoids","正弦位置编码"], heading:["Read distance from two rotating pairs","从两对旋转分量读出间隔"],
    intro:["Section 6 asked what breaks permutation equivariance. Assign a fixed vector to each slot and add it to the embedding. Two copies of one token now enter attention with different features.","第 06 节问什么会打破置换等变性。给每个槽位固定一个向量，与嵌入相加。相同的词放在两个位置，送入注意力的特征也会不同。"],
    blocks:[
      {math:"\\omega_i=10000^{-2i/D},\\quad (P_{t,2i},P_{t,2i+1})=(\\sin(t\\omega_i),\\cos(t\\omega_i))",
        text:["For even width D, pair adjacent channels. At D = 4 the two angular speeds are 1 and 0.01 radians per token. At t = 0 each pair is [0, 1]. Match the feature width before broadcasting over the batch.","宽度 D 取偶数，相邻两维配成一对。D = 4 时，每前进一个词元，两对分别转 1 和 0.01 弧度。在 t = 0 两对都是 [0, 1]。先对齐特征宽度，再沿批次轴广播。"]},
      {math:"P_t^\\top P_{t+\\Delta}=\\sum_{i=0}^{D/2-1}\\cos(\\Delta\\omega_i)",
        text:["The cosine difference identity removes t from this positional dot product. Actual attention also contains token features and learned projections. Its scores can still change under a common shift.","用余弦差角公式，位置向量点积中的 t 会消去。真实注意力还包含词元特征和学习到的投影，共同平移后打分仍可能变化。"]},
    ],
    tip:["Run cell 5 in section 10. Swap tokens while keeping slots fixed, then swap both together. Which experiment restores a simple row permutation?","运行第 10 节第 5 格。先只换词元、保留槽位，再让位置向量跟着词元一起换。哪种情况下输出仅交换行？"],
  },
]
