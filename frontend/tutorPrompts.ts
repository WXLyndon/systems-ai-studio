import type { Tab } from './journal'
import type { Mode } from './tutorChat'

type Scene = {tab:Tab|'notice'; lesson:number; workshop:boolean; math:boolean; code:boolean
  correct?:boolean; revealed?:boolean; notebook?:'exercise'|'reference'
}
export type Prompt = {needs:'concept'|'code'; label:string; question:string; mode:Mode}

// State selects a template locally. Never interpolate answers, card backs or pasted text.
export function quickPrompts({tab,lesson,workshop,math,code,correct,revealed,notebook}:Scene, en:boolean):Prompt[] {
  const prompts:Prompt[]=[]
  function add(mode:Mode, label:string, english:string, question:string, translation:string) {
    prompts.push({mode,needs:mode==='debug'?'code':'concept',label:en?english:label,question:en?translation:question})
  }
  if (tab==='lecture') add('socratic','带着问题看','Watch with a question',
    '看这讲之前，我该带着什么问题？先问我一个能暴露前置知识盲点的问题。',
    'Give me one question to keep in mind as I watch. Start by checking a prerequisite I might have missed.')
  const project=lesson===6?'PyTorch':'Tiny Transformer'
  if (notebook==='exercise') add('hint','拆解当前 TODO','Plan this TODO',
    `只针对当前 ${project} 练习的第一处 TODO，先让我说出预期的张量形状或状态变化，再提示一个最小测试。不要写实现。`,
    `For the first TODO in this ${project} cell, ask about expected shapes or state changes, then suggest one minimal test. Do not implement it.`)
  else if (notebook==='reference') add('debug','核对参考实现','Check the reference',
    `从当前 ${project} 参考实现里选一步，让我解释它的张量形状或状态变化，再给一个能发现错误的边界用例。`,
    `Pick one step in this ${project} reference. Ask me to explain its shapes or state changes, then give a boundary test that could catch a mistake.`)
  else if (tab==='assignment') add('hint','只提示下一步','One hint',
    '请只提示下一步该检查什么，留给我自己实现。先不要给完整代码或答案。',
    'Give me one hint about what to check next. Let me implement it without showing the solution or complete code.')
  if (tab==='visualizer' || workshop) add('socratic','先预测再验证','Predict a change',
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
  if ((tab==='concepts' || workshop) && math) add('derive','逐步推导','Derive the formula',
    '从定义出发逐步推导这里的公式，标明每一步的张量形状，并解释为什么可以这样变形。',
    'Derive this formula from the definitions. Show the tensor shapes at each step and justify each transformation.')
  if (code) add('debug','跟踪张量形状','Trace shapes',
    '逐行跟踪这段代码的数据流，标出关键张量的输入和输出形状，并建议一个最小的形状检查。',
    'Trace the data flow line by line, label key input and output tensor shapes, and suggest one minimal shape check.')
  if (tab==='concepts') add('explain','手算一个例子','Work a tiny example',
    '用一个能手算的最小例子解释这个概念，再指出最容易误解的一步。',
    'Explain this concept with a tiny example I can work out by hand. Point out the step most likely to trip me up.')
  if (lesson===4 && tab==='concepts') add('quiz','独立推导反传','Practice backprop',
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
    {mode:'interview',label:en?'Week 10 · Transformer':'第 10 周 · Transformer',
      question:(en?'Interview me in English on L7, L8 and L11. Connect a Transformer masking or token weighting bug to a discrepancy between one GPU and multiple replicas.'
        :'用英文面试考查 L7、L8、L11。把 Transformer 的掩码或词元加权问题与单卡和多副本的训练差异联系起来。')+format},
  ]
}
