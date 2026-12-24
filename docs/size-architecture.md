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
    Chart --> WebFit["网页比对"]
    Fit --> WebFit
    WebFit --> Result["推荐尺码、尺寸差值、可信度"]
    Result --> Feedback["购后合身反馈"]
    Feedback --> Fit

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
- **服装**网页优先对比同品类参考衣。有可比身体尺寸时，可按品类放松量估算。尺码表保留商家原尺码标签。
- **鞋履**用脚长和商家鞋内长估算，常穿欧码供档案记录。资料不足时，尺码顾问提示需要补充的尺寸。

## 代码对应关系

| 功能 | 代码 |
| --- | --- |
| 档案与顾问入口 | [LiveApp](../src/LiveApp.tsx)、[演示入口](../src/surfaces/Muse2Shell.tsx)、[尺码弹层](../src/surfaces/SizeConsultantModal.tsx) |
| 身体档案、参考衣和反馈 | [前端客户端](../src/api/muse2Client.ts)、[档案 API](../apps/api/muse2-routes.mjs)、[数据库 FitProfile](../packages/db/schema.sql) |
| 已购参考导入、候选商品尺码表识别 | [商家尺码识别](../apps/api/auto-size-chart.mjs) |
| 网页比对 | [computeSizeRecommendation](../src/surfaces/muse2Fixtures.ts) 负责参考衣与前端尺码表比较，身体尺寸和鞋码估算复用 [尺码计算规则](../packages/size/recommender.mjs)。 |
| 后端选码与 Lumi 尺码卡 | [选码 API](../apps/api/muse2-routes.mjs) 和 [Lumi 工具](../apps/worker/muse2-tools-executor.mjs) 调用 [尺码计算规则](../packages/size/recommender.mjs)，卡片由 [SizeCard](../src/generative/cards/SizeCard.tsx) 展示。 |
