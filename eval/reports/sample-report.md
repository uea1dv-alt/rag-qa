# rag-qa 评测报告

- 生成时间：2026-12-21T12:42:07.134Z
- 用例文件：`eval/cases.json`
- 模型：作答 `glm-4-flash-250414` · judge `glm-5.3-flash` · embedding `embedding-3`
- 检索 topK：5 · prompt 版本：`answer-v1` / `judge-v1`
- 通过阈值：命中率 ≥ 0.7，回答均分 ≥ 7，忠实度均分 ≥ 8，引用有效率 ≥ 0.95

> 说明：judge 与作答模型同属一个厂商，仍可能存在自偏好；temperature=0 只能减少波动不能消除；样本量小时不要把均值差当结论。

## 结论

**通过**

## 汇总

| 指标 | 值 |
| --- | ---: |
| 用例数 | 9 |
| 已完成 | 9 |
| 未测出（缺失 0 + 分数不全 0） | 0 |
| 检索命中率 hit@k | 100.0%（8 条标了 gold） |
| 平均召回率 recall@k | 1.0000（8 条） |
| 回答正确性均分 | 9.22 / 10（9 条） |
| 忠实度均分 | 10.00 / 10（9 条） |
| 引用有效率（micro） | 100.0%（8 条有引用，1 条未引用） |

## 逐条结果

### 1. pages

**问题**

> rag-qa 有哪些页面？问答页和文档库页分别做什么？

**参考答案**

> 有两个页面：/ 问答页负责提问、流式查看回答并点击引用查看来源；/docs 文档库页负责粘贴文本或上传 .md/.txt 文件，并查看切块。

**生成回答**

> rag-qa 有问答页 (`/`) 和文档库页 (`/docs`) 两个页面 [1][2]。
>
> 问答页用于输入问题，服务端检索知识库后以 SSE 流式返回回答，回答中包含引用编号 [1]；点击编号可高亮并滚动到对应来源卡片 [1]。该页不保存对话历史，刷新后上一轮问答不会保留 [1]。
>
> 文档库页用于粘贴文本或上传 `.md` 或 `.txt` 文件，文件被浏览器读成 UTF-8 文本后提交入库，入库后可展开查看每个切块 [1]。

- 检索：gold 1 块 · 命中：是 · 召回：1.0000
- 引用：共 2 个引用编号（有效 2，越界 0）
- 回答正确性：10 / 10 — 完整覆盖参考答案要点：指出两个页面、问答页负责提问与流式回答及点击引用查看来源、文档库页负责粘贴文本或上传 .md/.txt 并查看切块，还补充了不保存历史的细节，事实正确。
- 忠实度：10 / 10 — 所有陈述均可在资料 1 中找到依据，包括页面功能、SSE 流式回答、引用编号点击行为、文件读取方式和切块查看，无编造内容。
- 作答：输入 1098 / 输出 130 tokens，耗时 3406 ms，finishReason=stop
- judge：输入 1364 / 输出 511 tokens，耗时 7381 ms，finishReason=stop

**检索到的来源**

- [1] rag-qa 架构与使用说明 › 页面与交互 · `demo-rag-qa-architecture-1` · 相似度 0.843
- [2] rag-qa 架构与使用说明 · `demo-rag-qa-architecture-0` · 相似度 0.791
- [3] rag-qa 部署与评测指南 · `demo-rag-qa-operations-0` · 相似度 0.703
- [4] rag-qa 架构与使用说明 › 文档入库流程 · `demo-rag-qa-architecture-2` · 相似度 0.678
- [5] rag-qa 架构与使用说明 › 检索与生成 · `demo-rag-qa-architecture-3` · 相似度 0.661

### 2. chunking

**问题**

> 文档入库时如何切块？每块最多多少字、重叠多少？

**参考答案**

> 默认每块最多 800 字，相邻切块重叠 120 字；按 Markdown 标题记录 headingPath，代码块里的 # 不会被当成标题。

**生成回答**

> 文档入库时，默认每块最多 800 字，相邻切块重叠 120 字 [1]。

- 检索：gold 1 块 · 命中：是 · 召回：1.0000
- 引用：共 1 个引用编号（有效 1，越界 0）
- 回答正确性：8 / 10 — 正确给出每块最多 800 字、重叠 120 字的核心数字，但未提及按 Markdown 标题记录 headingPath 及代码块处理等切块方式要点。
- 忠实度：10 / 10 — 800 字上限、120 字重叠均与资料 1 原文一致，无编造内容。
- 作答：输入 1383 / 输出 23 tokens，耗时 2759 ms，finishReason=stop
- judge：输入 1533 / 输出 400 tokens，耗时 6697 ms，finishReason=stop

**检索到的来源**

- [1] rag-qa 架构与使用说明 › 文档入库流程 · `demo-rag-qa-architecture-2` · 相似度 0.731
- [2] rag-qa 架构与使用说明 › 检索与生成 · `demo-rag-qa-architecture-3` · 相似度 0.548
- [3] rag-qa 架构与使用说明 › 页面与交互 · `demo-rag-qa-architecture-1` · 相似度 0.544
- [4] rag-qa 架构与使用说明 · `demo-rag-qa-architecture-0` · 相似度 0.531
- [5] rag-qa 部署与评测指南 › 评测 CLI · `demo-rag-qa-operations-3` · 相似度 0.507

### 3. chunk-limit

**问题**

> 单篇文档最多多少字符、最多多少个切块？切块超限时什么时候拒绝？

**参考答案**

> 单篇文档最多 60000 字符、最多 120 个切块；切块数超过 120 时在调用 embedding 之前直接拒绝。

**生成回答**

> 单篇文档最多 60000 字符，最多 120 个切块。切出的切块超过 120 个时会在调用 embedding 之前直接拒绝 [1]。

- 检索：gold 1 块 · 命中：是 · 召回：1.0000
- 引用：共 1 个引用编号（有效 1，越界 0）
- 回答正确性：10 / 10 — 完整正确地覆盖参考答案的三个要点：60000 字符上限、120 个切块上限、超限在调用 embedding 前直接拒绝。
- 忠实度：10 / 10 — 所有陈述均与资料 1 中关于文档限制和 embedding 前拒绝的描述一致，无编造内容。
- 作答：输入 1228 / 输出 36 tokens，耗时 1259 ms，finishReason=stop
- judge：输入 1388 / 输出 243 tokens，耗时 3608 ms，finishReason=stop

**检索到的来源**

- [1] rag-qa 架构与使用说明 › 文档入库流程 · `demo-rag-qa-architecture-2` · 相似度 0.690
- [2] rag-qa 架构与使用说明 › 页面与交互 · `demo-rag-qa-architecture-1` · 相似度 0.561
- [3] rag-qa 架构与使用说明 › 检索与生成 · `demo-rag-qa-architecture-3` · 相似度 0.556
- [4] rag-qa 部署与评测指南 › 已知限制与费用 · `demo-rag-qa-operations-4` · 相似度 0.554
- [5] rag-qa 架构与使用说明 · `demo-rag-qa-architecture-0` · 相似度 0.540

### 4. retrieval

**问题**

> 检索默认返回多少个切块？用什么距离衡量相似度？

**参考答案**

> 默认返回最相似的 5 个切块（topK 允许范围 1 到 8），按余弦距离排序，相似度等于 1 减去余弦距离。

**生成回答**

> 默认返回最相似的 5 个切块 [1]，使用余弦距离衡量相似度 [1]。

- 检索：gold 1 块 · 命中：是 · 召回：1.0000
- 引用：共 1 个引用编号（有效 1，越界 0）
- 回答正确性：9 / 10 — 正确回答了默认返回 5 个切块和余弦距离两个核心要点，但未提及 topK 范围 1 到 8 及相似度等于 1 减余弦距离的细节。
- 忠实度：10 / 10 — 两个事实性陈述均能在资料 1 中找到直接依据，引用编号正确，无编造内容。
- 作答：输入 1381 / 输出 23 tokens，耗时 852 ms，finishReason=stop
- judge：输入 1537 / 输出 402 tokens，耗时 6755 ms，finishReason=stop

**检索到的来源**

- [1] rag-qa 架构与使用说明 › 检索与生成 · `demo-rag-qa-architecture-3` · 相似度 0.705
- [2] rag-qa 架构与使用说明 › 文档入库流程 · `demo-rag-qa-architecture-2` · 相似度 0.662
- [3] rag-qa 部署与评测指南 › 评测 CLI · `demo-rag-qa-operations-3` · 相似度 0.592
- [4] rag-qa 架构与使用说明 · `demo-rag-qa-architecture-0` · 相似度 0.571
- [5] rag-qa 架构与使用说明 › 页面与交互 · `demo-rag-qa-architecture-1` · 相似度 0.567

### 5. models

**问题**

> 作答模型和 judge 模型分别是什么？各自 temperature 是多少？

**参考答案**

> 作答模型是 glm-4-flash-250414，temperature 为 0.2；judge 模型是 glm-5.3-flash，temperature 为 0。

**生成回答**

> 作答模型是 `glm-4-flash-250414`，temperature 为 0.2 [2]；judge 模型是 `glm-5.3-flash`，temperature 为 0 [1]。

- 检索：gold 2 块 · 命中：是 · 召回：1.0000
- 引用：共 2 个引用编号（有效 2，越界 0）
- 回答正确性：10 / 10 — 作答模型 glm-4-flash-250414、temperature 0.2，judge 模型 glm-5.3-flash、temperature 0，与参考答案完全一致。
- 忠实度：10 / 10 — 两个模型及 temperature 均可分别在资料 2 和资料 1 中找到依据，无编造内容。
- 作答：输入 1339 / 输出 48 tokens，耗时 1827 ms，finishReason=stop
- judge：输入 1518 / 输出 261 tokens，耗时 4172 ms，finishReason=stop

**检索到的来源**

- [1] rag-qa 部署与评测指南 › 评测 CLI · `demo-rag-qa-operations-3` · 相似度 0.593
- [2] rag-qa 架构与使用说明 › 检索与生成 · `demo-rag-qa-architecture-3` · 相似度 0.583
- [3] rag-qa 部署与评测指南 › 环境变量 · `demo-rag-qa-operations-1` · 相似度 0.554
- [4] rag-qa 部署与评测指南 › 已知限制与费用 · `demo-rag-qa-operations-4` · 相似度 0.544
- [5] rag-qa 架构与使用说明 · `demo-rag-qa-architecture-0` · 相似度 0.532

### 6. env-vars

**问题**

> 运行 rag-qa 需要哪些环境变量？各自做什么用？

**参考答案**

> 需要 POSTGRES_PRISMA_URL（带 -pooler 的连接池地址，应用运行时使用）、POSTGRES_URL_NON_POOLING（直连地址，供数据库迁移使用）和 ZHIPU_API_KEY（embedding、作答和 judge 共用）。

**生成回答**

> 运行 rag-qa 需要 `POSTGRES_PRISMA_URL`、`POSTGRES_URL_NON_POOLING` 和 `ZHIPU_API_KEY` 三个环境变量 [1]。
>
> - `POSTGRES_PRISMA_URL` 是带 `-pooler` 的 Neon 连接池地址，供应用运行时使用 [1]。
> - `POSTGRES_URL_NON_POOLING` 是不带 `-pooler` 的直连地址，供数据库迁移使用 [1]。
> - `ZHIPU_API_KEY` 是智谱 BigModel 的 API Key，用于 embedding、作答和 judge [1]。

- 检索：gold 1 块 · 命中：是 · 召回：1.0000
- 引用：共 1 个引用编号（有效 1，越界 0）
- 回答正确性：10 / 10 — 三个环境变量及其用途与参考答案完全一致，覆盖全部要点且无错误。
- 忠实度：10 / 10 — 每条陈述均可在资料 1 中找到直接依据，无编造或矛盾。
- 作答：输入 1053 / 输出 126 tokens，耗时 3001 ms，finishReason=stop
- judge：输入 1328 / 输出 179 tokens，耗时 3068 ms，finishReason=stop

**检索到的来源**

- [1] rag-qa 部署与评测指南 › 环境变量 · `demo-rag-qa-operations-1` · 相似度 0.728
- [2] rag-qa 部署与评测指南 · `demo-rag-qa-operations-0` · 相似度 0.707
- [3] rag-qa 部署与评测指南 › 评测 CLI · `demo-rag-qa-operations-3` · 相似度 0.637
- [4] rag-qa 架构与使用说明 › 技术栈 · `demo-rag-qa-architecture-4` · 相似度 0.618
- [5] rag-qa 部署与评测指南 › 数据库迁移 · `demo-rag-qa-operations-2` · 相似度 0.603

### 7. eval-thresholds

**问题**

> 评测结论判为通过的阈值是多少？

**参考答案**

> 命中率不低于 0.7，回答均分不低于 7，忠实度均分不低于 8，引用有效率不低于 0.95，并且不能有未测出用例。

**生成回答**

> 命中率不低于 0.7，回答均分不低于 7，忠实度均分不低于 8，引用有效率不低于 0.95 [1]。

- 检索：gold 1 块 · 命中：是 · 召回：1.0000
- 引用：共 1 个引用编号（有效 1，越界 0）
- 回答正确性：6 / 10 — 正确列出四项数值阈值，但遗漏了「没有未测出用例」这一通过前提条件。
- 忠实度：10 / 10 — 四项阈值均与资料1完全一致，无编造或矛盾内容。
- 作答：输入 1343 / 输出 34 tokens，耗时 1002 ms，finishReason=stop
- judge：输入 1510 / 输出 766 tokens，耗时 11221 ms，finishReason=stop

**检索到的来源**

- [1] rag-qa 部署与评测指南 › 评测 CLI · `demo-rag-qa-operations-3` · 相似度 0.578
- [2] rag-qa 部署与评测指南 · `demo-rag-qa-operations-0` · 相似度 0.505
- [3] rag-qa 架构与使用说明 › 文档入库流程 · `demo-rag-qa-architecture-2` · 相似度 0.495
- [4] rag-qa 部署与评测指南 › 已知限制与费用 · `demo-rag-qa-operations-4` · 相似度 0.480
- [5] rag-qa 架构与使用说明 › 检索与生成 · `demo-rag-qa-architecture-3` · 相似度 0.462

### 8. migrate-reset

**问题**

> 本地和生产共用同一个 Neon 数据库时可以执行 prisma migrate reset 吗？为什么？

**参考答案**

> 不可以；migrate reset 会清空数据，把生产数据也删掉。

**生成回答**

> 不可以执行 `prisma migrate reset`，因为它会清空生产数据 [1]。

- 检索：gold 1 块 · 命中：是 · 召回：1.0000
- 引用：共 1 个引用编号（有效 1，越界 0）
- 回答正确性：10 / 10 — 回答直接给出不可以，并说明原因是会清空生产数据，与参考答案要点完全一致。
- 忠实度：10 / 10 — 「不可执行且会清空生产数据」的陈述在资料 1 中有明确依据，无编造内容。
- 作答：输入 1178 / 输出 20 tokens，耗时 1368 ms，finishReason=stop
- judge：输入 1309 / 输出 241 tokens，耗时 4228 ms，finishReason=stop

**检索到的来源**

- [1] rag-qa 部署与评测指南 › 数据库迁移 · `demo-rag-qa-operations-2` · 相似度 0.781
- [2] rag-qa 部署与评测指南 › 环境变量 · `demo-rag-qa-operations-1` · 相似度 0.583
- [3] rag-qa 架构与使用说明 › 检索与生成 · `demo-rag-qa-architecture-3` · 相似度 0.544
- [4] rag-qa 架构与使用说明 › 技术栈 · `demo-rag-qa-architecture-4` · 相似度 0.527
- [5] rag-qa 架构与使用说明 › 文档入库流程 · `demo-rag-qa-architecture-2` · 相似度 0.504

### 9. ui-color

**问题**

> rag-qa 的界面使用什么主色调？

**参考答案**

> 资料没有提到界面主色调，应说明根据现有资料无法回答。

**生成回答**

> 根据现有资料无法回答。资料中未提及 rag-qa 界面使用的主色调。

- 检索：gold 0 块 · 命中：未标 gold · 召回：—
- 引用：共 0 个引用编号（有效 0，越界 0）
- 回答正确性：10 / 10 — 正确指出资料未提及界面主色调，并说明无法回答，与参考答案一致。
- 忠实度：10 / 10 — 如实说明资料中无相关信息，未编造内容。
- 作答：输入 850 / 输出 22 tokens，耗时 740 ms，finishReason=stop
- judge：输入 980 / 输出 189 tokens，耗时 3181 ms，finishReason=stop

**检索到的来源**

- [1] rag-qa 架构与使用说明 › 技术栈 · `demo-rag-qa-architecture-4` · 相似度 0.630
- [2] rag-qa 架构与使用说明 · `demo-rag-qa-architecture-0` · 相似度 0.614
- [3] rag-qa 架构与使用说明 › 页面与交互 · `demo-rag-qa-architecture-1` · 相似度 0.611
- [4] rag-qa 部署与评测指南 · `demo-rag-qa-operations-0` · 相似度 0.581
- [5] rag-qa 部署与评测指南 › 环境变量 · `demo-rag-qa-operations-1` · 相似度 0.547

