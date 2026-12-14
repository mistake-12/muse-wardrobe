# WO-01-K-A00-I0 共享契约

OpenAPI 3.1 的 `docs/contracts/openapi.json` 是校验源。服务端从 `packages/domain/contracts-i0.mjs` 导入 assertDTO、replayReply、validateLook、requireOwned、cardTypes 和 lookTools。assertDTO(name, value) 成功返回输入，失败抛出 422。鉴权用户由会话提供，工具不能指定 owner、密钥、费用上限或授权状态。

| 接收人 | 交接面 | 边界 |
| --- | --- | --- |
| UX、UI | Reply、TextBlock、CardBlock、CardAction | 顺序按 blocks 数组，实体由 entityRef 解析，组件视觉字段由 UI 管理 |
| P | SearchOperation、ProductSnapshot、InspirationSnapshot、ToolResult | 唯一新来源 justoneapi。I0 关闭旧检索出站，P 完成适配器后接入 Worker 和 capabilities |
| T | RealtimeSessionRequest、RealtimeSession、RealtimeHeartbeat、RealtimeConnection、RealtimeAck | 仅服务端模拟会话，静态 Seedream 保留独立入口 |
| R | ToolResult、Reply、turn_replies、owner 约束 | 画像、证据与调度按授权范围注入，不重放副作用 |
| QA | packages/domain/fixtures-i0.mjs、isolation.test.mjs、contracts-i0.test.mjs | U1、U2 合成用户，S14、M34–M36 离线回归 |

## 结果与回放

ToolResult 必填 status、refs、data、evidence、freshness、warnings，可选 nextCursor、taskRef。状态为 ok、empty、pending、needs_input、unavailable、unknown、denied。refs 是去重字符串数组，data 是业务负载，evidence 为引用或对象数组，freshness 为时效对象或 null，warnings 为文本数组。未知费用与未知价格不得记为零。SearchOperation 只承载 provider、operation、operationId、adapterVersion，七种 operation 见枚举。供应商 ID 保持字符串。

Reply 使用 schemaVersion 1，带 replyId、turnId、state、blocks、entities。文本块可带 id，卡片块要求稳定 id、type、rev、entityRef、status、evidenceRefs。actions 和 fallbackSummary 可选。注册类型为 OutfitCard、ProductCard、InspirationCard、ComparisonCard、TryOnCard、SizeCard、WeatherCard、CalendarCard、ReportCard、MemoryCard、TaskCard。服务端写出前按严格契约校验。读取历史先执行 replayReply(reply, supportedTypes)，未知类型只保留安全摘要，丢弃动作和无引用快照，再验证。已知卡的未知动作拒绝。动作派发仍须复核目标归属、版本、授权及有效期。回放不访问供应商。

## 混合提案

LookVersion 的 slots 以部位为键。owned 仅含 kind、garmentId、revision，candidate 仅含 kind、snapshotId。validateLook(look, {owner, parent, garments, snapshots}) 接收本轮服务端授权 Map，返回 look 和 newSpendMinor。旧版冲突 409，跨用户 404，锁定槽变更、预算放宽、价格未知、币种不一致、超支或过期衣物版本 422。预算为整数最小币种单位。候选快照不写入衣橱。U1 夹具中两版均锁定 g-black revision 3，价格分别为 28900 和 21900 分。

旧 propose_outfit 只接受 garment_ids 和 reason。lookTools 输出 compose_look、revise_look、compare_outfits 的独立 JSON Schema，仅供后续业务路由注册。I0 不向 Agent 声明尚未接通的可执行动作。A 基础工具收窄至 Read、Glob、Grep，防止网络与写入绕过后端。Skill 本地源目录保持原名，发布包路径、front matter 与内容引用改用 A 前缀，哈希按 LF 规范化。

## API 和存储

- GET /api/v1/health 返回 ArchIdentity。archId 为 arch-a，buildId 为 arch-a-i0-v1，taskNamespace 为 muse-arch-a，供应商为 ikawn 和 justoneapi。该标识不代表外部能力已开通。
- POST /api/v1/realtime-sessions 使用 Origin、X-CSRF-Token、Idempotency-Key。请求传 tryon、mirror-1、lookVersionId、itemRef、consentToken。itemId 在模拟阶段为版本内 garmentId 或 snapshotId。只校验同一用户的已落库版本与条目，referenceImage 不发起下载。模拟同意字段仅校验格式，真实授权核销交由 T。成功 201，mode 为 mock，额度 0，60 秒失效，模拟句柄不能连接供应商。开关设 true 时当前版本返回 503。capabilities.realtime_tryon 保持 false。
- POST /api/v1/realtime-sessions/{id}/heartbeat 和 /connection 校验归属和有效期，不续费或延时。DELETE /api/v1/realtime-sessions/{id} 幂等关闭，其他用户得到 404。
- packages/db/schema.sql 增加身份标记。packages/db/i0.sql 与基础 schema 同事务执行，增量表 look_versions 以 owner_id、look_id、revision 唯一，turn_replies 按会话序号保存快照，realtime_mock_sessions 以复合外键绑定 owner 和版本。SQL 未在真库执行。对话持久化、混合提案写入和采纳属于后续集成。
