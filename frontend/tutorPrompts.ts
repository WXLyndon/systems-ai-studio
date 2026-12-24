import type { Tab } from './journal'
import type { Mode } from './tutorChat'

type Scene = {tab:Tab; lesson:number; workshop:boolean; math:boolean; code:boolean}
type Prompt = {label:string; question:string; mode:Mode}

// Only page metadata selects a template. No text from the learner or lesson is interpolated.
export function quickPrompts({tab,lesson,workshop,math,code}:Scene, en:boolean):Prompt[] {
  const prompts:Prompt[]=[]
  function add(mode:Mode, label:string, english:string, question:string, translation:string) {
    prompts.push({mode,label:en?english:label,question:en?translation:question})
  }
  if (tab==='lecture') add('socratic','带着问题看','Watch with a question',
    '看这讲之前，我该带着什么问题？先问我一个能暴露前置知识盲点的问题。',
    'Give me one question to keep in mind as I watch. Start by checking a prerequisite I might have missed.')
  if (tab==='assignment') add('hint','只提示下一步','One hint',
    '请只提示下一步该检查什么，留给我自己实现。先不要给完整代码或答案。',
    'Give me one hint about what to check next. Let me implement it without showing the solution or complete code.')
  if (tab==='visualizer' || workshop) add('socratic','先预测再验证','Predict a change',
    '从当前实验里选一个参数，只改变它，让我先预测结果。等我回答后再解释原因。',
    'Vary just one parameter in this experiment. Ask me to predict the result and wait for my answer before explaining why.')
  if (tab==='quiz' || workshop) add('socratic','定位错因','Trace a mistake',
    '先问我为什么这样选。听完我的思路，再帮我定位可能漏掉的前置知识，先别公布正确选项。',
    'Ask why I chose my answer. After I explain, help me identify a missing prerequisite without revealing the correct option.')
  if (tab==='review') add('quiz','换个例子考我','A fresh example',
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
