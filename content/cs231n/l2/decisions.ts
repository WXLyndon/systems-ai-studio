import type { Pair } from '../lessons'

// Each case asks what the model should predict and what the user cares about.
export const choices:Pair[]=[
  ['Softmax + cross-entropy · accuracy','Softmax 交叉熵 · 准确率'],
  ['Mean absolute error · minutes off','平均绝对误差 MAE · 平均差几分钟'],
  ['Binary cross-entropy per tag · per-tag F1 balances precision and recall','逐标签二元交叉熵 · 各标签用 F1 兼顾误报和漏报'],
  ['Binary cross-entropy · recall at a fixed inspection budget','二元交叉熵 · 限量送检能找回多少（召回率）'],
]

export const cases:{title:Pair;question:Pair;hint:Pair;why:Pair;correct:number;step:number}[]=[
  {
    title:['ETA','送达时间'],
    question:['Predict delivery time in minutes. Every minute of error costs the same. Which training loss and reporting metric fit?',
      '预测外卖还要几分钟到。每差一分钟，代价都一样。训练用什么损失？向用户报告什么指标？'],
    hint:['The target is a number. How far is a prediction of 18 from an actual time of 21?',
      '目标是一个连续数值。预计 18 分钟，实际 21 分钟，差了多少？'],
    why:['A prediction of 18 for 21 costs 3 minutes. MAE averages these distances. Here the training loss is also the metric.',
      '预计 18 分钟，实际 21 分钟，绝对误差就是 3 分钟。取平均得到 MAE，这次训练损失也能直接当作评价指标。'],
    correct:1,step:1,
  },
  {
    title:['Routing','包裹分站'],
    question:['Assign each package to exactly one of three equally common destinations. All mistakes cost the same.',
      '把包裹分到三个站点之一。三个站点的包裹量接近，分错的代价相同。'],
    hint:['Can one package go to two destinations?','同一个包裹能同时送往两个站点吗？'],
    why:['The classes compete for one choice. Cross-entropy rewards the correct destination as its probability rises. Accuracy reports the fraction routed correctly.',
      '三个类别互斥，站点只能选一个。交叉熵鼓励提高正确站点的概率，准确率直接告诉你分对了多少。'],
    correct:0,step:2,
  },
  {
    title:['Tags','多标签'],
    question:['A parcel can be fragile, heavy, both or neither. You care about false alarms and missed labels for each tag.',
      '包裹可以易碎、超重、两者都有，或两者都没有。每个标签的误报和漏报都很重要。'],
    hint:['Can the probabilities for two tags both exceed 90%?','两个标签的概率能不能同时超过 90%？'],
    why:['Each tag has its own yes/no prediction. Binary cross-entropy (BCE) trains each one. F1 balances precision and recall for that tag.',
      '每个标签单独判断“是或否”，用二元交叉熵（BCE）训练。逐标签看 F1，兼顾报出的有多准、实际有的找回多少。'],
    correct:2,step:2,
  },
  {
    title:['Damage','破损抽检'],
    question:['Only 1 in 100 parcels is damaged. Inspect at most 10 per 100 and catch as many damaged ones as possible.',
      '每 100 件包裹只有 1 件破损，最多抽查 10 件。目标是尽量少漏掉破损件。'],
    hint:['Always predicting “intact” gives 99% accuracy. How many damaged parcels does it find?',
      '全部判为完好，准确率也有 99%。这样能找回几件破损件？'],
    why:['Train a binary damage score with BCE. Use validation data to set the threshold or ranking rule. Report the share of damaged parcels caught at that budget on untouched test data.',
      '用 BCE 训练破损评分，在验证集上选阈值或排序规则。固定方案后，在测试集上报告同等抽查预算下找回了多少比例的破损件，这就是召回率。'],
    correct:3,step:4,
  },
]
