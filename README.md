# Systems & AI Studio

个人双语学习平台，先用 CS231n 补深度学习基础，后续扩展到 Stanford CS336 和 MIT 6.5840。

平台包含 9 讲主线和 2 讲选修。L2–L6 已扩展成完整双语章节，并配有 PyTorch 专项实践，其他讲保留导读、实验、练习和单题自测。各讲均可使用 Codex AI 助教。

## 启动和停止

已构建的 Mac 项目可以直接双击 `启动学习平台.command`。它会打开默认浏览器并访问 [本机学习平台](http://127.0.0.1:2310/)。学习时保留终端窗口，结束时在窗口中按 `Ctrl+C`。重新访问正在运行的服务只需打开同一个网址。

从新仓库构建需要 Node.js 22.12+ 和 Python 3.9+（含 SQLite）。本项目使用 npm，在项目目录中执行以下命令。

```sh
npm ci --ignore-scripts
npm start
```

- `npm start` 检查 TypeScript 类型、构建前端并启动本机服务。修改源码后用它重新构建。
- `npm run serve` 或 `python3 -m backend.server` 只启动已有构建。端口占用时可以运行 `python3 -m backend.server --port 2311 --open`。
- `npm test` 检查 L2–L6 的公式、交互计算、双语内容、资料入口与助教协议，并用临时数据库和随机回环端口测试读写、版本冲突和无效输入。

## AI 助教 · Milestone 3

在右上角点击「AI 助教」。平台调用本机 [Codex App Server](https://developers.openai.com/codex/app-server/)，使用已登录的 ChatGPT 账户进行**云端推理**，会占用该账户的 Codex 额度。开发时实测 Codex CLI 0.177.3。终端可用 `codex --version` 和 `codex login status` 检查，未登录时用 `codex login` 选择 ChatGPT。平台不要求填写 API key。没有 CLI 或网络时，其余本地学习功能仍可使用。

1. 选择解释概念、数学推导、分级提示、代码诊断、主动提问、追问引导或英文面试。提示有方向、关键关系、示例起步三个等级。可选中文、中英对照、英文回答，面试固定使用英文。
2. 展开「上下文预览」检查本次提问。默认附带本讲导读、当前概念、正文选文和同一会话最近至多 6 轮完整问答（历史上限约 1.6 万字符）。L2–L6 取当前小节，PyTorch 专项取当前步骤，其他讲取核心概念、公式和例子。选文只取正文，切换讲次、页签或小节会清除。可逐项关闭。
3. 本讲笔记、手动粘贴的作业代码和自测作答默认关闭，成功发送后恢复关闭。不要粘贴密钥或敏感内容。若之前的问答引用了私人内容，可关闭「最近对话」或新建会话。本地预览显示平台附加的学习资料和问题，另有教学模式、语言指令以及 Codex 自身的系统和全局规则。
4. 点击「发送」或按 ⌘ / Ctrl + Enter。每次提问都在临时空目录发起只读会话，关闭环境访问、Shell、搜索和插件，逐项禁用配置的 MCP 服务并核验工具列表。代码诊断只根据粘贴内容分析。全局配置不变。一个服务同时处理一个问题，超时 150 秒。
5. 点击「停止」、关闭面板或切换讲次可以中止回答。只有成功完成的问答会存档。点击「存到笔记」将原回答追加到本讲笔记，仍可编辑或导出 Markdown。用右上角的加号新建对话，下拉菜单切换本讲的历史会话。重新打开默认载入本讲最近有回答的会话。

对话存入独立的 `local/studio.tutor.sqlite`（自定义 `--db` 时在其旁边生成同名的 `.tutor.sqlite`）。平台保存会话标识、教学模式、问题、回答和时间，不单独存储附带的资料。数据库为本机明文文件，备份请一并保护。自动化测试使用模拟 Codex，不消耗在线额度。

## 第一次学习

1. 从 L2「核心概念」开始，拖动分类图里的白点，或聚焦图表后按方向键。切换到「交互实验 → 线性边界」查看原始分数与概率。
2. 顶栏的语言菜单可选英文、中文、上下对照或左右对照。点击「摘录本节要点」或「摘录到笔记」会按当前语言追加内容。右侧支持编辑和导出本讲 Markdown 笔记。
3. L1 和 L2 初始只勾选视频。顶部进度只统计 9 讲主线的视频。右侧按讲记录六项任务，自测答对后自动勾选，重答会清除本题通过状态。Colab 练习完成后手动勾选。
4. 桌面可收起两侧面板、拖动分隔线调整宽度或双击分隔线恢复默认宽度。手机宽度使用左上角目录按钮和右上角笔记按钮。

## L2 · 图像分类与线性分类器

1. 对照 [L2 视频](https://www.youtube.com/watch?v=pdqofxJeBN8)、[2026 课件](https://cs231n.stanford.edu/slides/2026/lecture_2.pdf)（[2025 视频配套版](https://cs231n.stanford.edu/slides/2025/lecture_2.pdf)）、[近邻分类笔记](https://cs231n.github.io/classification/)与[线性分类笔记](https://cs231n.github.io/linear-classify/)。看过视频后，如果能说明如何选 k，可以从第 04 节开始。
2. 「核心概念」前 3 节复习分类、近邻与数据划分。第 04–09 节用同一批样本推导线性打分、Softmax、交叉熵、梯度与数值稳定性。在第 04 和 08 节点击矩阵中的结果，检查点积的行与列。第 10 节用 NumPy、中心差分和 PyTorch 交叉验证。平台会记住当前小节。
3. 「交互实验」包含近邻投票、线性边界、Softmax 温度、交叉熵与梯度。尝试在原点切换 L1/L2，固定输入调偏置，给全部分数加 1,000，最后测试只换标签时损失和梯度的变化。
4. 「编程作业」对应 [2026 A1](https://cs231n.github.io/assignments2026/assignment1/)。自学时可选做 Q1 的向量化部分，重点完成 Q2。下载独立示例 Notebook，上传到 Colab 并在 CPU 依次执行三格。也可在已有 NumPy 和 PyTorch 的环境中运行 `python3 content/cs231n/l2/classification.py`。网页不依赖这两个库。
5. 预期平均损失约为 0.907606，`dW[1, 0]` 约为 −0.212395。将标签从 `[0, 1]` 改成 `[0, 2]` 后重新运行全部单元格，平均损失应降到约 0.407606。
6. 10 题全部答对后自测通过。旧版单题答案会保留，点击「开始新版自测」后原答案计入第 1 题。10 张复习卡的掌握标记独立保存，复习完成状态手动确认。

## L3 · 正则化与优化

1. 建议先看 [L3 公开课](https://www.youtube.com/watch?v=dyNGd06MWn4)，对照[2026 课件](https://cs231n.stanford.edu/slides/2026/lecture_3.pdf)（[2025 视频配套版](https://cs231n.stanford.edu/slides/2025/lecture_3.pdf)）、[优化笔记](https://cs231n.github.io/optimization-1/)与[训练笔记](https://cs231n.github.io/neural-networks-3/)。第 01–02 节从 L2 的两个样本开始，加上 λ‖W‖²/2 后检查一项梯度。第 03–04 节比较学习率和批大小的影响。第 05–08 节看动量、自适应步长、AdamW 与调度。第 09–10 节分析训练曲线，并用代码复现。
2. 「交互实验」有四项。把共享权重调到零，检查数据损失是否保持不变。试试学习率 0.5、0.8、1 和 1.1。比较优化器第 1、2、12 步的坐标。用 4 步预热、20 步总长度，检查余弦衰减在第 12 步是否给出 0.055。
3. 「编程作业」先用自己的 [A1 Q2](https://cs231n.github.io/assignments2026/assignment1/) 比较两种学习率，固定初始权重、样本顺序和正则强度。Q3、Q5 等 L4 学完再做。下载的独立示例可在 Colab 的 CPU 会话中顺序执行，也可在已有 NumPy 和 PyTorch 的环境中运行 `python3 content/cs231n/l3/optimization.py`。
4. 第一格用 λ = 0.1、η = 0.1，目标值应从 1.157606 降到 1.071466。第二格比较两个学习率下十次更新的目标值和验证准确率。第三格在二维二次函数上对照 NumPy 和 PyTorch，验证 SGD、Momentum、RMSprop、Adam、AdamW 的每一步。学习率相同时的轨迹只能用来理解更新机制。
5. 10 道自测全部答对后通过。10 张复习卡独立保存掌握情况。准备进入 L4 时，试着解释梯度如何得到、优化器如何使用它、什么时候清空旧梯度。

## L4 · 神经网络与反向传播

1. 在左侧选择「04 神经网络与反向传播」。先看[公开课](https://www.youtube.com/watch?v=25zD5qJHYsk)，对照[2026 课件](https://cs231n.stanford.edu/slides/2026/lecture_4.pdf)（[2025 视频配套版](https://cs231n.stanford.edu/slides/2025/lecture_4.pdf)）和[反向传播笔记](https://cs231n.github.io/optimization-2/)。
2. 「核心概念」按网络结构、链式法则、激活函数、矩阵反传、两层网络、NumPy、自动求导、梯度检查分为八节。应用记住当前小节。展开示例时可以切换样本、比较激活曲线或摘录双语要点。
3. 「交互实验」先尝试预测三个输入的梯度，再逐步走完计算图。换成 `(x + y)z + x`，设 `z = −1`，检查两条路径对 x 的贡献是否抵消。最后一步会显示中心差分对照表。另两个实验可以观察激活函数斜率和单个权重更新。
4. 「编程作业」提供本站独立示例的 Notebook 下载和 [A1 Q3、Q5](https://cs231n.github.io/assignments2026/assignment1/) 提示。把下载的文件上传至 Colab，在 CPU 上顺序执行三个单元格。同一份代码也可在已有 NumPy、PyTorch 的环境中运行 `python3 content/cs231n/l4/network.py`。平台启动无需这两个库。
5. 示例使用同一个 2 → 3 → 2 网络。初始损失约为 0.313262，dW2[2, 0] 约为 −0.168088。学习率 0.1 下，同时更新全部参数后损失约为 0.278211。实验页只更新一个权重，结果会有所不同。
6. 「自测」共八题，支持单题重答，全部答对后通过。旧版 L4 的单题记录会保留，选择开始新版后原答案计入第一题。复习卡的掌握标记单独保存，复习完成状态由你手动确认。

双语内容和示例代码在 `content/cs231n/l4/`。可视化计算位于 `frontend/l4/model.ts`。三段代码以 `# %%` 分隔，网页示例、Python 下载和 Notebook 从同一份源文件生成。

## L5 · 卷积神经网络

1. 先看 [2025 视频](https://www.youtube.com/watch?v=f3g1zGdxptI)，对照 [2026 课表所列课件](https://cs231n.stanford.edu/slides/2026/lecture_5.pdf)、[视频配套课件](https://cs231n.stanford.edu/slides/2025/lecture_5.pdf)和[卷积笔记](https://cs231n.github.io/convolutional-networks/)。八节依次覆盖特征、窗口点积、通道、输出尺寸、池化、感受野、共享权重的梯度与完整 CNN。
2. 在「交互实验」中点选输出，观察输入窗口，用反向核检查符号。比较中心为 9 和 0 时的池化反传，再交换池化与卷积的顺序。三层的输出边长同为 16，膨胀率为 1 时理论感受野边长分别是 8 与 6。
3. 下载独立 Notebook 顺序运行三格，或在已有 NumPy、PyTorch 的环境中运行 `python3 content/cs231n/l5/convolution.py`。核对首个卷积值 3、核梯度 10、池化中心梯度 4 和 1、模型参数量 1,562。再做 [A2 Q3](https://cs231n.github.io/assignments2026/assignment2/)。

## L6 · 卷积架构与残差连接

1. 对照 [2025 视频](https://www.youtube.com/watch?v=aVJy4O5TOk8)、[2026 课件](https://cs231n.stanford.edu/slides/2026/lecture_6.pdf)、[视频配套课件](https://cs231n.stanford.edu/slides/2025/lecture_6.pdf)与 [ResNet 论文](https://arxiv.org/abs/1512.03385)。八节覆盖架构演进、瓶颈、BatchNorm、训练与推理、LayerNorm、残差、投影、迁移学习。
2. 在「交互实验」中比较 64 → 16 → 64 与普通卷积的权重数。用默认输入更新一次 BN，应得运行均值 0.4、运行方差约 1.5667。改变第二个样本，比较 BN 训练模式、LN 和 BN 推理模式对第一个样本的影响。再检查斜率为 −1 时两条梯度路径如何抵消。
3. 运行三格 Notebook 或 `python3 content/cs231n/l6/architecture.py`，核对归一化轴、两种捷径和冻结的参数与缓冲区。先做 [A2 Q1、Q2](https://cs231n.github.io/assignments2026/assignment2/)，完成下面的专项再做 Q4。

## PyTorch 专项实践

从左侧「PyTorch 专项实践」或「L6 → 编程作业」进入。可先看 [Stanford 2026 PyTorch Review](https://colab.research.google.com/github/cs231n/cs231n.github.io/blob/master/pytorch.ipynb)。本站练习使用独立合成的条纹图像，启动平台本身无需 PyTorch。把下载的 Notebook 上传 Colab，或在已有 PyTorch 的环境运行 `python3 content/cs231n/l6/workshop.py`。已用 PyTorch 2.11 的 CPU 模式核对。

1. 用 DataLoader 构建训练批次与独立验证集，检查最后一批为 (2, 1, 8, 8)。
2. 核对 106 个参数、(8, 2) 的原始分数和整数标签。
3. 让一个固定批次过拟合，再重新初始化模型和优化器。
4. 训练六轮，按样本数聚合验证损失，确认验证没有更新 BN 缓冲区。
5. 在内存中恢复模型和 Adam，在固定批次上核对推理输出和下一次更新。

每步需答对检查题，再手动确认运行结果。专项单独记录步骤、作答和完成数，共用 L6 笔记与会话。平台不会自动执行或上传个人作业。确认专项不会自动勾选 L6 作业。

## L2–L6 验收清单

| 检查项 | L2 | L3 | L4 |
| --- | --- | --- | --- |
| 双语小节 / 自测题 / 复习卡 | 10 / 10 / 10 | 10 / 10 / 10 | 8 / 8 / 8 |
| 交互实验 | 近邻、线性边界、Softmax、交叉熵 | 正则化、梯度下降、优化器、调度 | 计算图、激活函数、权重更新 |
| 可复算的核心结果 | 平均交叉熵 0.907606 | 正则化后一步更新 1.071466 | 初始损失 0.313262、17 个梯度 |
| A1 自学安排 | Q1 选做、Q2 重点 | Q2 对照实验 | Q3、Q5 |

| 检查项 | L5 | L6 |
| --- | --- | --- |
| 双语小节 / 自测题 / 复习卡 | 8 / 8 / 8 | 8 / 8 / 8 |
| 交互实验 | 滑动卷积、池化梯度、感受野 | 瓶颈成本、BN/LN、残差路径 |
| A2 自学安排 | Q3 | Q1、Q2、PyTorch 专项、Q4 |

- 每讲六个页签都能使用，视频在新标签页打开，两个年份的课件、课程笔记与对应作业入口可定位。搜索可用中英文主题词，例如 Softmax、预热、自动求导。
- 逐节检查英文、中文、上下对照、左右对照。切换语言保留当前小节。公式能渲染，长公式和代码在自己的区域内滚动。桌面及窄屏上检查按钮与图表。
- 用已知输入和极端值验证交互图。核对网页代码、下载的 Python 和 Notebook 代码一致，逐讲在独立 CPU 会话顺序运行三个单元格。
- 用临时数据库验证新用户从 L2 开始。旧版单题在选择开始新版后计入第 1 题。检查错题重答、全对通过、卡片掌握与取消、摘录笔记、刷新续读及各讲记录互不影响。专项的五步进度应能恢复与撤销。
- 运行 `npm test` 和 `npm run build`。浏览器操作、外部资源与 Notebook 执行另行检查。

## 记录和备份

应用仅监听本机回环地址。笔记、收藏、作答、进度、语言、上次打开的章节和页签存入 `local/studio.sqlite`。同一服务的浏览器窗口共用这些数据。CS231n 的「在 YouTube 观看」会在新标签页打开本讲视频。看完后回到平台手动标记「视频已看完」。视频、外部课件和 Colab 需要联网。

等笔记区显示「已保存到本地」再退出。备份时先停止服务，再复制整个 `local/` 目录。恢复时也先停止服务，保留当前目录的副本，再把备份放回原位置。若不同窗口同时修改，后保存的窗口会提示冲突，先导出该窗口的记录，再刷新并手动合并需要的内容。

## 从 CS231n 开始

视频按 [Stanford Spring 2025 公开课](https://www.youtube.com/playlist?list=PLoROMvodv4rOmsNzYBMe0gJY2XS8AQg16) 的顺序学习。课件优先采用 [Spring 2026 课表](https://cs231n.stanford.edu/schedule.html)列出的文件，同时保留 [Spring 2025 课表](https://cs231n.stanford.edu/2025/schedule.html)对应的配套版。L1 每年各有两份。课件年份指课表归属，例如 2026 课表所列 L5 文件首页仍印有 2025。阅读链接跟随 2026 课表，并补充[跨学期共用的官方笔记](https://cs231n.github.io/)。下表题号对应 Spring 2026 作业。不同年份按主题匹配，使用其他年份的作业包时以包内题目为准。

| 视频 | 学习重点 | 动手练习 |
| --- | --- | --- |
| L1–2 · Introduction & Linear Classification | 线性分类、Softmax、交叉熵 | [A1 Q2](https://cs231n.github.io/assignments2026/assignment1/) · 实现数值稳定的 Softmax 分类器 |
| [L3](https://www.youtube.com/watch?v=dyNGd06MWn4) · Regularization & Optimization | 正则化、优化器、学习率调度 | A1 Q2 · 固定初始权重做学习率对比 |
| [L4](https://www.youtube.com/watch?v=25zD5qJHYsk) · Neural Networks & Backpropagation | 非线性、链式法则、矩阵反传 | A1 Q3、Q5 · 手写多层感知机并检查梯度 |
| [L5](https://www.youtube.com/watch?v=f3g1zGdxptI)–[L6](https://www.youtube.com/watch?v=aVJy4O5TOk8) · CNNs | 卷积、归一化、残差连接 | [A2 Q1–4](https://cs231n.github.io/assignments2026/assignment2/) · 手写卷积与池化，核对归一化和 Dropout，独立完成 PyTorch 训练和验证 |
| [L7](https://www.youtube.com/watch?v=kG2lAPBF7zA)–[L8](https://www.youtube.com/watch?v=RQowiOF_FvQ) · Sequence Models & Attention | 序列建模、Q/K/V、多头注意力 | [A3 Q1](https://cs231n.github.io/assignments2026/assignment3/) · 实现注意力，验证因果掩码 |
| [L11](https://www.youtube.com/watch?v=9MvD-XsowsE) · Distributed Training | 并行策略、显存、激活检查点 | 估算一个小模型的训练显存，解释计算与通信的取舍 |

学完主线后，按需选看 L12 的自监督学习和 L13 的自回归模型。进入 [CS336](https://cs336.stanford.edu/) 前，尝试独立编写 PyTorch 训练循环，解释每步张量形状，并让小模型在一小批样本上拟合。[MIT 6.5840](https://pdos.csail.mit.edu/6.824/) 作为独立的系统课程路线。

## 平台设计与后续规划

- **左侧目录**按阶段展示课程，支持搜索、收藏、进度和继续学习。
- **中央学习区**按讲组织视频与课件、双语讲解、交互可视化、Colab 作业、自测、复习。
- **右侧面板**可在本讲任务与笔记、AI 助教之间切换。
- **双语阅读**默认英文在上、中文在下。支持单语和左右对照，按知识点对齐，公式与代码共用，切换语言保留阅读位置。
- **学习记录**分开记录视频、实验和自测进度。聊天记录也按讲保存在本机。

正式编程练习沿用 [Stanford 推荐的 Colab 工作流](https://cs231n.github.io/setup-instructions/)。平台提供作业入口和学习提示，个人作业副本保留在仓库之外。字幕同步视可用的带时间戳字幕而定。

## 版本管理

Git 管理平台文档、后续源码、原创讲解与测试。课程视频和官方作业使用原始链接。密钥、个人数据、数据集及模型权重留在本地，提交前用 `git diff --cached` 核对内容。

[2025 课表](https://cs231n.stanford.edu/2025/schedule.html) · [2026 课表](https://cs231n.stanford.edu/schedule.html) · [课程笔记](https://cs231n.github.io/)
