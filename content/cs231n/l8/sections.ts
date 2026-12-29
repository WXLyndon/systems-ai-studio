import type { GuidedSection } from '../chapter'

export const sections: GuidedSection[] = [
  {
    label:["Retrieval","信息检索"], heading:["Look back at the image","生成每个词时重新看图"],
    intro:["L7 compressed an image into the first state. To generate “a red bike”, look back at the frame for color and the wheels for shape. Keep one feature vector for each region.","L7 把图像信息放进初始状态。现在要生成 “a red bike”，判断颜色可以看车架，判断物体可以看车轮。给每个区域保留一份特征，让每个词按需读取。"],
    blocks:[
      {text:["A query (Q) represents what the text needs. Each region offers a key (K) for matching and a value (V) to read. Give close matches more weight. Change only a value and the weights stay put.","查询 Q 表示文本现在需要什么。每个区域提供一个键 K 参与匹配，另有一个值 V 供读取。匹配越好，分得的权重越大。只改 V，权重不会变。"]},
      {math:"o_i=\\sum_j a_{ij}v_j,\\qquad a_{ij}\\ge0,\\quad\\sum_j a_{ij}=1",
        text:["Each valid row distributes a total weight of one before dropout. Multiply each value by its share, then add. For 2 and 8 with weights 0.75 and 0.25 the result is 3.5.","在 Dropout 之前，每个有效查询把总量为 1 的权重分给各个值，然后加权求和。比如 2 和 8 各占 0.75 和 0.25，得到 3.5。"]},
    ],
    tip:["If every value is identical, can sharpening the attention change the output?","若所有值相同，让权重分布更尖锐能改变输出吗？"],
  },
  {
    label:["Q/K/V","投影与形状"], heading:["Keep the query and source lengths separate","分清查询长度和来源长度"],
    intro:["When words read other words in the same sequence, that is self-attention. When text reads a separate image, that is cross-attention. Count rows by the readers and columns by the sources.","一句话里的词互相读取，叫自注意力。描述词去读另一组图像特征，叫交叉注意力。数权重矩阵时，看谁在读就有几行，看多少个来源就有几列。"],
    blocks:[
      {math:"Q=XW_Q,\\quad K=YW_K,\\quad V=YW_V",
        text:["For one head, let X be the reader features and Y the source features. Three learned linear maps give Q, K and V. In self-attention X and Y are the same input, but Q, K and V can differ.","看一个头。用 X 表示读取方特征，Y 表示来源特征。三个可学习的线性变换分别生成 Q、K、V。自注意力用同一个输入作 X 和 Y，变换后的 Q、K、V 仍可以不同。"]},
      {text:["For two queries and three keys the weights have shape 2 × 3. Each result has the width of a value. A (2 × 3) matrix times (3 × 2) gives (2 × 2).","两个查询读三个键，权重矩阵形状为 2 × 3。每行结果和一个值等宽。权重 (2 × 3) 乘值 (3 × 2)，得到 (2 × 2)。"]},
    ],
    detail:{level:"deeper",title:["Generalize to T readers, S sources and widths dₖ, dᵥ","推广到 T 个查询、S 个来源和不同的键值宽度"],blocks:[
      {math:"(T,d_k)(d_k,S)\\to(T,S),\\quad (T,S)(S,d_v)\\to(T,d_v)",
        text:["The dot product requires matching query and key widths. The output has one row per query. With T = 3 and S = 49, each of three words attends over 49 locations.","点积要求查询和键的宽度相等。每个查询产生一行输出。T = 3、S = 49 时，三个词各自在 49 个位置上做注意力。"]},
    ]},
    tip:["Which dimension disappears when the attention matrix multiplies V?","注意力矩阵乘 V 时，哪个维度被求和消去？"],
  },
  {
    label:["Scaling","缩放点积"], heading:["From scores to a weighted sum","从打分到加权求和"],
    intro:["For each query take a dot product with every key. For independent unit-variance products, adding dₖ terms gives a standard deviation of √dₖ. Divide by this number to prevent wider heads from making Softmax too sharp. Predict the larger weight before revealing it.","把每个查询与每个键做点积，再除以键宽 dₖ 的平方根。想象点积把 dₖ 个独立、方差为 1 的数相加，典型波动会放大到 √dₖ 倍。除回来能减轻权重过度集中。先猜哪个键权重大，再逐步核对。"],
    blocks:[
      {math:"S=QK^\\top/\\sqrt{d_k},\\quad A=\\mathrm{softmax}_{\\rm row}(S),\\quad O=AV",
        text:["For each row Softmax exponentiates the scores and divides by their sum. Equal scores get equal shares. Each row of A sums to one. Multiplying A by V gives one output per query.","Softmax 把一行分数分别取指数，再除以这行的指数和。同分平分，每行权重之和为 1。用权重矩阵 A 乘 V，每个查询得到一行结果。"]},
    ],
    detail:{level:"deeper",title:["Why √dₖ, stable Softmax and entropy","推导 √dₖ、稳定计算与熵"],blocks:[
      {math:"\\operatorname{Var}(q^\\top k)=d_k,\\quad S=QK^\\top/\\sqrt{d_k}",
        text:["Under independent, zero-mean, unit-variance components, each product has variance one. Adding dₖ independent terms gives standard deviation √dₖ. Scaling controls this typical magnitude.","假设各分量独立、零均值、单位方差，每个乘积的方差为 1。相加 dₖ 项后标准差为 √dₖ。缩放用来控制这一典型量级。"]},
      {math:"a_j=\\frac{\\exp(s_j-m)}{\\sum_k\\exp(s_k-m)},\\quad m=\\max_k s_k",
        text:["Normalize over keys. Subtracting a row maximum avoids overflow and preserves the distribution. Dividing by a larger positive number actually changes it.","沿键所在的轴归一化。逐行减最大值能避免溢出并保持分布，除以更大的正数则会改变分布。"]},
      {math:"H=-\\sum_j a_j\\log a_j,\\qquad \\frac{\\partial a_j}{\\partial s_j}=a_j(1-a_j)",
        text:["Use natural logs for entropy in nats. A nearly one-hot row has low entropy and each weight barely responds to its own score. In the mask lab vary the head width in the separate three-score example. Scaling removes the growth in standard deviation under the assumptions above.",
          "用自然对数计算熵，单位为 nat。权重接近独热分布时熵很小，每个权重对自身分数也不敏感。在掩码实验的独立三分数示例中改变头宽，观察缩放如何在上述假设下抵消标准差的增长。"]},
    ]},
    tip:["For q = [1,0] and keys [1,0], [0,1], compare the first weight to 0.5.","查询为 [1,0]，两个键分别为 [1,0] 和 [0,1]。第一项权重与 0.5 相比如何？"],
  },
  {
    label:["Mask","因果掩码"], heading:["Which tokens may influence this row?","哪些位置可以影响这一行？"],
    intro:["When “a” predicts “dog”, seeing “dog” would leak the answer. A causal mask hides future keys. A padding mask hides filler keys even when they are in the past. A key must pass both tests.","用 a 预测 dog 时，提前看到 dog 就泄露了答案。因果掩码挡住未来的键。填充掩码排除补位的键，即使它在过去也不例外。两关都过，才能读取。"],
    blocks:[
      {math:"A=\\operatorname{softmax}_{j}(S+M),\\quad M_{ij}=\\begin{cases}0&j\\le i\\\\-\\infty&j>i\\end{cases}",
        text:["Apply this triangle to aligned self-attention before Softmax. Zeroing forbidden logits can leave positive probability. Masking after normalization without renormalizing loses probability mass.","对齐的自注意力在 Softmax 之前加三角掩码。把禁止项分数改成零仍会分到概率。归一化后直接抹掉权重则会丢失概率质量。"]},
      {text:["For [PAD, a, dog], the query at a sees only a when both masks apply. Ignore padded targets in the loss separately. If no key is visible there is no Softmax distribution. Here we return a zero vector for that row.","对 [PAD, a, dog]，两个掩码一起用时，a 只能读 a。算损失时还要单独忽略填充目标。若一整行没有可见的键，Softmax 没有定义。本例约定这行返回零向量。"]},
    ],
    detail:{level:"deeper",title:["Check a library’s Boolean mask convention","写代码时核对布尔掩码约定"],blocks:[
      {text:["For functional PyTorch SDPA, Boolean True permits attention. Check conventions at each API boundary.","PyTorch 函数式 SDPA 的布尔 True 表示允许关注。换接口时核对语义。"]},
    ]},
    tip:["Why is a triangular mask usually inappropriate between caption queries and image patches?","为什么描述词和图像块之间通常不应使用三角掩码？"],
  },
  {
    label:["Heads","多头注意力"], heading:["Split features, keep tokens","拆分特征，保留词元"],
    intro:["Different heads can learn different matches for the same token. Split the projected features, keeping every position in every head. For three tokens of width four, two heads each read three vectors of width two.","不同的头可以学到不同的匹配方式。拆开投影后的特征，每个头仍能看到所有允许的位置。三个宽度为 4 的词元拆成两个头，每个头都读三个宽度为 2 的向量。"],
    blocks:[
      {math:"(B,T,D)\\to(B,T,H,d)\\to(B,H,T,d),\\quad d=D/H",
        text:["Let B count sequences, T positions, D features and H heads. Split the last axis, then swap the head and position axes. Reversing these operations puts each token’s features back together.","B 是批大小，T 是位置数，D 是特征宽度，H 是头数。先拆最后一维，再交换头和位置这两根轴。合头时按相反顺序还原每个词的特征。"]},
      {math:"O=\\operatorname{Concat}(O_1,\\ldots,O_H)W_O",
        text:["Each head mixes values with its own weights. Concatenate the results at each position and apply a learned output projection.","各头用各自的权重汇总值。把同一个位置上各头的结果拼接，再用输出投影混合它们。"]},
    ],
    detail:{level:"deeper",title:["Check the axis order and projection budget","检查换轴顺序和投影参数量"],blocks:[
      {math:"(B,T,D)\\to(B,T,H,d)\\to(B,H,T,d),\\quad d=D/H",
        text:["Reshape first, then transpose the token and head axes. A direct reshape to (B,H,T,d) can silently mix positions. For D = 512 and H = 8 the divisor is 8.","先变形再交换词元轴和头轴。直接 reshape 到 (B,H,T,d) 可能悄悄打乱位置。D = 512、H = 8 时，缩放除数为 8。"]},
      {math:"O=\\operatorname{Concat}(O_1,\\ldots,O_H)W_O",
        text:["Undo the transpose before joining features. W_O mixes head outputs. Four dense D × D projections use 4D² weights excluding biases. At fixed D more heads increase the number of score entries.","合并特征前先逆转置。输出投影混合各头结果。四个 D × D 稠密投影共 4D² 个权重，忽略偏置。固定 D 时增加头数会增加分数矩阵的元素数。"]},
    ]},
    tip:["Test a layout with B = 2, T = 3 and H = 4. Why use unequal sizes?","试 B = 2、T = 3、H = 4。为何故意选不同的长度？"],
  },
  {
    label:["Position","位置编码"], heading:["Can attention tell order?","注意力如何辨别顺序？"],
    intro:["“dog chases cat” and “cat chases dog” contain the same words. Without positions or an order-sensitive mask, reordering the input rows only reorders the output rows. The representation at dog follows dog.","“dog chases cat” 和 “cat chases dog” 只换了顺序。若没有位置信息和依赖顺序的掩码，输入换行，输出也只会跟着换行。dog 对应的表示仍跟着 dog 走。"],
    blocks:[
      {math:"x_t=e_t+p_t",
        text:["Learned or sinusoidal position vectors can be added to token embeddings. In a rotary scheme, rotating query and key coordinate pairs by position makes their dot product depend on relative offsets.","可将可学习或正弦位置向量加到词嵌入上。旋转位置编码则按位置旋转查询和键的坐标对，让点积含有相对位移信息。"]},
    ],
    detail:{level:"deeper",title:["Why reordering rows reorders outputs","用矩阵解释置换等变性"],blocks:[
      {math:"Q'K'^\\top=P QK^\\top P^\\top,\\quad O'=PO",
        text:["A permutation P rearranges both axes of the scores. Row Softmax respects that permutation. Multiplying by PV cancels the source reordering.","置换 P 同时重排分数的两个轴。逐行 Softmax 保持这种对应，乘上 PV 后，来源轴的置换相消。"]},
    ]},
    tip:["What changes if tokens move but position vectors stay in their original slots?","如果只换词元，位置向量留在原来的槽位，会发生什么？"],
  },
  {
    label:["Block","网络模块"], heading:["Build a pre-norm decoder block","搭建前置归一化模块"],
    intro:["Trace a decoder-only block. Attention mixes positions. A feed-forward network (FFN) transforms each position independently with shared weights. Pre-norm means a LayerNorm (LN) before each operation.","跟踪只含解码器的模块。注意力混合位置，前馈网络（FFN）用共享权重独立变换每个位置。前置归一化就是在做这两件事之前各做一次层归一化（LN）。"],
    blocks:[
      {math:"U=X+\\operatorname{MHA}(\\operatorname{LN}(X)),\\quad Y=U+\\operatorname{FFN}(\\operatorname{LN}(U))",
        text:["These two LayerNorms have separate parameters. Each normalizes features within a token. Residual addition requires the branch to return to width D.","两次层归一化各有独立参数，都在每个词元内部沿特征归一化。为了残差相加，每条分支都要回到宽度 D。"]},
      {math:"D\\to D_{\\rm ff}\\to D",
        text:["A typical FFN expands the width, applies a nonlinearity and projects back. An encoder-decoder captioner also inserts cross-attention to image features. The original Transformer used post-norm.","常见前馈网络先扩维，经过非线性再投影回来。编码器与解码器组合的描述模型还会插入对图像特征的交叉注意力。原始 Transformer 使用后置归一化。"]},
      {text:["Match the mask to the task. An encoder alone (ViT) lets all patches interact for classification. A decoder alone (Tiny) sees only the prefix to predict the next token. In an encoder–decoder captioner the decoder uses causal self-attention for the caption and cross-attention to all valid encoded image regions.",
        "根据任务选掩码。仅编码器的 ViT 让所有图像块互相可见，用于分类。仅解码器的 Tiny 只读前缀，预测下一词元。编码器与解码器组合生成图像描述时，解码器对文本做因果自注意力，再用交叉注意力读取所有有效的图像区域特征。"]},
    ],
    detail:{level:"advanced",title:["Compare pre-norm, post-norm and final normalization","比较前置、后置与最终归一化"],blocks:[
      {math:"Y_{\\rm pre}=X+F(\\mathrm{LN}(X)),\\quad Y_{\\rm post}=\\mathrm{LN}(X+F(X))",
        text:["Pre-Norm leaves a direct identity term in the block Jacobian. With Post-Norm even the shortcut passes through the normalization derivative. The direct route can ease gradient flow in deep stacks. Tiny applies a separate Final Norm before the vocabulary projection to control the scale of the accumulated residual stream.",
          "Pre-Norm 的模块雅可比矩阵保留一项恒等映射，Post-Norm 连捷径也要经过归一化的导数。直通路径有助于深层网络传递梯度。残差一路相加，Tiny 在词表投影前另做一次 Final Norm，控制累加后特征的尺度。"]},
    ]},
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
      {text:["A standard small CNN kernel sees nearby pixels. An RNN passes information from step to step. A full attention head can read any allowed patch in one layer. Image encoders can process all rows together. Autoregressive generation still chooses one token at a time.","小卷积核先看邻域，多层逐渐扩大范围。RNN 靠状态逐步传递。全注意力一层就能读取任意可见块。图像编码时各行可并行计算，自回归生成仍要逐词选择。"]},
    ],
    tip:["Halve P. Why do attention scores grow much faster than the number of patches?","把 P 减半。为什么分数矩阵的增长远快于图像块的增长？"],
  },
  {
    optional:{level:"advanced",title:["Estimate KV storage and inspect FlashAttention, GQA and MQA","估算 KV 缓存，比较 FlashAttention、GQA 与 MQA"]},
    label:["Cache","推理缓存"], heading:["Separate training and decoding costs","区分训练与逐词生成成本"],
    intro:["A full sequence can process all query rows together during teacher forcing. At inference each new token depends on previously sampled tokens.","教师强制训练可以一起计算整段的查询行。推理时新词依赖前面实际生成的词。"],
    blocks:[
      {math:"\\mathrm{scores}=BHT^2,\\qquad \\mathrm{KV\\ bytes}=2LBTD\\,s",
        text:["For ordinary multi-head attention, each of L layers caches keys and values at s bytes per element. With caching, one new query reads T keys. Per-token attention work still grows linearly with context.","普通多头注意力的 L 层都缓存键和值，每元素 s 字节。有了缓存，一个新查询仍需读 T 个键。每个新词的注意力工作量仍随上下文线性增长。"]},
      {math:"\\mathrm{KV\\ bytes}=2LBT H_{\\rm KV}d_k s\\qquad(d_v=d_k)",
        text:["With 8 query heads, ordinary MHA stores 8 KV heads. GQA with 2 KV heads shares each pair of K and V projections across 4 queries at a position. MQA shares one pair across all 8. Holding head width fixed, the cache shrinks to ¼ or ⅛. All 8 query heads still produce weights.",
          "8 个查询头做普通 MHA 时存 8 个 KV 头。若 GQA 用 2 个 KV 头，同一位置每 4 个查询头共用一组 K、V 投影。MQA 让全部 8 个查询头共用一组。固定头宽时，缓存分别缩到 ¼ 和 ⅛，8 个查询头仍各自计算权重。"]},
      {math:"m'=\\max(m,\\max_{j\\in J}s_j),\\qquad \\ell'=e^{m-m'}\\ell+\\sum_{j\\in J}e^{s_j-m'}",
        text:["Online Softmax tracks a row maximum m and a denominator ℓ for visible keys. Scores [1, 2] give (2, 1 + e⁻¹). When the next block J contains [3], rescale the old sum to the new maximum, giving ℓ′ = (1 + e⁻¹)e⁻¹ + 1 ≈ 1.5032. Rescale the weighted value numerator likewise, adding each new exponential times its value. Divide once at the end. Start at the first nonempty block and handle fully masked rows separately.",
          "Online Softmax 对每行可见键维护最大值 m 和分母 ℓ。分数 [1, 2] 得到 (2, 1 + e⁻¹)。下一块 J 为 [3]，旧和要换到新最大值的尺度，ℓ′ = (1 + e⁻¹)e⁻¹ + 1 ≈ 1.5032。加权值向量的分子也要同样重缩放，再加上新指数项乘对应的值向量，最后统一相除。从首个非空块起算，全掩码行单独处理。"]},
      {text:["FlashAttention tiles attention and updates normalization statistics online to reduce memory traffic. Exact dense attention still has quadratic pairwise work. A KV cache avoids recomputing past projections during generation. These optimizations solve different problems.","FlashAttention 分块计算并在线更新归一化统计量，减少显存读写。精确稠密注意力的两两计算量仍是平方级。KV 缓存在生成时复用过去的投影，两者解决不同问题。"]},
    ],
    tip:["When decoding one position after a prefix, how would you align the query’s absolute index with cached keys?","已有前缀时只解码一个位置，怎样把查询的绝对位置与缓存键对齐？"],
  },
  {
    optional:{level:"deeper",title:["Check masks and head layouts with NumPy","用 NumPy 排查掩码与拆头错误"]},
    codeCells:true,
    label:["Check","代码核对"], heading:["Prove the prefix stays unchanged","验证前缀不受未来影响"],
    intro:["Use a three-token, two-feature example before working on captioning. Keep dropout off for comparisons.","用三个词元、两个特征的小例子准备图像描述练习。对照时关闭 dropout。"],
    blocks:[
      {text:["Check the two-row calculation, then combine causal and padding masks. Skip the padded query. This implementation rejects empty rows. Verify that each allowed row sums to one and that the first causal output copies the first value. Expect row 1 ≈ [0.66048, 5.35809] with zero-based indexing.","先核对课末两行手算，再合并因果与填充掩码。这里跳过补位查询，函数遇到空行会报错。检查每个有效行的和为一，因果输出首行等于第一个值。下标从 0 开始，第 1 行约为 [0.66048, 5.35809]。"]},
      {text:["Change both the key and value of the final token. Compare the first two outputs with and without a mask. Expect maximum changes of 0 and about 11.44376, respectively.","同时修改末词的键和值。比较开关掩码时前两行的结果，有掩码时最大变化为 0，关闭掩码时约为 11.44376。"]},
      {text:["A3 Q1 involves image captioning. Verify (2, 3, 8) → (2, 4, 3, 2) → (2, 3, 8). At each position t use keys 0 through t and compare the cached output to row t of full causal attention.","A3 Q1 涉及图像描述。核对拆头与合并 (2, 3, 8) → (2, 4, 3, 2) → (2, 3, 8)。每个位置 t 用第 0 至 t 个键，将单行缓存解码的结果与完整因果注意力的第 t 行对照。"]},
      {text:["Send two caption queries to three image keys. Mask the final key, then perturb its value. Compare both outputs with the unmasked control.","让两个描述词查询三个图像区域。遮住最后一个键再扰动它的值，与未遮蔽时的两个输出对照。"]},
      {reading:11,text:["Build four sinusoidal channels. Compare a token swap before and after adding position vectors at fixed slots. Check the dot product at a fixed relative offset.","生成四个正弦与余弦通道。在固定槽位加位置向量前后分别交换词元。检查相对间隔不变时的点积。"]},
    ],
    tip:["Why would applying a top-left one-row triangular mask to a long cache return only the first token?","对长缓存应用左上对齐的单行三角掩码，为什么只会读到第一个词元？"],
  },
  {
    optional:{level:"advanced",title:["Derive the dot product of position vectors","推导正弦位置向量点积"]},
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
