import type { Pair } from './lessons'

export const schedule = 'https://cs231n.stanford.edu/schedule.html'
export const reviewNotebook = 'https://colab.research.google.com/github/cs231n/cs231n.github.io/blob/master/pytorch.ipynb'

// Keep lecture links aligned with the two published schedules. Both split L1 into two PDFs.
export function slides(id:number, year:2025|2026) {
  const base = `https://cs231n.stanford.edu/slides/${year}/lecture_${id}`
  return id===1 ? [base+'_part_1.pdf',base+'_part_2.pdf'] : [base+'.pdf']
}

const notes = 'https://cs231n.github.io/'
const training = notes+'neural-networks-3/'
export const readings:Record<number,[string,Pair][]> = {
  1: [[notes+'python-numpy-tutorial/', ['Python & NumPy','Python 与 NumPy 复习']]],
  2: [[notes+'classification/',['k-NN and validation','近邻分类与验证集']],
      [notes+'linear-classify/',['Linear classifiers and Softmax','线性分类与 Softmax']]],
  3: [[notes+'optimization-1/',['Gradients and optimization','梯度与优化']],
      [training,['Training and monitoring','训练与诊断']]],
  4: [[notes+'optimization-2/',['Backpropagation notes','反向传播笔记']],
      [notes+'neural-networks-1/',['Network architecture and activation','网络结构与激活']],
      [training,['Gradient checks','梯度检查指南']]],
  5: [[notes+'convolutional-networks/',['Convolutional networks','卷积网络笔记']]],
  6: [['https://arxiv.org/abs/1409.1556',['VGG paper','VGG 论文']],
      ['https://arxiv.org/abs/1512.03385',['ResNet paper','ResNet 论文']],
      [notes+'transfer-learning/',['Transfer learning','迁移学习笔记']]],
  7: [['https://colah.github.io/posts/2015-08-Understanding-LSTMs/',['Understanding LSTMs','理解 LSTM']],
      ['https://docs.pytorch.org/docs/2.11/generated/torch.nn.GRU.html',['PyTorch GRU','PyTorch 门控循环单元']]],
  8: [['https://arxiv.org/abs/1706.03762',['Transformer paper','Transformer 论文']],
      ['https://arxiv.org/abs/2010.11929',['ViT paper','ViT 论文']],
      ['https://arxiv.org/abs/2205.14135',['FlashAttention paper','FlashAttention 论文']]],
  11: [['https://docs.pytorch.org/docs/2.11/generated/torch.nn.parallel.DistributedDataParallel.html',['PyTorch DDP','PyTorch 数据并行']],
       ['https://docs.nvidia.com/deeplearning/nccl/user-guide/docs/usage/collectives.html',['NCCL collectives','NCCL 集合通信']],
       ['https://arxiv.org/abs/1910.02054',['ZeRO paper','ZeRO 状态分片']],
       ['https://arxiv.org/abs/1811.06965',['GPipe paper','GPipe 流水线']],
       ['https://docs.pytorch.org/docs/2.11/checkpoint.html',['Activation checkpointing','激活检查点']]],
  12: [['https://proceedings.mlr.press/v119/chen20j.html',['SimCLR paper','SimCLR 论文']],
       ['https://arxiv.org/abs/1807.03748',['Contrastive predictive coding','对比预测编码与 InfoNCE']],
       ['https://arxiv.org/abs/2104.14294',['DINO paper','DINO 论文']]],
  13: [['https://arxiv.org/abs/1312.6114',['VAE paper','VAE 论文']],
       ['https://arxiv.org/abs/1406.2661',['GAN paper','GAN 论文']],
       ['https://yunfanj.com/blog/2021/01/11/ELBO.html',['Understanding the ELBO','理解 ELBO']]],
}
