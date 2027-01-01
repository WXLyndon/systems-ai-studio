import type { Tab } from './journal'
import type { Mode } from './tutorChat'
import type { Pair } from '../content/cs231n/lessons'

type Scene = {tab:Tab|'notice'; lesson:number; workshop:boolean; math:boolean; code:boolean
  correct?:boolean; revealed?:boolean; recap?:boolean; notebook?:'exercise'|'reference'|'trace'
  foundationStep?:number; bridgeTopic?:number
}
export type Prompt = {needs:'concept'|'code'; label:string; question:string; mode:Mode}

// Optional lectures should not assume that the learner took another elective.
const earlierIdeas:Partial<Record<number,Pair>>={
  2:['L1 image tensors','L1 的图像张量'],
  3:['L2 classification loss','L2 的分类损失'],
  4:['L3 gradient descent','L3 的梯度下降'],
  5:['L4 fully connected layers','L4 的全连接层'],
  6:['L5 convolutional feature maps','L5 的卷积特征图'],
  7:['L6 feature extraction from an image','L6 从单张图提取特征的过程'],
  8:['L7 recurrent hidden state','L7 的循环隐藏状态'],
  11:['L3 mini-batch updates','L3 的小批量更新'],
  12:['L6 transfer learning','L6 的迁移学习'],
  13:['L8 causal attention','L8 的因果注意力'],
}

const foundationExercises:Pair[]=[
  ['Give me new coin toss counts and two candidate probabilities. Ask me to rank their likelihoods before taking logs.',
    '给我一组新的硬币抛掷次数和两个候选概率。先让我比较似然，再用对数验证。'],
  ['Give me three delivery-time errors. Double the largest and ask how absolute and squared error change.',
    '给我三个配送时间误差，把最大的误差翻倍，让我预测绝对误差和平方误差各会怎样变。'],
  ['Describe two image labeling tasks. Ask me to choose the output activation, target shape and loss for each.',
    '给我两个图像标注任务。让我分别选输出激活函数、目标形状和损失函数。'],
  ['Give me two small distributions. Ask me to decompose cross-entropy into entropy and KL and predict what changes if I swap them.',
    '给我两个小分布。让我把交叉熵拆成熵与 KL，再预测交换两个分布的影响。'],
  ['Give me scores and labels for an imbalanced sample. Ask me to move the threshold and recompute precision and recall.',
    '给我一组类别不平衡的分数和标签。让我移动阈值，重新计算精确率和召回率。'],
  ['Give me a layer width and activation. Ask me to choose an initialization and predict the effect of identical weights.',
    '给出层宽与激活函数，让我选择初始化方式并预测权重完全相同的后果。'],
  ['Give me a short trace of activation and gradient RMS by layer. Ask me to locate the first unstable layer and design a control.',
    '给我几层激活与梯度的 RMS 读数。让我定位第一个不稳定的层，并设计对照实验。'],
  ['Reveal a validation loss curve one epoch at a time, including a tie. Ask me to track patience, the stopping epoch and the best checkpoint.',
    '逐轮给我一条有持平轮次的验证损失曲线。让我跟踪早停计数、停止轮次和最佳检查点。'],
]

const bridgeExercises:[string,Pair][]=[
  ['BPE',['Give me a short byte sequence. Ask me to perform one BPE merge and explain how vocabulary size and sequence length affect costs.',
    '给我一个短字节序列，让我完成一轮 BPE 合并，再解释词表大小和序列长度对开销的影响。']],
  ['RMSNorm',['Give me a vector and a constant shift. Ask me to predict and then check how LayerNorm and RMSNorm respond.',
    '给我一个向量和一个平移常数。让我先预测再验证 LayerNorm 和 RMSNorm 的输出变化。']],
  ['RoPE',['Choose positions for a query and a key. Ask me to design a RoPE dot-product test for shifting both positions together.',
    '给出查询和键的位置。让我设计一个 RoPE 点积实验，检验两个位置同步平移的影响。']],
  ['SwiGLU',['Give me a bias-free GELU feed-forward layer. Ask me to match its parameter budget with SwiGLU and trace the three projections.',
    '给我一个无偏置的 GELU 前馈层。让我用 SwiGLU 匹配参数预算，并写出三次投影的形状。']],
]

// State selects a template locally. Never interpolate answers, card backs or pasted text.
export function quickPrompts({tab,lesson,workshop,math,code,correct,revealed,recap,notebook,foundationStep,bridgeTopic}:Scene, en:boolean):Prompt[] {
  const prompts:Prompt[]=[]
  function add(mode:Mode, label:string, english:string, question:string, translation:string) {
    prompts.push({mode,needs:mode==='debug'?'code':'concept',label:en?english:label,question:en?translation:question})
  }
  if(tab==='notice') return prompts
  if (tab==='lecture') add('socratic','带着问题看','Watch with a question',
    '看这讲之前，我该带着什么问题？先问我一个能暴露前置知识盲点的问题。',
    'Give me one question to keep in mind as I watch. Start by checking a prerequisite I might have missed.')
  if(workshop && foundationStep!==undefined) {
    const [english,chinese]=foundationExercises[foundationStep]
    add('socratic','补遗 · 换例推演','Foundations · Try a variation',chinese+' 等我回答后再点评。',english+' Wait for my answer before giving feedback.')
  }
  if(workshop && bridgeTopic!==undefined) {
    const [name,[english,chinese]]=bridgeExercises[bridgeTopic]
    add('socratic','CS336 · '+name,'CS336 · '+name,chinese+' 等我回答后再点评。',english+' Wait for my answer before giving feedback.')
  }
  const project=lesson===6?'PyTorch':'Tiny Transformer'
  if (notebook==='trace') add('debug','读懂当前行','Trace this line',
    '先问我选中的这一行读入什么、改变什么。等我回答后，用一个具体的张量形状或数值核对。',
    'Ask what the active line reads and what it changes. Wait for my answer, then check one concrete shape or value.')
  else if (notebook==='exercise') add('hint','拆解当前 TODO','Plan this TODO',
    `只针对当前 ${project} 练习的第一处 TODO，先让我说出预期的张量形状或状态变化，再提示一个最小测试。不要写实现。`,
    `For the first TODO in this ${project} cell, ask about expected shapes or state changes, then suggest one minimal test. Do not implement it.`)
  else if (notebook==='reference') add('debug','核对参考实现','Check the reference',
    `从当前 ${project} 参考实现里选一步，让我解释它的张量形状或状态变化，再给一个能发现错误的边界用例。`,
    `Pick one step in this ${project} reference. Ask me to explain its shapes or state changes, then give a boundary test that could catch a mistake.`)
  else if (tab==='assignment' && !workshop) add('hint','只提示下一步','One hint',
    '请只提示下一步该检查什么，留给我自己实现。先不要给完整代码或答案。',
    'Give me one hint about what to check next. Let me implement it without showing the solution or complete code.')
  if (tab==='visualizer' || (workshop && lesson!==6)) add('socratic','先预测再验证','Predict a change',
    '从当前实验里选一个参数，只改变它，让我先预测结果。等我回答后再解释原因。',
    'Vary just one parameter in this experiment. Ask me to predict the result and wait for my answer before explaining why.')
  if (tab==='quiz' || workshop) {
    if (correct===undefined) add('socratic','先分析题意','Unpack the question',
      '先帮我梳理题目的条件，再问一个前置知识问题。不要排除选项或给出答案。',
      'Help me identify the givens, then ask about one prerequisite. Do not eliminate options or give the answer.')
    else if (correct) add('quiz','变式挑战','Try a variation',
      '只改变当前题目的一个条件，考我结论是否仍然成立。等我解释后再点评。',
      'Change one condition in this question and ask whether the conclusion still holds. Wait for my explanation.')
    else add('socratic','定位错因','Trace a mistake',
      '先问我为什么这样选。听完我的思路，再帮我定位可能漏掉的前置知识，先别公布正确选项。',
      'Ask why I chose my answer. After I explain, help me identify a missing prerequisite without revealing the correct option.')
  }
  if (revealed) add('quiz','复述后追问','Check my recall',
    '让我先合上答案复述卡片要点，再根据我的复述追问一个容易忽略的条件。',
    'Ask me to recall the card with the answer hidden. Then ask about one condition I might have missed.')
  else if (tab==='review' || revealed===false) add('quiz','换个例子考我','A fresh example',
    '根据这张卡片换一个例子考我，等我回答后再点评，先不要公布答案。',
    'Test me on this card with a different example. Wait for my answer before giving feedback or revealing the solution.')
  if (recap) add('quiz','听我复述','Check my explanation',
    '从本讲选一个核心问题，先听我用自己的话解释，再改变一个条件让我预测。等我回答后指出最值得回看的一个地方。',
    'Pick one core question. Hear my explanation, then change one condition and ask for a prediction. After I answer, identify one point to revisit.')
  if ((tab==='concepts' || workshop) && math && !recap) add('derive','逐步推导','Derive the formula',
    '先说公式要解决什么问题，再定义符号，一次只推一步。涉及张量时标明张量形状，最后代入一个小数值核对。',
    'State the goal and define each symbol. Justify one step at a time, show tensor shapes where relevant and check a tiny numerical example.')
  if (code) add('debug','跟踪张量形状','Trace shapes',
    '逐行跟踪这段代码的数据流，标出关键张量的输入和输出形状，并建议一个最小的形状检查。',
    'Trace the data flow line by line, label key input and output tensor shapes, and suggest one minimal shape check.')
  if (tab==='concepts' && !recap) {
    add('explain','手算一个例子','Work a tiny example',
      '用一个能手算的最小例子解释这个概念，再指出最容易误解的一步。',
      'Explain this concept with a tiny example I can work out by hand. Point out the step most likely to trip me up.')
    add('explain','三句话讲清','Three sentences',
      '假设我刚看完这讲，用三句话说明要解决的问题、核心做法和怎么判断它有效。先用日常用词。',
      'I just watched this lecture. In three plain sentences, explain the problem, the main idea and how to tell whether it works.')
    add('explain','生活类比','Everyday analogy',
      '用一个生活场景类比这个概念，对应到模型里的输入和结果，再指出类比在哪里不成立。',
      'Use an everyday analogy. Map it to the inputs and result, then show one place where the analogy breaks down.')
    const earlier=earlierIdeas[lesson]
    if(earlier) add('explain',lesson<=8?'联系上一讲':'联系前面所学','Connect to earlier ideas',
      `从${earlier[1]}出发，用同一个小例子说明这讲多解决了什么问题，再联系当前小节。`,
      `Start with ${earlier[0]}. Use the same small example to show what this lecture adds and connect it to the current section.`)
    add('socratic','实际怎么用','When to use it',
      '给我一个真实任务和两个可选做法，先让我选并说明依据。等我回答后，用一个反例检验我的理由。',
      'Give me a real task and two approaches. Ask for my choice and reasoning, then test that reasoning with a counterexample after I answer.')
  }
  if (lesson===4 && tab==='concepts' && !recap) add('quiz','独立推导反传','Practice backprop',
    '给我一个不同维度的两层网络，让我独立推导反向传播。一次只检查一步，不要提前给答案。',
    'Give me a two-layer network with different dimensions. Let me derive backpropagation and check one step at a time without giving away the answer.')
  else add('quiz','陌生题检验','Try a new problem',
    '换一个没见过的情境，用一道题检验我能否迁移本节知识。等我回答后再指出推理中的漏洞。',
    'Give me one unfamiliar problem that tests whether I can apply this idea. Wait for my answer before pointing out gaps in my reasoning.')
  return prompts
}

// These cases are self-contained. Keep journal entries and private attachments out of the draft.
export function stagePrompts(en:boolean):Omit<Prompt,'needs'>[] {
  const format=en
    ? ' Give me one unfamiliar debugging case with concrete observations. Ask one question at a time. Wait for my hypothesis, a control and a falsifying result before discussing the cause. Change one condition for a follow-up. End with what I got right and one point to revisit.'
    : '请出一道有具体观测值的陌生排障题。一次只问一个问题。等我说出假设、对照实验和能推翻假设的结果后再分析原因。改变一个条件追问，最后点评我答对的部分和一个需要复习的知识点。'
  return [
    {mode:'socratic',label:en?'Week 3 · Gradients':'第 3 周 · 梯度排查',
      question:(en?'Test L2–L4 by combining a loss, a backward pass and one optimizer step.'
        :'考查 L2–L4，把损失函数、反向传播和一次参数更新放在同一个问题里。')+format},
    {mode:'socratic',label:en?'Week 6 · Training':'第 6 周 · 训练排障',
      question:(en?'Test L3–L6 and PyTorch. Use training and validation traces to probe data handling, model state or optimization.'
        :'考查 L3–L6 和 PyTorch。给出训练与验证曲线的读数，让我排查数据处理、模型状态或优化过程。')+format},
    {mode:'socratic',label:en?'Week 10 · Transfer':'第 10 周 · 基础换题',
      question:en?'Choose between image labels and loss, training vs validation curves, causal attention, or Tiny Transformer next-token prediction. Give new inputs. Ask for my prediction, then how to verify it, one question at a time. Wait for my explanation before giving feedback and one point to revisit.'
        :'从图片标签与损失、训练和验证曲线、因果注意力、Tiny Transformer 的下一词元预测中选一项。给一组新输入，先问我预测结果，再问怎样验证。一次只问一个问题，等我解释后再点评，并指出一处需要回看的知识点。'},
    {mode:'interview',label:en?'Optional · L11 systems interview':'选学 · L11 工程面试',
      question:(en?'Interview me in English on L7, L8 and L11. Connect a Transformer masking or token weighting bug to a discrepancy between one GPU and multiple replicas.'
        :'用英文面试考查 L7、L8、L11。把 Transformer 的掩码或词元加权问题与单卡和多副本的训练差异联系起来。')+format},
  ]
}
