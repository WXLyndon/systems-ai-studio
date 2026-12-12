# Systems & AI Studio

个人双语学习平台，先用 CS231n 补深度学习基础，后续扩展到 Stanford CS336 和 MIT 6.5840。

平台包含 9 讲主线和 2 讲选修。Milestone 2 将 L4 扩展成完整双语章节，其他讲保留导读、实验、练习和单题自测。AI 助教属于后续开发范围。

## 启动和停止

已构建的 Mac 项目可以直接双击 `启动学习平台.command`。它会打开默认浏览器并访问 [本机学习平台](http://127.0.0.1:2310/)。学习时保留终端窗口，结束时在窗口中按 `Ctrl+C`。重新访问正在运行的服务只需打开同一个网址。

从新仓库构建需要 Node.js 22.12+ 和 Python 3.9+（含 SQLite）。本项目使用 npm，在项目目录中执行以下命令。

```sh
npm ci --ignore-scripts
npm start
```

- `npm start` 检查 TypeScript 类型、构建前端并启动本机服务。修改源码后用它重新构建。
- `npm run serve` 或 `python3 -m backend.server` 只启动已有构建。端口占用时可以运行 `python3 -m backend.server --port 2311 --open`。
- `npm test` 检查 L4 公式、计算与双语内容，并用临时数据库和随机回环端口测试读写、版本冲突和无效输入。

## 第一次学习

1. 从 L2「核心概念」开始，拖动分类图里的白点，或聚焦图表后按方向键。切换到「交互实验」查看原始分数与概率。
2. 顶栏的语言菜单可选英文、中文、上下对照或左右对照。点击「摘录到笔记」会追加当前语言的概念段落。右侧支持编辑和导出本讲 Markdown 笔记。
3. L1 和 L2 初始只勾选视频。顶部进度只统计 9 讲主线的视频。右侧按讲记录六项任务，自测答对后自动勾选，重答会清除本题通过状态。Colab 练习完成后手动勾选。
4. 桌面可收起两侧面板、拖动分隔线调整宽度或双击分隔线恢复默认宽度。手机宽度使用左上角目录按钮和右上角笔记按钮。

## L4 · 神经网络与反向传播

1. 在左侧选择「04 神经网络与反向传播」。先看[公开课](https://www.youtube.com/watch?v=25zD5qJHYsk)，对照[配套课件](https://cs231n.stanford.edu/slides/2025/lecture_4.pdf)和[反向传播笔记](https://cs231n.github.io/optimization-2/)。
2. 「核心概念」按网络结构、链式法则、激活函数、矩阵反传、两层网络、NumPy、自动求导、梯度检查分为八节。应用记住当前小节。展开示例时可以切换样本、比较激活曲线或摘录双语要点。
3. 「交互实验」先尝试预测三个输入的梯度，再逐步走完计算图。换成 `(x + y)z + x`，设 `z = −1`，检查两条路径对 x 的贡献是否抵消。最后一步会显示中心差分对照表。另两个实验可以观察激活函数斜率和单个权重更新。
4. 「编程作业」提供本站独立示例的 Notebook 下载和 [A1 Q3、Q5](https://cs231n.github.io/assignments2026/assignment1/) 提示。把下载的文件上传至 Colab，在 CPU 上顺序执行三个单元格。同一份代码也可在已有 NumPy、PyTorch 的环境中运行 `python3 content/cs231n/l4/network.py`。平台启动无需这两个库。
5. 示例使用同一个 2 → 3 → 2 网络。初始损失约为 0.313262，dW2[2, 0] 约为 −0.168088。学习率 0.1 下，同时更新全部参数后损失约为 0.278211。实验页只更新一个权重，结果会有所不同。
6. 「自测」共八题，支持单题重答，全部答对后通过。旧版 L4 的单题记录会保留，选择开始新版后原答案计入第一题。复习卡的掌握标记单独保存，复习完成状态由你手动确认。

双语内容和示例代码在 `content/cs231n/l4/`。可视化计算位于 `frontend/l4/model.ts`。三段代码以 `# %%` 分隔，网页示例、Python 下载和 Notebook 从同一份源文件生成。

## 记录和备份

应用仅监听本机回环地址。笔记、收藏、作答、进度、语言、上次打开的章节和页签存入 `local/studio.sqlite`。同一服务的浏览器窗口共用这些数据。视频在点击播放后才加载 YouTube，外部课件和 Colab 需要联网。

等笔记区显示「已保存到本地」再退出。备份时先停止服务，再复制整个 `local/` 目录。恢复时也先停止服务，保留当前目录的副本，再把备份放回原位置。若不同窗口同时修改，后保存的窗口会提示冲突，先导出该窗口的记录，再刷新并手动合并需要的内容。

## 从 CS231n 开始

视频按 [Stanford Spring 2025 公开课](https://www.youtube.com/playlist?list=PLoROMvodv4rOmsNzYBMe0gJY2XS8AQg16) 的顺序学习。下表题号对应 Spring 2026 作业。不同年份按主题匹配，使用其他年份的作业包时以包内题目为准。

| 视频 | 学习重点 | 动手练习 |
| --- | --- | --- |
| L1–2 · Introduction & Linear Classification | 线性分类、Softmax、交叉熵 | [A1 Q2](https://cs231n.github.io/assignments2026/assignment1/) · 实现数值稳定的 Softmax 分类器 |
| [L3](https://www.youtube.com/watch?v=dyNGd06MWn4)–[L4](https://www.youtube.com/watch?v=25zD5qJHYsk) · Optimization & Backpropagation | 正则化、优化器、链式法则 | A1 Q3、Q5 · 手写多层感知机并检查梯度 |
| [L5](https://www.youtube.com/watch?v=f3g1zGdxptI)–[L6](https://www.youtube.com/watch?v=aVJy4O5TOk8) · CNNs | 卷积、归一化、残差连接 | [A2 Q1–4](https://cs231n.github.io/assignments2026/assignment2/) · 选做卷积核心部分，独立完成 PyTorch 训练和验证 |
| [L7](https://www.youtube.com/watch?v=kG2lAPBF7zA)–[L8](https://www.youtube.com/watch?v=RQowiOF_FvQ) · Sequence Models & Attention | 序列建模、Q/K/V、多头注意力 | [A3 Q1](https://cs231n.github.io/assignments2026/assignment3/) · 实现注意力，验证因果掩码 |
| [L11](https://www.youtube.com/watch?v=9MvD-XsowsE) · Distributed Training | 并行策略、显存、激活检查点 | 估算一个小模型的训练显存，解释计算与通信的取舍 |

学完主线后，按需选看 L12 的自监督学习和 L13 的自回归模型。进入 [CS336](https://cs336.stanford.edu/) 前，尝试独立编写 PyTorch 训练循环，解释每步张量形状，并让小模型在一小批样本上拟合。[MIT 6.5840](https://pdos.csail.mit.edu/6.824/) 作为独立的系统课程路线。

## 平台设计与后续规划

- **左侧目录**按阶段展示课程，支持搜索、收藏、进度和继续学习。
- **中央学习区**按讲组织视频与课件、双语讲解、交互可视化、Colab 作业、自测、复习。
- **右侧面板**目前包含本讲任务和笔记。后续助教计划支持解释、推导、分级提示和代码审阅，并允许预览随问题发送的上下文。
- **双语阅读**默认英文在上、中文在下。支持单语和左右对照，按知识点对齐，公式与代码共用，切换语言保留阅读位置。
- **学习记录**分开记录视频、实验和自测进度。后续聊天记录也计划保存在本机。

正式编程练习沿用 [Stanford 推荐的 Colab 工作流](https://cs231n.github.io/setup-instructions/)。平台提供作业入口和学习提示，个人作业副本保留在仓库之外。字幕同步视可用的带时间戳字幕而定。

## 版本管理

Git 管理平台文档、后续源码、原创讲解与测试。课程视频和官方作业使用原始链接。密钥、个人数据、数据集及模型权重留在本地，提交前用 `git diff --cached` 核对内容。

[2025 课表](https://cs231n.stanford.edu/2025/schedule.html) · [2026 课表](https://cs231n.stanford.edu/schedule.html) · [课程笔记](https://cs231n.github.io/)
