# rag-qa · 文档问答与轻量评测

基于检索增强生成（RAG）的文档问答应用：把 Markdown / 纯文本切块、向量化后存入 pgvector，提问时检索最相关的片段，只依据这些片段生成带来源编号的流式回答；附带一个固定用例 + LLM-as-judge 的评测 CLI，输出 Markdown 报告。

在线地址：<https://rag-qa-six.vercel.app>（需要输入访问口令，口令由部署者在 Vercel 环境变量 `APP_PASSWORD` 设置，不在仓库里）。

![问答页：带引用的流式回答与右侧出处栏](docs/screenshots/home.png)

文档库页（粘贴或上传 `.md` / `.txt`，可展开查看切块）：

![文档库页：添加入库表单与切块列表](docs/screenshots/docs.png)

## 功能

- **问答（`/`）**：输入问题 → 向量检索 top-5 片段 → SSE 流式回答；回答里的 `[n]` 引用可点击，高亮并滚动到右侧对应来源；支持中途停止并保留已生成内容；知识库为空时给出引导、不调用模型
- **文档库（`/docs`）**：粘贴文本或选择 `.md` / `.txt` 文件入库，展开查看每个切块，删除文档（级联删切块）
- **评测 CLI（`npm run eval`）**：读固定用例 JSON → 逐条走与线上相同的检索/作答管线 → 计算检索指标、引用指标和 judge 分数 → 写 Markdown 报告（不建评测表、不做评测页面）
- **共享口令门禁**：设置 `APP_PASSWORD` 后，未登录访问页面跳转 `/login`、访问 API 返回 401；登录后写 HttpOnly 签名 Cookie，页头可退出
- **导入 agent-eval 评测**：`npm run export:agent-eval` 走同一套检索 + 作答管线，把问题、参考答案、候选回答、检索上下文导出成 JSON，交给 `agent-eval` 平台的「外部输出评测」判分（本项目不重复调 judge）
- 108 个纯函数单元测试，不连数据库、不调模型，`git push` 自动跑 CI

## 快速开始

环境要求：Node 24+、npm 11+；一个启用了 pgvector 的 [Neon](https://neon.tech) Postgres 数据库；一把 [智谱 BigModel](https://open.bigmodel.cn) API Key。

```bash
npm ci
cp .env.example .env   # 填 POSTGRES_PRISMA_URL / POSTGRES_URL_NON_POOLING / ZHIPU_API_KEY；APP_PASSWORD 本地可留空

npm run db:deploy      # 首次建表（迁移里包含 CREATE EXTENSION IF NOT EXISTS vector）
npm run seed:demo      # 灌入 demo/ 的两篇示例文档（固定 id，供评测 goldChunkIds 使用）
npm run dev            # http://localhost:3000
```

修改 `.env` 后需要重启 dev server（环境变量在进程启动时读入内存）。

### 运行评测

```bash
npm run eval                                        # 默认读 eval/cases.json，写到 eval/reports/eval-<时间>.md
npm run eval -- --out eval/reports/sample-report.md # 指定输出路径；--cases 可换用例文件
```

- 用例字段：`question`、`referenceAnswer`（必填）、`goldChunkIds`（可选，标了才会算检索命中率/召回率）、`id`（可选，缺省为 `case-1`…）；一次最多 30 条
- 退出码：结论为**通过**时 `0`，低于阈值 / 未完成 / 空用例时 `1`，可以直接接 CI gate
- `goldChunkIds` 是入库时生成的切块 id；删除或重新入库文档会生成新 id，旧 id 失效时 CLI 会打印警告并在报告里列出
- 空库会直接报错退出，不调用任何模型

### 把候选回答交给 agent-eval 判分

```bash
npm run export:agent-eval -- --label "基线 answer-v1"
# 可选 --cases eval/cases.json --out eval/exports/xxx.json
```

- 输出到 `eval/exports/agent-eval-<时间>.json`（已 gitignore），格式就是 `agent-eval` 的「外部输出评测」导入 JSON：`source: "rag-qa"`、`label`、`testedModel: glm-4-flash-250414`，以及每条用例的 `question / reference / answer / context` 和可选 token / 耗时
- 只跑检索 + 作答（和线上同一套 `prepareAnswer` / `generateAnswer`），**不调 judge**；判分由 `agent-eval` 用另一个模型（DeepSeek `deepseek-v4-pro`）完成，上下文作为 `context` 一并导入
- 任意一条检索 / 作答失败就整份不写（不会导出缺条目的文件）；`label` 需 1–60 字
- 在 `agent-eval` 的 `/evals` 页「导入外部输出」粘贴或选择这个 JSON 即可；导入不花钱，到详情页点「跑剩下 N 条」才开始判分

## 评测结果

示例运行（9 条用例，完整报告见 [`eval/reports/sample-report.md`](eval/reports/sample-report.md)）：

| 指标 | 结果 |
| --- | ---: |
| 用例数 | 9（8 条标了 gold + 1 条无 gold 的拒答用例） |
| 检索命中率 hit@k | 100.0% |
| 平均召回率 recall@k | 1.0000 |
| 回答正确性均分（answerScore） | 9.22 / 10 |
| 忠实度均分（faithfulnessScore） | 10.00 / 10 |
| 引用有效率（micro） | 100.0%（8 条有引用，1 条未引用） |
| 结论 | **通过** |

- **检索指标是确定性计算**：hit@k = 检索到的片段里是否至少有一个 gold；recall@k = 命中的 gold 数 / 标了 gold 的总数；没标 gold 的用例记为 `null`，不拉低命中率
- **引用有效率也是确定性计算**：只认回答中 `[n]` 这种格式、且 `n` 在 1..topK 范围内的编号；`[01]`、`【1】`、`[1,2]` 不算引用
- **两个分由 LLM judge 给出**：answerScore 对照参考答案判断事实正确性与完整性；faithfulnessScore 判断回答是否只被检索到的资料支持（资料不足时如实拒答给满分）
- **null ≠ 0**：某条用例模型失败或 judge 解析不出分数时，该字段是 `null`，不按 0 分参与平均；只要有一条未测出，整个 run 的结论就是**未完成**
- 这只是单次运行的结果，不是稳定基准：judge 与作答模型同属智谱，仍可能有自偏好；`temperature=0` 只能减少波动、不能消除；样本量小时不要把均值差当成结论

## 架构

```
浏览器
 ├─ /        问答页：SSE 流式回答 + 右侧出处栏
 └─ /docs    文档库：粘贴 / 上传 .md .txt，查看切块
        │
        ▼
Next.js 16 Route Handlers
 ├─ POST /api/documents              切块 → embedding → 单事务写库
 ├─ GET/DELETE /api/documents(/[id])
 ├─ GET /api/documents/[id]/chunks
 └─ POST /api/chat                   pgvector 检索 → SSE 流式作答
        │
        ├─ 智谱 BigModel：embedding-3（1024 维）/ glm-4-flash-250414（作答）/ glm-5.3-flash（judge）
        └─ Neon Postgres + pgvector（vector(1024) 列）

评测 CLI：scripts/eval.ts（npm run eval）
 └─ 逐条复用 prepareAnswer / generateAnswer → 规则指标 + judge → Markdown 报告

导出 CLI：scripts/export-agent-eval.ts（npm run export:agent-eval）
 └─ 同一条 prepareAnswer / generateAnswer → 问题/参考答案/回答/上下文 JSON → agent-eval 外部输出评测
```

技术栈：Next.js 16（App Router、Cache Components）、React 19、TypeScript、Prisma 6、Neon Postgres + pgvector、Vercel AI SDK 7（`@ai-sdk/openai-compatible`）、Tailwind CSS v4、zod 4、Node 24、tsx + node:test。

## 关键设计取舍

- **单平台智谱**：embedding、作答、judge 三件事由同一把 `ZHIPU_API_KEY` 完成，只维护一个平台账户。作答用免费的 `glm-4-flash-250414`，judge 用便宜且不同的 `glm-5.3-flash`（代码里强制两者不能相同，降低同模型自评倾向）；但同厂商仍不等于无偏，报告和 README 都写明了这一点。
- **pgvector + Prisma `Unsupported` 列**：Prisma 6 不原生支持 `vector`，schema 里用 `Unsupported("vector(1024)")` 建列，Client 不读写它；所有向量 SQL 集中在 `src/lib/rag/vector-store.ts`，只用参数化原生 SQL（`Prisma.sql` / `Prisma.join`），不做字符串拼接、不用 `$queryRawUnsafe`。首版不建 HNSW 索引，几千个切块内顺序扫描足够快。
- **入库要么全成功要么不写**：先切块（默认每块 800 字、重叠 120 字，按 Markdown 标题记录 `headingPath`，代码块里的 `#` 不算标题），超过 120 块在调 embedding **之前**就拒绝；所有向量校验通过后，在一个事务里写 `Document` 和多行 `Chunk`，任何一块失败整篇都不入库。
- **SSE 错误边界清楚**：检索和向量化在开流前完成，失败时返回普通 JSON 4xx/5xx；开流后的错误只能通过 `error` 事件通知。客户端断开时传 `AbortSignal` 停止上游生成；空知识库不调模型；流式事件固定为 `retrieval` → `delta`… → `done` / `error`。
- **能算的指标不交给模型**：引用编号是否合法、检索命中与召回、引用有效率都用纯函数计算；judge 只负责两个需要语义判断的分数。引用有效率用 micro-average（总有效引用 / 总引用），避免只引 1 条和引 10 条的用例权重相同。
- **评测是轻量 CLI，不进库、不做页面**：固定用例 + Markdown 报告即可回答「改了 prompt 或换了模型有没有变差」，避免和已有的评测平台项目重复造表和后端；核心逻辑（解析 judge、指标、汇总、报告渲染）都是可单测的纯函数。
- **Next 16 Cache Components**：读库的服务端组件放在 `<Suspense>` 中并用 `await connection()`；不写 `export const dynamic = 'force-dynamic'`；涉及模型调用的路由都设 `maxDuration = 60`。
- **共享口令门禁，而不是账号体系**：Next 16 的 `src/proxy.ts` 统一拦请求（页面 302 到 `/login`，API 返回 401），同时敏感路由里再用 `denyUnauthorized` 兜一层，不假设 Proxy 一定跑过。登录 Cookie 是用 `APP_PASSWORD` 做 HMAC 签名的令牌（不含口令本身，HttpOnly + SameSite=Lax，30 天），不需要 session 表；改口令即可让所有旧登录失效。生产环境没设 `APP_PASSWORD` 时直接 503（fail closed），开发环境留空则不启用登录。

## 目录结构

```
rag-qa/
├─ demo/                    示例语料（两篇 Markdown）
├─ eval/
│  ├─ cases.json            固定评测用例（含 goldChunkIds）
│  └─ reports/              sample-report.md 是示例报告，其余带时间戳的报告被 gitignore
├─ scripts/
│  ├─ eval.ts               评测 CLI
│  ├─ export-agent-eval.ts  导出候选回答给 agent-eval 判分（npm run export:agent-eval）
│  ├─ seed-demo.ts          灌入示例文档（固定文档/切块 id，可重复执行）
│  ├─ probe-embed.ts        智谱 embedding 探针
│  └─ probe-chat.ts         智谱 chat 流式探针
├─ src/
│  ├─ proxy.ts              Next 16 Proxy：访问口令门禁（未登录跳 /login，API 返回 401）
│  ├─ app/                  页面与 API 路由（/、/docs、/login、/api/*）
│  ├─ components/           ChatPanel / AnswerBody / SourceList / DocsClient / LoginForm / SiteHeader
│  ├─ hooks/use-rag-chat.ts SSE 解析与问答状态
│  └─ lib/
│     ├─ auth.ts / auth-guard.ts  口令校验、HMAC 令牌、Cookie 解析、路由兜底
│     ├─ config.ts          模型、维度、上限、阈值、prompt 版本号集中处
│     ├─ rag/               切块、embedding、向量存储、检索、prompt、引用、入库
│     ├─ stream/            SSE 编码/解码与事件类型
│     └─ eval/              judge、解析器、指标、汇总、报告、用例解析、agent-eval 导出格式
└─ prisma/                  schema 与迁移（含 vector 扩展）
```

## 开发与测试

```bash
npx tsc --noEmit   # 类型检查
npm run lint       # ESLint
npm test           # 纯函数单测（不连库、不调模型）
npm run build      # 生产构建
```

CI（`.github/workflows/ci.yml`）在 push / PR 时自动执行类型检查、Lint 和单元测试，不需要任何 secret。需要真实模型和数据库的验证（入库、流式问答、评测）按下面的命令手动跑：

```bash
npm run probe:embed   # 打印向量长度和批量结果
npm run probe:chat    # 流式打印作答模型的输出
npm run eval          # 真实评测一轮
```

## 费用

按实测 token 用量：一次 9 条用例的评测，judge 大约消耗 1.3 万输入 tokens + 3 千输出 tokens，按 `glm-5.3-flash` 单价（¥0.8 / ¥2.8 每百万 tokens）不到 ¥0.02；作答模型 `glm-4-flash-250414` 目前免费；embedding 只在入库和提问检索时调用，费用很低。换用 `glm-4.7-flashx` 作答（约几分钱一次回答）可避开免费模型的限流。

## 部署与访问保护

- 生产环境变量与本地相同：`POSTGRES_PRISMA_URL`（连接池）、`POSTGRES_URL_NON_POOLING`（直连，迁移用）、`ZHIPU_API_KEY`（Secret 类型）、`APP_PASSWORD`（Secret 类型，访问口令）；任何密钥都不进仓库
- 首次部署前对目标库执行 `npm run db:deploy`；本地与生产共用同一个 Neon 数据库时**绝不要**执行 `prisma migrate reset`
- **访问口令已内置**：
  - 生产环境**必须**设置 `APP_PASSWORD`（Vercel 里选 Secret 类型，建议 16 位以上随机字符）；没设置时所有页面和 API 返回 503，不会裸奔
  - 未登录访问页面会跳转 `/login`，`/api/*` 返回 401；登录成功后写入 HttpOnly + SameSite + `Secure`（HTTPS 下）的签名 Cookie，有效期 30 天；页头右侧有「退出」
  - 修改 `APP_PASSWORD` 后所有已登录设备需要重新输入；本地 `.env` 留空则不启用登录
  - 这是单一口令门禁，不是账号体系（没有角色/权限区分）；防止链接被随手转发后白花模型额度，公开分享时仍建议使用强口令，必要时叠加 Vercel Deployment Protection

## 已知限制

- 不支持 PDF / DOCX 解析（只收 `.md` / `.txt` 文本）；文件由浏览器 `file.text()` 读成 UTF-8 后提交
- 不保存对话历史、没有多轮追问改写；只有共享口令门禁，没有多用户账号和权限区分
- 首版没有 HNSW 索引、混合检索（BM25）和 rerank
- 免费作答模型可能限流；judge 与作答模型同厂商，存在自偏好
- `goldChunkIds` 依赖入库时生成的切块 id，重灌文档后需要更新用例（CLI 会警告）
- 评测结论只针对当前固定用例与当前文档库，不等同于通用能力评测

## 后续可以做的

- 已接入 agent-eval 的外部输出评测：`npm run export:agent-eval` → 在 agent-eval `/evals` 导入判分
- PDF 解析、混合检索 + rerank、HNSW 索引、多轮对话、评测 run 之间的对比
