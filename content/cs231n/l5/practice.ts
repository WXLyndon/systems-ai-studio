import type { Card, Question } from '../chapter'

export const questions:Question[] = [
  {ask:['For H = 7, K = 3, P = 1, S = 2 and unit dilation, what is the output height?', 'H = 7、K = 3、P = 1、S = 2，膨胀率为 1，输出高度是多少？'],options:['3','4','5'],correct:1,
    why:['The padded length is nine. Starts are 0, 2, 4 and 6.','填充后长度是 9，起点为 0、2、4、6。']},
  {ask:['Which descriptor is unchanged by arbitrary pixel shuffling?', '任意打乱像素，哪种描述保持不变？'],options:['HOG','Edge map · 边缘图','Global color histogram · 全局颜色直方图'],correct:2,
    why:['Color counts ignore position. Edge directions depend on neighbors.','全局颜色计数忽略位置，边缘方向依赖邻域。']},
  {ask:['Three identical rows [0,0,1] meet filter rows [−1,0,1]. What is the bias-free Conv2d output?', '输入三行都是 [0,0,1]，核的三行都是 [−1,0,1]。无偏置 Conv2d 的输出是多少？'],options:['3','−3','1'],correct:0,
    why:['Each unflipped row contributes one. Add all three.','核不翻转，每行贡献 1，三行求和得到 3。']},
  {ask:['How many parameters in Conv2d(3,8,3) with bias?', '带偏置的 Conv2d(3,8,3) 有多少个参数？'],options:['216','224','72'],correct:1,
    why:['Each of eight filters has 27 weights and one bias.','8 个核各有 27 个权重和 1 个偏置。']},
  {ask:['A unique maximum wins four overlapping windows. Each output receives gradient 2. What reaches the winner?', '同一位置是四个重叠窗口中唯一的最大值。每个输出梯度均为 2，这个位置收到多少梯度？'],options:['2','4','8'],correct:2,
    why:['Each path adds 2. Overlaps accumulate.','四条路径各贡献 2，需要累加。']},
  {ask:['What receptive field side follows Conv 3/1, Pool 2/2, Conv 3/1 (kernel/stride)?','按核大小/步幅依次经过卷积 3/1、池化 2/2、卷积 3/1，感受野边长为几？'],options:['8','6','7'],correct:0,
    why:['The field grows from 1 to 3 to 4 to 8. The last jump is two.','跨度依次为 1、3、4、8。最后一次卷积使用间距 2。']},
  {ask:['For outputs a + 2b and 2a + 4b, upstream gradients are 1 and 3. What is da?', '两个输出 a + 2b、2a + 4b 的上游梯度是 1、3。da 是多少？'],options:['3','7','14'],correct:1,
    why:['The shared coefficient receives 1 × 1 + 3 × 2.','共享系数收到 1 × 1 + 3 × 2。']},
  {ask:['After global average pooling and flatten(1), what becomes of (4,16,12,12)?','(4,16,12,12) 经过全局平均池化与 flatten(1) 后的形状是什么？'],options:['(4,2304)','(64,)','(4,16)'],correct:2,
    why:['Only spatial dimensions are averaged away. Batch and channel axes remain.','只对空间维取平均，保留批维和通道维。']},
]

export const cards:Card[] = [
  {front:['Why share weights across positions?','为什么跨位置共享权重？'],back:['Reuse the same local detector and keep parameter count independent of image size.','复用同一个局部检测器，使参数量与图像大小无关。']},
  {front:['What makes Conv2d a cross-correlation?','Conv2d 为什么是互相关？'],back:['It slides the kernel without reversing its spatial axes.','滑动时不翻转卷积核的空间轴。']},
  {front:['What can a 1 × 1 layer learn?','1 × 1 卷积能学到什么？'],back:['A shared channel projection at each spatial site.','在每个位置执行同一组通道投影。']},
  {front:['Why floor the stride quotient?','为什么步幅公式要向下取整？'],back:['Only complete windows fit. Include the initial window after counting jumps.','只容许完整窗口。算完跳跃次数还要加上起始窗口。']},
  {front:['Max versus average in the backward pass?','最大池化和平均池化反传有何区别？'],back:['A unique winner receives the full gradient. An average splits it evenly. Add overlapping paths.','唯一胜者接收完整梯度，平均池化均分梯度，重叠路径都要累加。']},
  {front:['Update the receptive field and jump.','怎样更新感受野与间距？'],back:['Add (effective kernel − 1) × old jump to the field, then multiply jump by stride.','感受野增加（有效核宽 − 1）× 旧间距，再让间距乘以步幅。']},
  {front:['Why sum kernel gradients over examples and positions?','为什么核梯度要跨样本和位置求和？'],back:['Each reuse is a path from one parameter to the same loss.','每次复用都形成同一个参数到损失的一条路径。']},
  {front:['What does flatten(1) protect?','flatten(1) 保留什么？'],back:['The leading batch dimension. After GAP it produces one channel vector per image.','保留最前面的批维。GAP 后每张图得到一个通道向量。']},
]
