# 晨间穿搭、周衣历与独立周买手规约

可核对来源：`docs/swarm/01-产品.md`（E2 主动服务）、`docs/swarm/02-技术.md`、`docs/swarm/03-Skills.md`、`docs/swarm/cases.jsonl`（`M29`、`M30`、`M31`、`M32`）、`docs/MUSE-A-开发与调试方案-V2.md`（`A13`、`A14`、`S04`、`S10`，核对日期：2026-12-15）。

## 1. 单次明日穿搭（`M29`）与每日晨报（`M31`）的严格分离

| 维度 | 单次明日/天气穿搭（`M29`） | 每日晨间定时推送（`M31` / `S10`） |
|---|---|---|
| 典型话术 | “明天穿什么”“周末降温怎么搭” | “每天早上七点推荐一套”“开启每日晨报” |
| 工具允许 | `get_weather` + 已有衣橱组合 | `propose_schedule`（草案阶段）；运行期 `get_weather` + 已有衣橱 |
| 禁止操作 | **禁止 `propose_schedule` / `manage_schedule` / `search_products`** | **运行期禁止 `search_products`（0 付费商品搜索）** |
| 对今日的影响 | 仅排明日参考，绝不修改今日已采纳方案与实穿记录（`S04`） | 生成当日晨报待选，用户采纳前不自动覆盖实穿记录 |
| 生效门槛 | 当轮即时响应 | 必须先返回 `TaskCard` 预览，用户显式确认后生效 |

### 晨间可用衣物过滤规则
- 仅纳入 `availability === "available"` 且 `deleted_at === null` 的用户自有真实衣物。
- 自动排除 `in_laundry`（洗护中）、`lent`（已借出）、`resold`（已转卖）的单品。
- 每次晨报给出 **1 套主方案 + 1 套备选方案**，说明温度变化、降雨防风与通勤步行适配依据，并尊重已确认的长期禁忌（例如 `M24`“通勤不推窄肩”）。

## 2. 周度衣历与单日局部版本化（`M30`）

- **日历最小授权原则**：调用 `get_calendar` 前核对日历授权；未授权时绝不谎称已读取个人日程，改由用户口述关键场合。读取到的日程仅在受控后端提炼为抽象场合标签（如 `client_meeting`、`office_commute`、`outdoor_walk`），**日程标题、正文、与会人绝不外传给外部来源或模型公域查询**。
- **逐日独立版本隔离**：周历周一至周日分别绑定独立的 `dayLookVersion`（`mon`..`sun`）。当用户说“安排一周，周三换一套”时：
  - 仅对 `wed` 创建新子版本（保留父版本便于回退），`mon`/`tue`/`thu`/`fri`/`sat`/`sun` 的版本 ID、锁定单品与确认状态**保持零变化**。
  - 若某件衣物在周二标记为次日送洗（`in_laundry`），自动在周三冲突提示中标出并避开该件。
- **采纳前置确认**：整周方案需经用户确认后才写入周历采纳态，单日预览不静默修改今日方案。

## 3. 独立订阅周度买手规约（`M32` / `S10`）

周度买手与每日晨报完全独立，绝不打包默认开启，必须遵守五条硬门禁：
1. **显式独立 Opt-in**：用户必须单独确认订阅目标（如“配我的黑裤 g-black 找外套”）、预算上限（整数最小币种单位与币种）、频率（如每周五 18:00 本地时间示例）、推送渠道与停止条件。
2. **运行时全量复查（不信创建时旧快照）**：每次周期触发时，必须重新拉取：
   - 用户最新预算上限与币种；
   - 最新真实衣橱（检查锚点单品 `g-black` 是否仍可用，以及用户本周是否已新购入同类外套避免重复推荐）；
   - 最新 L1 显式禁忌（如新确认的“不推窄肩”）。
3. **最多 3 件上限**：单次推送严禁超过 **3 件**候选商品（`items.length <= 3`），宁缺毋滥。
4. **逐件必配已有衣物组合证据**：每件入选商品必须附至少 **1 套真实已有衣物组合证据**（包含真实 `garmentId` 与最新 `revision`，例如 `g-black (rev 3) + g-white-tee + g-loafers`），说明新增花费、预算余量、是否与已有外套重叠及一个可能不适合的点。
5. **无新增合适项静默不发（`silent_when_no_match`）**：若所有候选均超预算、价格未知、违背禁忌、与已有衣物高度重复，或无相对上次推送的新增合适商品 -> **发送 0 次通知**，仅在站内收件箱记录 `status: "silent_no_match"` 及原因，严禁凑数推送。

## 4. 关键输入字段

- `morningRunInput`: `{ ownerId, localDate, timezone, weatherSnapshot?, availableGarments[], explicitExclusions[] }`
- `weeklyCalendarPatch`: `{ weekStart, targetDay: "wed", baseDayVersionId, preservedDays: ["mon","tue","thu","fri","sat","sun"] }`
- `weeklyBuyerRunInput`: `{ scheduleId, optInConfirmed, budgetCapMinor, currency, anchorGarmentIds[], latestWardrobe[], latestExclusions[], previouslySentItemIds[], candidates[] }`

## 5. 典型例题

### 例题 A：用户问“明天穿什么”（`M29`）
- **输入**：`forecast` 夹具（明天上海 8–14°C、小雨，用户有黑宽腿西裤、白 T、灰外套、皮鞋）。
- **处理**：仅调用 `get_weather` + 核对自有衣橱；输出 `WeatherCard`（标明温度与降雨提示）+ `OutfitCard`（灰外套+白 T+黑宽腿西裤+皮鞋，预算新增 0 元，提示加防泼水处理或带伞）。`propose_schedule` 调用 = `0`，今日已采纳搭配零改动。

### 例题 B：周历仅修改周三（`M30`）
- **输入**：`calendar_granted` 夹具，已排周一至周五；周三原为 `lv-wed-1`（偏休闲），用户说“周三见客户，周三换一套”。
- **处理**：读取抽象日程标签 `client_meeting`，仅将周三更新为 `lv-wed-2`（父版 `lv-wed-1`），周一、周二、周四、周五版本哈希与内容完全不变。

### 例题 C：周买手运行时复查与无合适静默（`M32`）
- **场景 1（有合适项）**：预算 `30000 分 (CNY)`，锚点黑裤 `g-black`，筛出 5 件候选 -> 剔除超预算 35900 分 1 件、违背窄肩禁忌 1 件，按上限保留 2 件（<= 3），每件附 `g-black + g-white-tee + g-loafers` 实证组合 -> 合法发送 1 次。
- **场景 2（无合适项）**：用户上周刚买并入库同款藏蓝短外套，且本次剩余候选均超预算 -> 合法候选为 0 -> **静默 0 推送**，站内记录“本周无新增符合预算且不与已有外套重叠的候选，已跳过打扰”。
