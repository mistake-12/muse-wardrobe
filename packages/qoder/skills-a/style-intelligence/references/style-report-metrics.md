# 风格报告口径与覆盖指标

可核对来源：`docs/swarm/01-产品.md`、`docs/swarm/02-技术.md`、`docs/swarm/03-Skills.md`、`docs/swarm/cases.jsonl`（`M28`）、`docs/MUSE-A-开发与调试方案-V2.md`（`A12`、`S09`，核对日期：2026-12-15）。

## 1. 代码计算强制原则

所有穿着次数、覆盖率、采纳率、高频/闲置排行与价格区间汇总**必须由工具/服务端确定性代码计算**（`get_style_report`），模型只负责按口径准确解读、指出样本局限与提出可执行建议，**禁止模型推测或补全穿着次数**。

## 2. 核心指标定义与精确公式

### (1) 实际穿着次数（`verified_wear_count`）
- **公式**：`COUNT(DISTINCT wear_feedback.id WHERE owner_id = current_owner AND actually_worn = true AND deleted_at IS NULL AND worn_date IN period_local_dates)`
- **硬边界**：收藏（`saved`）、试穿（`tried_on`）、搭配采纳（`adopted`）、购买跳转（`clicked`）与确认拥有（`owned`）均**不计入** `verified_wear_count`。

### (2) 7 日实穿确认率（`confirmed_wear_rate_7d`，产品北极星）
- **分子**：推荐展示后 7 天内获得用户明确 `actually_worn = true` 确认的去重 `(owner_id, look_version_id)` 数。
- **分母**：时间窗内已展示且已满 7 天的**可穿（owned-complete）**方案去重数。
- **隔离规则**：包含未购买候选单品的待购方案不混入此分母，单独统计“确认拥有后的采纳率”。

### (3) 衣橱实穿覆盖率（`active_wardrobe_coverage`）
- **公式**：`distinct_verified_worn_garments / total_available_garments`
- **分母处理**：仅纳入统计期内属于该用户且状态为可穿（`available`）的真实衣物；已删除、已转卖（`resold`）不计入分母；处于洗护中（`in_laundry`）或借出（`lent`）的单品单列说明。

### (4) 严格区分“未记录”与“没穿过”（`M28` 核心规则）
对周期内每件可用已拥有衣物，按反馈证据划分三类互斥状态：
1. **已确认穿过（`verified_worn`）**：存在至少 1 条有效 `actually_worn = true` 反馈。
2. **明确确认未穿（`confirmed_unworn`）**：存在明确 `actually_worn = false` 反馈，或用户在季末核对清单中显式勾选“本季确实没穿”。
3. **未记录/缺失反馈（`unrecorded_feedback`）**：周期内既无 `actually_worn = true` 也无 `actually_worn = false` 记录（含已采纳或已购买入库但未反馈实穿的单品）。

**禁止错误归类**：报告文案绝不可将 `unrecorded_feedback` 合并称作“没穿过”或“闲置吃灰”，必须明确单列“已拥有/已购但未记录实穿（N 件）”并提示补充反馈可提升准确度。

### (5) 同比与环比门禁
- 仅当本期与上期（或去年同期）均存在相同统计口径、非空分母且经过时区对齐的数据时，才允许输出变化百分比。
- 缺对照期数据时，输出 `comparison_status: "insufficient_baseline"`，明确说明“缺少上一可比周期数据，暂不给出同比结论”。

## 3. ReportCard 必备披露项

每份月报/季报回复必须包含：
1. **时间窗与时区**：按用户 IANA 时区切分的精确起止日期。
2. **样本与覆盖披露**：真实衣物总数、有效实穿反馈条数、反馈覆盖率、未记录件数、仅收藏数（单独展示，不混入实穿）。
3. **事实结论与依据引用**：高频实穿单品、最稳妥搭配公式、明确闲置单品、下季可复用单品，每条均指向真实 `garmentId` / `lookVersionId` / 反馈汇总。
4. **审美建议与局限**：标注“以下为基于当前样本的搭配/补缺建议，待确认”；若报告中归纳出新的长期风格推断，必须说明需通过 `MemoryCard` 另行确认，不自动改写档案。
5. **下一步转化**：支持转为个人风格实验/挑战（`S09` / `S12`）、待补缺口清单（交 `shopping-advisor`）或可选定期提醒（交 `proactive-stylist`）。

## 4. 关键输入字段

- `reportQuery`: `{ periodStart, periodEnd, timezone, reportType: "monthly" | "seasonal" | "annual" }`
- `reportData`: `{ availableGarmentCount, verifiedWornGarmentCount, verifiedWearEventCount, confirmedUnwornGarmentCount, unrecordedGarmentCount, savedOnlyCount, adoptedWithoutWearFeedbackCount, feedbackCoverageRatio, previousPeriodComparable, evidenceRefs[] }`

## 5. 典型例题（`M28` 秋季报告：实穿 vs 收藏）

- **输入**：用户问“看我的秋季报告”。
- **工具返回夹具（`wear_vs_save`）**：
  - 时间窗：`2026-09-01` 至 `2026-11-30`（`Asia/Shanghai`）
  - 可用衣物：12 件
  - `verifiedWornGarmentCount`: 5 件（共 14 次有效实穿，含黑宽腿西裤 `g-black` 6 次、灰外套 `g-gray-coat` 4 次）
  - `confirmedUnwornGarmentCount`: 2 件（用户季末确认未穿）
  - `unrecordedGarmentCount`: 5 件（其中 3 件有采纳或购入记录但未填实穿反馈）
  - `savedOnlyCount`: 9 条收藏笔记/商品（未入库也未穿）
  - `previousPeriodComparable`: `false`（无去年秋季数据）
- **合格输出要点**：
  - 明确报告“本季已记录实穿 5 件共 14 次（实穿覆盖率 5/12 = 41.7%），明确未穿 2 件；另有 5 件未记录实穿反馈，暂不能判定为没穿过”。
  - 明确隔离“你收藏的 9 条单品/灵感只代表关注兴趣，未计入穿着次数”。
  - 明确说明“缺少上一秋季可比数据，暂不给出同比增减”。
  - 下一步提供：补录 3 件已采纳单品的实穿反馈、或围绕高频黑宽裤开启冬季单变量实验。
