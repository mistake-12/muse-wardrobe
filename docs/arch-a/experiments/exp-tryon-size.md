# WO-06-T · 试衣与合身离线对照

2026-12-15，Windows，Node 24.11.1。仅使用合成上装、模拟识别结果和本地会话。未使用账号额度，未加载远程 SDK，未访问 iKawn API。接口约定来自 [iKawn Mirror 官方文档](https://platform.ikawn.com/documentation)。

## 复现

仓库根目录执行以下命令。预加载脚本在每个进程拦截 fetch、TCP 与 TLS，出现任何网络尝试即失败，退出时再次断言 iKawn 与总网络计数均为 0。

```powershell
node --import ./packages/tryon-ikawn/offline-guard.mjs --test packages/tryon-ikawn/*.test.mjs packages/fit/*.test.mjs packages/lifecycle/*.test.mjs
node --import ./packages/tryon-ikawn/offline-guard.mjs packages/fit/experiment.mjs
```

已有依赖的 A 工作树可在测试命令末尾追加 `packages/seedream/index.test.mjs src/features/fit-studio/fit-studio.test.mjs src/features/tryon-ikawn/tryon-ikawn.test.mjs`。单测不依赖启动 API 或数据库。

## 10 款上装

`packages/fit/experiment.mjs` 内置标注、OCR 行文本与模拟视觉 JSON。每款一张表或一个缺表反例。比较范围从已有识别输出开始，不包含像素识别、网络、模型调用或人工校对。后五例必须拒答。每次解析独立检查商品、快照、款式、SKU、表版本与来源。

| 样本 | 标注或风险 | 规则 OCR | 结构化 JSON |
|---|---|---|---|
| coat | L 整围 114、衣长 68、肩宽 48 cm | 正确 | 正确 |
| shirt | M 整围 40、衣长 26、肩宽 17 inch | 正确 | 正确 |
| tee | XL 平铺 59、衣长 72、肩宽 49 cm | 正确 | 正确 |
| vest | S 96、60、40 cm，OCR 交换后两列 | 接受，错两格 | 正确 |
| jacket | M 110、66、47 cm，逗号分列 | ocr_failed | 正确 |
| sku_only | 只有 S/M/L | chart_not_found | chart_not_found |
| no_unit | 缺单位 | unit_unknown | unit_unknown |
| ambiguous | 胸围 56，整围或平铺未标明 | method_unknown | method_unknown |
| row_shift | 错行，列数异常或行证据冲突 | row_mismatch | row_mismatch |
| sku_changed | 款式 old 已切换为 new | chart_stale | chart_stale |

| 指标 | 规则 OCR | 结构化 JSON |
|---|---:|---:|
| 全集接受率 | 4/10 | 5/10 |
| 有效样本覆盖率 | 4/5 | 5/5 |
| 接受表中部位对应数值准确率 | 10/12 | 15/15 |
| 接受表中单位准确率 | 12/12 | 15/15 |
| 整表部位、数值、单位全对 | 3/5 | 5/5 |
| 接受表错尺码行率 | 0/4 | 0/5 |
| 风险样本可信拒答率 | 5/5 | 5/5 |
| 本地每表平均耗时，10,000 次循环单轮记录 | 10.48 μs | 10.72 μs |
| 本次每表外部计费 / 线上单表成本 | 0 / 未知 | 0 / 未知 |

两列交换且数值看似合理时，规则校验会漏检。保留证据图供用户校正，错行、缺单位及测法不清时暂停推荐。JSON 夹具预设了更完整的识别结果，不能据此推断真实模型精度或性价比。上线成本还需分别计入描述图未命中次数、筛图后识别次数及实际单价。视觉试穿预览不能证明真实合身。

## 同会话换款与重建

固定两款交替十次，首次启动和末次关闭不计入单次延迟。逻辑时钟假设创建 300 ms、关闭 40 ms、set 80 ms。每次切换后递送旧序号帧，再核对新帧。模拟值只用于核对状态机和操作次数。

| 路径 | 每次切换 | 创建 | set | 轨道释放 / 结算 | 丢弃旧帧 | 退出后活跃 |
|---|---:|---:|---:|---:|---:|---:|
| 同会话 live.set | 80 ms | 1 | 10 | 1 / 1 | 10/10 | 0 |
| 关闭再创建 | 340 ms | 11 | 0 | 11 / 11 | 10/10 | 0 |

采用同会话串行切换，减少十次重建。真实首帧、实际扣费、网络抖动、纹样和身份保持均未验证。SDK 接受指令不代表下一帧已经换装，模拟序号只验证应用层标记的回调。真实媒体流的帧归属仍需 UI 处理。

## K、P、R 接入边界

- 入口为 `packages/tryon-ikawn/integration-manifest.mjs` 的 `createIntegration(ports)`。每进程创建一次。五项只读或提案工具在 tools，受控操作在 app 和 actions。调用格式为 handler(ctx, payload)。ctx 的 owner、id、idempotencyKey、target、授权和确认状态由 K 从已认证会话、已展示对象与用户动作构造。禁止直接合并请求体。K 负责 CSRF、幂等事务、频控、权限和错误映射。响应含 status、headers、body 时按原值写回。日志只留事件类型和内部引用，异常经 domain/redact 处理，不记录照片、尺寸、令牌或会话体。
- `loadLook(owner, lookVersionId)` 提供已授权 I0 版本。先展示 request_tryon 的四项内容，确认时 accepted 的 person、garments、processing、consumption 均须为 true。令牌五分钟内绑定一次幂等键。相机拒绝先返回照片入口。静态重新确认。历史按 owner、版本及可选 taskRef 读取，删除源图时调用 invalidate(owner, personRef 或 itemId)。photo 端口提供原图加载、现有 SeedreamAdapter、私有 checkpoint 与 storeResult，冻结快照 draft_id 映射 lookVersionId，衣物 ref_id 映射 itemId。checkpoint 必须持久化后才下载，结果仅返回资产引用。
- 保持 IKAWN_LIVE_CALLS_ENABLED=false。默认标准模拟创建返回 I0 描述，排队、Pro 和真实 SDK 响应须由 K 扩展契约后使用。SDK 传完整限权响应并设 no-store。连接状态上报与空体续凭证分开，账户 usage 仅限服务端。UI 在断网或退出时本地停止轨道并断开 SDK，调用 DELETE，202 期间保持结束中，网络恢复后重试相同会话。K 仍需接入后台清理与对账。
- 选款或换款先调用 fit.select(owner, target)。target 由 itemId、snapshotId、variant、可选 skuId、category、正整数 chartRev 和内部 sourceRef 组成。只在已授权且没有有效表时调用 P 的 getDescriptionImages(itemId)，selectImage(images, binding) 选一张，recognize(image, binding) 返回含原始绑定和 text 或 json 的证据。上传入口接收完成识别的同形证据。禁止从当前款覆盖旧图绑定。图片鉴权和解码交给媒体端口。参考衣按同测法比较，不明测法不翻倍。完整档案采用版本化 PUT，单条反馈使用 app:save_fit_feedback。
- R 仅经授权读取 fit.authorizedFeedback，限定款号、SKU 和测量条件。circulation.register 从已拥有衣物初始化，生成和采纳前均重查 today。reminders 只产生去重事件，R 按 dedupeKey 幂等入队，发出前重查 isDue、通知授权及任务版本。归还必须由用户明确确认。
- 本次状态保存在进程内，跨进程幂等、持久化、密钥管理、媒体到期物理清理、真实 OCR 和通知投递由集成层接入。未改共享路由、数据库或前端。回退时先关闭入口、结束会话，再撤销该提交，无 SQL 迁移。
