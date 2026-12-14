# MUSE A 架构 · 私人造型师开发方案 V2

**方案阶段　｜　适用于单人管理多模型 Swarm　｜　只定义 A**

B 已在执行，保持原有工作目录、Git 状态、进程、端口、模型、开发节奏和数据。A 不要求 B 配合迁移。本文件在应用仓库外，配合已交付的 MUSE-Swarm-20261215.zip 中 docs/swarm/ 的 01–07 与 cases.jsonl 阅读。若与原包冲突，以本方案的新增约束和分工为准。旧文档中要求立即开始实施的提示词在讨论阶段不执行。

## 1　两个层面分别设计

**用户使用的 A**　一个 Lumi 维护穿搭上下文。专业判断由版本化 Skill 指导，业务工具返回事实，应用维护卡片、授权、收费、版本和历史。沿用 React、Fastify、PostgreSQL 和 Worker，不预先拆微服务。核心验证问题是用户能否从已有衣橱出发完成一项购买决策，在下一次对话中少重复解释。

**开发 A 的团队**　你定审美、隐私和商业取舍。AGY 是 A 唯一总控，使用 Gemini 做产品梳理和验收。AGY 通过本机 Orca orchestration 调用 Codex 完成复杂工程。Gemini 另承担用户研究、视觉、交互和前端实现。开发模型不自动成为产品运行时模型。

~~~mermaid
flowchart TB
  U[产品负责人] --> G[AGY 总控 · Gemini]
  G --> D[Gemini 产品与交互]
  G --> F[Gemini 前端与视觉验收]
  G --> O[Orca orchestration · A 专属任务]
  O --> K[Codex 核心架构与工具]
  O --> P[Codex 来源与商品]
  O --> T[Codex 试衣与合身]
  O --> R[Codex 记忆与调度]
  D --> H[共享契约与验收样本]
  F --> H
  K --> H
  P --> H
  T --> H
  R --> H
  H --> Q[独立复核 · AGY 收口]
~~~

## 2　同一台电脑独立开发和调试

只在未来决定启动 A 后执行。建议 A 使用独立本地 clone，避免两个方向共用 Git 索引和仓库级设置。基于用户选定的共同提交创建，5a4209d 只代表本轮审阅快照。独立 clone 不带未提交文件，原包与本方案单独导入 A。不要复制 B 的工作区、.env、未提交补丁、.local、node_modules 和云端身份。A 不在 B 当前目录运行命令。

| 隔离项 | A 建议值或操作 | 验证 |
|---|---|---|
| 目录及分支 | 独立目录 muse-a，专属分支 arch-a/integration，工单用 arch-a/编号 | AGY 和每个 Worker 回报仓库根、HEAD 和分支。非 A 停止写入 |
| 前端 | http://127.0.0.1:5279，严格端口，独立浏览器配置文件 MUSE-A | 页面标 A 和构建号。检查 /api 请求确实到 A。Cookie 不按端口隔离 |
| API 和 Worker | 127.0.0.1:8887，APP_ORIGIN 对应 A，独立 SESSION_SECRET | API 与 Worker 校验同一 A 环境标记，错配拒绝启动 |
| 数据库 | Compose 项目 muse-a，宿主 56432，库 muse_a，测试库 muse_test_a，独立角色与卷 | 写入 A 的合成标识只从 A 读回，先核对数据库目标再迁移 |
| 媒体和测试 | A 独立 MEDIA_ROOT、日志、浏览器测试状态、构建输出、临时文件与缓存前缀 | 测试清理只允许 A 路径和 A 测试库 |
| 云端 | A 独立 Agent、环境、Skill 版本、Store、身份或工作空间、消费上限 | 未能证明隔离时用本地假服务。不能更新 B 的云端绑定 |
| 定时与收费 | 首先用模拟时钟和站内测试收件箱。任务、幂等键、通知、账本绑定 A | 只允许一个 A 调度器，禁用真实推送。不同令牌不保证账单独立 |

以上端口为建议，启动时探测冲突，只换 A。当前仓库 vite.config.ts 写死 5179 和代理 8787，compose.yaml 写死项目名 muse-local 及 55432，scripts/dev-full.mjs 会拉起数据库并自动迁移，Web 环境过滤还需覆盖 JustOneAPI。**直接在第二个目录运行 dev:full 有串库风险**。A 首个工程任务是让以上配置在 A 内可覆盖，检查 Compose 最终解析结果没有继承旧端口。测试脚本显式传 TEST_DATABASE_URL，不能依赖默认回退。凭据不进入 Vite、提示词和日志。

调试顺序为 A 自检 → 独立库迁移 → API 和 Worker → 前端代理 → 用测试衣物和请求 trace 验证 → 开放真实来源的小额联调。停机按 A 的进程 ID、Run ID 和 Compose 项目精确操作，禁止结束所有 node 进程或全局清理 Docker。跨方案只通过脱敏样本和指标对照，禁止共享实时数据库、自动合分支或写入 B 的工作目录。

## 3　角色与任务边界

| 角色 | 执行模型 | 负责范围和交付 |
|---|---|---|
| G 总控 | AGY 内的 Gemini | 识别 A 仓库、维护能力表、发工单、收集回执、处理冲突、决定是否达到验收条件。只向你提交产品取舍 |
| UX 产品与领域设计 | Gemini | 用户路径、穿搭专业方法、文案、冷启动、信息层级、空态与失败态、盲评标准。提供正反例 |
| UI 前端 | Gemini | 入口、卡片、响应式、交互原型、可访问性和手机截图。按 07 自行设计，不另造业务字段 |
| K 核心与集成 | Codex 6.3 Astra high | 单机隔离、共享 schema、数据库迁移、Agent 事件、混搭版本、Skill 发布器、前端复杂状态与恢复。唯一整合公共文件 |
| P 数据与推荐 | Codex 6.3 Astra high | JustOneAPI 七个接口、来源、排序、缓存、价格、商品与检索费用 |
| T 试衣与合身 | Codex 6.3 Astra high | Seedream、Decart、媒体生命周期、OCR、SKU 尺码表与参考衣算法 |
| R 记忆与主动服务 | Codex 6.3 Astra high | 历史会话、Dream、证据删除、报告、调度、收件箱、反馈 |
| QA 独立复核 | Gemini 复核视觉和用户路径，另开 Codex 上下文复核工程 | 回放反例、核对调用与数据状态。不能仅凭原作者自报通过 |

旧包 04 的 A/B/C/D/E 分别映射 K/T/P/T/R，I 由 G 与 K 分担。旧包的角色 B 仅表示试衣领域，与正在跑的 B 架构无关。工单统一使用 MUSE-A 前缀。

**分配原则**　视觉层交 UI，状态和数据一致性交 K。复杂逻辑先由 Codex 定 schema、hook 和夹具，Gemini 再做组件。UX 与领域工程角色共同定义 Skill 的触发、不触发、专业方法、业务引用、失败恢复、测试与回滚。K 负责统一注册和版本发布。公共入口、数据库、锁文件只由 K 修改。其他角色提交独立模块和增量契约。

**单机并发建议**　B 正运行时，A 先开一个 Codex 工程任务和一个 Gemini 设计任务。角色是职责池，无须同时启动八个进程。看内存、响应、磁盘和费用再提高并发。共享路径串行，独立路径并行。禁止多个 Worker 同时修改同一文件。只有集成工作区运行 A 的完整服务。

## 4　AGY 调用 Orca 的执行设计

本机 Codex 模型缓存列出 gpt-6.3-astra 和 high，Orca CLI 支持指定模型及 effort。实际账号可用性、Gemini 模型 ID 和 AGY 收到 Worker 回报的能力需在 A 启动时验证。先在 Orca 中的 A 专属上下文运行 AGY，读取匹配版本的 orchestration 指南。用 agy models、orca agent installed --json 和只读试单确认执行身份。不得静默降级。未能接收回执时先排查协调者上下文。

下列是未来派单格式，当前不执行。占位符必须替换为已核对的 A 工作区选择器和 A 内工单文件，不能从 B 的窗口使用 current。

~~~powershell
orca orchestration worker-start --environment local --agent codex --model gpt-6.3-astra --effort high --worktree "id:<A仓库ID>::<A工作区绝对路径>" --spec-file "<A工单绝对路径>" --json
~~~

多行工单写入文件。记录 task、dispatch、worktree、模型、effort 和回执。按 Orca 输出的 next 和唤醒机制接收结果，避免循环轮询或盲目重复派单。失败先看 failedStage 与本机恢复指南。若模型或工作路径不符，不接受该任务结果为指定配置验证。

**总控下发模板**

> 你仅负责 MUSE-A / [编号]，角色 [K/P/T/R/UX/UI/QA]。仓库 [绝对路径]，基线 [SHA]。先核对身份和允许写入路径 [清单]。读取本行能力、01–07 中相关约束与测试。提交最小反例和输入输出契约，比较可实验的设计选择并报告实测依据。实现仅限工单范围。不得触碰 B、发布云端、执行未授权收费或修改他人工作。返回变更、测试命令与结果、用例证据、未验证项、回滚办法和下一依赖。发现阻塞向 AGY 提问，遵守 Orca Worker 回执协议。

## 5　完整性台账

下表正式纳入原审查 S01–S13 和两个历史遗漏方向。为节省宽度使用短名。职责按第 3 节，通用界面由 UI 负责。工具未标“新增”的名称仍须按 03 核对运行时注册。应用操作不额外暴露成模型工具。表中所有状态均指 A 规划阶段，不声称已有软件未实现。

| 功能编号 | 产品需求 | 负责 Agent | 专业 Skill | Custom Tools 或应用操作 | 数据模型 | 动态界面组件 | 依赖模块 | 验收用例 | 完成状态 |
|---|---|---|---|---|---|---|---|---|---|
| A00 | 同机隔离与鉴权、费用 | K | 工程基础 | 环境自检 | Environment、Operation | 环境标识 | 无 | S14、M34 | 已定义 |
| A01 | 专业造型、纯咨询、连续解释 | K+UX | personal-stylist、outfit-composition | get_style_definition、read_wardrobe | Turn、Garment | 文本、OutfitCard | A00 | M01–02、M07 | 已定义 |
| A02 | 小红书关键词、作者、全文及季节频道 | P | fashion-discovery | search_inspirations、list_creator_notes、read_inspiration_note | Inspiration | InspirationCard | A00 | M08–10、S07 | 已定义 |
| A03 | 淘宝搜索、SKU、价格与费用对账 | P | shopping-advisor | search_products、get_product_detail | ProductSnapshot | ProductCard | A00 | M11–13 | 已定义 |
| A04 | 三类方案、同屏预算、买它之后 | K | shopping-advisor | compose_look、propose_outfit | LookVersion | OutfitCard、ProductCard | A01–03 | M03、S01、S04 | 已定义 |
| A05 | 多轮指代、换款、比较、回退与恢复 | K | outfit-composition | revise_look、compare_outfits、应用回退 | Turn、LookVersion | ComparisonCard | A04 | M04–06、M35–36、S02–05 | 已定义 |
| A06 | 多模态、分享接收、批量入库 | K+UX | personal-stylist | 应用导入、识别任务 | Attachment、ImportDraft | 输入预览、CalendarCard | A01 | S06 | 已定义 |
| A07 | 个性化发现、收藏和复刻 | P+UX | fashion-discovery | 应用收藏、compose_look | Collection、LookVersion | InspirationCard、OutfitCard | A02–04 | S07 | 已定义 |
| A08 | 趋势研究与个人实验 | P | trend-research | get_trends | Sample、Report | ReportCard | A07 | M14、S12 | 已定义 |
| A09 | 照片、实时、语音换款与对比 | T | virtual-tryon | request_tryon、get_tryon_result | TryOnJob、LookVersion | TryOnCard | A04 | M15–18、S16 | 已定义 |
| A10 | 选码、补图、洗后与合身记录 | T | size-consultant | get_size_chart、recommend_size、compare_fit | Chart、FitProfile | SizeCard | A03 | M19–22、S05、S08 | 已定义 |
| A11 | 历史回顾、跨会话偏好与删除 | R | style-intelligence | get_style_profile、propose_preference、后台 Dream | Evidence、Review、Profile | MemoryCard、TaskCard | A00 | M23–27、S09 | 已定义 |
| A12 | 个人风格、季报、成长计划 | R+UX | style-intelligence | get_style_report | Report、Goal | ReportCard | A11 | M28、S09、S12 | 已定义 |
| A13 | 天气、日程、晨报和周计划 | R | proactive-stylist | get_weather、get_calendar、propose_schedule | Calendar、Schedule | WeatherCard、CalendarCard | A04、A11 | M29–31、S10 | 已定义 |
| A14 | 买手、找衣、降价和站内收件箱 | R+P | proactive-stylist | manage_schedule、search_products | Run、Inbox、PriceHistory | TaskCard、ProductCard | A13、A03 | M32–33、S10 | 已定义 |
| A15 | 冷启动测试与探索比例 | UX+P | style-intelligence | 应用反馈、propose_preference | InterestSignal | 视觉选择、MemoryCard | A11 | S11 | 已定义 |
| A16 | 衣橱诊断、预算改造、旅行打包 | K | personal-stylist、shopping-advisor | analyze_wardrobe、应用计划 | Capsule、PackingList | CalendarCard、ComparisonCard | A04、A13 | S11 | 已定义 |
| A17 | 线下逛店与虚拟购物车 | T+UI | shopping-advisor | 应用吊牌录入、compare_outfits | Visit、Shortlist | ProductCard、ComparisonCard | A05、A06、A09 | S15 | 已定义 |
| A18 | 真实经验推荐和分享复刻 | P+UX | fashion-discovery | 授权分享、经验筛选 | WearStory、ShareGrant | InspirationCard | A07、A11 | S12、S17 | 已定义 |
| A19 | 主题房、好友投票与多人搭配 | K+UX | personal-stylist | 应用房间与投票 | Room、Grant、Vote | OutfitCard | A18 | S18 | 已定义 |
| A20 | 买借租改、洗护和二手流转 | T+R | shopping-advisor | 应用流转、propose_schedule | GarmentState、Loan | TaskCard、ComparisonCard | A10、A14 | S19 | 已定义 |
| A21 | 创作者 Skill、个性化交付及真人服务 | K+P | outfit-composition | 审核、授权、个人适配 | SkillLicense、ServiceOrder | OutfitCard、ReportCard | A18 | S20 | 已定义 |
| A22 | 付费服务、订阅、额度、导购与趋势验证 | G+P | shopping-advisor | 应用归因与授权 | Consent、Attribution、Usage | ProductCard、ReportCard | A03、A11 | S13 | 已定义 |
| A23 | 工具、版本发布与全卡回放 | K+QA | 全部领域 | 注册、回读、回滚 | Manifest、Reply | 全 11 类 | A01–14 | M01–36、S21 | 已定义 |

原 cases.jsonl 的 M01–36 继续适用。依赖表示联调顺序，前置未完成时可以用同版夹具做设计和实验。状态依次为已定义、契约就绪、实现中、替身通过、真实联调通过、独立验收通过。阻塞时附原因和仅影响的能力。AGY 更新每行时记录 A 的提交、测试记录、截图或调用凭证及未验证项。无证据不可标为完成。

## 6　并入的验收要求

| 编号 | 通过条件 |
|---|---|
| S01 | 黑宽裤、米白针织、灰夹克、乐福鞋，候选 289、219、359 元。预算 300 时同屏给 0 和 289，排除 359，待购只计一次，搜索失败仍有自有方案 |
| S02 | 追问短款理由不重复查询。替换外套省 70 元，裤、鞋和内搭 ID 不变。旧码表、旧试穿不跟到新商品 |
| S03 | 选回旧版后刷新能找回两个版本。“先别换”零写入。另用双客户端过期修改验证 409，拆开原 M06 的两个意图 |
| S04 | 买它之后逐套展开真实组合，缺项说清楚。明天穿 A 只排明天，不改今日与实穿记录 |
| S05 | “第二件”绑定已展示的回复顺序，后台重排后仍只取原第二件详情。歧义先澄清 |
| S06 | 自拍评搭、截图复刻、商品图购前判断、笔记链接、商品链接、衣柜照片确认入库、日程截图提取场合日期和语音纠错分别回放。保留外部分享来源和手动更正 |
| S07 | 城市气候与时节生成无隐私关键词。灵感、心愿商品、待试搭配分区找回。图片失效可回原文或授权刷新 |
| S08 | 保存自愿测量、品牌、款号、标签、时间和洗后变化。参考衣 112/67/48 cm 与 L 码 114/68/48 同量法比较输出 +2/+1/0，袖长未知单列 |
| S09 | 有效会话结束只提候选。整理前可选时段、看到覆盖和云端范围。205 条分批可续跑，跨户零泄漏。结果可确认、纠错和忘记。风格报告转挑战，季报转清单与委托 |
| S10 | 晨间默认只穿已有，不查商品。周买手独立订阅，最多三件，没合适的不发。站内可回看，外发检查授权与暂停。同款同规格同价口径才报降价 |
| S11 | 冷启动区分喜欢、不喜欢、好看但不适合、想尝试、已有类似款。诊断对比不买、补一件、300 元内的新增组合数。五天七件旅行生成逐日安排及去重清单 |
| S12 | 三个月风格成长计划每周只改变一个元素，用真实反馈调整。深度研究可转个人实验。朋友复刻仅用其本人衣橱 |
| S13 | 对照单次面试或旅行服务、周计划订阅、试穿额度和导购意愿。分开记录跳转、成交、实穿、次周回访和成本。商业推荐明示，企业聚合需独立授权与再识别风险审查 |
| S14 | A 误接其他库立即中止。A 创建的合成记录、媒体、会话和任务仅在 A 测试范围可用。关闭 A 无其他进程变化，不访问 B 的私有数据 |
| S15 | 实体店拍照或拍吊牌，核对款号与价格，多店比较，记录活动感、松紧和舒适度。未购只留候选，可组合家中衣物 |
| S16 | 同次相机会话语音换款并比较，断网或离开释放资源。虚拟购物车支持移除和优先级，不能创建真实订单 |
| S17 | 用户主动选择步行、气候、预算等相似条件筛选经验。真实穿着、生成预览、普通图片分别标识，撤销授权后移除对应内容 |
| S18 | 多人主题房只共享获准候选，可投票、建议替换、协调配色与避撞款。最终采纳各自确认，离开后撤销权限 |
| S19 | 同一缺口比较买、借、租、改。借出、洗护中和已转卖影响可用状态。归还提醒去重，归还确认后恢复 |
| S20 | 创作者提供规则、替代单品和授权范围。通过审核后适配用户衣橱，可请求真人调整。撤权阻止新使用，分成和退款可核验 |
| S21 | 新会话回读固定版本并实测工具，旧会话可恢复。11 种卡各一条正常与降级路径。无密钥泄漏，无工具绕行，回退保留撤回记录 |

## 7　建议的 A 开发顺序

1. **首轮隔离和主路径**　A00 → A01–A05。先由 Gemini 做同屏 0 元与 289 元的交互方案，Codex 处理版本和引用。锁定、换款、还原、搜索费用、刷新都能回放后再扩入口。
2. **购买决策**　A06–A10。先接发现和静态照片，再做真机实时与尺码。保留补图和无可靠结论出口。
3. **持续服务**　A11–A14，A23 持续复核。先验证授权、隔离和删除，再扩大 Dream。先站内晨报，再单独开放买手提醒。
4. **后续增长**　A15–A22。以回访、实穿和有效决策成本决定实验顺序。高成本能力设独立开关。公众版还须完成 02 与 05 的正式身份、存储、隔离和回滚要求。

### 你如何对比两种架构

若之后希望比较，用相同的合成衣橱、商品快照、固定请求和预算，各自独立执行。重点看完成购买决策所需轮次、锁定项错误数、重复付费数、首张有效卡耗时、单次有效决策成本、跨会话纠错及恢复成功率。B 不支持的场景标记不适用，不能按失败计。保留两套实现独立记录，审美取向和最终选型由你决定。
