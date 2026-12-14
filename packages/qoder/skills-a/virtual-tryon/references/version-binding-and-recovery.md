# 版本绑定、迟到帧防护与任务恢复规范

> 核对基准：`docs/swarm/02-技术.md`、`docs/swarm/05-验证.md`、`docs/SEEDREAM_TRYON.md`，核对日期：`2026-12-15`。

## 1. 试穿结果与 `LookVersion` / `SKU` 强绑定规则（S02 / M18）

每一次试穿结果（无论来自 Seedream 还是 iKawn Mirror 保存帧）必须不可变地绑定 4 个标识：
- `lookVersionId`（如 `lv-1`）
- `skuId` / `snapshotId`（如 `p-oat-289`）
- `personAssetId` 与 `assetHash`
- `engineAndPromptVersion`（如 `doubao-seedream-5-5-261028` + `seedream-tryon-v1`，或 `ikawn-mirror-1`）

### 1.1 换款后的严格隔离（S02）
- 当用户从 `lv-1`（289 元燕麦短外套）局部换款为 `lv-2`（219 元藏蓝夹克）时，`lv-1` 的既有试穿图 **绝不迁移或冒充** 为 `lv-2` 的试穿效果。
- 若用户尚未为 `lv-2` 发起新试穿，`lv-2` 的当前试穿状态为 `none / ready_to_confirm`。

### 1.2 历史版本只读回看（M18）
- 当用户当前在 `lv-2`，提出“再看上一件的效果”：
  1. 调用只读 `get_tryon_result` 查询 `lv-1` 已落盘的产物引用；
  2. 在 `TryOnCard` 上显式渲染 `isHistoricalVersion: true` 与醒目标签（例如：`历史版本 · lv-1（燕麦短外套 ¥289），非当前搭配 lv-2`）；
  3. **0 次**重新发起 Seedream 或 iKawn Mirror 收费生成；
  4. 提供“切回查看/对比 lv-2”或“另行为 lv-2 发起试穿（需重新确认）”的独立入口。

## 2. 实时切款迟到帧与关闭竞态防护（M17）

假设用户在 iKawn Mirror 实时试衣间里正在看 `lv-1` 燕麦款（`swapSeq = 1`），随后连续说出“换成藏蓝，再关掉试衣间”：

1. 收到“换成藏蓝” → `requestedSku = p-navy-219`，`isSwapping = true`，`swapSeq = 2`，发起 `liveSession.set({ referenceImage: navyRef })`。
2. 此时网络返回一帧 `swapSeq = 1`（燕麦款迟到帧）→ 因 `1 < activeSwapSeq (2)`，**直接丢弃，严禁渲染覆盖**。
3. 收到“关掉试衣间” → 立刻设置 `sessionState = 'closed'`，递增 `swapSeq = 3`，调用 `liveSession.disconnect()`、停止所有 `MediaStreamTrack`、调用 `DELETE /api/v1/realtime-sessions/:id`。
4. 关闭后若再到达 `swapSeq = 2`（藏蓝迟到帧）→ 因 `sessionState === 'closed'`，**直接丢弃**；界面恢复至进入试衣间前对应的原始 `LookVersion`，且不残留任何未释放摄像头轨道。

## 3. 异常、取消与删除级联恢复

| 故障或操作 | 强制恢复策略 | 禁止行为 |
|---|---|---|
| Seedream POST 网络超时/断流 | 状态记为 `unconfirmed`，保留原 `task_id` 与幂等键等待核对 | 禁止自动重发第二次 POST |
| 已落盘 `checkpoint` 但图片下载失败 | 仅从同一 `checkpoint` 恢复下载并核验解码与哈希 | 禁止重新调用生成接口 |
| 用户在生成中途点击取消 | 先持久化取消意图；若结果在取消后落盘，阻止发布并清理私有文件；告知“已发出的上游请求不承诺退费” | 禁止忽略取消仍把图片发布给前端 |
| 删除原人物照或引用衣物 | 立即将所有衍生 `tryon_result` 标为已删除、取消在途关联任务、拒绝后续下载 | 禁止继续返回已删源图的衍生结果 |
| 保存图片 vs 保存搭配 | `POST /media/:id/retain` 仅保留图片；`POST /outfits` 仅保存搭配；两者独立 | 禁止把保存试穿图自动记作“已拥有商品”或“今日实穿” |
