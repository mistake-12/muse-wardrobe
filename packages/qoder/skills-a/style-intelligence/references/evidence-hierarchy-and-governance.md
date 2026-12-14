# 证据分级与偏好治理

可核对来源：`docs/swarm/01-产品.md`、`docs/swarm/02-技术.md`、`docs/swarm/03-Skills.md`、`docs/swarm/cases.jsonl`（核对日期：2026-12-15）。

## 1. 证据分级体系（严格优先级）

所有进入风格画像和推荐上下文的信号按可信度分为五级，低级别信号永远不得静默覆盖高级别事实：

| 层级 | 类型标识 | 典型来源 | 是否可覆盖下级 | 是否允许自动写入长期档案 |
|---|---|---|---|---|
| L1 | `explicit_user_confirmed` | 用户通过 `MemoryCard` 明确确认的偏好、禁忌、通勤条件 | 是（最高有效偏好） | 仅经应用端显式确认后写入 |
| L2 | `verified_wear_feedback` | `wear_feedback` 中 `actually_worn = true` 且 `deleted_at IS NULL` 的实穿记录 | 可覆盖 L3–L5，不可覆盖 L1 禁忌 | 需经授权同步（`consent_to_memory = true`） |
| L3 | `adopted_owned_look` | 用户显式确认采纳的完整可穿搭配版本与已拥有状态变更 | 可覆盖 L4–L5 | 不直接等同偏好，仅作事实事件 |
| L4 | `interest_signal_explicit` | 冷启动或反馈流中的五态显式标记（喜欢/不喜欢/好看但不适合/想尝试/已有类似款） | 可覆盖 L5 | 仅记录为带分类信号，须确认才升为 L1 |
| L5 | `inferred_behavior` | 浏览、搜索、收藏、试穿预览、商品点击、Dream 归纳线索 | 否 | **禁止自动写入**；只能作为候选解释或待确认提案 |

## 2. 六类独立事件边界

以下六个事件在数据与口径上严格分离，任何规则或文案不得混同：
1. `saved`（收藏灵感或商品）
2. `generated`（发起静态或实时虚拟试穿）
3. `adopted`（采纳一套可穿方案到今日或周历）
4. `purchased` / `clicked`（商品外链跳转或用户自报成交）
5. `owned`（用户明确确认入库真实衣橱）
6. `worn`（用户提交 `actually_worn = true` 的实穿确认）

## 3. 时间范围（Scope）与冲突裁决规则

### 四级作用域
- `once`：仅限本次请求/单次场合（如“这次出席婚礼穿正式点” `M23`）。**禁止生成长期偏好草案**。
- `session`：当前业务会话内生效，不跨会话持久化。
- `seasonal`：限定当季（例如“今年冬天不穿露脚踝”），换季后自动进入复核态。
- `long_term`：跨会话持续生效，必须用户经 `MemoryCard` 确认后递增 `profile_rev` 方可在新会话与已订阅主动服务中生效（`M24`）。

### 冲突优先级（从高到低）
1. **撤回与删除（`revokedAt != null`）**：最高优先级，立即在读取层屏蔽，并触发衍生报告与候选摘要失效。
2. **临时无记忆模式（`ephemeral_no_memory = true`）**：阻断本轮全部历史读取与挂载（`M25`），本轮仅依据当前对话事实响应。
3. **本轮显式临时覆盖**：若用户长期偏好“通勤偏宽松”，但本轮说“这次婚礼要合身正式”，本轮服从临时要求，同时保持底层长期偏好不动。
4. **较新 L1 显式确认 > 较旧 L1 显式确认 > L2 实穿 > L5 推断**：显式纠正立即覆盖旧推断；审美多数票或 Dream 摘要绝不可推翻用户已确认的禁忌。

### 例外情况
- 歧义语句（例如“我不喜欢紧身裤”）未明示仅本次还是长期：可发起一次 `propose_preference` 草案并默认标明“确认后才长期生效”，或在上下文明显针对单件商品时先发一条 `needs_input` 确认作用范围。
- 合身/尺码类负面反馈（如“这件 M 码肩太窄”）默认只绑定对应 `itemId`/`skuId` 与测量条件，不能直接抽象为所有品牌的“窄肩禁忌”，除非用户显式提出跨品类规则（如 `M24`“以后通勤别推窄肩”）。

## 4. 关键输入字段

- `context.ownerVerified` (boolean)
- `context.memoryAvailable` (boolean)
- `context.ephemeralNoMemory` (boolean)
- `context.profileRev` (integer)
- `preferenceDraft`: `{ statement, category, polarity, scope, expiresAt?, evidenceRefs[], sourceType }`

## 5. 典型例题

### 例题 A：单次场合约束不写入长期档案（`M23`）
- **输入**：用户说“这次出席婚礼穿正式点”。
- **判定**：含明确一次性时间标志词“这次”及特定事件“婚礼” -> `scope = "once"`。
- **执行**：0 次 `propose_preference` 调用，0 次持久写入；确认本轮临时正式度要求，并交接 `personal-stylist` 生成婚礼方案。
- **结论标注**：事实依据 = 用户本轮明确要求“正式”；审美建议 = 优先挺括面料与低饱和深色/中性色。

### 例题 B：跨会话长期禁忌先草案后生效（`M24`）
- **输入**：用户说“以后通勤别推窄肩”。
- **判定**：含跨会话时间标志词“以后”与场景约束“通勤” -> `scope = "long_term"`，类别 `silhouette_exclusion`。
- **执行**：调用 `propose_preference`，生成 `MemoryCard` 预览（标明“确认后将在新会话与已订阅晨间方案中生效，当前尚未写入”）。确认前数据库与活跃记忆 Store 保持原 `profile_rev`。

### 例题 C：临时无记忆模式零挂载（`M25`）
- **输入**：用户说“本次不要参考历史，按普通通勤给我搭一套”。
- **判定**：触发 `ephemeral_no_memory = true`。
- **执行**：禁止调用 `get_style_profile`、`get_style_report`，禁止挂载/读取 `/data/.qoder/awareness/preferences/profile.md`，回复中不输出任何“根据你之前喜欢宽松…”之类历史摘要。
