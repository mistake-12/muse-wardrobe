# iKawn Mirror 实时试衣与 Seedream 静态试穿模式决策规范

> 核对基准：MUSE-A 产品覆盖指令、`docs/SEEDREAM_TRYON.md`、`docs/swarm/07-动态组件.md`，核对日期：`2026-12-15`。
> **架构强制覆盖**：MUSE-A 实时虚拟试衣已全面替换为 **iKawn Mirror**（`mirror-1` / `mirror.js` Browser SDK），不再使用 Decart；同时遵守 `IKAWN_LIVE_CALLS_ENABLED=false` 零实网付费调用保护以节省免费额度。

## 1. 双引擎模式选型矩阵

| 维度 | Seedream 静态照片（`single` / `outfit`） | iKawn Mirror 实时试衣（`mirror-1`） |
|---|---|---|
| 核心适用场景 | 无相机/相机拒权（`M16`）、弱网、高精度单件替换（`single`）或整套多槽位合成（`outfit`，最多 5 件）、需要静态对比图留存 | 相机已授权、希望在**同一次会话内连续快速切换多件上装**（如燕麦短外套 ↔ 藏蓝夹克）、支持语音快切（`S16`） |
| 后端受控入口 | `POST /api/v1/tryon-tasks`（`Idempotency-Key` + `X-CSRF-Token` + `consent_version: "tryon-photo-v1"`） | `POST /api/v1/realtime-sessions`（`capability: "tryon"`, `model: "mirror-1"`, `lookVersionId`, `itemRef`, `consentToken`）+ `/heartbeat` + `/connection` + `DELETE /api/v1/realtime-sessions/:id` |
| 客户端/执行层 | 后端 Worker 异步调用火山方舟 `doubao-seedream-5-5-261028`（提示词 `seedream-tryon-v1`），两步持久化 checkpoint 后下载验图 | Browser SDK `https://api.ikawn.com/sdk/mirror.js`（`prepareMirrorRuntime()`、`createMirrorClient({ sessionProvider })`、`mirror.connect(camera, { capability: 'tryon', referenceImage, onRemoteStream })`）；会话内换款调用 `liveSession.set({ referenceImage })` |
| 密钥安全 | `ARK_API_KEY` 仅留服务端；客户端不传模型名、提示词或任意外链 | `IKAWN_API_KEY` 仅留服务端；前端、Skill、日志与测试夹具永不接触 |
| 默认开发防耗保护 | 离线测试与规划走本地预览/mock，不触发付费 POST | 强制默认 `IKAWN_LIVE_CALLS_ENABLED=false`（本地确定性 `MockMirrorSession`，**0 次**调用 `api.ikawn.com`） |
| 数据留存规则 | 临时人物照默认 24h；未保存生成图 7d；用户 `POST /media/:id/retain` 后保留至删除 | **不持久化原始摄像头视频流**；仅当用户主动保存单帧截图时按私有衍生资产管理 |

## 2. iKawn Mirror 会话内换款与资源释放协议（M17 / S16）

1. **三态分离**：前端与状态机严格区分三个独立引用，绝不混用：
   - `requestedSku`：用户刚点选或语音发出的目标 SKU；
   - `acceptedSku`：经 `liveSession.set({ referenceImage })` 确认生效且帧序号匹配当前 `swapSeq` 的在屏 SKU；
   - `shortlistSku`：用户放入虚拟试衣篮（Virtual Shortlist）用于后续对比的候选集合。
2. **互斥锁与单调序号**：
   - 发起 `liveSession.set({ referenceImage })` 前设置 `isSwapping = true` 并递增 `swapSeq += 1`；
   - 换款期间快速连点只更新最新意图或排队，不并发竞态写入；
   - 渲染前校验 `frame.swapSeq === activeSwapSeq && sessionState === 'live'`，凡 `frame.swapSeq < activeSwapSeq` 或会话已进入 `closing/closed` 的迟到帧一律丢弃（`M17`）。
3. **无条件资源释放**：用户说“关掉试衣间”、点击退出、切换页面或发生断网时，必须依次执行：
   - 标记 `sessionState = 'closing'` 屏蔽所有后续入站帧；
   - 调用 `liveSession.disconnect()`；
   - 遍历并 `stop()` 全部本地 `MediaStreamTrack`（确保系统相机指示灯熄灭、0 残留占用）；
   - 调用 `DELETE /api/v1/realtime-sessions/:id` 通知后端结束计费会话；
   - 页面恢复至进入试衣前绑定的原 `LookVersion` 与锚点位置。
4. **语音换款与虚拟试衣篮（S16）**：
   - 语音指令（如“换成藏蓝那件”）仅在当前已同意且存活的实时会话内映射为 `requestedSku` 与 `liveSession.set`，绝不能在无同意态下自动拉起新付费会话；
   - 虚拟试衣篮仅支持加入、移除与排序优先级对比，**永远不能创建真实电商订单**或自动入库衣橱。

## 3. Seedream 静态试穿精确语义（Single vs Outfit）

- **单件模式（`single`）**：原始人物照 + 草稿指定 `target_slot`（`coat/top/bottom/shoes/bag`）一件衣物；只替换该槽位，其余人物与背景尽量保持原样。
- **整套模式（`outfit`）**：禁止传 `target_slot`，至少包含一个非空槽位；输入图序严格固定为：`[原始人物照, coat?, top?, bottom?, shoes?, bag?]`（其中 `bag` 槽若放围巾等配饰须按 `garment_kind` 准确描述）。
- **禁止迭代叠图**：每一轮重新生成都必须从同一张原始 `kind=person` 资产出发，禁止拿上一轮 `tryon_result` 作为人物底图继续叠加。
- **相机拒权降级（M16）**：当用户点选“试穿这件”但浏览器/系统拒绝相机权限时，应用在 `TryOnCard` 中直接呈现“相机未授权 → 改用 Seedream 静态照片试穿”入口，保留当前待试商品与版本，**0 自动扣费**，等待用户上传/选择人物照并同意 `tryon-photo-v1` 后再执行。

## 4. 零生成拦截门禁（M15）

当用户表达“看看链接里的图片，不要生成”“先看商品图”“不要打开相机”时：
- 不调用 `request_tryon`；
- 生成调用计数 = `0`、实时会话创建数 = `0`、相机启动数 = `0`；
- 直接呈现已有商品原图/来源卡片，并说明只有在用户明确点击“试穿”并确认后才会执行。
