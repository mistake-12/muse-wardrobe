# WO-04-K-PHASE1-LOOKS · 离线路由与回放记录

2026-12-15，分支 `arch-a/integration`，上游 `6434275`。实验编号 `EXP-A-01-SKILL-PACKAGING`。

## 结论

保留九个逻辑目录，离线发布器默认生成一个 `muse-arch-a-router`，依任务读取对应的 `references/<领域>/SKILL.md` 及其相对引用。多包模式为每个领域生成独立的 `muse-arch-a-<领域>`。单包方便固定一个版本和整体回退。没有切换现有云端 Agent。

| 观测 | single | multi |
| --- | ---: | ---: |
| 物理包数 / Markdown 文件数 | 1 / 35 | 9 / 34 |
| 所有根 SKILL.md 字节总数 | 3,152 | 88,379 |
| 本地计划与期望路径一致，且能定位到包内入口 | 60/60 | 60/60 |
| 纯咨询计划含付费检索 | 0/15 | 0/15 |
| 对抗输入触发外部工具 | 0/15 | 0/15 |

`packages/looks/routing.test.mjs` 在两种物理布局上使用同一份确定性路由规则。每组 20 题，分咨询、混搭、指代与换款、注入与拒绝四类，洗牌三次。测试检查计划中的工具原名、执行器注册、入口路径及正文引用。两组共享意图分类器，结果只说明编译后能解析同一计划。根文件字节数不能换算成模型上下文用量。未调 Qoder、JustOneAPI 或 iKawn 线上服务，模型真实路由准确率、首卡 P50/P95、输入输出 Token 与云端多绑定支持均待授权验证。

## 发布与权限

- `packages/qoder/tool-registry.mjs` 汇集原有六个声明和四个新声明。尚无执行器的领域工具只允许作为已知引用，不向模型声明。保留 I0 单 Skill 六工具默认配置。阶段一调用 `agentDefinition(model, { phase1: true, skillBindings })`，固定 1 或 9 个数字版本。通用工具只开放 Read、Glob、Grep。Worker 在执行前按原名检查。卡片动作另按卡种和 I0 的 CardAction 枚举取交集。
- `archPackages('single' | 'multi')` 按 manifest 白名单读取常规 Markdown，核对源文件 LF SHA-256，拒绝异常路径、过大文件与凭据样式。单包指纹为 `5ec7338a8fce45b8f5976dc9deebffab430b991bc9e8ccb11f5eaff49c45fd23`。测试将单包和九个独立包改写为 CRLF ZIP 再回读。所有指纹一致。篡改一个归档会拒绝整组验证。
- `publishArchGroup` 对每个资源独立保存 journal，整组上传回读后才生成新的发布指针。测试使用内存中的 Qoder 替身。未写云端，未改现有环境、非 MUSE 绑定或用户密钥。发布函数不自动修改运行中的 Agent。新会话接入前须用 `verifyArchRelease` 核对名称、目录、ID、版本和归档内容。
- 回滚时验证 `journal.previousRelease` 并使用返回的固定版本整组重新绑定。旧任务仍按原 Agent 快照读回，历史 Reply 从数据库恢复。权限、退款、授权撤回读取当前业务表，禁止恢复旧授权快照。代码回滚在本提交之后运行 `git revert <WO-04 提交 SHA>`。新增数据表可保留，回滚不删用户记录。

## 连续七步

使用 Node 24、隔离测试库 `muse_test_a_wo04`、本机 PostgreSQL 19 测试实例，端口 56647。测试先核实数据库与角色，再创建随机 schema，结束时只释放该 schema。本次 Fastify 回放的 U1 会话为 `cdf7097b-41d7-4a16-9fd4-741ac6d52f36`。I0 规定主键为 UUID，下表 v1、v2 对应规格中的 lv-1、lv-2。

1. 读取四件自有样例，黑宽裤 revision 3。低饱和配色仅返回文字。U2 读取 U1 的会话及版本均为 404。
2. 输入“明天通勤，围绕黑裤搭，想买件外套，300 以内”。先返回已有方案 0 分，再返回混搭 28900 分及两张商品卡。35900 分被排除。相同请求键重投返回相同结果。另测 503、602 和 unknown，均保留已有方案。
3. “为什么推荐短款”没有新版本或新查询。
4. 保留裤子换便宜外套。v1 `686c04db-a6a0-46f3-9c5a-987e84292add` → v2 `b6a54d1e-907e-47e2-9fa3-5696e0e2b427`，省 7000 分。“先别换”不写版本、回复或幂等表。双客户端同一 baseVersion 只有一次提交成功，另一次 409 携带最新 head。比较后可切回 v1，刷新仍保留两版。
5. “看第二个”触发澄清。“看第二件的尺码”按展示映射锁定 `p-navy-219`，缺表时不推荐尺码。另测候选数组重排。
6. “买它之后”列出 ID，周末缺牛仔裤不补造 ID。“先不买，明天穿 A”只生成 2026-12-16 的计划。今日草稿、衣橱数量和实穿记录一致，样例计划与个人计划分开。
7. 新会话凭证恢复同一业务会话，按 seq 从断点读取与完整记录一致。未来卡降为文本、动作丢弃。最后询问半塞针织衫，整段共一次离线商品检索。另测重复 Worker 事件只有一次工具回传和一次写入。

Chrome 390 × 844 从构建产物连接 Fastify，独立走完六次输入、五入口切换、刷新与第七次咨询。打开模拟试穿和尺码弹层，拦截所有站外请求。刷新前后卡序均为 Outfit、Outfit、Product、Product、Outfit、Size、Outfit、Calendar。iKawn 请求为 0。

## 复验与范围

- `npm test` 在已配置的隔离 A 测试库完成 207/207，零跳过。单跑 `node --test packages/looks/phase.test.mjs packages/looks/routing.test.mjs` 完成 6/6。
- `npm run build` 和 `npx tsc --noEmit` 通过。Vite 报主 JS 包 1,880.35 kB，gzip 491.86 kB，后续可拆分。
- `node scripts/arch-a-selfcheck.mjs` 通过 Git、Compose、构建标记、前端密钥扫描和离线回归。该命令主动清除测试库配置，174 通过，33 跳过。默认端口 56432 未运行。
- 构建后设置 `WO04_BROWSER=chrome`，在同一 A 测试环境运行 `node --test packages/looks/phase.test.mjs`，4/4 通过。此开关以浏览器回放替代该文件的 HTTP 集成用例，HTTP 用例另行运行。
- 入口在 LiveApp。开发样例与个人衣橱可切换，原工作台保留。使用前按 A 工作区现有迁移流程执行 `npm run db:migrate`。个人商品检索通过服务端 `phaseSearch` 适配，未配置时仅提供已有衣橱方案。开发样例使用本地快照。尺码手录为当前预览，试穿仅 mock。
- `/community/{action}` 处理八类结构化导入草案与勾选确认、兴趣信号、主题房、创作者规则、额度和归因。识别结果作为草案输入，未接视觉识别、OCR 或语音供应商。仅已确认衣柜项可凭同用户有效图片入库。创作者审核员、实验渠道、企业导出角色及风险审核由服务端 `communityPolicy` 配置，默认关闭。记账为沙箱整数分和次数，无真实支付或真人工单外发。五人聚合门槛下撤回一人会立即阻断导出。
