import type { Pair } from './lessons'

type Note = {title:Pair; text:Pair; math?:string}
export const notes:Record<number,Note[]> = {
  12:[
    {title:['Where does the target come from?','监督信号从哪里来？'],
      text:['For the same bicycle photo, supervised classification predicts a supplied label such as “bike”. A self-supervised task builds a target from the data. Try matching two crops from that photo or predicting a hidden patch. Contrastive matching is one possible training objective.',
        '同一张自行车照片，监督分类用给定的“自行车”标签。自监督从数据本身构造目标，例如配对同一张照片的两次裁剪，或预测被遮住的图像块。对比学习是其中一种做法。']},
    {title:['Who counts as a negative?', '哪些视图算负样本？'],
      text:['In a SimCLR batch of two photos, make two crops of each. Anchor on A₁ and exclude it from the candidates. A₂ is positive and B₁, B₂ are negatives. If both photos show the same dog, this rule can produce false negatives. The pairing comes from the data pipeline, without class labels.',
        '按 SimCLR 的做法，给两张照片各做两次随机裁剪。用 A₁ 作锚点，候选里排除它自己。A₂ 是正样本，B₁、B₂ 是负样本。两张照片如果拍的是同一只狗，就可能出现假负样本。配对依据来自数据处理过程，无需类别标签。']},
    {title:['InfoNCE · identify the matching view','InfoNCE · 找出配对视图'],
      math:String.raw`\ell=-\log\frac{\exp(s_+/\tau)}{\exp(s_+/\tau)+\sum_{k=1}^{K}\exp(s_k^-/\tau)}`,
      text:['SimCLR projects encoder features into vectors for the contrastive loss. For one anchor, compare cosine scores with a softmax at temperature τ > 0. The denominator counts the positive once and all K negatives. Lowering τ sharpens the ranking. In the lab all negatives share a score. If it exceeds the positive score, lowering τ increases the loss.',
        'SimCLR 用投影头把编码器特征映射到计算对比损失的空间。固定一个锚点，对余弦相似度做温度为 τ > 0 的 softmax。分母包含一个正样本和全部 K 个负样本。降低温度会放大分数差异。实验中所有负样本得分相同。若这个分数高于正样本，降低温度反而会增大损失。']},
    {title:['Collapse and the linear probe','表征坍塌与线性探测'],
      text:['If every image maps to the same nonzero vector, all scores are 1. The positive gets probability 1/3 here and the loss is ln 3. One tied row alone cannot establish collapse. Check variation across images. To test transfer, freeze the encoder, fit only a linear classifier on labeled training features before the projection head and score it on held-out images. Updating the encoder would be fine-tuning.',
        '若所有图像都映射到同一非零向量，所有相似度都为 1。此例正样本概率为 1/3，损失为 ln 3。单个锚点出现平局还不足以判断坍塌，要检查不同图像的特征是否仍有变化。做线性探测时冻结编码器，取投影头之前的特征，用带标签的训练集只训练线性分类器，再在留出图像上评估。连编码器也更新就成了微调。']},
  ],
  13:[
    {title:['From a label to a sample','从识别到生成'],
      text:['A classifier names the object in a photo. A generator can create a new example. Follow what each model starts with and how it turns that input into a sample.',
        '分类器可以认出照片里的自行车。生成模型可以画出一辆新的自行车。比较下面几种方法时，跟踪它从什么开始、怎样得到样本。']},
    {title:['Autoregression · score a sequence','自回归 · 给序列打分'],
      text:['During teacher forcing the true prefix supplies the input. Minimize the sum of negative log probabilities of the next tokens. A causal Transformer can compute these losses in parallel. When sampling, each new token joins the prefix for the next prediction.',
        '用教师强制训练时，输入来自真实前缀，目标是最小化各步下一词元负对数概率之和。因果 Transformer 可以并行计算这些损失。采样时要把刚生成的词元接到前缀上，再预测下一步。']},
    {title:['VAE · reconstruct through a latent variable','VAE · 经过潜变量重建'],
      math:String.raw`z=\mu(x)+\sigma(x)\odot\epsilon,\qquad \epsilon\sim\mathcal N(0,I)`,
      text:['In a variational autoencoder, a Gaussian encoder predicts a mean and scale. Sampling noise separately lets gradients pass through both. Minimize expected reconstruction cost plus a KL penalty that keeps the approximate posterior q(z|x) close to the prior. For a new image, sample z from the prior and decode it without an input image.',
        '在变分自编码器中，高斯编码器预测均值和标准差。把随机噪声单独采样，就能沿均值和标准差反传，这叫重参数化。训练时最小化期望重建代价与 KL 散度之和，后者约束近似后验 q(z|x) 靠近先验。生成新图时从先验采样 z，交给解码器，无需输入原图。']},
    {title:['GAN · learn from a discriminator','GAN · 从判别器获得训练信号'],
      text:['In a generative adversarial network, a generator G turns noise into samples. Train D to separate real images from generated ones, then update G through D to make its outputs look real. For the common non-saturating objective, G minimizes −log D(G(z)) per sample. At generation time keep only G. Plausible but nearly identical outputs can indicate mode collapse.',
        '在生成对抗网络中，生成器 G 把噪声变成样本。先训练判别器 D 区分真实图和生成图，再通过 D 的梯度更新 G，让生成图更像真实图。常用的非饱和目标让 G 对每个样本最小化 −log D(G(z))。生成时只需 G。图像逼真却几乎千篇一律，可能是模式坍塌。']},
    {title:['Optional · Diffusion','选读 · 扩散模型'],
      text:['Imagine gradually adding noise to a bicycle photo until its shape disappears. A diffusion model learns to denoise at different noise levels. To sample, start from fresh noise and refine the image over many steps. Compare that with a standard GAN, which uses one pass through the generator.',
        '想象给自行车照片逐渐加噪，直到轮廓消失。扩散模型学习在不同噪声程度下去噪。生成时从一份新噪声出发，逐步形成图像。可以对比经典 GAN 用生成器一次前向得到样本的过程。']},
  ],
}

export const samplingChecks:{question:Pair;answer:Pair}[] = [
  {question:['A model learns by distinguishing real from generated photos. Which network can you discard when sampling?',
    '训练时需要区分真实照片和生成照片。采样时可以去掉哪个网络？'],
    answer:['GAN · discard the discriminator and feed fresh noise to the generator.',
      'GAN · 去掉判别器，向生成器输入新的噪声。']},
  {question:['An encoder predicted a mean and scale during training. Where does z come from when there is no input to reconstruct?',
    '训练时编码器输出均值和标准差。现在没有要重建的原图，z 从哪里来？'],
    answer:['VAE · sample from the prior and pass z to the decoder. Drawing from the encoder would require an input.',
      'VAE · 从先验中采样 z 再解码。若从编码器给出的分布采样，就还需要一张输入图。']},
  {question:['Training used true prefixes. Can the sampler draw the next two dependent tokens independently from the same prefix?',
    '训练时用真实前缀。采样时能否从同一前缀独立抽出后面两个有依赖关系的词元？'],
    answer:['Autoregression · sample the first, append it, then recompute the conditional distribution for the second.',
      '自回归 · 先采样第一个词元，将它拼到前缀后，再计算第二个词元的条件分布。']},
]

export const recall:Record<number,{front:Pair;back:Pair}> = {
  12:{
    front:['Explain cosine similarity. What happens to InfoNCE when all features are identical? How could you test what the encoder learned?',
      '解释余弦相似度。所有特征都相同时，InfoNCE 会怎样？如何检验编码器学到了什么？'],
    back:['Identical nonzero features give equal scores. With K negatives the loss is ln(K + 1) at every positive temperature. Freeze the encoder and compare a trained linear probe against the same protocol on random features.',
      '相同的非零特征让所有分数相等。有 K 个负样本时，任何正温度下损失都是 ln(K + 1)。冻结编码器训练线性分类器，在相同条件下与随机特征的线性探测结果比较。'],
  },
  13:{
    front:['Factor a sequence probability. Contrast how an autoregressive model, a VAE and a GAN start generating a sample.',
      '写出序列概率的分解。比较自回归模型、VAE 和 GAN 各自如何开始生成样本。'],
    back:['Autoregression extends a prefix one token at a time. A VAE decodes a draw from its prior. A GAN maps noise through the generator and can discard the discriminator.',
      '自回归模型逐词元延长前缀。VAE 从先验中采样后解码。GAN 把噪声送进生成器，采样时可去掉判别器。'],
  },
}
