import type { ChapterSection } from '../chapter'

export const sections: ChapterSection[] = [
  {
    label:["Batch","全局批次"], heading:["What counts as one optimizer step?","一次更新用了多少样本？"],
    intro:["Start with the training loop from L6. Each of D data replicas processes b examples in one microbatch. All replicas keep their parameters fixed for A microbatches before stepping together.","回到 L6 的训练循环。D 个数据副本各自处理大小为 b 的微批。每个副本连续做 A 次前向与反向，期间参数保持不变，最后一起更新。"],
    blocks:[
      {math:"B_{\\mathrm{global}}=D\\,b\\,A",
        text:["With four replicas, eight examples each and two accumulation rounds, one update consumes 64 examples. Count only groups reading different data. Splitting a layer over two more GPUs does not double the batch.","4 个副本各读 8 个样本，累积 2 轮，合计 64 个样本。只数处理不同数据的数据并行组成员。把一层拆给两张卡计算，批大小不会因此翻倍。"]},
      {math:"g=\\frac{1}{D}\\sum_{r=1}^{D}\\sum_{a=1}^{A}\\frac{g_{r,a}}{A}",
        text:["For equal counts and mean losses, clear gradients once and divide each loss by A. With PyTorch DDP, wrap both forward and backward of the first A−1 rounds in no_sync(). The last backward synchronizes. Unscale if needed, clip the global gradient, then step once.","各微批等大且损失取均值时，先清一次梯度，每次损失除以 A。使用 PyTorch DDP 时，前 A−1 轮的前向与反向都放进 no_sync()。最后一次反向负责同步。若有损失缩放，先还原梯度，再裁剪全局梯度并更新一次。"]},
    ],
    tip:["Why might BatchNorm still behave differently from processing one large batch? Which examples contributed to each forward pass?","即便梯度能累积，BatchNorm 为何仍可能与大批次训练不同？想想每次前向统计量用了哪些样本。"],
  },
  {
    label:["Reduce","梯度归约"], heading:["Whose average are we taking?","每个词元的权重相同吗？"],
    intro:["Back in L7, captions contain padding. A rank is one process in the communication group. Rank 0 sees two valid token gradients [1, 3], rank 1 sees [8]. The local means are 2 and 8.","L7 的描述序列含填充。通信组内的每个进程有一个编号 rank。进程 0 有两个有效词元，梯度为 [1, 3]，进程 1 只有 [8]。局部均值分别是 2 和 8。"],
    blocks:[
      {math:"\\frac{2+8}{2}=5,\\qquad \\frac{1+3+8}{3}=4",
        text:["AllReduce with SUM gives the same sum to each rank. Default DDP effectively averages across ranks. Averaging local means gives equal weight to each rank. The desired mean here gives equal weight to each valid token.","SUM 型 AllReduce 让每个进程拿到同一个总和。默认 DDP 的效果是跨进程取平均。直接平均局部均值会让每个进程权重相同，而本题要求每个有效词元权重相同。"]},
      {math:"N=\\sum_r n_r,\\quad L_r=\\frac{D}{N}\\sum_{i=1}^{n_r}\\ell_{ri}",
        text:["Reduce the valid counts first. Backpropagate this scaled local sum so DDP’s division by D leaves the global mean. Count the entire accumulation window. A rank with no valid tokens still participates with a differentiable zero. If N is zero, all ranks skip the update together.","先汇总整个累积窗口的有效词元数 N。各进程对按图中比例缩放的局部损失和做反传，DDP 再除以 D，恰得到全局均值。局部没有有效词元时仍以可求导的零参加同步。N 为零时所有进程一起跳过更新。"]},
    ],
    tip:["If rank 1 alone skips a collective, what will rank 0 be waiting for?","如果只有进程 1 跳过一次集合通信，进程 0 会在等什么？"],
  },
  {
    label:["MFU","利用率"], heading:["Follow the slowest rank","用最慢进程的时间算吞吐"],
    intro:["Time a warmed-up interval of complete updates, including input stalls, synchronization and optimizer work. Wait for device work before stopping the timer. Use elapsed time on the critical path.","预热后测量连续多次完整更新，把等数据、同步和优化器耗时都算进去。停止计时前等设备执行完毕，按决定整步结束时间的关键路径计算。"],
    blocks:[
      {math:"\\text{throughput}=B_{\\mathrm{global}}/t,\\qquad \\mathrm{MFU}=\\frac{F_{\\mathrm{model}}}{G\\,P_{\\mathrm{peak}}\\,t}",
        text:["Here G counts all GPUs. Match peak FLOP/s to precision and hardware. Count useful model FLOPs per update consistently, excluding extra recomputation. At 8 TFLOP in 40 ms on four 100 TFLOP/s GPUs, useful throughput is 200 TFLOP/s and model FLOPs utilization is 50%.","G 计所有 GPU。峰值算力需匹配硬件和计算精度。分子按统一口径计每步模型所需的有效运算量，排除额外重算。4 张峰值各为 100 TFLOP/s 的卡在 40 ms 内完成 8 TFLOP 有效计算，有效算力为 200 TFLOP/s，模型算力利用率为 50%。"]},
      {math:"S_G=t_1/t_G,\\qquad E_G=S_G/G",
        text:["Strong scaling holds global work fixed. A drop from 120 to 40 ms on four GPUs means 3× speedup and 75% scaling efficiency. Weak scaling holds work per device fixed. Compare throughput and check how the larger batch changes the number of steps to target quality.","强扩展固定总工作量。单卡 120 ms，四卡 40 ms，加速比为 3，扩展效率为 75%。弱扩展固定每卡工作量。比较吞吐时还要检查大批次对达到目标质量所需步数的影响。"]},
    ],
    tip:["Can a busy GPU report high device activity while spending much of its time on recomputation?","大量重算时，设备忙碌率很高，模型算力利用率一定很高吗？"],
  },
  {
    label:["Ring","环形通信"], heading:["Estimate the visible cost of synchronization","估算同步拖慢一步的时间"],
    intro:["Split a gradient buffer of S bytes into D equal chunks. In a ring, reduce-scatter leaves each rank holding one summed chunk. All-gather circulates the reduced chunks so every replica can update all its weights.","把 S 字节的梯度缓冲区均分为 D 块。环形 reduce-scatter 结束时，每个进程拿到一块已求和的梯度。all-gather 再传遍这些块，让每个副本都能更新完整权重。"],
    blocks:[
      {math:"V_{\\mathrm{send}}=2(D-1)S/D,\\quad t_{\\mathrm{ring}}\\approx 2(D-1)\\alpha+V_{\\mathrm{send}}/\\beta",
        text:["Each phase takes D−1 rounds. Each rank sends S/D bytes per round and receives the same volume concurrently. With 4 ranks, 400 MB, 5 μs per round and 25 GB/s effective link bandwidth, one rank sends 600 MB in an estimated 24.03 ms. Units are decimal.","两阶段各 D−1 轮，每轮每个进程发送 S/D 字节，同时接收等量数据。4 个进程，400 MB 梯度，每轮启动 5 μs，有效带宽 25 GB/s，每个进程发送 600 MB，估计用时 24.03 ms。这里使用十进制单位。"]},
      {math:"t_{\\mathrm{step}}\\approx t_{\\mathrm{compute}}+\\max(0,t_{\\mathrm{ring}}-t_{\\mathrm{overlap}})",
        text:["Ready gradient buckets can start communicating while earlier layers still backpropagate. In this ideal model, only the tail beyond the available overlap window adds time. Tiny buckets pay more launches. Real measurements also include contention and topology.","后层梯度凑成一桶后，通信可以与前层反传并行。在这个理想模型中，超过可重叠窗口的尾部才会增加步时。桶过小会增加启动次数，实测还受链路竞争与拓扑影响。"]},
    ],
    tip:["At fixed bandwidth, what dominates when the buffer shrinks and D grows?","带宽固定，梯度很小而进程数增加，哪项开销开始主导？"],
  },
  {
    label:["Memory","显存账单"], heading:["Count bytes before tuning the batch","调批大小前先算显存"],
    intro:["Specify an implementation. Assume BF16 weights and gradients, a separate FP32 master copy, and two FP32 Adam moments. Automatic mixed precision alone does not imply this layout.","先约定实现。这里用 BF16 权重与梯度，另存 FP32 主权重和两个 FP32 Adam 状态。只知道使用了自动混合精度，还无法推出这种存储布局。"],
    blocks:[
      {math:"M_{\\mathrm{state}}=P(2+2+4+4+4)=16P\\ \\mathrm{bytes}",
        text:["One million parameters take 16 MB, about 15.26 MiB. Keeping weights, gradients and moments all in FP32 with no master copy happens to give the same total. List tensors before comparing precision policies.","100 万个参数合计 16 MB，约 15.26 MiB。若权重、梯度和两份矩估计全用 FP32 且无额外主副本，合计恰好也一样。比较精度策略前先列出张量。"]},
      {math:"M_{\\mathrm{peak}}\\gtrsim M_{\\mathrm{resident}}+M_{\\mathrm{live\\ activations}}",
        text:["This rough budget assumes resident state coexists with saved activations. Also allow for temporary gathers, workspaces and allocator overhead. Cutting the microbatch usually shrinks activations while leaving the parameter count unchanged.","粗估时假设常驻状态与保存的激活同时存在。还需为临时聚合、工作区和分配器开销留余量。缩小微批通常能减少激活，参数数量保持不变。"]},
    ],
    tip:["If the model state already exceeds one GPU, which term can gradient accumulation actually shrink?","若仅模型状态就放不下，梯度累积配合减小微批能缩小哪一项？"],
  },
  {
    label:["Shards","并行切分"], heading:["Split examples, states or matrix products?","切数据、切状态，还是切矩阵？"],
    intro:["Plain data parallelism replicates the model. ZeRO progressively shards optimizer state, then gradients, then weights. Fully sharded training gathers parameters for the active layer group and can reduce-scatter gradients back to their owners.","普通数据并行复制完整模型。ZeRO 逐级切分优化器状态、梯度、权重。全分片训练按需聚合当前层组的参数，再用 reduce-scatter 把归约后的梯度分给对应进程。"],
    blocks:[
      {math:"M_0=16P,\\ M_1=(4+12/D)P,\\ M_2=(2+14/D)P,\\ M_3=16P/D",
        text:["Under the previous layout, count the master copy with the optimizer. These ideal per-rank budgets exclude transient buffers. More sharding can add communication even when the input partition stays fixed.","沿用上一节的布局，主权重算入优化器状态。这里是每个进程的理想常驻量，不含临时缓冲。即便数据切分不变，更深的分片也可能带来额外通信。"]},
      {math:"X[W_1\\ W_2]=[XW_1\\ XW_2],\\quad XW=X_1W_1+X_2W_2",
        text:["Tensor parallelism splits one operation. Splitting output columns gives features to concatenate. Splitting the reduction dimension gives partial sums to add. Compatible adjacent layers can keep features split. Put frequent collectives on fast links.","张量并行拆分单次运算。按输出列切分，结果沿特征轴拼接。按内积维切分，局部结果相加。若相邻层布局匹配，特征可继续分片。频繁通信尽量放在高速互联内。"]},
    ],
    tip:["With eight GPUs grouped as two data replicas of four tensor shards, what multiplier belongs in the batch formula?","八张卡分为两个数据副本，每个副本有四个张量分片，全局批次公式该乘几？"],
  },
  {
    label:["Pipeline","流水线"], heading:["See the fill and drain slots","看见流水线填充与排空"],
    intro:["Assign successive layers to p stages. Send activations forward and their gradients backward. Split one replica’s batch into m microbatches. The next stage starts a microbatch one slot after its predecessor.","把连续层放在 p 个阶段，向后续阶段发送激活，反向传回激活梯度。将一个副本的批拆成 m 个微批。每个微批在相邻阶段的启动时间相差一格。"],
    blocks:[
      {math:"T_{\\mathrm{slots}}=m+p-1,\\qquad U=\\frac{pm}{p(m+p-1)}",
        text:["In the balanced forward diagram, each stage is busy for m slots. Four stages and four microbatches occupy 4/7 of capacity. A mirrored backward pass gives the same ratio in an ideal flush schedule. This measures scheduled occupancy, distinct from MFU.","在均衡的前向图中，每阶段忙 m 格。四阶段、四微批占满 4/7 的时间格。理想情况下先完成全部前向，再镜像执行反向，占比相同。这里衡量排程占用比例，MFU 则按有效浮点运算量计算。"]},
      {math:"B_{\\mathrm{global}}=D\\,m\\,b",
        text:["Here one pipeline flush produces one update and m already counts the accumulated microbatches. Multiply by a further factor only for additional flushes per update. Holding total work fixed makes each microbatch smaller as m grows.","这里排空一次就更新一次，m 已包含累积的微批数。仅当多次排空才更新时再乘额外因子。总工作量固定时，增大 m 会让单个微批变小。"]},
    ],
    tip:["Why can one slow stage limit throughput even after the pipeline fills?","流水线填满后，为什么一个慢阶段仍会限制吞吐？"],
  },
  {
    label:["Recompute","激活重算"], heading:["Trade saved activations for another forward pass","用额外前向换激活空间"],
    intro:["Backward needs intermediate values. Save only segment inputs during the first forward pass. During backward, rerun each segment from its saved input and release intermediates after use.","反传需要中间值。第一次前向只存分段入口，反向时从入口重跑该段，用完就释放段内中间值。"],
    blocks:[
      {math:"L=16,\\qquad M(k)=L/k+(k-1)",
        text:["Toy model with L equal-size layer inputs and k layers per segment, where k divides L. Keep all segment starts plus at most k−1 other inputs in one replay. Ignore the final output and workspaces. With k = 4 the peak is seven input tensors instead of sixteen.","设 16 层的输入张量等大，每段 k 层且恰好分尽。保留所有段首，重算时再暂存一段内最多 k−1 个其他输入。忽略最终输出和工作区。k 为 4 时，峰值从 16 份降到 7 份。"]},
      {math:"\\frac{dM}{dk}=-L/k^2+1",
        text:["This approximation favors a segment length near the square root of depth. Replay must reproduce the original computation. Preserve random state for dropout and avoid changing shared state twice. Actual checkpoint implementations may stop recomputation early.","连续近似的最优段长接近深度的平方根。重算要复现原计算，Dropout 需保留随机状态，并避免重复更新共享状态。实际检查点实现可能提前停止重算。"]},
    ],
    tip:["Why does one huge segment have a high replay peak in this model?","在这个模型中，为什么把所有层放进一段反而会让重算峰值升高？"],
  },
  {
    label:["Resume","故障恢复"], heading:["Recover a consistent optimizer step","恢复到一致的训练步"],
    intro:["Activation checkpoints live within a step. To recover after process failure, persist a training snapshot at a well-defined boundary, for example after the optimizer and scheduler advance and gradients are cleared.","激活检查点服务于一次反传。若要从进程故障中恢复，需要在约定边界持久化训练快照，例如优化器和调度器已推进且梯度已清空时。"],
    blocks:[
      {math:"v_{t+1}=\\mu v_t+g_{t+1},\\quad w_{t+1}=w_t-\\eta v_{t+1}",
        text:["Saving weights alone loses momentum. Save optimizer, schedule, step, any loss scaler, sampler position and per-rank random states. Restoring mid-accumulation also needs pending gradients and the microstep. Exact replay depends on deterministic execution and data order.","只存权重会丢掉动量。还要保存优化器、学习率调度、步号、适用时的损失缩放器、采样位置和各进程随机状态。若在累积中途保存，还需要未更新的梯度与微步编号。精确复现依赖确定性执行和数据顺序。"]},
      {text:["For sharded snapshots, write immutable step-specific parts, verify all ranks and then publish a completion manifest atomically where supported. After failure, load the latest complete step. A barrier alone cannot make partially written files durable.","分片快照为每步写入独立文件，核对所有进程的分片后，再用存储系统支持的原子操作发布完成清单。出错后读取最近的完整步。进程屏障本身无法保证写了一半的文件已经持久化。"]},
    ],
    tip:["Step 101 lacks a shard and step 100 is complete. Which snapshot could every rank safely use?","第 101 步少一片，第 100 步完整。所有进程可以共同恢复到哪一步？"],
  },
  {
    codeCells:true,
    label:["CPU lab","代码核验"], heading:["Test invariants without a cluster","在单机上验证训练不变量"],
    intro:["Use NumPy on CPU. These deterministic checks simulate arithmetic and recovery. To measure real throughput, profile an actual training run.","使用 CPU 和 NumPy。下面的确定性练习模拟数值计算和恢复过程。实际训练吞吐需要在真实训练环境中测量。"],
    blocks:[
      {text:["Compare a mean of rank means with a global token mean. Expect 5 versus 4. Verify the scaled local sums reproduce 4 even if one rank has no valid tokens.","对照局部均值的平均值和有效词元的全局均值，结果应为 5 和 4。重新分配这三个词元，让一个进程没有有效输入，检查缩放后的局部和仍能还原 4。"]},
      {text:["For one million parameters, reproduce 16 MB per replica and 4 MB per fully sharded rank at D = 4. Model a separate 400 MB ring transfer. Check 600 MB sent per rank and 24.03 ms, then test D = 1.","100 万个参数时，每个普通副本占 16 MB，四路全分片后每个进程占 4 MB。另算一笔独立的 400 MB 环形通信，核对每进程发送 600 MB、耗时 24.03 ms，再测试单进程。"]},
      {text:["Resume a momentum update from a snapshot. Match the uninterrupted result, then discard the velocity and measure the error. Expect 0.32 versus 0.50. Explain the gap using the previous section’s recurrence.","从快照续跑动量更新，与连续运行结果对齐。再丢弃速度项并测量偏差，核对两次权重分别为 0.32 和 0.50。用上一节的递推式解释差异。"]},
    ],
    tip:["Before scaling to a cluster, which CPU reference would catch the wrong loss denominator?","扩展到集群前，哪个单机基准可以发现损失分母选错？"],
  },
]
