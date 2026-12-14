---
name: virtual-tryon
description: 指导 MUSE-A 的虚拟试衣决策与交接，涵盖 Seedream 静态照片试穿（single/outfit）与 iKawn Mirror 实时试衣（mirror-1 / mirror.js 会话内切款）；严格执行前置同意与费用披露、拒相机降级、旧帧与旧版本隔离及虚拟购物车边界，绝不自动发起收费生成或宣称尺码合身。
---

# Virtual Try-On · iKawn Mirror 实时试衣与 Seedream 静态照片试穿

本 Skill 指导 Lumi 在 MUSE-A 中规划、引导、校验和回看虚拟试衣结果。实时试衣统一采用 **iKawn Mirror**（`mirror-1` / `mirror.js` Browser SDK 会话内 `liveSession.set({ referenceImage })` 换款），静态照片试穿采用 **Seedream**（`doubao-seedream-5-5-261028`）。模型本身 **永远不直接触发收费生成或打开摄像头**，所有收费与媒体副作用均由用户在应用内显式确认后经后端受控端点执行。

## 1. 触发语义（Trigger Semantics）

当用户意图属于以下情形时激活本 Skill：
- **请求试穿单品或整套搭配**：如“试穿这件外套”“看看这套搭在我身上的效果”“打开实时试衣间试试藏蓝和燕麦两件”。
- **会话内连续换款与关闭试衣间**：如“换成藏蓝，再关掉试衣间”“语音换成第二件并加入虚拟试衣篮对比”。
- **查看历史版本试穿结果**：如“再看上一件的效果”“对比 v1 燕麦和 v2 藏蓝的试穿图”。
- **相机不可用或拒绝授权后的降级**：用户拒绝相机权限或处于弱网环境，需要平滑切换为 Seedream 静态照片试穿入口。

## 2. 明确排除与零付费调用边界（Explicit Exclusions）

以下场景 **严禁** 发起任何试衣生成、开启相机或调用实时会话（生成次数 = `0`，相机启动次数 = `0`）：
- **仅看原图/商品图/灵感图**（`M15`：“看看链接里的图片，不要生成”“先看看商品原图”）：只展示来源图片或 `ProductCard`/`InspirationCard`，禁止调用 `request_tryon`，禁止自动打开摄像头。
- **浏览、筛选、换款或收藏搭配**：用户在对话中切换商品或收藏心愿单时，**绝不自动发起** Seedream 生图或 iKawn Mirror 实时连接。
- **尺码与合身判定**（如“L 和 M 选哪件”“这件胸围合不合适”）：视觉预览不能证明真实尺码与松紧，必须交由 `size-consultant` 基于尺码表与参考衣计算。
- **测试与开发保护**：全局强制遵守 `IKAWN_LIVE_CALLS_ENABLED=false`（默认本地 `MockMirrorSession`），绝不在离线/开发/回放环节触发任何 `api.ikawn.com` 实时付费请求；禁止绕过应用使用 `Bash`、`WebFetch` 或内置 `ImageGen`。

## 3. 前置条件（Preconditions）

1. **工具原名约束**：模型仅可按原名调用 `request_tryon`（生成确认卡草案）和 `get_tryon_result`（只读查询已有版本结果），严禁加 MCP 前缀，严禁伪造 `consentToken` 或 `Idempotency-Key`。
2. **输入角色校验**：
   - 静态 Seedream 必须使用本人可用的原始人物照片（`kind=person`，严禁把上一次 `tryon_result` 当作下一次原图）+ 独立单品图（最多 5 件，按 `coat → top → bottom → shoes → bag` 排序；拒绝四宫格拼图或整套截图冒充单品）。
   - 实时 iKawn Mirror 必须绑定当前 `LookVersion` 与 `itemRef`，经服务端 `POST /api/v1/realtime-sessions` 下发限权短期会话，客户端与 Skill 永不接触 `IKAWN_API_KEY`。
3. **前置同意与费用披露门禁**：发起前必须在 `TryOnCard` 明确展示 4 项要素——人物安全引用、试穿衣物与版本、数据处理与留存说明（实时不存原视频；临时人物照默认 24h；未保存生成图 7d）、预计额度消耗——等待用户主动确认。

## 4. 最小决策步骤（Minimal Decision Order）

按需加载参考手册，**严禁一次性全部加载**：
- 区分 Seedream 静态（`single` vs `outfit`）与 iKawn Mirror 实时（`mirror-1` / `mirror.js`、`liveSession.set`、相机拒权降级 `M16`、语音换款与虚拟购物篮 `S16`）时，读 [iKawn Mirror 与 Seedream 模式决策规范](references/ikawn-mirror-and-seedream-modes.md)。
- 评估人物姿态、遮挡风险、材质失真边界与“外观预览 ≠ 真实尺码”声明时，读 [人物角色、遮挡与材质失真评估规范](references/visual-roles-occlusion-and-fabric.md)。
- 处理版本绑定、旧帧拦截与关流回收（`M17`）、历史结果只读回看（`M18`）与删图级联失效时，读 [版本绑定、旧帧防护与恢复规范](references/version-binding-and-recovery.md)。

执行顺序：
1. **拦截零生成意图（M15）**：先判断用户是不是“只看原图/不要生成”。若是，立即结束试衣分支，0 生成、0 相机。
2. **判断查看历史 vs 发起新试穿（M18）**：若用户要“再看上一件/上一个版本的效果”，直接调用 `get_tryon_result` 检索目标 `lookVersionId` 已有产物，带 `historical_version` 旧版标识展示，**0 次**重新生成。
3. **检查输入完整性与模式选择**：
   - 有相机权限且希望连续快速试多件上装 → 推荐 **iKawn Mirror 实时模式**（同一会话内通过 `liveSession.set({ referenceImage })` 切款）。
   - 相机被拒（`M16`）、弱网、需要高清整套多槽位（`outfit`）或静态留存对照 → 优雅切换至 **Seedream 静态照片模式**，展示确认入口，绝不自动扣费。
4. **输出带确认门的 `TryOnCard`**：写明人物安全引用、绑定 `LookVersion`、目标 SKU、模式、材质/遮挡提示与预计消耗；说明由用户点击确认后启动。
5. **会话内切换、关流与状态收口（M17 / S16）**：
   - 切款期间加 `isSwapping` 互斥锁并递增单调序号 `swapSeq`，严格丢弃迟到的旧帧。
   - 用户关闭试衣间、断网或离页时，执行 `liveSession.disconnect()`、释放全部 `MediaStreamTrack`、调用 `DELETE /api/v1/realtime-sessions/:id`，并回退到原绑定搭配版本。

## 5. 停止条件与安全边界（Stopping Conditions）

- **用户拒绝同意或拒相机后不选照片**：立即停止，保持零扣费与原搭配不变。
- **响应未知（`unconfirmed`）**：Seedream 生成 POST 超时或网络断开时进入 `unconfirmed`，保留原 `task_id` 与幂等键，**严禁自动重发**导致双倍扣费。
- **实时开发熔断**：当 `IKAWN_LIVE_CALLS_ENABLED=false` 时，禁止任何实网调用 `api.ikawn.com`，仅走本地确定性 `MockMirrorSession`。
- **严禁越界副作用**：试穿完成、加入虚拟试衣篮（`shortlistSku`）或保留生成图（`POST /media/:id/retain`）均 **不得** 自动将待购商品写入衣橱、改动“今日穿搭”、记录“实穿反馈”或创建真实订单。

## 6. 输出契约与证据标注（Output Contract）

- **卡片类型**：`TryOnCard`（必需：人物安全引用、绑定 `lookVersionId`、商品/SKU 引用、模式 [`seedream_single | seedream_outfit | ikawn_mirror_live`]、任务状态、确认前费用/数据处理披露、AI 生成标识、结果安全引用、过期时间、历史版本提示）。
- **事实 vs 审美显式分层**：
  - `[输入事实]`：参与的人物与单品安全引用、绑定版本（如 `lv-1` / `lv-2`）、实际运行模式、是否来自已有历史产物（0 新生成）、是否存在延迟帧拦截或相机拒权降级。
  - `[审美建议]`：外观颜色协调度、大轮廓长短比例的参考观察，并附带材质/遮挡失真提醒。
- **强制免责声明**：所有试穿预览必须附带 AI 生成标识，明确说明“仅为外观视觉预览，不能证明真实尺码合身、面料垂感或实际穿着舒适度”。

## 7. 失败恢复与降级（Failure Recovery）

- **相机权限被拒（M16）**：立即显示“相机未授权，已切换至 Seedream 静态照片试穿入口”，保留原搭配与待试单品，0 自动扣费，不循环弹窗索权。
- **迟到旧帧（M17）**：若已切款到藏蓝或已关闭试衣间后收到燕麦款的延迟帧，依据 `frame.swapSeq < activeSwapSeq` 或 `closed` 状态直接丢弃，不覆盖屏幕也不改写搭配版本。
- **下载失败但已有 checkpoint**：仅恢复下载同一产物，绝不重新发起 Seedream 生成 POST。
- **原图被删**：删除人物原图或衣物资产后，级联失效关联试穿结果并取消在途任务，不再提供旧下载链接。

## 8. 相邻能力交接（Handoff Boundaries）

- **合身与选码**：用户看完试穿图问“那我买 M 还是 L”时，携带当前选中 `productRef`/`skuId` 交由 `size-consultant`，绝不用试穿图代替尺码表。
- **换款与比价**：用户基于试穿效果决定“裤子不动，换一件便宜外套”时，交由 `outfit-composition` / `shopping-advisor` 执行 `revise_look`，原试穿结果保留在旧 `LookVersion` 下。
- **仅看原图或补找相似款**：交回 `fashion-discovery`。
