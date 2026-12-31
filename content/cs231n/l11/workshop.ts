import type { ChapterSection } from '../chapter'
import type { Pair } from '../lessons'

export const steps:ChapterSection[] = [
  {
    label:["Tokens","词元"], heading:["Build a next-token task","把下一个字符变成标签"],
    intro:["Our alphabet is abcdefgh. Pick a cue, then alternate markers e, f, g, h with that cue. One batch contains all eight cues. This tiny corpus is generated locally.","词表为 abcdefgh。先选一个提示字符，然后让标记 e、f、g、h 与提示字符交替出现。一个批次覆盖八种提示字符，全部数据在本地生成。"],
    blocks:[
      {math:"X=s_{0:T},\\quad Y=s_{1:T+1},\\quad B=T=V=8",
        text:["For cue a, split aeafagaha into two overlapping length-8 windows. At position 0 the model reads a and predicts e. At position 1 it reads ae and must recall a. Never put the answer at the current input position.","提示字符为 a 时，把 aeafagaha 切成两个相差一位、长度均为 8 的窗口。位置 0 读入 a 并预测 e，位置 1 读入 ae，要回忆 a。检查当前位置的输入是否偷带了答案。"]},
      {text:["Step 1 sets a CPU seed and one thread. Use integer IDs for embedding lookup. The vocabulary is deliberately small so you can trace every prediction on paper.","第 1 步固定随机种子，使用单个 CPU 线程。词嵌入按整数编号查表。词表刻意做小，方便逐字符手算预测过程。"]},
    ],
    tip:["Trace x[0, 3] and y[0, 3]. Check both windows before training.","写出 x[0, 3] 和 y[0, 3]，先检查窗口再开始训练。"],
  },
  {
    label:["Attention","注意力"], heading:["Split heads and block the future","拆分多头并屏蔽未来"],
    intro:["Map 32 features to four heads of width 8. A single projection produces Q, K and V. Each head may read the current and earlier keys, including the diagonal.","将 32 维特征分给 4 个头，每头 8 维。一次投影产生 Q、K、V。每个头可以读取当前位置及之前的键，保留对角线。"],
    blocks:[
      {math:"(B,T,D)\\to(B,T,H,d)\\to(B,H,T,d)",
        text:["Reshape the feature axis, then transpose. Directly reshaping to the last shape silently mixes positions. Step 2 uses two sequences of length five to catch accidental axis swaps.","先拆特征轴，再转置。直接 reshape 成最终形状会打乱时间位置。第 2 步特意用两条长度 5 的序列，便于发现维度错位。"]},
      {math:"A=\\operatorname{softmax}_{j}(QK^\\top/\\sqrt d+M),\\quad O=AV",
        text:["Set M to negative infinity above the diagonal before normalizing. Check that forbidden weights are zero and rows sum to one. Compare the output with PyTorch scaled dot-product attention using is_causal=True.","归一化前将对角线上方的分数设为负无穷。验证禁区权重为零、各行和为一。用 PyTorch 的 is_causal=True 结果交叉核验。"]},
      {text:["For paired right-padded windows, valid_keys has shape (B,T). Broadcast it as (B,1,1,T). Intersect valid keys with the causal triangle before Softmax. A padded query can still attend to earlier keys. Exclude its target from the loss separately.","对右侧填充的输入与目标窗口，把 (B,T) 的 valid_keys 扩为 (B,1,1,T)。在 Softmax 前取有效键与因果三角形的交集。填充位置的查询仍能读取较早的键，损失还需单独忽略对应目标。"]},
    ],
    tip:["Merge by swapping the axes back. Why can a forbidden score of zero still attract attention?","合并时先交换回原来的轴。为何把禁区分数设为零仍会分到权重？"],
  },
  {
    label:["Block","残差块"], heading:["Wire a pre-norm decoder","搭建前置归一化解码器"],
    intro:["Add a learned position vector to each token embedding. Use two decoder blocks, a final LayerNorm and a separate vocabulary projection. There is no dropout or cross-attention in this model.","词嵌入加上可学习的位置向量，经过两个解码块、末层 LayerNorm 和独立词表投影。本模型关闭 dropout，也不使用交叉注意力。"],
    blocks:[
      {math:"U=X+\\operatorname{Attn}(\\operatorname{LN}_1(X))",
        text:["Normalize each token across its features. The attention branch mixes positions. Its output must return to width 32 for the residual addition.","对每个词元沿特征维归一化。注意力支路混合不同位置的信息，输出必须回到 32 维才能与残差相加。"]},
      {math:"Z=U+\\operatorname{FFN}(\\operatorname{LN}_2(U))",
        text:["The second branch runs 32 → 64 → 32 with GELU at every position. Change inputs from position 4 onward. Earlier logits must stay fixed and at least one later logit should change.","第二条支路在每个位置执行 32 → 64 → 32 的变换，中间经过 GELU。从下标 4 开始改变输入。前四行 logits 必须不变，后面至少有一个分数改变。"]},
    ],
    tip:["Use U in both paths of the second addition. A shape check alone cannot catch a stale residual.","第二次相加的两条路径都从 U 出发。只核对形状无法发现误用旧残差的问题。"],
  },
  {
    label:["Training","训练"], heading:["Memorize a batch, then challenge it","记住一个批次，再换个顺序"],
    intro:["Keep all 64 input positions. Flatten the batch and time axes together. Pass raw vocabulary scores and integer targets to cross entropy.","保留全部 64 个预测位置。将批次轴和时间轴一起展平，原始词表分数与整数标签直接传给交叉熵。"],
    blocks:[
      {math:"\\mathcal L=-\\frac{1}{BT}\\sum_{b,t}\\log p_\\theta(y_{bt}\\mid x_{b,\\le t})",
        text:["Use AdamW with decay 0.01. With scalar parameter 2, gradient 0.5, initial moments zero and learning rate 0.002, the first weight is about 1.99796. Step 4 checks this update independently.","使用权重衰减为 0.01 的 AdamW。参数为 2、梯度为 0.5、初始矩为零、学习率为 0.002 时，首步权重约为 1.99796。第 4 步单独核对这一步。"]},
      {math:"\\eta_s=0.01\\begin{cases}s/5&s\\le5\\\\(1+\\cos(\\pi(s-5)/75))/2&s>5\\end{cases}",
        text:["Steps count optimizer updates, starting at 1. Overfit this batch in 80 steps. Expect training loss below 0.05. Then evaluate reversed markers hgfe without updating. Compare the losses to see the effect of a change in the data distribution.","步号按优化器更新计，从 1 开始。用 80 步让训练损失低于 0.05。再将标记顺序反转成 hgfe，只评估不更新，观察分布变化如何影响结果。"]},
    ],
    tip:["Predict the learning rates at steps 1, 5, 30 and 80. Explain why a low training loss tells us little about unseen sequences.","预测第 1、5、30、80 步的学习率。说明为什么训练损失很小仍不能说明模型会处理新序列。"],
  },
  {
    label:["Resume","续训"], heading:["Split the gradient, then resume one update","拆分梯度，再从快照续训"],
    intro:["Return to the end of warmup. Step 5 uses a separate model so the trained generator stays intact. Compare gradients before clipping with a full batch of eight.","回到预热结束时。第 5 步用独立模型，保留训练好的生成器。先在裁剪前对照八个样本组成的大批次梯度。"],
    blocks:[
      {math:"g=\\sum_i\\frac{n_i}{\\sum_j n_j}\\nabla\\bar{\\ell}_i",
        text:["Weight each microbatch mean by its share of valid tokens. Four groups of two get equal weight. Groups of 3, 3 and 2 need different weights. Accumulate first, then clip the global norm once, step once and advance the schedule once.","局部均值按有效词元占比加权。四组各两个样本时权重相同，分成 3、3、2 时末组应减小权重。全部累积后，整体裁剪一次、更新一次、学习率步号推进一次。"]},
      {text:["Save weights, AdamW state, step and CPU RNG state in memory after step 5. Rebuild the optimizer on the new parameters. Compare step 6 with continuous training using tolerances. Check that the saved step and both moments still match step 5 exactly.","在第 5 步后把权重、AdamW 状态、步号和 CPU 随机状态存入内存。在新参数上创建优化器。恢复第 6 步，用数值容差和连续训练对照。再确认快照中的步数、一阶矩和二阶矩仍与第 5 步完全一致。"]},
      {text:["Now keep just one prediction in each of the last two samples. Three microbatches contain 24, 24 and 2 targets. Their shares become 48%, 48% and 4%. Padding uses an ordinary input ID and a target sentinel of −100. Skip groups with no targets and reject an entirely empty batch.","再把最后两个样本各缩到一个有效预测。三个微批分别有 24、24、2 个有效目标，权重变为 48%、48%、4%。填充输入用词表内编号占位，目标用 −100。跳过没有目标的组，整批为空时报错。"]},
      {text:["Count all targets in each group. Tail lengths (1, 0) and (0, 1) both contribute one token. With (1, 5) the last group contributes 6 of 54 tokens. What goes wrong if you double the first length?","组内要把每条序列的有效目标都算上。末组长度为 (1, 0) 或 (0, 1) 时都要保留一个词元。换成 (1, 5) 时，末组占全部 54 个词元中的 6 个。只把第一条的长度乘二会怎样？"]},
      {text:["Compare with individually cropped sequences. Changing the filler must leave the valid loss unchanged. Equal group weights and weights by sample count both overstate the last group in this example.","与逐条截短的序列核对。更换填充字符不应改变有效损失。在这个例子里，微批等权和按样本数加权都会高估末组贡献。"]},
    ],
    tip:["Run step 5 twice. Deep-copy AdamW state on load so each run advances from step 5 to 6. Try omitting optimizer restoration. Which check fails? Shuffled data also needs a reproducible sample order and cursor.","连跑两次第 5 步。加载时深拷贝 AdamW 状态，确保两次都从第 5 步走到第 6 步。试着省略优化器恢复，哪个检查会失败？打乱数据时还需恢复样本顺序与读取位置。"],
  },
  {
    label:["Decode","生成"], heading:["Generate eight characters and audit the cost","续写八个字符，核对计算成本"],
    intro:["Start with a and repeatedly select the largest logit at the last visible position. Recompute the whole prefix each time. The last call sees eight tokens and predicts a ninth.","从 a 开始，每次取最后一个可见位置得分最大的字符，重新计算整个前缀。最后一次输入八个词元，预测第九个字符。"],
    blocks:[
      {math:"P=(2V+T_{\\max})D+L(4D^2+2DF+4D)+2D",
        text:["The position table has T_max = 8 rows even for shorter prefixes. Count both token tables, positions, four attention projections, both FFN matrices and all norm scales and biases. Linear layers have no bias. FP32 parameters, gradients and two Adam moments occupy 16P bytes. Exclude activations, step counters and temporary storage.","位置表容量固定为 8，缩短前缀不会改变参数量。分别计输入嵌入、输出投影、位置表、四个注意力投影、两块前馈矩阵和所有归一化的缩放与偏置。线性层无偏置。FP32 参数、梯度及两份 Adam 矩共 16P 字节，激活、计步器和临时空间另算。"]},
      {math:"C=2BT[L(4D^2+2DF+2TD)+DV]",
        text:["Use the actual prefix length T, L = 2 blocks and FFN width F = 64. Count a multiply-add as two FLOPs. Include both dense attention products, projections, FFN and the vocabulary head for one full forward pass. Exclude backward, Softmax, normalization and elementwise operations. Compare this estimate with the code.","按实际前缀长度 T、层数 L = 2 和前馈层宽度 F = 64 核算。一次乘加计两次浮点运算。只算一次完整前向的两个稠密注意力矩阵乘、投影、前馈层和词表头。反向、Softmax、归一化、逐元素运算另计。对照代码验算。"]},
      {math:"p_i=\\frac{\\exp(z_i/\\tau)}{\\sum_j\\exp(z_j/\\tau)},\\qquad \\tau>0",
        text:["Greedy takes the largest score. Sampling divides logits by temperature before Softmax. Lower temperatures concentrate mass. Top-k keeps k leaders. Top-p keeps the shortest descending prefix with cumulative probability at least p. Renormalize after either filter.","贪心取最高分。采样先把分数除以温度，再做 Softmax。降低温度会集中概率。Top-k 保留前 k 项，Top-p 按概率降序取累计概率至少为 p 的最短前缀。两种过滤都要重新归一化。"]},
      {text:["The optional lab reuses fixed logits and the same eight random draws to isolate each filter. In the notebook compare those independent draws with actual generation, where every new character changes the next model input. Why might all four strategies agree on the memorized example?","选做实验固定分数与八个随机数，单独观察过滤策略。在 Notebook 里对比这八次独立抽样与真实生成，后者每追加一个字符都会改变模型的下一次输入。为何四种策略在记住的样例上可能生成相同结果？"]},
    ],
    tip:["Expect aeafagaha, 17,472 parameters, 279,552 state bytes and 2,260,992 FLOPs. Which terms grow quadratically with sequence length?","核对 aeafagaha、17,472 个参数、279,552 字节状态和 2,260,992 FLOPs。哪几项随序列长度平方增长？"],
  },
  {
    label:["Fit","训练与对照"],heading:["Can the model learn eight strings?","模型能记住八条短串吗？"],
    intro:["Start with the untrained decoder. Predict which loss should fall after repeating the same batch. Keep the data and learning rate fixed.",
      "先用未训练的解码器测一次损失。固定数据和学习率，反复训练同一批短串。猜一猜，哪种顺序的损失会下降？"],
    blocks:[
      {text:["Each of 8 rows has 8 targets. Flatten the first two axes of the scores to get 64 predictions, each over 8 characters. Match them to the 64 target IDs in the same order.",
        "8 行各有 8 个目标。把分数的前两维合并，得到 64 行，每行给 8 个字符打分。目标也按同一顺序排成 64 个编号。"]},
      {text:["Zero gradients, predict, compute cross-entropy, backpropagate, then update. Repeat 80 times. Compare the original strings with the same cues and reversed markers, without updating again.",
        "清空梯度，前向计算，求交叉熵，反传，再更新。重复 80 次。然后停下更新，比较原串与提示字符相同、标记顺序相反的短串。"]},
    ],
    tip:["A falling training loss checks the training loop. Reversing the pattern probes what was learned. It is not an independent estimate of real-world performance.",
      "训练损失下降说明模型学会了拟合。换序能检查它依赖什么规律，实际泛化能力还需要独立数据验证。"],
  },
  {
    label:["Generate","生成与检验"],heading:["Generate without the answer key","只给开头，让模型自己续写"],
    intro:["Feed b alone. Predict one character, append it, then repeat. Compare with the expected pattern only after decoding.",
      "先只输入 b。预测一个字符，接到末尾，再把新前缀送回模型。生成结束后才拿目标串核对。"],
    blocks:[
      {text:["Use evaluation mode with gradients off. Read the last row of logits and take the largest score. The model accepts eight inputs and can therefore predict a ninth character.",
        "切换到评估模式，关闭梯度。取最后一行原始分数（logits），选得分最高的字符。模型最多读 8 个输入，所以能预测第 9 个字符。"]},
      {text:["Both aeaf and bebf end in f. Which letter should come next in each? In step 5, compare the full prefixes with just f at the same position. Without earlier tokens the model receives identical information. Why does attention help?",
        "aeaf 和 bebf 都以 f 结尾，下一字各是什么？第 5 步先看完整前缀，再只留下同一位置的 f。失去前文后，两次输入的信息完全相同。注意力在这里帮了什么忙？"]},
      {text:["Now change only the suffix. Earlier scores should stay fixed. Compare with the unmasked control from step 3.",
        "再只改输入后半段，前半段分数应该不变。对照第 3 步的无掩码结果，确认实验能发现泄漏。"]},
    ],
    tip:["Training supplies the true prefix. During generation each choice becomes part of the next input. A correct sample alone cannot prove causality.",
      "训练时给真实前文，生成时每次选择都会进入下一轮输入。生成正确还要配合前缀检验，才能排查未来信息泄漏。"],
  },
]

export const readiness:Pair[] = [
  ['Turn nine characters into eight aligned predictions. What would a real tokenizer change?','把九个字符变成八组预测，解释换成真实分词器后哪些环节要变。'],
  ['Implement attention from matrix products. Make a future-token perturbation test fail by removing the mask.','从矩阵乘法实现注意力，去掉掩码，验证未来词元扰动能使测试失败。'],
  ['Write both pre-norm residual paths and trace every shape through the vocabulary head.','写出两条前置归一化残差路径，标出直到词表输出的张量形状。'],
  ['Fit the tiny batch, then explain the reversed-order loss and the AdamW step counter.','拟合小批次，解释标记反序后的损失和 AdamW 的计步方式。'],
  ['Match gradients for 3 + 3 + 2 with right padding, then resume step 6 with restored moments and learning rate.','加入右侧填充后核对 3 + 3 + 2 的梯度，恢复矩估计和学习率后续跑第 6 步。'],
  ['Decode from a single prompt. Derive parameter, state and FLOP counts and name the excluded costs.','从一个提示字符生成序列，手算参数、状态和 FLOPs，指出未计入的成本。'],
]

export { checks } from './workshopPractice.ts'
