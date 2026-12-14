# 同款同口径降价监测与长期找衣规约

可核对来源：`docs/swarm/02-技术.md`（ProductSnapshot 约束、主动服务）、`docs/swarm/03-Skills.md`、`docs/MUSE-A-开发与调试方案-V2.md`（`A14`、`A20`、`S10`、`S19`，核对日期：2026-12-15）。

## 1. 同款同规格同价格口径降价判定（`S10`）

降价提醒只能比较同一商品的不可变 `ProductSnapshot` 历史，**必须同时满足以下全部四项条件（四同硬门禁）**，缺任何一项都必须拒绝播报降价：

1. **同平台同商品**：`prev.platform === curr.platform && prev.itemId === curr.itemId`。
2. **同 SKU / 同规格**：`prev.skuId !== null && curr.skuId !== null && prev.skuId === curr.skuId`（禁止把均码/不同尺码/不同颜色或配件 SKU 的低价当成目标规格降价；若商品存在多规格价差而快照缺失 `skuId`，禁止触发降价提醒）。
3. **同币种与有效整数金额**：`prev.currency === curr.currency`，且 `Number.isInteger(prev.priceMinor)` 与 `Number.isInteger(curr.priceMinor)` 均大于 0。**未知价（`null` / `undefined`）永不视作 `0`，也不得触发降价**。
4. **同价格口径（`priceBasis` 严格一致）**：`prev.priceBasis === curr.priceBasis`（例如 `page` 只能比 `page`，`list` 只能比 `list`，`promotion` 只能比 `promotion`）。
   - **禁止跨口径误报**：严禁将历史 `list`（划线价 35900 分）或 `page`（页面参考价 28900 分）与当前 `promotion`（推广券后参考价 24900 分）直接相减宣称“降价 40/110 元”！

### 阈值、冷却与透明披露
- 满足四同且 `curr.priceMinor < prev.priceMinor`，并达到用户设定目标价或最小跌幅阈值（如 `>= 5%` 或 `>= 1000 分`），且未在同一价格档位冷却期内重复发送时，才允许触发提醒。
- 提醒文案必须附前后两次快照的 `fetchedAt` 时间戳与 `priceBasis` 口径说明（例如“页面参考价由 289 元降至 249 元，属页面参考价对比，实际到手价以原平台结算为准”）。

## 2. 长期找衣委托（Sourcing Delegation）规约

长期找衣委托用于替用户在限定时间窗内持续留意高匹配度缺口单品（如“30 天内帮我留意 300 元以内、羊毛混纺、可搭黑裤的燕麦色宽松短外套”）：
- **必需字段**：`category`、`budgetCapMinor`、`currency`、`hardAttributes`（材质/版型/禁忌）、`anchorGarmentIds`（需可搭的已有衣物）、`expiresAt`（明确截止日）、`maxSearchRunsPerWeek`（费用上限）。
- **无变化静默**：每次轮询若没有**新增且同时满足硬条件与预算**的商品，发送 0 次通知，仅更新站内任务检查时间。
- **到期自动停止**：超过 `expiresAt` 或用户主动入库同类单品并确认关闭后自动置为 `completed`/`stopped`，停止后续检索费用。
- **隐私脱敏**：向 `search_products` 构造关键词时仅允许公开品类、材质、颜色与版型词，严禁混入个人身材围度、私人衣橱原文、日程文本或用户姓名。

## 3. 洗护与借还归还提醒（`A20` / `S19`）

- 当衣物状态置为 `in_laundry`（送洗）或 `lent`（借出）且用户开启提醒时，可经 `propose_schedule` 创建一次性或到期提醒草案。
- **提醒去重**：按 `(lifecycleRecordId, dueDate)` 唯一键去重，同一归还/取衣日期只提醒一次。
- **确认后即时恢复与撤停**：用户确认已取回/归还后，应用端将衣物恢复为 `availability = "available"`（重新进入明日/晨间可用池），并立即终止该条提醒的后续触发。

## 4. 站内收件箱审计与外发降级

- 站内收件箱保留完整执行轨迹（`sent`、`silent_no_match`、`skipped_stale_window`、`skipped_cross_basis`、`aborted_revoked_or_paused`、`source_failed`），用户可随时回看为何未发通知。
- 外发渠道遵循：独立授权 -> 未暂停未撤销 -> 非免打扰 -> 有实质新变化 -> 幂等去重。

## 5. 典型例题

### 例题 A：合法的同 SKU 同口径降价
- **输入**：`prev = { platform: "taobao", itemId: "tb-901", skuId: "sku-oat-L", priceMinor: 28900, currency: "CNY", priceBasis: "page", fetchedAt: "2026-12-10T02:00:00Z" }`；`curr = { platform: "taobao", itemId: "tb-901", skuId: "sku-oat-L", priceMinor: 24900, currency: "CNY", priceBasis: "page", fetchedAt: "2026-12-15T02:00:00Z" }`。
- **结果**：四同全部通过，降幅 `4000 分 (13.8%)` 达标 -> 允许发送降价提醒，附两个时间点与“页面参考价对比”说明。

### 例题 B：跨价格口径禁止播报降价
- **输入**：`prev = { itemId: "tb-901", skuId: "sku-oat-L", priceMinor: 35900, currency: "CNY", priceBasis: "list" }`；`curr = { itemId: "tb-901", skuId: "sku-oat-L", priceMinor: 24900, currency: "CNY", priceBasis: "promotion" }`。
- **结果**：`priceBasis` 不一致（`list !== promotion`）-> **拒绝播报降价**，站内记录 `skipped_cross_basis`，通知数 = `0`。

### 例题 C：跨 SKU / 未知价禁止播报降价
- **输入**：`prev.skuId = "sku-oat-L" (28900)` vs `curr.skuId = "sku-belt-only" (9900)`，或 `curr.priceMinor = null`。
- **结果**：SKU 不一致或价格未知 -> **拒绝播报降价**，绝不将未知价视为 `0` 元。
