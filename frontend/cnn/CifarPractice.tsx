import { useState } from 'react'
import type { Pair } from '../../content/cs231n/lessons'
import source from '../../content/cs231n/l6/cifar.py?raw'
import analysis from '../../content/cs231n/l6/errors.py?raw'
import { makeNotebook, NotebookButton, Title } from '../Chapter'
import { Parallel } from '../lessonUI'
import type { LessonView } from '../Reader'
import { useDynamicExample } from '../StudyItem'
import { starter } from '../starter'

const guide:Pair[]=[
  ['Run in a fresh CPU session with NumPy and PyTorch. None generates simulated patches for a dry run only. For CIFAR-10, set path to an NPZ made from the original training split with np.savez("cifar_train.npz", images=images, labels=labels). Supply uint8 RGB (N,32,32,3) and integer IDs (N,) from 0 to 9. Keep test data out. Per class, reserve 25 for validation and use 100 for training. Normalize both using training statistics.',
    '用 NumPy 和 PyTorch 在新的 CPU 会话中运行。None 只用模拟色块试跑。真实实验请用 CIFAR-10 原始训练集执行 np.savez("cifar_train.npz", images=images, labels=labels)，将文件路径填入 path。图像为 uint8 RGB (N,32,32,3)，标签为 0–9 的整数 (N,)。测试集留到最后。每类取 100 张训练、25 张验证，两边都用训练集统计量标准化。'],
  ['In the exercise replace the three TODOs and exceptions yourself. Try to memorize 32 fixed images first. If loss stalls, check the labels and parameter updates before trying augmentation.',
    '练习版请独立替换 3 个 TODO 和对应异常。先尝试记住固定的 32 张图。损失不降时先查标签和权重更新。'],
  ['Predict the effect of flips. A and B share the split, initial weights, sample order, learning rate and epoch budget. Only B flips training images. Evaluate both splits without augmentation at each epoch end. Optional C changes weight decay relative to A.',
    '先预测翻转的效果。A、B 固定划分、初始权重、批次顺序、学习率和轮数。仅 B 随机水平翻转训练图。每轮末关闭增强再测训练和验证表现。选做 C 从 A 出发只改权重衰减。'],
  ['Use the lowest validation CE in each run. Compare accuracy at that same epoch. If training CE falls while validation CE rises repeatedly, suspect overfitting. A single seed gives preliminary evidence only.',
    '每组都按验证交叉熵最低选轮次，对照同一轮的准确率。训练损失下降而验证损失持续上升时，怀疑过拟合。一个种子下的小幅变化还需复验。'],
  ['Compare full confusion counts, then inspect the source images by ID. Inspect both directions before changing one factor. Freeze the plan before evaluating the test set once.',
    '先比较全量混淆计数，再按原始编号找回图像，对照两个方向。提出只改一项的下一次实验。定好方案后再评估一次测试集。'],
]

// Reuse the error notebook's functions, without its three-class example.
const report=analysis.split('# Toy example only.')[0]+`
for name, (_, _, val_probs) in runs.items():
    counts, metrics, wrong = error_analysis(val_labels, val_probs)
    print(name, "true rows × predicted columns", counts, sep="\\n")
    print("Most common (true, predicted)", most_common_confusions(counts))
    print("P / R / F1", metrics.round(3), "Macro-F1", metrics[:, 2].mean())
    review = wrong if len(wrong) <= 10 else np.concatenate((wrong[:5], wrong[-5:]))
    print("Original ID, true class, top two classes and probabilities")
    for i in review:
        top = np.argsort(-val_probs[i], kind="stable")[:2]
        print(val_ids[i], val_labels[i], top, val_probs[i, top].round(3))
        # Inspect images[val_ids[i]] in the original RGB array.
        # Optional with matplotlib / 如已使用 matplotlib，可取消下面三行注释看原图。
        # import matplotlib.pyplot as plt
        # plt.imshow(images[val_ids[i]])
        # plt.show()
`
const notes=(i:number)=>guide[i].join('\n\n')
const exercise=makeNotebook('CS231n-CIFAR10-Practice.ipynb','practice.py',starter(source)+'\n'+report,notes)
const reference=makeNotebook('CS231n-CIFAR10-Comparison.ipynb','cifar.py',source+'\n'+report,notes)
const record:Pair=[
  'CIFAR-10 · Independent check\nData, split, seed, epochs and batch size ___\nNetwork and fixed-batch result ___\nA / B · only change and prediction ___\nBest epoch, train CE, validation CE and accuracy, time per run ___\nOverfitting? Evidence from later epochs ___\nMistake IDs, frequent pair and reverse counts ___\nOne next change, expected effect and how to check ___',
  'CIFAR-10 · 独立训练验收\n数据、划分、种子、轮数和批大小 ___\n网络结构和固定批次结果 ___\nA / B 唯一改动与预测 ___\n各组最佳轮、训练 CE、验证 CE 与准确率、耗时 ___\n是否过拟合？后续轮次证据 ___\n错例编号、主要误判方向及反向计数 ___\n下一次只改什么、预期和验证办法 ___',
]

const curves=[[.98,.78,.55,.30],[1.05,.82,.86,1.04]]
const question:Pair=['Practice with simulated losses. Which epoch would you save if you wanted the lowest validation CE?',
  '先用一组模拟损失练习。若目标是验证交叉熵最低，你会保存哪一轮？']
const feedback:Pair[]=[
  ['Look one epoch ahead. Both losses still fall.','再往后看一轮，两个损失都还在降。'],
  ['Yes. Validation CE reaches 0.82, then climbs twice while training CE keeps falling. Suspect overfitting. Try flips with the same budget and compare the validation minimum.',
    '选对了。验证 CE 降到 0.82 后连续两轮反弹，训练 CE 却一直下降，有过拟合迹象。可以在相同预算下只加训练时翻转，比较验证 CE 的最低值。'],
  ['Validation loss has already risen from 0.82 to 0.86. Look for the turning point.','验证损失已经从 0.82 升到 0.86。找找转折点。'],
  ['0.30 is the training loss. Check how well this model does on unseen images.','0.30 是训练损失。再看这一轮在没见过的图片上表现怎样。'],
]

function Checkpoint({language}:{language:LessonView['language']}) {
  const en=language==='en'
  const [choice,choose]=useState<number>()
  const answer=choice===undefined?undefined:feedback[choice]
  const example=useDynamicExample([...question,'Train / val CE '+JSON.stringify(curves),...(answer??[])].join('\n'))
  const colors=['var(--mint)','var(--orange, #ffb36c)']
  return <div data-example={example} className="cifar-check">
    <Parallel text={question} language={language}/>
    <div className="cnn-readout">
      <b style={{color:colors[0]}}>{en?'— Train':'— 训练'}</b>
      <b style={{color:colors[1]}}>{en?'┄ Validation':'┄ 验证'}</b>
    </div>
    <svg viewBox="0 0 320 110" aria-hidden="true">
      {curves.map((curve,i)=><g key={i} stroke={colors[i]}>
        <polyline points={curve.map((v,j)=>[40+80*j,125-100*v].join(',')).join(' ')} fill="none" strokeWidth={2} strokeDasharray={i?'5 3':undefined}/>
        {curve.map((v,j)=><circle key={j} cx={40+80*j} cy={125-100*v} r={j===choice?5:2.5} fill={colors[i]}/>)}
      </g>)}
    </svg>
    <div className="cifar-epochs">
      {curves[0].map((_,i)=><button key={i} aria-pressed={choice===i} onClick={()=>choose(i)}>
        {en?'Epoch '+(i+1):'第 '+(i+1)+' 轮'}
        {curves.map((curve,j)=><span key={j} style={{color:colors[j]}}>{curve[i].toFixed(2)}</span>)}
      </button>)}
    </div>
    <div role="status">{answer && <Parallel text={answer} language={language}/>}</div>
  </div>
}

export function CifarPractice({language,capture,workshop}:Pick<LessonView,'language'|'capture'|'workshop'>) {
  const en=language==='en'
  return <section className="l4-board cnn-demo cifar">
    <Title language={language} text={['Q4 · Train a small CNN on CIFAR-10','Q4 · 用 CIFAR-10 独立训练小 CNN']}/>
    <Parallel language={language} text={['New to training? Start with stripes. Then close the example and write the network, update and evaluation in the practice notebook.',
      '第一次写训练循环，先练条纹分类。然后合上示例，在练习版里独立写出网络、训练一步和验证。']}/>
    <div className="code-controls">
      <button className="secondary" onClick={()=>workshop?.open(0)}>{en?'Start with PyTorch':'从 PyTorch 第一步开始'}</button>
      <NotebookButton book={exercise} en={en} label={en?'Independent practice':'下载独立练习'}/>
      <NotebookButton book={reference} en={en} label={en?'A/B reference':'下载对照参考版'}/>
    </div>
    <Parallel language={language} text={['The default uses simulated data to check the code. Use the CIFAR-10 training set for the actual experiment.',
      '默认用模拟数据检查流程。正式实验请换成 CIFAR-10 训练集。']}/>
    <details><summary>{en?'Prepare a local training file':'怎样接入本地训练集'}</summary><Parallel language={language} text={guide[0]}/></details>
    <Checkpoint language={language}/>
    <Parallel language={language} text={guide[2]}/>
    <div className="takeaway"><Parallel language={language} text={['Milestone 1 · Rerun your own notebook. Explain the best epoch and the signs for or against overfitting. Cite an error and propose one change you can test.',
      '第一处结业验收 · 独立重跑自己的 Notebook，解释最佳轮次，用曲线说明有无过拟合。结合错例，提出下次只改一项的实验。']}/></div>
    <button className="secondary" onClick={()=>capture(en||language==='zh'?record[en?0:1]:record.join('\n\n'))}>{en?'Add experiment template to notes':'把实验记录模板加入笔记'}</button>
  </section>
}
