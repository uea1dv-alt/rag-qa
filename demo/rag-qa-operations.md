# rag-qa 部署与评测指南

本文说明 rag-qa 的环境变量、数据库迁移、评测 CLI 和已知限制。

## 环境变量

应用只依赖三个环境变量：`POSTGRES_PRISMA_URL` 是带 `-pooler` 的 Neon 连接池地址，供应用运行时使用；`POSTGRES_URL_NON_POOLING` 是不带 `-pooler` 的直连地址，供数据库迁移使用；`ZHIPU_API_KEY` 是智谱 BigModel 的 API Key，embedding、作答和 judge 共用这一把 key。密钥只放在本地 `.env` 和 Vercel 环境变量里，不提交到仓库；修改 `.env` 后必须重启开发服务器才能读到新值。

## 数据库迁移

本地开发使用 `npm run db:migrate`，生产环境使用 `npm run db:deploy`，后者只应用已有迁移文件、不会新建迁移。首次部署前需要先对 Neon 执行迁移，迁移里包含 `CREATE EXTENSION IF NOT EXISTS vector`。如果本地和生产共用同一个 Neon 数据库，绝对不要执行 `prisma migrate reset`，它会清空生产数据。

## 评测 CLI

运行 `npm run eval` 会读取 `eval/cases.json`，逐条执行检索、作答和 judge，最后把 Markdown 报告写到 `eval/reports/eval-<时间>.md`；也可以用 `--cases` 和 `--out` 指定输入输出路径。每条用例包含 question、必填的 referenceAnswer、可选的 goldChunkIds 和可选的 id；一次运行最多 30 条用例。

汇总指标包括检索命中率 hit@k、平均召回率 recall@k、回答正确性均分、忠实度均分和引用有效率。judge 使用 `glm-5.3-flash`，temperature 为 0，且必须与作答模型不同；但两者仍属于同一厂商，可能存在自偏好，样本量小时不要把均值差当成结论。没有测出的分数用 null 表示，不会按 0 参与平均。

结论按阈值判定：命中率不低于 0.7，回答均分不低于 7，忠实度均分不低于 8，引用有效率不低于 0.95。四条都满足且没有未测出用例时结论为通过，退出码为 0；低于阈值或存在未测出时退出码为 1。goldChunkIds 记录的是入库时生成的切块 id，删除或重新入库文档会产生新的 id，旧 id 失效时 CLI 会打印警告并在报告中列出。

## 已知限制与费用

第一版不支持 PDF、DOCX 解析，不做登录、多用户、对话历史持久化，也没有 HNSW 索引、混合检索和 rerank。作答模型目前免费但可能限流，遇到限流可以换用 glm-4.7-flashx（按量计费，约每次回答几分钱）。

费用方面：embedding-3 与 judge 按量计费，作答模型免费；按实测 token 用量，几十条用例的评测总花费通常不到一元钱。把应用部署到公网前应加访问保护，避免链接被公开后他人任意调用消耗额度。
