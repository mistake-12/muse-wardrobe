# 时区、夏令时、免打扰与幂等调度规则

可核对来源：`docs/swarm/02-技术.md`（主动服务与迁移）、`docs/swarm/03-Skills.md`、`docs/swarm/05-验证.md`、`docs/swarm/cases.jsonl`（`M31`、`M33`）、`docs/MUSE-A-开发与调试方案-V2.md`（`S10`，核对日期：2026-12-15）。

## 1. 单调度方与并发抢占去重（`M31`）

- **唯一调度方**：每个定时委托只能由单一调度器驱动（例如后端数据库定时扫描创建普通任务，或经验证独立绑定的 Qoder Schedule Forward，严禁两套调度器同时触发同一委托）。
- **数据库抢占幂等**：持久化层对 `schedule_runs` 实施 `UNIQUE(schedule_id, due_at)` 唯一约束。当两个 Worker 在同一触发时刻（如 `07:00 Asia/Shanghai`）并发抢占到期任务时，只有一个 Worker 能成功创建 `Run` 记录并执行，另一个 Worker 静默退出 -> **同一触发保证最多 1 次送达**。
- **Outbox 渠道幂等与 `unknown` 不盲发**：外发通知按 `(run_id, channel)` 去重；若下游通道支持幂等键则必传同一 `idempotency_key`。若发送请求超时或连接中断导致结果 `unknown`，标记为 `delivery_unconfirmed` 转入对账，**禁止自动盲发重推**。

## 2. 发送前二次授权与状态复核（`M33`）

主动推送必须实行**两阶段检查**（触发时检查 + 实际外发前毫秒级原子复查）：
1. 触发抢占时检查：`paused === false`、`revoked_at === null`、`owner_deleted === false`、`channel_consent === true`。
2. 内容生成完毕准备推送前**再次读取最新 `Schedule` 记录**，核验：
   - `latest.revision === run.expected_revision`（若期间被修改或改期则中止旧内容外发）
   - `latest.paused === false`
   - `latest.revoked_at === null`
   - `latest.channel_consent === true`
3. 任一条件不成立（例如用户在生成期间点击暂停或取消），立即中止发送，外发计数为 **0**，并在站内执行历史记录 `status: "aborted_revoked_or_paused"`。

## 3. IANA 时区与夏令时（DST）边界规则（`S10`）

所有持久化时间戳采用 UTC，业务触发时刻严格按用户显式配置的 IANA 时区（如 `Asia/Shanghai`、`America/New_York`、`Europe/London`）解释。

### 春季跳时（Spring-Forward Non-Existent Local Time）
- 例：`America/New_York` 春季切换日 `02:00` 直接跳至 `03:00`，若某委托设定本地 `02:30` 触发：
  - **规则**：顺延至跳时后的首个有效本地时刻（`03:00 EDT`）执行一次，并在执行元数据标注 `dst_adjustment: "spring_forward_shifted"`；绝不漏跑，也不进入无限重算循环。

### 秋季重时（Fall-Back Ambiguous Local Time）
- 例：`America/New_York` 秋季切换日 `01:00–02:00` 出现两次（夏令时 EDT 与标准时 EST），若某委托设定本地 `01:30` 触发：
  - **规则**：默认选择**首次出现**（早偏移量，EDT）触发一次，并以 `UNIQUE(schedule_id, local_date, rule_slot)` 锁定该本地日期，第二次出现（EST）直接去重跳过，绝不重复推送两次。

### 时区变更
- 用户出行变更 IANA 时区后，更新 `schedule.timezone`、重算未来 `next_at` 并递增 `revision`，旧 `next_at` 对应的未执行任务全部作废。

## 4. 免打扰窗口（Quiet Hours）与过时晨报不补发

### 跨午夜免打扰窗口
- 用户可配置本地免打扰时段（如 `22:00` 至次日 `07:00`）。判断算法须支持 `start > end` 的跨午夜区间：`localMinute >= start || localMinute < end`。
- 落入免打扰窗的外部推送不得打扰用户：非晨间类通知顺延至免打扰结束时刻（`07:00`）或降级仅写入站内收件箱；静默执行日志仍可记录在站内。

### 过时晨报默认不补发（Stale Morning Digest Suppression）
- 每日晨间穿搭设有新鲜度有效窗口（默认触发后 `<= 180 分钟` 且不晚于本地 `10:30`）。
- 若因系统停机、断网或 Worker 积压导致实际可发送时刻已超过该有效窗口，**默认跳过不补发**（记录 `status: "skipped_stale_window"`），避免在下午或傍晚向用户补推“今早穿什么”。

## 5. 关键输入字段

- `schedule`: `{ id, ownerId, kind, timezone, localTime, daysOfWeek[], quietHours: { start, end }, staleWindowMinutes, channel, channelConsent, paused, revokedAt, revision, nextAt }`
- `runAttempt`: `{ scheduleId, dueAtUtc, localDate, ruleSlot, workerId, expectedRevision, actualTimeUtc }`

## 6. 典型例题

### 例题 A：双 Worker 同时抢占 07:00 晨报（`M31`）
- **输入**：Worker-A 与 Worker-B 同时在 `2026-12-16T23:00:00Z`（`2026-12-17 07:00 Asia/Shanghai`）抢占 `sched-morning-1`。
- **结果**：唯一键 `(sched-morning-1, 2026-12-16T23:00:00Z)` 仅放行 Worker-A；Worker-B 收到冲突返回退出；最终送达次数 = `1`。

### 例题 B：发送前用户撤销委托（`M33`）
- **输入**：`sched-buyer-1` 在 `rev 2` 触发生成候选商品；在发送前 3 秒用户点击取消，数据库变为 `rev 3, revoked_at = now`。
- **结果**：外发前复查发现 `rev 3 !== 2` 且 `revoked_at != null` -> 中止外发，最终通知数 = `0`。

### 例题 C：过时晨报不补发与免打扰阻断（`S10`）
- **输入**：晨报原定本地 `07:00`，因队列恢复延迟到本地 `13:15`（超出 `180 分钟` 有效窗口）。
- **结果**：判定 `stale_morning_window`，不补发外部推送，站内记录跳过原因；次日 `07:00` 正常恢复。
