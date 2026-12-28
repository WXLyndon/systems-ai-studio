import type { LecturePath } from '../chapter'

export const path:LecturePath = {
  goal:[
    'L1 turned a photo into numbers. Can you explain how a classifier picks a label and why its loss can fall while it still gets the photo wrong?',
    'L1 把照片变成了数字。这一讲，试着解释模型怎样选出类别，以及为什么它还在猜错，损失却已经下降了。',
  ],
  flow:[['Pixels','像素'],['Scores','分数'],['Probabilities','概率'],['Loss','损失'],['Update','更新']],
  checks:[
    {
      question:['A new video has 100 nearly identical frames. Where would you split the data to test on new videos?',
        '一段视频截出 100 张相似的图。要考查模型能否识别新视频，你会怎样划分数据？'],
      answer:['Keep each video in one split. Neighboring frames can give away the answer. Choose k on validation videos and evaluate once on held-out test videos.',
        '同一视频的帧放在一起。否则相邻帧太像，模型可能只认出了旧画面。用验证视频选 k，方案确定后再用测试视频评估。'],
      section:3,
    },
    {
      question:['A model scores cat, plane and dog at [2, 1, 0]. Add 2 to the plane bias. What changes?',
        '猫、飞机、狗的分数是 [2, 1, 0]。只给飞机的偏置加 2，结果会怎样？'],
      answer:['Scores become [2, 3, 0]. Plane wins. Cat and dog keep their scores, but both lose probability because the denominator grows.',
        '分数变成 [2, 3, 0]，飞机胜出。猫和狗的分数没变，但 Softmax 的分母变大，两者的概率都会下降。'],
      section:5,
    },
    {
      question:['A three-class model gives [0.40, 0.35, 0.25]. Can it choose a class? What if every logit rises by 10?',
        '三类概率为 [0.40, 0.35, 0.25]。模型能选出类别吗？所有原始分数都加 10 后呢？'],
      answer:['The first class wins with 40%. It only has to lead. A common shift multiplies all exponentials by the same factor, so every probability stays the same.',
        '第一类以 40% 胜出，只需排第一。统一加 10 让分子、分母同时乘上相同的倍数，概率不变。'],
      section:6,
    },
    {
      question:['The true class is plane. Its probability rises from 0.2 to 0.4 while dog stays first. What happens to accuracy and loss on this image?',
        '真实类别是飞机。飞机概率从 0.2 升到 0.4，狗仍排第一。这张图的准确率和损失分别怎么变？'],
      answer:['Both predictions are wrong. Loss drops from −ln 0.2 ≈ 1.61 to −ln 0.4 ≈ 0.92. It measures how much probability went to the true class.',
        '两次都判错，准确率仍为 0。损失从 −ln 0.2 ≈ 1.61 降到 −ln 0.4 ≈ 0.92，因为模型给真实类别的概率提高了。'],
      section:7,
    },
  ],
  recall:['Explain how neighbors vote and how a linear model scores a photo. Where do you need the true label? How can training help before the prediction changes?',
    '合上材料，说说近邻怎样投票、线性模型怎样打分。哪一步才需要真实标签？为什么模型还没改判，也可能正在学？'],
  summary:[
    {term:['Two classifiers','两种分类方法'],text:['k-NN asks nearby examples to vote. A linear model stores one set of weights per class. Use validation data to make choices and save the test set for the end.',
      'k-NN 让近邻投票，线性模型为每类学一组权重。用验证集选方案，测试集留到最后。']},
    {term:['Scores → prediction','分数 → 预测'],text:['S = XW + b gives one row per image. The largest score wins. A prediction can change when two leading scores cross.',
      'S = XW + b，每张图占一行。最高分决定预测，两个领先类别的分数交叉时，预测可能改变。']},
    {term:['Probabilities → loss','概率 → 损失'],text:['Softmax divides each exponential by the row sum. For a single true class y, loss is −ln pᵧ. An unchanged winner can hide a change in that probability.',
      'Softmax 将各分数的指数除以这一行的指数和。真实类别为 y 时，损失是 −ln pᵧ。第一名没变，真实类别的概率也可能变化。']},
    {term:['Training → evaluation','训练 → 评价'],text:['Gradients guide updates to weights and biases. Loss can fall before the winner changes. Choose a metric that reflects which mistakes matter.',
      '依据梯度更新权重和偏置，损失可能先下降，等排名改变才影响准确率。选指标时，先想想哪种错误代价更大。']},
  ],
  next:['In L3, what happens if we take much larger steps? How can we check whether training helps on new photos?',
    '带到 L3 的问题是，如果每次把参数调得更多，学得就会更快吗？怎样判断新照片也能分得更准？'],
}
