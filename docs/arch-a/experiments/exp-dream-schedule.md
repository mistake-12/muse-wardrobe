# WO-07 · 全历史整理与主动服务实验

## 复现

在 A 子工作树根目录使用 Node 24.11.1。以下第一行只为独立测试准备嵌入式 PostgreSQL，使用已有 npm 缓存时可加 `--offline`。不修改根包清单或锁文件。第二行全程离线，不读取开发库凭据。

```powershell
npm.cmd install --prefix packages/memory-a --no-save --no-package-lock --ignore-scripts --no-audit --no-fund @electric-sql/pglite@0.6.3
node --test packages/memory-a/*.test.mjs packages/reports/*.test.mjs packages/schedules/*.test.mjs
```

验收要看到 18 个测试通过，跳过 0 个。未安装 PGlite 时测试会明确跳过 SQL 组。每组创建空内存库，执行现有 schema 和 I0，然后执行两次新增迁移。两个 Scheduler 实例用 Promise.all 抢同一时刻。PGlite 只支持单连接，因此连接借用排队，内容生成、恢复与发送可交错。尚需独立 PostgreSQL 双连接压测、锁等待与进程崩溃演练。这里没有发起任何真实云端、付费搜索或外发调用。

## E-Dream

### 样本与指标

用 U1 的同一静止截面比较两条路径。205 条可整理会话中每条有独立会话 ID，另有已确认禁忌、1 条 U1 可用实穿、1 条 U1 已撤回反馈、1 条 U2 实穿。模拟第三批返回与禁忌冲突的无据推断。证据召回分母只含 1 条可用实穿，显式禁忌另验。会话提交数、反馈召回率不能相加。原生侧用合成 provider 返回故意构造的候选，用来验证防线，不能推断模型实际质量。

| 观察 | 同代原生分批候选夹具 | 本地授权事实 |
| --- | --- | --- |
| 处理范围 | 100 + 100 + 5 个不同 ID | 1 条实穿及当前显式偏好 |
| 此冲突样本实穿召回 | 候选未返回实穿，0/1 | 1/1 |
| 无据推断 | 注入 1 条，拒绝整次晋升，进入 active 0 条 | 0 条，保留显式禁忌 |
| 已撤回、跨户进入可读结果 | 0、0 | 0、0 |
| 调用成本 | 3 次模拟创建，另有轮询、双账号读写探针。真实计费未知 | 0 次云端调用 |

M26 另用 210 个索引行验证稳定游标和分类。运行中、已删除、旧代、未授权、归属不一致各 1 条。相同创建时间按 UUID 排序，每页 64 条。冻结后新增的会话不进批次。第二批远端已接收、本地丢失回执，两个恢复者都不能重提。按 reviewId、inputDigest 对账补回 provider_id，三批合计恰好 205 个唯一 ID。结束前修改偏好，重放新 revision 后才提升。不同账号的会话正常在 SQL 范围外，跨户桶只计属于本人的任务上错误关联的外户会话，不披露其他人的总量。

M27 在远端运行时撤回，立即阻止挂载，清空摘要、缓存、报告和站内派生结果。旧代输出登记后拒绝晋升。先返回 cleanup_pending_verification，核实专属 Store 的当前内容和历史版本已清除，再回放剩余事实。重新整理后已撤回文本出现 0 次。输出归属不明、多个输出、清理回执异常等情况保留屏障并人工对账。独立探针分别向 U1 和 U2 的专属测试 Store 写随机值，读回自身、检查列表，并直接读取另一账号的指定金丝雀，必须被 403 或 404 拒绝。模拟列表串户、越权读取、布尔跳过和未知候选内容均被拒绝。

**取舍**　默认使用本地事实。跨代链式输入未经云端证实，旧代会话单列，不挂载中间结果。当前实现各批使用冻结的同代 Store，仅最后候选可在所有批次通过后重放本地事实并以代际 CAS 切换。自由文本摘要或无法逐条核验的改写不会进入 active。原生覆盖表示处理过的会话，不能解读为最终 Store 已保留所有候选摘要。真实隔离账号、候选格式、跨代兼容性、版本清除及成本均待验证。

## E-Schedule

两套规则各自独占一个 driver。以 Asia/Shanghai 07:00 为目标，用假时钟给应用扫描注入 0 秒偏差，给已认证 Forward 回调注入 2 秒延迟。两边都使用相同的抢占、授权与 outbox 逻辑。第二天在 outbox 提交之后、实际发送之前中断，再由另一 Worker 恢复。第三天在生成时暂停。以下为离线确定性回放，偏差是测试输入，不能当作供应商延迟基准。

| 检查 | 应用扫描 | Forward 桥接契约 |
| --- | --- | --- |
| 记录的 started_at − due_at | 0 秒 | 2 秒 |
| 同一到期双触发 | 1 次送达 | 1 次送达 |
| 中断恢复 | 1 次送达 | 1 次送达 |
| 生成期间暂停 | 0 次送达 | 0 次送达 |

附加用例覆盖改时区、撤销、跨午夜免打扰、超时晨报、纽约春季 02:30 顺延到 03:00、秋季 01:30 取首次、推送超时保持 delivery_unconfirmed。已提交 pending 可恢复。生成逾 15 分钟进入 source_unconfirmed，外发未知禁止盲重试。到期错过多天不遍历补发。无候选、已归还、降价口径变化只记录检查结果。

**取舍**　默认应用扫描和站内收件箱。Forward 只实现回调交接契约，身份桥、模板、真实费用和延迟待验证。未完成认证前不能开放网络入口。

## K 集成与回滚

1. 加载 `packages/memory-a/integration-manifest.mjs`。迁移 URL 指向同目录 `schema.sql`。在 A 的 schema 和 I0 之后以事务执行，先确认所有绑定和历史 Store 为 A 专属、单用户独占。清理会擦除该用户专属 Store 的全部内容与版本再重建，禁止连接共享或混用 Store。未知归属先隔离。
2. 主会话必须用 `readContext(pool, owner, {text, ephemeralNoMemory})` 替换旧 runtime 直接读绑定。无记忆时不复用原云会话、不查画像或工具缓存、不拼历史提示，不传 Store。只在明确授权时记录 agent_sessions.review_allowed 和当次返回的 storeGeneration 到 store_generation。旧记录默认不授权。K 对已有转录、turn_replies、外部缓存和进行中任务也须按撤回代际过滤或失效，旧 runtime 未改，接线前保持开关关闭。
3. 注册入口接收 route、pool、idempotent、resolveConfirmation、ports、config、fail、options。沿用应用身份、CSRF 和写请求幂等。resolveConfirmation(db, owner, action, token, resourceId) 必须原子核销绑定用户、动作、资源及版本的确认，返回服务端草案。preview 只冻结清单，不创建远端任务。用户确认后由 Worker 用 review ID 调 reconcileDream，每次推进一步。无 provider_id 时注入受信 lookupDream，匹配不到则保持 unconfirmed。撤回后运行 cleanWithdrawn。CLI 使用 preview OWNER、dream OWNER REVIEW_ID、reconcile-dream REVIEW_ID、cleanup OWNER。探针配置为 MUSE_A_PROBE_U1 和 MUSE_A_PROBE_U2 两组各加 _OWNER、_STORE、_TOKEN 后缀，须用不同的隔离测试账号。
4. 调用 buildReport 时注入同事务、按 owner 过滤并应用撤回标记的业务事件及期内衣橱。事件用 id、owner、type、at、garmentIds，实穿另有 actually_worn 和可选 wornDate。统计窗含首尾本地日。高频为至少两次，新尝试为可核验历史首次记录，缺口按明确需求与下季可用类别的差集。成长计划采用 12 周单变量，反馈先按计划筛选，week 为 1 到 12。清单或找衣转换只生成草案。
5. 调度端注入 profile、wardrobe、weather、calendar、budget、searchProducts、match、price、lifecycle、push。profile 返回最新 excludes。searchProducts 只收公开 category 和 attributes，由 P 的统一 JustOneAPI 服务承接。options.vocabulary 为服务端公开词白名单。match 在本地返回绑定原始 snapshot、category、tags、matchIds 的候选。外发端接收幂等键并明确返回 delivered。A20 归还事务同步撤销关联提醒。K 周期调用 tick；Forward 经认证后仅调用 run(owner,id,dueAt,'forward')。卡片用 cardReply 组装 I0 Reply，由 K 统一校验和脱敏。
6. 回滚时停用新规则、Forward 与 Dream，停止抢占并核对在途回执。撤下路由和 Worker 调用，保留迁移、删除屏障、代际及去重记录。旧读取路径不能安全处理撤回时保持 MEMORY_ENABLED 关闭。只允许切到已核实且不含撤回数据的版本，不还原旧数据库或重发未知结果。
