import type { GuidedSection } from '../chapter'

export const sections: GuidedSection[] = [
  {
    label:["State","循环状态"], heading:["One transition, many steps","同一组权重，逐步读入"],
    intro:["Split “a dog runs” into three tokens, the pieces we read. Here each is a word. A token ID selects a learned row called an embedding. Use one number per row for now.","把 “a dog runs” 切成三个 Token（词元）。这里按词切，实际也可以是字或词的一部分。用编号去表里取一行可学习的数字，这行就是 Embedding（词嵌入）。先让每行只有一个数。"],
    blocks:[
      {math:"h_t=\\tanh(w h_{t-1}+x_t)",
        text:["A recurrent neural network (RNN) updates its hidden state h using input x and the previous state. Here h₀ = 0.5, x₁ = 0.2 and w = 0.8, so the first state is tanh(0.6) ≈ 0.537. tanh keeps each coordinate between −1 and 1.","循环神经网络（RNN）把新输入 x 和上一步的记忆合成新的隐藏状态 h。比如初值 0.5，读入 a 的 0.2，得到 tanh(0.8 × 0.5 + 0.2) ≈ 0.537。tanh 把每个分量压到 −1 和 1 之间。"]},
      {text:["The same rule reads dog next. Changing the first word can change later states. With w = 0 the new state depends only on the current word. Longer sequences reuse the same weights.","下一步带着这个状态读 dog。改掉第一个词可能影响后面几步。若 w = 0，每一步就只看当前词。序列再长也复用同一组权重。"]},
    ],
    detail:{level:"deeper",title:["Count the weights of a vector RNN","换成向量后怎样数参数"],blocks:[
      {math:"h_t=\\tanh(W_x x_t+W_h h_{t-1}+b)",
        text:["For a D-dimensional input and H hidden units, the two weight matrices have shapes H × D and H × H. We reuse both at every step. A sequence twice as long costs more computation but adds no weights.","输入维度为 D，隐藏单元数为 H，两块权重的形状分别是 H × D 和 H × H。每步复用这两块权重。序列加倍会增加计算量，参数量不变。"]},
      {math:"H(D+H+1)",
        text:["This counts a vanilla cell with one bias vector, excluding embeddings and the output projection. With D = 3 and H = 2 we need 12 learned scalars. The initial state can be fixed to zero.","这里按一个偏置向量计算普通循环单元，词嵌入和输出投影另算。D = 3、H = 2 时需要学习 12 个标量。初始状态可以设成零。"]},
    ]},
    tip:["What would change if you gave each time step its own matrix? Consider a sequence longer than any training example.","如果每个时间步单独学习一个矩阵，遇到比训练样本都长的序列会怎样？"],
  },
  {
    label:["Tokens","词元与标签"], heading:["Predict the next token","用前缀预测下一个词元"],
    intro:["After “a dog”, predict “runs”. BOS starts a sentence, EOS ends it, and PAD fills unused slots. Read the input and its target in the same column.","读完 “a dog”，下一词应该预测 runs。BOS 表示开始，EOS 表示结束，PAD 只用来补齐长度。每列上面是当前输入，下面是它要预测的目标。"],
    blocks:[
      {text:["A linear layer maps a hidden state to one score per vocabulary entry. Softmax gives probabilities. During training we supply the true previous word (teacher forcing). In generation we feed back our own prediction.","线性层把隐藏状态变成词表里每个词的分数，Softmax 再转成概率。训练时喂入真实的前一个词，叫教师强制（teacher forcing）。生成时要喂回模型自己选的词。"]},
      {text:["Average the next-token cross-entropies over valid targets. EOS teaches when to stop. Ignore PAD, and skip batches with no valid target.","把有效目标的下一词交叉熵加起来，除以有效目标数。EOS 教模型何时停，要计入。PAD 不计入，整批没有有效目标就跳过。"]},
    ],
    detail:{level:"deeper",title:["Batch shapes, sentence probability and masked loss","按批查表、整句概率与掩码损失"],blocks:[
      {text:["B sequences of length T index rows of width D. The shape goes from (B,T) to (B,T,D).","B 条长为 T 的序列查宽度 D 的向量，形状从 (B,T) 变成 (B,T,D)。"]},
      {math:"p(y_{1:T})=\\prod_{t=1}^T p(y_t\\mid y_{<t})",
        text:["For a caption, also condition every factor on the image. During training feed [BOS, a, dog] and predict [a, dog, EOS]. Feeding the correct preceding tokens is teacher forcing.","图像描述还要让每一项都以图像为条件。训练时输入 [BOS, a, dog]，预测 [a, dog, EOS]。把真实的前序词作为输入称为教师强制。"]},
      {math:"L=-\\frac{\\sum_{bt}m_{bt}\\log p_{bt}(y_{bt})}{\\sum_{bt}m_{bt}}",
        text:["Project each state to V vocabulary scores. Here we average over valid targets with mask m. Count EOS, exclude PAD and skip batches with zero valid targets. Other reductions change the gradient scale.","把每个状态投影成 V 个词表分数。这里用掩码 m 对有效目标求平均，计入 EOS，排除 PAD，全空批次跳过。换用其他归约方式会改变梯度尺度。"]},
    ]},
    tip:["If the input and target contain the very same token at every position, how can the model cheat?","若输入和目标在每个位置都是同一个词，模型可以怎样取巧？"],
  },
  {
    label:["BPTT","时间反传"], heading:["Follow the gradient backward","沿时间轴追踪梯度"],
    intro:["Suppose the only error comes after “runs”. The state for “dog” still helped create that prediction. Follow those links in reverse. This is backpropagation through time (BPTT).","假设只在读完 runs 后算损失。读 dog 时的状态也参与了这个预测。沿着这些连接反向追溯，就是沿时间反向传播（BPTT）。"],
    blocks:[
      {text:["Each state can receive a gradient from its own prediction and another through the next state. Add the two, then apply the local tanh derivative.","一个状态可以收到两份梯度，一份来自本步预测，一份经下一步传回来。先相加，再乘本步 tanh 的导数。"]},
      {math:"\\frac{\\partial L}{\\partial w}=g^{(1)}_w+g^{(2)}_w+g^{(3)}_w",
        text:["Imagine three copies of one weight. A tiny change to that weight affects all three uses. Sum their contributions for one parameter update.","把共享权重画成三份。实际微调这个权重，三处都会受影响，所以要把三处的贡献相加，再更新同一个参数。"]},
    ],
    detail:{level:"deeper",title:["From scalar contributions to matrix gradients","从标量贡献推到矩阵梯度"],blocks:[
      {math:"\\delta_t=(g_t+W_h^\\top\\delta_{t+1})\\odot(1-h_t^2)",
        text:["Here g is the local loss derivative with respect to the state. Delta is the preactivation derivative. Start with zero future contribution at the last step.","g 表示本步损失对状态的导数，δ 表示损失对激活前数值的导数。从最后一步开始，来自未来的贡献为零。"]},
      {math:"\\nabla_{W_h}L=\\sum_t\\delta_t h_{t-1}^\\top",
        text:["Every use of the same matrix contributes an outer product. Detaching the state at a chunk boundary preserves the forward value and cuts the gradient across that boundary.","同一矩阵每使用一次就贡献一个外积。在分段边界分离状态会保留前向值，并切断跨越该边界的梯度。"]},
    ]},
    tip:["If only the final prediction is scored, why include earlier uses of the weight?","即便只在末尾计算损失，为什么只取最后一步的贡献也会漏掉梯度？"],
  },
  {
    label:["Stability","梯度稳定性"], heading:["Why a large weight can still forget","权重大，梯度也可能消失"],
    intro:["An early word can be many links away from the loss. If each link passes half the gradient, three links pass 1/8. If each doubles it, three pass eight times as much.","开头的词离最后的损失可能很远。如果每步梯度都减半，三步只剩 1/8，这就是梯度消失的趋势。若每步翻倍，三步放大到 8 倍，长链上可能出现梯度爆炸。"],
    blocks:[
      {math:"\\frac{\\partial h_T}{\\partial h_0}=\\prod_{t=1}^T w(1-h_t^2)",
        text:["With no new input, each link contributes w times the slope of tanh, 1 − h². At h₀ = 0 the state stays zero but sensitivity after T steps is w raised to T.","没有新输入时，每一步都乘 w 和 tanh 的局部斜率 1 − h²。初值为零时，状态一直是零，T 步后的敏感度却是 w 的 T 次方。"]},
      {text:["A large weight can push tanh into a nearly flat region. Clipping limits the size of an exploding gradient but cannot recover a lost signal.","大权重也可能把 tanh 推入几乎水平的区域，局部斜率很小。梯度裁剪能限制爆炸的幅度，救不回已经消失的信号。"]},
    ],
    detail:{level:"deeper",title:["How norm clipping rescales a gradient","按范数裁剪梯度"],blocks:[
      {math:"g'=g\\min(1,\\tau/\\lVert g\\rVert_2)",
        text:["For nonzero g this rescales an oversized gradient to norm τ. Leave a zero gradient alone. Clipping limits explosions but cannot recover a vanished signal.","对非零梯度 g，范数超过阈值时整体缩放到 τ，零梯度保持不变。裁剪限制爆炸，无法找回消失的信号。"]},
    ]},
    tip:["With w = 1.5 compare initial states 0 and 0.5. Which preserves more sensitivity after eight steps?","令 w = 1.5，比较初始值 0 和 0.5。八步后哪个对初值更敏感？"],
  },
  {
    label:["LSTM","长短期记忆"], heading:["Separate storage and exposure","分开控制存储与输出"],
    intro:["Long short-term memory (LSTM) adds a memory c alongside the visible state h. A gate is a learned number per coordinate, close to zero to block or close to one to pass.","长短期记忆网络（LSTM）除了可见状态 h，还维护一份记忆 c。门就是模型为每个分量算出的开关，接近 0 时挡住，接近 1 时放行。"],
    blocks:[
      {text:["Forget f keeps part of the old memory. Input i writes part of a candidate. Output o exposes part of tanh(c). Try f = 1, i = 0 and change o. Can you hide the memory without losing it?","遗忘门 f 决定保留多少旧记忆，输入门 i 决定写入多少候选内容，输出门 o 决定展示多少 tanh(c)。试试 f = 1、i = 0，再改变 o。能暂时隐藏记忆又不丢掉它吗？"]},
      {text:["An open path can carry a clue farther. Repeated partial forgetting can still weaken it.","保留通道打开时，线索可以传得更远。每步忘掉一点，时间长了仍会衰减。"]},
    ],
    detail:{level:"deeper",title:["Inspect the direct gradient path","看懂记忆的直接梯度路径"],blocks:[
      {text:["The usual cell computes three sigmoid gates and a tanh candidate from the input and previous hidden state. ⊙ means elementwise multiplication.","标准单元用当前输入和上一步 h 计算三个 sigmoid 门与一个 tanh 候选值。⊙ 表示逐元素相乘。"]},
      {math:"c_t=f_t\\odot c_{t-1}+i_t\\odot\\tilde c_t,\\quad h_t=o_t\\odot\\tanh c_t",
        text:["The forget gate scales old memory. The input gate controls writing. The output gate controls exposure. Closing the output can hide a value while retaining it.","遗忘门缩放旧记忆，输入门控制写入，输出门控制可见性。关闭输出门时，仍可保留内部记忆。"]},
      {math:"\\left.\\frac{\\partial c_T}{\\partial c_0}\\right\\vert_{\\text{direct}}=\\prod_t f_t",
        text:["Holding the gates and candidates fixed isolates the direct path. With f = 0.9 only about 35% remains after ten steps. Other gradient paths go through h and the gates.","固定门值和候选值可以单独看直接路径。若 f 为 0.9，十步后只剩约 35%。完整梯度还包括经过 h 和门的其他路径。"]},
    ]},
    tip:["Set the input gate to zero and vary the output gate. Which quantity stays fixed?","把输入门设为零，改变输出门。哪个量保持不变？"],
  },
  {
    label:["GRU","门控循环"], heading:["Compare gate conventions","辨认门的约定"],
    intro:["A gated recurrent unit (GRU) keeps a single state. The reset gate r controls how much of the past shapes a candidate. The update gate z blends that candidate with the old state.","门控循环单元（GRU）只维护一个状态。重置门 r 影响旧信息怎样参与候选值的计算，更新门 z 决定把旧状态和候选值怎样混合。"],
    blocks:[
      {text:["Here z is the share kept from the old state. With z = 1 the candidate has no effect, even if the reset gate changes it.","这里沿用 PyTorch 的约定，z 是旧状态的占比。z = 1 时，即使重置门改变了候选值，最终状态也不受影响。"]},
      {math:"h_t=z_t\\odot h_{t-1}+(1-z_t)\\odot n_t",
        text:["For h = 1, n = −1 and z = 0.75 the result is 0.5. Some texts swap z and 1−z. Read the equation before interpreting an open gate.","旧值为 1、候选值为 −1、z 为 0.75 时，结果为 0.5。有的资料把 z 和 1−z 对调，理解门的作用前要先看公式。"]},
    ],
    detail:{level:"deeper",title:["Trace the reset gate in PyTorch","看清重置门在矩阵乘法的哪一侧"],blocks:[
      {math:"n_t=\\tanh(W_{in}x_t+b_{in}+r_t\\odot(W_{hn}h_{t-1}+b_{hn}))",
        text:["The reset gate r controls the recurrent contribution to the candidate. Applying a vector gate before the matrix product generally gives another result.","重置门 r 控制过去的信息对候选值的贡献。把向量门提前到矩阵乘法之前，一般会得到不同结果。"]},
    ]},
    tip:["If r is zero and z is one, can the old state survive? Trace both paths.","若 r 为零而 z 为一，旧状态能保留下来吗？分别沿两条路径推理。"],
  },
  {
    label:["Caption","图像描述"], heading:["From an image to a sentence","从图像到一句话"],
    intro:["One captioner projects a CNN feature vector v into the initial state. A sequence-to-sequence translator can similarly initialize a decoder with an encoder state.","一种图像描述模型把 CNN 特征 v 投影为初始状态。序列翻译模型也可以用编码器的状态初始化解码器。"],
    blocks:[
      {math:"h_0=W_vv+b_v,\\quad s_t=W_yh_t+b_y",
        text:["Begin with BOS. With scores sₜ, pick a token and feed it back. If the model picks cat, the next prediction sees “a cat” even when the photo shows a dog. Stop on EOS or at a length limit. Greedy decoding can miss a better whole sentence.","从 BOS 开始，根据分数 sₜ 选词再喂回去。即使图里是狗，一旦误选 cat，下一步读到的也会是 “a cat”。遇到 EOS 或长度上限停止。逐步贪心选择可能错过整体更好的句子。"]},
      {text:["A fixed summary has to retain all useful details while each new word changes the state. In L8 the decoder can query a set of image features again at every step.","固定摘要要保留所有有用细节，生成新词又会改变状态。到了 L8，解码器可以在每一步重新查询一组图像特征。"]},
    ],
    tip:["Where would an early wrong word enter the model during inference? Would it enter the same way in training?","推理早期选错的词会从哪里进入下一步？训练时也会这样进入吗？"],
  },
  {
    optional:{level:"deeper",title:["Run five NumPy checks in order","用五格 NumPy 验证前向、反传和标签"]},
    codeCells:true,
    label:["Check","代码验证"], heading:["Audit a tiny caption decoder","核对微型解码器"],
    intro:["Use NumPy on CPU. Fix the data before checking a derivative. Each cell builds on the previous one.","使用 CPU 和 NumPy。在检查导数前固定数据，五格代码顺序运行。"],
    blocks:[
      {text:["Unroll three steps with shared weight 0.8. Track which values come from inputs and which come from the previous state. Expect h₃ ≈ 0.50392821.","用共享权重 0.8 展开三步。区分每一步的输入贡献和上一状态贡献。核对 h₃ ≈ 0.50392821。"]},
      {text:["Use the final state as the objective. Sum the three contributions to dw and compare with a central difference. Both should give 0.67815465. For section 03 multiply these terms by h₃ − 1 and read from last to first.","以末状态作为目标，对 dw 的三项贡献求和，并用中心差分核对，两者应约为 0.67815465。对照第 03 节的平方损失时，各项还要乘 h₃ − 1，并从末步往回读。"]},
      {text:["Count both EOS tokens and skip PAD. Uniform scores give ln 4 for any label. Give each next token a score of 4 and all others 0. Over the same five positions, expect 0.05349 for next-token labels and 3.25349 for current-token labels. Why do only four labels change? Perturbing scores at PAD must leave the loss unchanged.","两个 EOS 都计入，跳过 PAD。分数全为零时，任何标签的损失都是 ln 4。给下一个词打 4 分，其余打 0 分。在相同的 5 个位置上，用下一个词作标签时平均损失约为 0.05349，误用当前词时约为 3.25349。为什么只有 4 个标签改变？扰动 PAD 位置的分数，损失应保持不变。"]},
      {reading:9,text:["Look up [dog, EOS, dog]. Compare indexed addition with a one-hot matrix product. Both contributions to dog must survive, giving [4, 1].","查表 [dog, EOS, dog]。对比按索引累加与独热矩阵乘法，dog 的两次贡献应合成 [4, 1]。"]},
      {reading:10,text:["Exponentiate the mean loss from cell 3. Check that the perplexity of uniform predictions is 4 and changing the score at PAD has no effect.","将第 3 格的平均损失取指数。核对均匀预测的困惑度为 4，修改 PAD 位置的分数不应影响结果。"]},
    ],
    tip:["Try the same token twice. Why must the two embedding gradients add into the same row?","让同一个词出现两次。为什么两次的嵌入梯度需要累加到同一行？"],
  },
  {
    optional:{level:"deeper",title:["Derive the gradient for a repeated word","追踪同一个词反复出现时的梯度"]},
    label:["Embedding","词嵌入"], heading:["One row, multiple gradient paths","同一行接收多条梯度"],
    intro:["Give each of V token IDs a row of D learned features. Reading ID i selects row i without constructing a length-V vector.","为 V 个词元编号各存一行 D 维可训练特征。读取编号 i 直接取第 i 行，无需真的创建长度为 V 的向量。"],
    blocks:[
      {math:"E\\in\\mathbb R^{V\\times D},\\quad X=OE,\\quad O_{ti}=\\mathbf 1[s_t=i]",
        text:["Each row of O is one-hot. Multiplying by E selects one row. A batch of IDs of shape (B,T) becomes (B,T,D). The table has VD parameters regardless of sequence length.","O 的每行是独热向量，与 E 相乘就选出一行。(B,T) 的编号查表后得到 (B,T,D)。无论序列多长，表内都是 VD 个参数。"]},
      {math:"\\frac{\\partial L}{\\partial E_i}=\\sum_{t:s_t=i}\\frac{\\partial L}{\\partial X_t}",
        text:["The transpose of O collects all matching positions, including repeats across samples. A plain lookup contributes zero to unused rows. An indexed assignment can overwrite a repeated contribution.","O 的转置把同一编号的所有位置汇集到一起，包括跨样本的重复项。单看查表这条路径，未读取的行梯度为零。直接按索引赋值可能覆盖重复项。"]},
    ],
    tip:["In cell 4 of section 8, try grad[ids] += upstream on a fresh zero array. What happens to grad[dog]? Why can buffered indexing lose a contribution?","第 08 节第 4 格中，另取全零数组，试用 grad[ids] += upstream。grad[dog] 变成什么？为什么索引读出的临时副本会让重复行漏加？"],
  },
  {
    optional:{level:"advanced",title:["Compare perplexities on valid tokens","用有效词元比较困惑度"]},
    label:["Perplexity","困惑度"], heading:["From token loss to perplexity","从词元损失到困惑度"],
    intro:["Use natural logarithms and the same next-token targets as in section 8. Count EOS and omit padded targets from both the sum and the count N.","沿用第 08 节的下一词标签，用自然对数。计入 EOS，同时从损失和与计数 N 中排除填充目标。"],
    blocks:[
      {math:"\\ell=-\\frac1N\\sum_{t\\in\\mathcal V}\\ln p_t(y_t),\\qquad \\mathrm{PPL}=e^{\\ell}",
        text:["Here 𝒱 is the set of valid positions. Perplexity is the reciprocal geometric mean probability of the correct tokens. A uniform four-way model gives 4. Confident errors can push it above the vocabulary size.","𝒱 表示有效位置。困惑度是真实词元概率的几何平均数的倒数。四类等概率时为 4。高置信度错判能让困惑度超过词表大小。"]},
      {text:["Pool negative log-likelihood sums and valid counts before exponentiating. Skip empty groups. With zero valid targets the metric is undefined. Changing the tokenizer changes the prediction unit, so compare on the same text, tokenization and scoring rules.","先汇总负对数似然总和与有效计数，再求平均并取指数。跳过空组，全部为空时指标无定义。分词方式会改变预测单位，比较时应固定文本、分词和计分规则。"]},
    ],
    tip:["In cell 5, current-token labels give 2 errors out of 2 and 2 out of 3. At a score gap of 4, expect pooled PPL ≈ 25.88. Averaging the two sentence PPLs gives 36.39. Why does a zero gap hide this error?","第 5 格换用当前词标签，两句分别错了 2/2 和 2/3。分数差为 4 时，按词元汇总得到 PPL ≈ 25.88，直接平均两句 PPL 却得到 36.39。为什么分数差为 0 时看不出这个错误？"],
  },
]
