# 全历史 Dream 整理与删除不可回流规约

可核对来源：`docs/swarm/02-技术.md`（全历史 Dream 设计）、`docs/swarm/05-验证.md`、`docs/swarm/cases.jsonl`（`M26`、`M27`）、`packages/qoder/memory.mjs`、Qoder 官方文档 `docs.qoder.cn/en/cloud-agents/create-a-dream` 与 `docs.qoder.cn/cloud-agents/dreams`（核对日期：2026-12-15）。

## 1. 为什么不能简单扩大 `LIMIT 100`

Qoder Create a Dream API 单次调用硬限制最多 **100 个 Session ID**，且活跃 Dream 并发限额为**工作区级别**（需持有 `muse-dream-workspace` 锁串行执行）。因此全历史“重新认识我”不能把 `LIMIT 100` 改为更大数字，必须采用可恢复分批审核（Review）机制。

## 2. 全历史 Review 与 100-Session 分批规则（`M26` / `S09`）

### 整理前透明前置
启动前向用户展示可选择时段、预计覆盖范围与云端处理边界，由应用受控端点（`POST /api/v1/memory-reviews`）经用户确认后执行。客户端和模型均不能直接指定底层 `store_id` 或 `session_id`。

### 冻结与稳定枚举
1. 以 `owner` 和 `cutoff_at` 创建 Review，冻结三项水印：`profile_rev`、`feedback_watermark`（`max(seq)`）和 `deletion_epoch`。
2. 按 `(created_at ASC, id ASC)` 稳定游标翻页枚举该 `owner` 全部已知会话，严禁混入任何其他用户（如 U2）记录。
3. 显式分桶统计，只对可核实范围汇报覆盖率：
   - `eligible`：同 owner、已完成（`succeeded`）、已获记忆授权且未被删除的会话
   - `skipped_running`：运行中或未完成会话
   - `skipped_deleted`：已撤回/删除会话
   - `skipped_unauthorized`：无记忆授权或临时无记忆会话
   - `skipped_historical_store`：历史代 Store 会话（需验证跨代兼容性后单独分组处理）
   - `unindexed` / `failed`：缺服务端索引或失败会话（无服务端记录的本地历史需用户单独授权导入）

### 确定性 100 条分批与断点恢复
- 将 `eligible` 会话 ID 去重后按每批最多 **100 条**切片（如 205 条同代已授权完成会话 -> 切为 `100 + 100 + 5` 三批）。
- 每批落库持久化：`review_id`、`batch_index`、`session_ids`（去重）、`input_digest`、`input_store_id`、`store_generation`、`provider_dream_id`、`checkpoint_state`。
- 使用 `owner` 锁与工作区队列串行提交；轮询远端状态时不长持数据库锁。
- **中断恢复**：若创建调用超时导致状态 `unconfirmed`，或第 2 批中断，恢复时必须先向远端对账已提交批次的 `provider_dream_id` / 输出状态，从检查点续跑未完成批次，**禁止重复提交已完成批次，禁止丢批**。

### 跨代 Store 与双口径覆盖声明
- 跨代 Session 能否直接汇入候选 Store 需经隔离测试账号实测确认：
  - 若原生支持，上一批已验证候选输出作为下一批候选输入。
  - 若不支持，按原 Store 分组整理，再由已授权可追溯的自有事实事件做本地独立汇总。
- 必须**分开报告** `native_dream_coverage`（原生 Dream 覆盖）与 `local_fact_summary_coverage`（本地授权事实汇总覆盖），不虚报合并覆盖率。全量重算从干净的已确认事实起步，禁止把历次摘要反复叠加放大偏差。

## 3. 隔离验证与代际 CAS 提升

- 任何中间输出 Store **不得**挂载给真实用户会话。
- 提升前必须产生真实隔离校验记录（严禁仅传布尔开关 `verifyIsolation = true` 跳过检测）：
  1. 远端输出恰好包含 1 个新 `memory_store`，且 `output_store_id !== input_store_id`。
  2. 批次内全部 `session_ids` 均属于当前 `owner`（`matched_count === batch_session_ids.length`），跨户检测泄漏数必须为 0。
  3. 重放 Review 冻结后新产生的显式偏好修改与删除记录。
  4. 核对 `memory_bindings.generation === review.input_generation` 且 `deletion_epoch` 未递增，通过数据库 CAS 原子切换活跃指针。
- 任一校验失败则保留原合规活跃指针，绝不提升异常 Store。

## 4. 删除与撤回不可回流规约（`M27`）

当用户执行“删掉这次穿着反馈”或撤销某条偏好证据时，遵循五步阻断链：
1. **即时读屏蔽**：事务内写 `deleted_at` / `revoked_at` 并递增 `deletion_epoch` 与 `generation`，所有读取路径即刻不可见。
2. **阻断在途 Dream 提升（`delete_during_dream`）**：若当前存在进行中或待核对的 Dream，因 `generation` / `deletion_epoch` 已变更，旧代 Dream 输出在 CAS 阶段**强制拒绝提升**，彻底杜绝已删证据借 Dream 输出 Store “复活”。
3. **作废衍生与回滚资格**：作废依赖该证据的风格摘要、季报缓存、在途任务以及包含该证据的历史代回滚资格；系统回滚只切代码/Skill 指针，**绝不恢复已撤回数据**。
4. **全路径与历史版本清理**：待在途任务冻结清理后，对当前 Store、全部历史/克隆 Store 删除对应路径（如 `wear-feedback/{id}.md`）并对历史版本执行 redact。
5. **诚实状态回执**：若远端版本作用域无法验证或网络异常导致清理未确认，状态必须标记为 `cleanup_pending_verification`（`waiting_dream` / 待核验），绝不谎称已彻底清除。

## 5. 关键输入字段

- `reviewPlan`: `{ ownerVerified, cutoffAt, frozenProfileRev, feedbackWatermark, deletionEpoch, buckets: { eligible, skippedRunning, skippedDeleted, skippedUnauthorized, skippedHistoricalStore, crossOwnerExcluded } }`
- `batchState`: `{ batchIndex, totalBatches, batchSize, uniqueIdsHash, providerDreamId?, status }`
- `deletionGuard`: `{ deletedEvidenceId, deletedAt, deletionEpochBefore, deletionEpochAfter, activeDreamIds[], remoteCleanupStatus }`

## 6. 典型例题

### 例题 A：205 条同代完成会话全量整理与批二中断恢复（`M26`）
- **夹具**：U1 同代已授权完成会话 205 条，另有运行中 3 条、已删除 4 条、历史代 6 条、未授权 2 条及 U2 会话 5 条。
- **处理**：
  - 过滤后同代 `eligible = 205`，跨户 U2 排除数 = 5（0 进入批次）。
  - 切分为 Batch 1（100 条）、Batch 2（100 条）、Batch 3（5 条），共 3 批，去重总计 205 条。
  - 若 Batch 2 在远端状态未明时中断，恢复流程先查询 Batch 2 `provider_dream_id` 核对结果；已成功则续跑 Batch 3，未成功则仅重试 Batch 2，最终 205 条覆盖且无重复提交、无跨户泄漏。

### 例题 B：Dream 运行期间删除穿着反馈（`M27`）
- **夹具**：Dream Job 基于 `generation = 4, deletion_epoch = 1` 运行中；用户删除 `wf-108`。
- **处理**：
  - 数据库立即将 `wf-108` 标记删除，`generation -> 5, deletion_epoch -> 2`，读取端即刻过滤 `wf-108`。
  - 当旧 Dream 完成并返回新 Store 时，提升校验检测到 `input_generation (4) !== current_generation (5)` 且 `deletion_epoch` 变更 -> **拒绝提升**，记录阻断原因，触发干净重算。
  - 后续任何画像读取、报告生成与新会话中，`wf-108` 均不再出现。
