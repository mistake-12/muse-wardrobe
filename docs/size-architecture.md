# MUSE 尺码功能结构图

```mermaid
flowchart TD
    Wardrobe["我的衣橱 / 我的"] --> Archive["尺码档案"]
    Archive --> Ref["最合身参考衣<br/>手填或从已购商品链接导入"]
    Archive --> Body["身体档案<br/>身体尺寸、脚长、常穿欧码、松紧偏好"]
    Ref --> Fit[("个人合身档案 FitProfile")]
    Body --> Fit

    Discover["发现 → 买它之后 → 查尺码"] --> Consultant["个人尺码顾问"]
    TryOn["试衣间 → 查尺码"] --> Consultant
    Lumi["Lumi 尺码入口 / 商品卡"] --> Consultant
    Consultant --> Chart["候选商品尺码表<br/>商家详情图识别或手填"]
    Chart --> Review["尺寸统一与推荐前核对"]
    Review --> WebFit["共用尺码计算"]
    Fit --> WebFit
    WebFit --> Result["推荐尺码、尺寸差值、可信度"]
    Result --> Feedback["购后实穿反馈（实际尺码与部位）"]
    Feedback --> Fit
    Feedback --> Learn["同品类加权校准"]
    Learn --> WebFit

    LumiTools["Lumi 对话里的尺码工具"] --> Worker["后端尺码工具<br/>读取商品尺码表与 FitProfile"]
    Fit --> Worker
    Worker --> Card["返回尺码结果或 SizeCard"]
```

## 从哪里进入

| 入口 | 用途 |
| --- | --- |
| 我的衣橱 / 我的 → 尺码档案 | 保存身体档案，新增或核对最合身参考衣。 |
| 发现 → 买它之后、试衣间、Lumi → 查尺码 | 针对候选商品查尺码。尺码顾问内也可补充档案后继续核对。 |
| Lumi 对话里的尺码工具 | 读取商品尺码表、对比参考衣或生成尺码建议。 |

## 尺寸怎样参与比对

- **下装**界面显示腰围、臀围和裤长。裤长沿裤子外侧从腰头量到裤脚。旧档案中的裤内长保留原值，商家只给裤内长时，裤长留空。
- **服装**按固定权重匹配身体数据，身高、体重各 4，胸围、腰围、臀围各 2，肩宽 1。缺失的身体字段直接跳过，现有字段权重不变。身高体重优先匹配商家区间；缺少区间时可用与品类、版型相关的经验尺寸估算，可信度较低。实测围度优先于同部位体重推算；已知最低成衣放松量仍作为尺寸约束。参考衣仅在身体评分相同且证据覆盖一致时辅助排序，完全缺少身体依据时作为候选参考。
- **鞋履**用脚长和商家鞋内长估算，常穿欧码供档案记录。资料不足时，尺码顾问提示需要补充的尺寸。

## 尺寸核对和反馈

- 明确的 mm、inch 与平铺单面围度自动换算为 cm 整圈尺寸。原值、量法和用户核对结果随商品尺码表保留；未知量法、单位或待核对数字会暂停相关尺寸比对；疑似平铺单面围度可预览乘二后的结果并由用户一次确认。
- 商品核对结果按账户保存在当前浏览器，商家数据沿用七天缓存窗口；手填表可保留并重新读取。参考衣导入记录另保留商家原始量法。
- 实穿反馈使用实际购买尺码与确认后的厘米尺寸、当时基础目标，保存到 FitProfile。每个品类及尺寸部位滚动使用最近 20 条有效反馈，按时间和穿着偏好加权，有效权重和为 n 时反馈占比为 min(50%, n/(20+n))。不同偏好的权重为 0.35，时间半衰期为 180 天。围度、长度（含肩宽、袖长）、鞋内长的最终调整上限分别为 2、1、0.3 cm，单条反馈偏差先分别限制在 ±4、±2、±0.6 cm。完整反馈历史继续保存。已确认主尺寸且实穿刚刚好的服装自动作为同品类参考衣，修改为不合身或撤销时同步移除；手工参考衣和具备关键尺寸的人体测量优先，避免重复校准同一条反馈。修改或撤销反馈会重新计算。缺失的实际尺寸在该商品尺码表补全并确认后自动回写，新推荐保存实际用于身体评分的未校准目标，经验目标只用于该商品的推荐计算。历史缺失目标优先以补充后的实测身体数据补齐；完全没有身体依据时才可由独立参考衣补齐。保留原记录时间及已知数据。参数用于首版验证。

## 代码对应关系

| 功能 | 代码 |
| --- | --- |
| 档案与顾问入口 | [LiveApp](../src/LiveApp.tsx)、[演示入口](../src/surfaces/Muse2Shell.tsx)、[尺码弹层](../src/surfaces/SizeConsultantModal.tsx) |
| 身体档案、参考衣和反馈 | [前端客户端](../src/api/muse2Client.ts)、[档案 API](../apps/api/muse2-routes.mjs)、[数据库 FitProfile](../packages/db/schema.sql) |
| 已购参考导入、候选商品尺码表识别 | [商家尺码识别](../apps/api/auto-size-chart.mjs) |
| 网页比对 | [computeSizeRecommendation](../src/surfaces/muse2Fixtures.ts) 使用核对后的商家数据，参考衣、身体尺寸与鞋码统一调用 [尺码计算规则](../packages/size/recommender.mjs)。 |
| 后端选码与 Lumi 尺码卡 | [选码 API](../apps/api/muse2-routes.mjs) 和 [Lumi 工具](../apps/worker/muse2-tools-executor.mjs) 调用 [尺码计算规则](../packages/size/recommender.mjs)，卡片由 [SizeCard](../src/generative/cards/SizeCard.tsx) 展示。 |
