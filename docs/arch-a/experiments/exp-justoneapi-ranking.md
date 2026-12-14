# WO-05-P · JustOneAPI 列表与排序离线对照

2026-12-15 · 基线 `6434275` · Node 24.11.1 · **仅替身通过**。样本为手写脱敏合成数据，全部调用使用离线响应。没有测试真实权限、费用、图片下载、成交或用户实穿。禁止把下列比例当成线上提升。

## 复现

在已安装仓库依赖的 A 工作树执行。全量套件的 S14 入口测试还需要本地环境文件，可用空白测试副本和仓库的 `.env.example` 配置。数据库用例另需 A 隔离测试库。

```sh
node --test packages/products/unified.test.mjs packages/inspiration/discovery-ranking.test.mjs
node packages/products/ranking-experiment.mjs
npm test
```

[原始响应](../../../packages/products/fixtures/justoneapi.json) · [逐件标注、实验代码及原始 JSON 标准输出入口](../../../packages/products/ranking-experiment.mjs) · [接入契约](../../swarm/06-JustOneAPI.md)。搜索枚举、商品金额和详情分支亦对照 [V6](https://docs.justoneapi.com/zh/api/xiaohongshu-rednote/note-search-v6)、[V2](https://docs.justoneapi.com/zh/api/taobao-and-tmall/product-search-v2)、[V12](https://docs.justoneapi.com/zh/api/taobao-and-tmall/product-details-v12)。

## E2 · 先展示列表还是立即拉详情

预期先展示列表减少调用，代价是部分图片和 SKU 预算无法判定。两组使用相同冷缓存、30000 分上限、4 页响应和同一组假定选中 SKU。覆盖热门词两页、长尾、无结果、推广、无效图、重复和跨预算价格。每组均按商品 ID 保留首条。立即拉详情组额外对每个唯一商品请求 V12，仅限离线实验。

|策略|调用成功 / 失败 / 未知|有图且有来源 / 唯一商品|每张有效有图卡调用|预算判断正确 / 可核对|未知|去重前重复率|
|---|---|---|---|---|---|---|
|列表优先|4 / 0 / 0|6/8，75%|0.667|5/6，83.3%|2|2/10|
|立即拉详情|12 / 0 / 0|7/8，87.5%|1.714|7/7，100%|1|2/10|

两组去重后重复均为 0，安全来源均为 8/8。有图只表示存在通过协议、域名与路径检查的候选 URL。预算判断对照模拟选定 SKU 是否在上限内，列表中跨预算区间计作未严格匹配，未明优惠和无价不计入准确率分母。12351 的列表价 260 元，选中 SKU 为 310 元，说明列表判断不能替代选款核验。详情组用同一 SKU 构造回包和校验标签，准确率只验证计算流程。

**建议默认列表优先**。本样本追加 8 次调用只多 1 张有图卡。用户选款、查码或同 SKU 监控时再查详情。真实单价和币种未核实，账本仅记录调用单位，暂不估算金额。

## E-Rank · 发现 Top-5

预期提高衣橱兼容性权重能增加可复刻候选，可能降低类目多样性。固定十条候选、六维信号、探索值 0.5、相同禁忌和预算条件。权重顺序为风格、衣橱、时节、行为、样本热度、新鲜度。复刻与隐藏是手工假设标签，评分函数不读取这两个标签。类目数为 Top-5 不同类目数，复刻率与隐藏率均除以 5。

|方案|权重|返回顺序|可复刻|类目|隐藏|
|---|---|---|---|---|---|
|纯相关性|100/0/0/0/0/0|A B C D E|2/5|3|2/5|
|01 初始权重|25/25/15/15/10/10|H C E F D|4/5|5|1/5|
|衣橱优先|15/45/15/10/5/10|H F G E I|5/5|4|0/5|

三组均成功输出 5 项，无缺标。**发现频道先用 01 权重，明确复刻时试用衣橱优先**。同一人构造的十条数据存在明显选择偏差。正式调权前需要真实隐藏、独立实穿反馈、不同季节与冷启动分层验证。

## K、T、R 与 UI 集成

- [入口](../../../packages/products/integration-manifest.mjs) 导出 `createUnifiedServices({pool,config,log})`，每个 Worker 共用一份，可挂到 `worker.unifiedServices`。既有来源任务已按 provider 分流。K 在共享配置与 capabilities 同步启用状态，只有服务端门禁、凭证和有效租约齐备时才可实调。默认关闭。日志回调只接收裁剪字段，代理和 APM 必须关闭请求行与查询串采集。
- K 注册 `integrationManifest.agent` 和原有工具的参数扩展。工具调用使用 `dispatchSourceTool(services,name,args,ctx)`。上下文来自服务端，提供 `owner,task,signal`，公开编辑或审核后的查询才设置 `publicQuery:true`。新接口按分传 `maxMinor/minMinor`，旧 Agent 的元参数经 `productInput` 转换。检索采用公开词表，词表外长尾会拒绝。每轮三次的上限由主路由跨任务控制，服务另按单任务、账户日和全局月复核。研究先展示 `researchPlan`，有价格需求再提供 `productKeyword`，设 `maxCalls` 为 1–3。作者 `maxPages` 默认 1，最多 3。旧缓存只沿用历史任务结果，不搬到新 provider 名下。
- UI 用 `cardReply(cards,{turnId,replyId,canPreview})`。仅授权的笔记展示封面。消费服务端 `data.cards` 与报告对象，勿将原始正文传入模型。旧 Task DTO 仅输出摘要和原文入口。K 将已校验 SKU 的快照按 owner 关联到当轮目录，图引用对应服务返回的同 SKU 图片。R 复用 `search_products` 和 `get_product_detail({itemId,skuId},ctx)`。新一轮需新任务，明确刷新用 `refresh:true`，降价比较限相同 SKU、币种和口径，未知价或无快照不推送。
- T 仅经 `get_product_description_images({itemId},ctx)` 调用。由后端注入 `sizeGrant={owner,itemId,explicit:true,hasValidChart:false}`，不可来自模型。匿名图片名需 T 注入 `isChartCandidate(url)` 做候选判断，默认仅识别明确尺码文件名。结果可能为空。
- K 顺序执行 `integrationManifest.sql` 中两条增量，启用 `discoveryStore(pool,owner)` 的收藏、授权分享、经验筛选与撤销。媒体必须属于发布者且有效。服务端校验实穿确认、受众、收藏对象、复刻者可用衣橱与访问者身份，读图逐次调用 `resolveMedia`，不发长期公开 URL。撤销删除授权及关联收藏，保留原主私有媒体。账户软删除时 K 同步清理两表的 owner 记录。S12 只交单变量建议与本人衣橱复刻入口，12 周排程由 R 接手。
- `pending` 等待同源结果，`unknown` 保留预占，管理员取得账单证据后调用 `reconcileSourceCharge`，不会重放。权限和解析熔断按接口保存，303 按上海日界，601/602 按共享账户停止。修复且核对完毕后由管理员清除对应 `inspiration_cache` 的 `justoneapi:gate:<操作名或 *>`。日志、控制台消耗、真实图可用性、跨进程锁、数据库迁移、前端联调及撤销后的客户端清理仍待验证。

## 回滚

关闭真实调用开关并重启，停止派发新来源请求。保留任务、缓存、预占与账单，先核对未决操作。可撤销本提交并撤下 K 的工具注册，新增两表可留存，不自动降级或向旧商重发。历史人工回退需独立注入旧适配器并显式设置 `manualEveryInfra`，不对新 provider 的任务生效。
