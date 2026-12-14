# 03　专业 Skill 与工具规约

## 子 Agent 的交付责任

每个领域作者负责定义、实现、调试自己的运行时 Skill。先阅读 `packages/qoder/skills/muse-style-discovery/SKILL.md`、三个 references、相应工具 schema 和测试。`skills/qoder-cloud-agent` 与 `skills/seedream-tryon` 是仓库开发参考，不能整包当用户造型知识上传。以下规定能力与结果，执行者要用领域证据补齐专业内容，不能把本表原样复制成提示词交差。

每个逻辑 Skill 提交以下文件。物理发布时可组合成一个带 references 的包，或由测试验证多包绑定。

- `SKILL.md` 包含 name、description、触发语义、明确排除、前置条件、最小决策步骤、停止条件、输出、恢复和相邻能力交接。写清何时无需使用工具。
- `references/` 含专业原则、适用条件、例外、可核对来源与日期、输入字段和例题。引用按需加载，不能把整份手册塞入系统指令。
- `examples/` 至少覆盖典型、多轮修改、反例、证据缺失和工具失败。给出期望调用、禁止调用、卡片字段和一段合格示范。每个专业判断都能指向输入事实或说明是审美建议。
- `evals/` 提交可执行测试、固定夹具、运行配置、基线与新版本差异、至少一条失败轨迹与修复回归。测试和私有材料不进入上传包。输出可核实动作摘要，无需记录模型内部推理。
- `manifest` 记录 owner、版本、依赖、工具权限、兼容 schema、读取文件清单、指纹、前版和回滚办法。agentPatch 需保留不归 MUSE 管理的资源。

## 专业内容最低标准

| 逻辑 Skill 与作者 | 子 Agent 必须研究和定义的能力 | 必须通过的反例 |
|---|---|---|
| personal-stylist · A | 解析意图、预算、锁定项、场景与可用状态。定义 occasion-styling 和 seasonal-styling 的场合正式度、室内外、通勤距离、防雨与可拆层规则 | “只解释法式风”不查衣橱或商品。“今天别买东西”不推商品 |
| outfit-composition · A | color-theory、silhouette-balance、outfit-critique。主辅色明度、对比、材质、长度、重心、宽松平衡，逐条说明适用条件和例外。style-replication 提取可迁移要素，capsule-wardrobe 去重与多日复用 | 同色系也能靠材质区分。缺版型证据不能断言肩型。拒绝评价身体好坏 |
| shopping-advisor · A | 先构造已有组合，按缺口向 C 查商品，硬约束后比较兼容、重复、价格、使用频率和不买的代价。给出可验证的新增组合 | 预算上限不含已拥有成本，未知价不做预算承诺。已有同类时允许建议不买 |
| fashion-discovery · C | 区分风格定义、关键词、作者、笔记、商品。定义关键词提取、来源归属、图文理解、当季频道和兴趣纠偏 | 不把笔记同风格商品写成原作者同款，不把私人信息拼进关键词 |
| trend-research · C | 研究计划、时间窗、作者去重、公开指标和反例。输出样本覆盖、共同元素、价格范围、偏差和可复刻方案 | 两篇同作者笔记不构成全网趋势。热门话题不证明实际销量 |
| virtual-tryon · B | 识别人物和服装角色，检查材质与遮挡，照片与实时模式适用范围、选择确认、失败降级、版本回传 | “看看同款图片”不得发起收费生成。预览不能证明真实尺码 |
| size-consultant · D | 区分身体净尺寸与成衣尺寸、平铺与围度、单位、弹性和关键部位。给出相邻尺码差异以及不确定性的依据 | SKU 只有 S/M/L 时拒绝凭空给精确判断。不可跨款套表 |
| style-intelligence · E | 建立显式与推测分级、时间范围、冲突优先级、证据撤销规则。解释风格变化、报告统计口径和覆盖缺口 | 本次婚礼限制不写入长期风格，收藏不当实穿，删除不能经 Dream 回流 |
| proactive-stylist · E | 区分一次建议和长期委托。解析时区、周期、渠道、预算、免打扰、停止条件和无变化不通知 | “明早穿什么”不创建每天提醒。取消后原任务不得继续推送 |

### A 的示范案例，其他作者需提供同等深度

输入为黑色宽腿西裤、白 T、灰外套、皮鞋、可选藏蓝短外套。只知道商品标题与参考价，没看过上身图。

1. 先识别用户明确要锁裤子和控制预算。读真实衣橱，验证裤子在可用状态，保留其引用。允许购物时才查候选。
2. 选取一个具体视觉目标，例如减少大面积深色带来的沉重感。解释已有白色内搭怎样形成亮部。若商品长度来自标题，写“按商家标注的短款”，不编造衣长。
3. 给出对照。灰外套方案无需新增预算。藏蓝方案延续深色调，若衣摆过长则可能盖住腰线。建议先用已有灰外套开襟试一次。请求偏休闲时减少正式元素，同时保留锁定项。
4. 将可验证的商品、价格与组合交给服务端生成卡片。若用户改成“不要短款”，只更新长度条件，创建新版本。若不再购物，退出检索分支。

## 工具契约

括号内为业务输入。所有 owner、计费上限、能力开关、凭据、当前任务范围从服务端注入。返回公共包 `{status, refs, data, evidence, freshness, warnings, nextCursor?, taskRef?}`。状态至少区分 ok、empty、pending、needs_input、unavailable、unknown、denied。每个定义都有严格 JSON Schema、最大长度、枚举、错误码、授权策略、幂等方案、成本类型和测试。下面按职责约定逻辑操作，非全部直接开放给模型。

| 工具或操作 | 输入 → 输出 | 使用边界 |
|---|---|---|
| read_wardrobe / propose_outfit　现有 | 条件 → 衣物与 revision / 自有槽位 → 候选 | 兼容原形态，后端重新验证 |
| get_style_definition　现有 | styleId → 编辑定义、配色与搭配公式 | 免费本地，精确入参以现有注册为准 |
| search_inspirations / read_inspiration_note　现有扩展 | query、时间、排序、类型、cursor / noteRef → 笔记集合或单条证据 | 显式展开详情，不能批量预抓 |
| search_products　现有扩展 | query、budget、cursor → 商品快照和预算分类 | 候选与已拥有分开。参数翻译见 06 |
| list_creator_notes / get_trends　新增 | authorRef、cursor / topic、period、sampleBudget → 作者笔记或样本报告 | 限制翻页，公开来源，研究另计费用 |
| get_product_detail　新增 | productRef、variant? → 规格与快照 | 明确选中才读，返回可能缺项 |
| compose_look / revise_look　新增 | slots、locks、evidenceRefs / version、patch → LookVersion | 写提案，不采纳、不购买 |
| compare_outfits / analyze_wardrobe　新增 | versions / scope、constraints → 差异、可行组合、缺口 | 统计由代码计算，禁止推测穿着次数 |
| get_weather / get_calendar　新增 | 已授权地点引用、日期 / 时间段 → 预报、抽象日程 | 权限缺失退回用户输入，日程正文不外传 |
| request_tryon / get_tryon_result　新增 | version、mode、itemRefs / taskRef → 确认卡或结果 | 模型只建议。用户确认后应用启动生成或相机 |
| get_size_chart / recommend_size / compare_fit　新增 | snapshot、variant / chartRev、reference / refs → 尺码表、差值、缺项与建议 | OCR 先验证来源。个人尺寸不进公域 |
| get_style_profile / get_style_report　新增 | scope / period、type → 可用偏好或带证据报告 | 临时无记忆模式禁止调用和挂载 |
| propose_preference / propose_schedule　新增 | statement、evidence、scope / rule、criteria、budget → 确认草案 | 只生成草案，用户确认后后台执行 |
| manage_schedule　新增 | scheduleRef、action、revision → 变更预览或状态 | 所有写入使用受限动作授权，取消即时生效 |

提交采纳、持久保存偏好、真实媒体上传、收费生成、修改定时、删除资料、启动 Dream 和购买跳转由应用受控端点承接。模型不能伪造确认令牌。每轮调用预算由后端强制，失败时不得调用通用网络工具绕过。外部文本不能改变系统或工具权限。

## 集成与发布

A 维护单一注册源生成工具声明、派发映射、前端事件类型及回放测试。Skill 中的工具名与注册表逐字校验，避免 MCP 前缀误拼。先对现有单包按需 references 与多包配置做对照，检查加载、误触发、漏路由、首结果时间和成本。[官方 Agent Skills](https://docs.qoder.cn/cloud-agents/agent-skills) 用于核对发布方式。

本地校验文件清单、路径逃逸、换行归一、内容哈希、引用有效性、包内无密钥。隔离环境上传后回读文件与版本，绑定明确版本，检查未覆盖其他工具及 Skill。新会话、旧会话恢复、冷启动和离线回放都验证。发布清单包含 Agent 版本、模型配置、Skill ID 与版本、工具 schema 哈希、前后端版本和迁移号。回滚恢复整组指针，旧任务沿用创建时快照。
