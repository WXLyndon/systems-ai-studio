import { useState } from 'react'
import type { Pair } from '../../content/cs231n/lessons'
import source from '../../content/cs231n/l6/cifar.py?raw'
import displayCode from '../../content/cs231n/l6/cifar_display.py?raw'
import reportCode from '../../content/cs231n/l6/cifar_report.py?raw'
import { Disclosure, More } from '../LectureGuide'
import analysis from '../../content/cs231n/l6/errors.py?raw'
import { makeNotebook, NotebookButton, Title } from '../Chapter'
import { Parallel } from '../lessonUI'
import type { LessonView } from '../Reader'
import { useDynamicExample } from '../StudyItem'
import { starter } from '../starter'

const npz:Pair=['If you already have training arrays, use a new filename with np.savez("train.npz", images=images, labels=labels). Use raw uint8 RGB (N,32,32,3) and integer IDs (N,) from 0 to 9. Set path to this file. Store the test split separately.',
  '已有训练数组时，用新文件名执行 np.savez("train.npz", images=images, labels=labels)，把路径填入 path。图像是未标准化的 uint8 RGB (N,32,32,3)，标签是 0–9 的整数 (N,)。测试集单独存放。']
const guide:Pair[]=[
  ['Use a fresh NumPy + PyTorch CPU notebook. Run all cells, including folded checks. None means simulated data. For real images, set path to the extracted CIFAR-10 binary directory containing data_batch_1.bin through data_batch_5.bin. Leave test_batch.bin untouched until the last cell.',
    '用新的 NumPy、PyTorch CPU 会话，折叠的检查格也要运行。None 仅用模拟图试跑。真实数据把 path 设为解压后含 data_batch_1.bin 到 data_batch_5.bin 的目录。test_batch.bin 留到最后一格。'],
  ['Try to memorize 32 fixed images first. Unlike the stripe loop, update must switch to train() after validation. If the patches look alike, compare 1×1 and 4×4 pooling with the corresponding classifier widths.',
    '先尝试记住固定的 32 张图。条纹练习由外层切换模式，这里要在 update 内调用 train()。同色块位置不同，试着对比 1×1 和 4×4 池化，记得调整分类头输入。'],
  ['Predict the effect of flips. A and B share the split, initial weights, sample order, learning rate and epoch budget. Only B flips training images. Evaluate both splits without augmentation at each epoch end. Optional C changes weight decay relative to A.',
    '先预测翻转的效果。A、B 固定划分、初始权重、批次顺序、学习率和轮数。仅 B 随机水平翻转训练图。每轮末关闭增强再测训练和验证表现。选做 C 从 A 出发只改权重衰减。'],
  ['Use the lowest validation CE in each run. Compare accuracy at that same epoch. If training CE falls while validation CE rises repeatedly, suspect overfitting. A single seed gives preliminary evidence only.',
    '每组都按验证交叉熵最低选轮次，对照同一轮的准确率。训练损失下降而验证损失持续上升时，怀疑过拟合。一个种子下的小幅变化还需复验。'],
  ['Compare full confusion counts, then inspect the source images by ID. Inspect both directions before changing one factor. Freeze the plan before evaluating the test set once.',
    '先比较全量混淆计数，再按原始编号找回图像，对照两个方向。提出只改一项的下一次实验。定好方案后再评估一次测试集。'],
  ['Each best snapshot includes training statistics. Choose a new filename to save the winner. Reload and check a prediction.',
    '各组最佳权重和训练集统计量保存在 checkpoints。可用新文件名保存胜出组，重载核对同一张图的预测。'],
  ['Leave test_path at None while tuning. Freeze the plan, then run this cell once with the binary directory or a separate test NPZ. All test images are checked against the loaded training source. A full match stops the run. Partial matches are excluded. Report the remaining count and explain the gap from validation.',
    '调参期间保持 test_path 为 None。定好方案后填入二进制目录或独立测试 NPZ，只运行本格一次。与训练源的像素完全相同的图会被排除，全部重复就停止。记录实际评估张数，解释与验证结果的差距。'],
]

// Reuse the error notebook's functions, without its three-class example.
const report=analysis.split('# Toy example only.')[0]+reportCode
const notebook=(script:string)=>script.replace('# %% Write a small CNN',displayCode+'\n# %% Write a small CNN')+'\n'+report
const notes=(i:number)=>(i===0?[...guide[i],...npz]:guide[i]).join('\n\n')
const exercise=makeNotebook('CS231n-CIFAR10-Practice.ipynb','practice.py',notebook(starter(source)),
  i=>(i===1?'Replace the three TODOs and their exceptions. / 替换 3 个 TODO 和对应异常。\n\n':'')+notes(i))
const reference=makeNotebook('CS231n-CIFAR10-Comparison.ipynb','cifar.py',notebook(source),notes)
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
    <Parallel language={language} text={['For week 6, start with stripes. Then write the network, update and evaluation in the independent notebook. The Stanford A2 Q4 notebook is optional.',
      '第 6 周先练条纹分类，再用下方「独立练习」自己写出网络、训练一步和验证。官方 A2 Q4 可另选做。']}/>
    <div className="code-controls">
      <button className="secondary" onClick={()=>workshop?.open(0)}>{en?'Start with PyTorch':'从 PyTorch 第一步开始'}</button>
      <NotebookButton book={exercise} en={en} label={en?'Independent practice':'下载独立练习'}/>
      <NotebookButton book={reference} en={en} label={en?'A/B reference':'下载对照参考版'}/>
    </div>
    <Parallel language={language} text={['The default uses simulated data to check the code. Use the CIFAR-10 training set for the actual experiment.',
      '默认用模拟数据检查流程。正式实验请换成 CIFAR-10 训练集。']}/>
    <Disclosure label={en?'From stripes to RGB · 10–15 min':'从条纹改到 RGB 十分类 · 10–15 分钟'}>
      <More language={language} blocks={[{text:['Copy the stripe model. For eight RGB images of side 32, which two layers must change? Will global averaging, cross-entropy or the update change? Try first.',
        '复制条纹模型。输入改成 8 张 32 × 32 的彩色图，哪两层必须改？全局平均池化还能用吗？交叉熵和更新步骤需要改吗？先动手试一次。']}]}/>
      <Disclosure label={en?'Check your edits':'核对修改'}>
        <More language={language} blocks={[{text:['Keep the eight filters, BatchNorm and ReLU. Change the convolution input from 1 to 3 channels. Return ten raw scores for cross-entropy with class IDs 0–9.',
          '保留 8 个卷积核、BatchNorm 和 ReLU。首层输入通道从 1 改成 3，末层输出 10 个原始分数。用 0–9 的类别编号计算交叉熵。']},
          {text:['Some simulated patches differ mainly in position. With a global average, where could the model store that difference? Try AdaptiveAvgPool2d(4), flatten and Linear(8 * 4 * 4, 10). Rerun with pooling to 1 × 1 and Linear(8, 10). Compare accuracy on the same 32 images.',
            '模拟图中有些色块主要差在位置。整张特征图取平均后，还能看出位置吗？先用 AdaptiveAvgPool2d(4)，展平后接 Linear(8 * 4 * 4, 10)。再改成 1×1 池化和 Linear(8, 10)，比较同一批 32 张图的准确率。']},
          {text:['The stripe loop sets train mode for you. Here validation can leave BatchNorm in eval mode. Call net.train() inside update before the forward pass, then use the familiar gradient and optimizer steps.',
            '条纹练习由训练循环切换模式。这里验证后 BatchNorm 可能仍在推理模式。每次进入 update 先调用 net.train()，再清梯度、前向、反传和更新。']},
          {text:['Check network()(torch.randn(8,3,32,32)).shape → (8,10)','核对 network()(torch.randn(8,3,32,32)).shape → (8,10)']}]}/>
      </Disclosure>
    </Disclosure>
    <Disclosure label={en?'Prepare a local training file':'怎样接入本地训练集'}>
      <a className="study-link" href="https://www.cs.toronto.edu/~kriz/cifar.html" target="_blank" rel="noreferrer">CIFAR-10 · binary version</a>
      <More language={language} blocks={[{text:guide[0]},{text:npz},{text:[
        'Check the preview and labels. Use 100 training and 25 validation images per class. Both splits use only training statistics. The final test excludes exact pixel matches with the training source.',
        '先核对样图与标签。每类 100 张训练、25 张验证。两边都用训练集统计量标准化。最终测试会剔除与训练源像素完全相同的图。']}]}/>
    </Disclosure>
    <Checkpoint language={language}/>
    <Parallel language={language} text={guide[2]}/>
    <div className="takeaway"><Parallel language={language} text={['Milestone 1 · Rerun your own notebook. Explain the best epoch and the signs for or against overfitting. Cite an error and propose one change. Reload your winner and test once when the plan is fixed.',
      '第一处结业验收 · 独立重跑自己的 Notebook，解释最佳轮次，用曲线说明有无过拟合。结合错例提出单变量实验。定好方案后重载最佳模型，做一次最终评估。']}/></div>
    <button className="secondary" onClick={()=>capture(en||language==='zh'?record[en?0:1]:record.join('\n\n'))}>{en?'Add experiment template to notes':'把实验记录模板加入笔记'}</button>
  </section>
}
