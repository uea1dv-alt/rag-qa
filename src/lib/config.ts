/**
 * 全项目常量集中处。
 *
 * 为什么单独一个文件：维度、模型名、限制这些数字散落在各处，
 * 改一处忘一处就会出现「入库按 1024 维存、查询按别的模型查」这种不报错的错。
 */

// ── Embedding（智谱 BigModel）─────────────────────────────────────
export const EMBEDDING_MODEL = 'embedding-3'
export const EMBEDDING_DIMENSIONS = 1024
export const EMBEDDING_ENDPOINT = 'https://open.bigmodel.cn/api/paas/v4/embeddings'
export const EMBEDDING_BATCH_SIZE = 8
export const EMBEDDING_MAX_ATTEMPTS = 3 // 含首次；429/5xx/网络错误才重试
export const EMBEDDING_TIMEOUT_MS = 30_000

// ── 作答 / judge（智谱 BigModel，与 embedding 同一个平台、同一把 key）──
// 为什么全用智谱：DeepSeek 没有 embedding 模型，原本要两个平台两份 key、两份余额。
// 智谱自家有 chat 模型，DeepSeek key 就从本项目去掉了。
// - 作答：glm-4-flash-250414 —— 目前免费，实测可流式调用，回答质量对 RAG 够用
// - judge：glm-5.3-flash —— 便宜（¥0.8 / ¥2.8 每百万 tokens），且必须 ≠ 作答模型，
//   避免「自己给自己打分」的同模型偏好
// 注：免费模型可能限流（glm-4.7-flash 实测会 1305 访问量过大）；被限流时可临时改
// ANSWER_MODEL 为 glm-4.7-flashx（约 ¥0.003/次回答）。
export const ZHIPU_API_BASE_URL = 'https://open.bigmodel.cn/api/paas/v4'
export const ANSWER_MODEL = 'glm-4-flash-250414'
export const JUDGE_MODEL = 'glm-5.3-flash' // 必须 ≠ ANSWER_MODEL
export const DEFAULT_TOP_K = 5
export const MAX_TOP_K = 8
export const ANSWER_TEMPERATURE = 0.2
export const ANSWER_MAX_OUTPUT_TOKENS = 1200
export const JUDGE_TEMPERATURE = 0
export const JUDGE_MAX_OUTPUT_TOKENS = 800

// ── 限制 ─────────────────────────────────────────────────────────
export const MAX_DOC_CHARS = 60_000
export const MAX_TITLE_CHARS = 120
export const MAX_CHUNKS = 120 // 超过就在调 embedding 之前拒绝
export const MAX_QUESTION_CHARS = 1_000
export const MAX_EVAL_CASES_PER_RUN = 30

// ── 切块 ─────────────────────────────────────────────────────────
export const CHUNK_CHARS = 800
export const OVERLAP_CHARS = 120

// ── 评测版本快照（改动提示词时必须递增，否则历史 run 不可比）────────
export const ANSWER_PROMPT_VERSION = 'answer-v1'
export const JUDGE_PROMPT_VERSION = 'judge-v1'

// ── 评测汇总阈值 ─────────────────────────────────────────────────
export const VERDICT_THRESHOLDS = {
  hitRate: 0.7,
  answerAvg: 7,
  faithfulnessAvg: 8,
  citationValidity: 0.95,
} as const
