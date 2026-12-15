# MUSE 2.0 · 产品定义与编辑级移动体验设计规格

> **状态**：MUSE 2.0 架构与体验基线（分支 `feat/muse-2.0`）  
> **单一事实来源**：领域校验 [`packages/domain/muse2.mjs`](../packages/domain/muse2.mjs) · 前端共享类型 [`src/types/muse2.ts`](../src/types/muse2.ts) · API 契约 [`docs/contracts/openapi.json`](contracts/openapi.json) · 系统规格 [`docs/SPEC.md`](SPEC.md)

---

## 1. 产品定位与核心原则

MUSE 2.0 从“手选电子衣橱 + 单轮搭配建议”演进为**拥有长期记忆、多模态理解与主动服务能力的私人 AI 造型师（Lumi）**。运行时坚持**单一 Lumi 主 Agent + 9 领域 Skills + 21 共享 Custom Tools + 独立后端规则与账本**，同时扮演五个角色：

| 角色 | 核心用户价值 | 对应模块与能力 |
|---|---|---|
| **私人造型师** | 今天穿什么、怎么穿出比例与设计感 | 混合衣橱 3 阶方案（稳妥 / 突破 / 进阶）、局部修改、9 步造型推理 |
| **时尚买手** | 最近流行什么、这件值不值得买 | JustOneAPI 小红书 × 淘宝融合卡、衣橱增益、买它之后、时尚深度研究 |
| **试衣与尺码顾问** | 穿在我身上好不好看、该选哪一码 | 3 模式虚拟试衣间（Seedream / iKawn Mirror / 多套对比）+ 三档案尺码顾问 |
| **风格研究员** | 我的风格 DNA 是什么、审美如何演进 | 五层记忆、重新认识我 Dream、Style DNA、季节穿搭报告、3 个月成长计划 |
| **生活助理** | 不用每天从零想穿搭、替我盯预算单品 | 07:00 每日简报、每周买手、长期商品委托、智能旅行打包、衣橱体检 |

### 不可破坏的产品事实边界（Invariants）
1. **金钱严格使用整数分（`整数分` / `*_fen`, `CNY`）**：禁止浮点累加；商品价格缺失保持 `null` 并返回 `cost_complete: false` 与 `known_subtotal_fen`，绝不把未知价当 0 元。
2. **商品 ≠ 已拥有**：淘宝候选商品 `owned` 恒为 `false`，预览、试穿、收藏、跳转都不自动入库；仅用户确认购买并手动/核对入库后才转为 `Garment`。
3. **视觉试穿 ≠ 尺码承诺**：Seedream / iKawn Mirror 试穿画面仅用于审美与风格判断；真实松紧、肩宽、袖长由 `FitProfile` + `SizeCard` 独立计算，缺尺码表时明确提示并允许补图。实时试衣默认进入 **Safe Preview（安全预览/零额度消耗模式）**，仅在用户主动开启「开启真实 iKawn 实时推理（消耗额度）」二次确认后才请求服务端签发短期会话。
4. **显式偏好 > AI 推测**：`StyleProfile` 严格区分 `explicit`（用户明确陈述）与 `inferred`（附带证据与置信度的待确认观察）；任何推测不得静默覆盖显式偏好，被撤回的记忆立即屏蔽。
5. **所有私有资源 Owner 严格隔离**：从服务端 `muse_session` 获取 `owner_id`，越权统一返回 `404`；公开/演示模式清晰标注「示例数据」，绝不把未配置的云端能力伪装成已真实执行。

---

## 2. 视觉美学与 Lenso 移动编辑体系

基于现有 `src/Application.tsx`、`src/LiveApp.tsx`、`src/today.css`、`src/styles.css`、`src/conversation.css`、`src/live.css` 和 `src/components/MobileChrome.tsx`，MUSE 2.0 延续并升华**安静、克制、触感清晰的编辑杂志风（Editorial Lenso Craft）**：

| 设计维度 | MUSE 2.0 规范（继承并统一现有 Token） | 严禁项 |
|---|---|---|
| **色彩体系** | 主墨色 `--ink: #242224`；纸白 `--paper: #ffffff`；暖石卡面 `#f8f7f5` / `#f7f6f5`；极细分割线 `--line: #eae7e7`；次要说明 `--muted: #777477`；唯一编辑酒红点缀 `--accent: #7b283c` + 浅霞底 `--accent-soft: #f6eff1`；已拥有标签暖灰 `#f4f2f2`；待购/增益标签使用克制酒红或深墨色 | 禁止通用 AI 紫色渐变、霓虹发光、重阴影 SaaS 弹窗、高饱和糖果按钮 |
| **排版层次** | 品牌字标 `muse.`、页面大标题、Style DNA、`LOOK 01` 使用衬线体（`Georgia, 'Playfair Display', 'Songti SC', serif`）；正文、价格、尺码矩阵、标签使用清晰无衬线体（`-apple-system, 'PingFang SC', 'DM Sans'`），数字表格开启等宽对齐（`font-variant-numeric: tabular-nums`） | 禁止正文过小看不清（手机端输入框保持 `16px` 防 iOS 缩放） |
| **导航与弹层** | 保留 `@lenso/ui/tab-bar` 液态玻璃底栏（5 个一级入口：`今日 / 发现 / Lumi / 衣橱 / 我的`），居中强调 `Lumi`；跨页任务使用 `@lenso/ui/sheet` 圆角抽屉（`28px 28px 0 0`） | 禁止把二级功能平铺成拥挤入口或破坏安全区 `env(safe-area-inset-bottom)` |
| **卡片与反馈** | 每张 Generative UI 卡片遵循「1 条结论 → 可验证证据 → 1–3 个结构化动作按钮」的杂志信息卡片结构；桌面端保留 390–414px 精致手机框预览，移动端全屏零溢出 | 禁止死按钮、裸 JSON 露出、无图卡片塌陷、仅靠颜色区分状态 |

---

## 3. 六大共享业务对象（Six Shared Business Objects）

后端校验见 [`packages/domain/muse2.mjs`](../packages/domain/muse2.mjs)，前端契约见 [`src/types/muse2.ts`](../src/types/muse2.ts)，API 契约见 [`docs/contracts/openapi.json`](contracts/openapi.json)。

| 对象 | 核心字段与状态 | 跨模块协作语义 |
|---|---|---|
| **1. `Garment`** | `id`, `owner_id`, `image_asset_id`, `category(coat/top/bottom/shoes/bag)`, `color/material/garment_kind`, `brand/style_code/label_size`, `measurements`, `fit_notes`, `wash_notes`, `purchase_price_fen`, `lifecycle_state(active\|care\|idle\|archived)`, `wear_count`, `last_worn_at`, `care_alert`, `is_reference_garment`, `source`, `revision` | 衣橱事实源；`care`（洗护中）与 `archived` 不进入当日穿搭方案；标记为参考衣后自动供 `SizeConsultant` 使用 |
| **2. `Product`** | `id`, `platform('taobao')`, `external_id`, `title`, `sku_summary`, `price_fen(整数分\|null)`, `currency('CNY')`, `price_basis(page\|list\|promotion\|sku\|unknown)`, `image_urls`, `url(安全白名单)`, `shop(name/is_tmall/sales_text)`, `sponsored`, `wardrobe_gain(matched_garment_ids, unlocked_outfit_count, combinations, duplicate_warning)`, `queried_at`, `owned(false)` | 统一封装 JustOneAPI 淘宝搜索/详情快照；跨 Discover、Lumi、Fitting Room、Size Consultant 传递同一 `Product` |
| **3. `Outfit` (`LookVersion`)** | `id`, `revision`, `parent_revision`, `scene`, `tier(safe\|breakthrough\|advanced)`, `items[{slot, source(owned\|wishlist\|candidate_product), ref_id, locked, price_fen}]`, `added_budget_fen`, `known_subtotal_fen`, `cost_complete`, `unlocked_combinations_count`, `unlocked_evidence[]`, `after_buying`, `rationale`, `tradeoff`, `styling_tip` | 不可变搭配版本；修改单件时保留锁定槽位并递增 `revision`；全部 `owned` 且可穿时才允许采纳写回今日草稿 |
| **4. `StyleProfile`** | `revision`, `base_profile(city/scenes/commute/budget)`, 5 层 `memories[{layer, kind(explicit\|inferred), scope, status, statement, evidence_refs, confidence}]`, `style_dna[{id, label, score 0..100}]`, `representative_palette[]`, `signature_garments[]`, `common_formulas[]`, `seasonal_report`, `growth_plan`, `last_dream_at` | 五层记忆合成体：`base_profile / explicit_preference / behavioral_memory / wear_feedback / inferred_cognition`；支撑 Dream、风格报告、冷启动测试与 Discover 排序 |
| **5. `FitProfile`** | `revision`, `body_measurements(height/weight/shoulder/chest/waist/hip/inseam/arm)`, `fit_preference`, `reference_garments[{brand, style_code, label_size, measurements_cm, wear_impression, wash_notes}]`, `product_size_charts`, `size_recommendation(M/L/XL matrix + cm deltas + confidence + missing_fields)`, `fit_feedback[{tags, notes, recorded_at}]` | 三档案合身数据库；所有尺寸先归一到 `cm`，禁止人体围度与服装平铺半围直接相减，缺失维度明示 `未知` |
| **6. `AgentTask`** | `id`, `type(styling/tryon/deep_research/realtime_tryon/dream_review/wardrobe_diagnosis/size_recommendation/travel_packing/proactive_*)`, `status`, `stage`, `progress`, `last_event_seq`, `confirmation_required`, `confirmed_at`, `schedule_id`, `cost_ledger`, `reasoning_stages`, `reply_envelope`, `result`, `error`, `question` | 统一异步任务与主动委托执行状态，支持 SSE 断线恢复、取消意图、费用账本与用户二次确认 |

---

## 4. 五大一级入口 + 全局共享工作区信息架构

```text
MUSE 2.0 底部液态玻璃导航（5 Primary Tabs）
├── Tab 1 · 今日 Today
│   ├── 07:00 Lumi 每日穿搭助理（天气/降雨麂皮提醒/下午日程/一键就穿这套）
│   ├── 三场景互动搭配画布（轻松日常 / 周末漫步 / 见面时刻，保留单件换衣与整套编辑）
│   ├── 一周穿搭日历（可折叠 7 天排期 + 智能旅行 5 天 7 件胶囊打包入口）
│   └── 待反馈事项（1-tap 实穿舒适度与合身反馈芯片）
├── Tab 2 · 发现 Discover
│   ├── 五分区：为你推荐 | 当季流行 | 风格频道 | 逛商品 | 收藏（灵感/心愿商品/待试搭配）
│   ├── 「今天想探索多远？」交互滑块（0..1 动态重算六因子权重并重排内容流）
│   ├── 小红书内容 × 淘宝商品融合穿搭卡（可点击 ○ 外套/内搭/裤子 热点 + 来源作者 + 已有匹配 + 混搭复刻）
│   └── 「衣橱增益」可验证证据抽屉（展示具体 N 套新穿搭组合与「买它之后」入口）
├── Tab 3 · Lumi Agent（居中主入口）
│   ├── 9 步造型推理进度条 & Fashion Deep Research 异步研究横幅
│   ├── 11 种 Generative UI 动态交互卡片流（支持 3 阶方案 & 买它之后展开）
│   ├── 场景快捷启动芯片（明天见客户三套方案 / 黑色西裤买它之后 / 山系深度研究 / 东京5天7件 / ≤¥500深棕皮衣委托）
│   └── 多模态与「从外部应用分享给 MUSE」输入器（8 种多模态输入 + 语音）
├── Tab 4 · 衣橱 Wardrobe
│   ├── 数字衣橱网格 + 私有图片上传 + 批量录入（Batch Closet Intake）抽屉
│   ├── AI 衣橱诊断体检（品类均衡 / 重复预警 / 难搭单品 / 基础缺口 / ¥300 预算最大化改造方案）
│   ├── 衣物生命周期管理（可穿 active / 洗护中 care / 闲置待激活 idle / 已收纳 archived + 实穿次数）
│   └── 直达「个人尺码档案」与参考衣维护
└── Tab 5 · 我的 Profile
    ├── YOUR STYLE DNA 风格档案（5 维风格分布、5 色代表色板、代表单品、高频公式）
    ├── 五层记忆管理（明确偏好 vs 观察推测 待确认）+ 「重新认识我」Dream 全历史整理
    ├── 季节穿搭报告（实穿统计 / Top 5 / 买了没穿 / 最高价值单品 / 下季过渡建议）
    ├── 3 个月个人风格成长计划（Week 1 → Month 3 阶段追踪）
    ├── AI 风格人格测试（5 态滑卡冷启动 StyleProfile）
    └── 主动服务：长期委托 & 定时任务中心 + 好友协作穿搭分享卡

Global Shared Overlays（五处入口均可携带上下文一键打开，关闭即回原位）
├── 1. 虚拟试衣间（3 Modes）：[高清照片 Seedream] | [实时试衣 · iKawn Mirror（Safe Preview 默认 + live.set({ referenceImage, prompt }) 连续换装 + 虚拟购物车）] | [多套对比]
├── 2. 个人尺码顾问（Size Consultant）：身体档案 + 最合身参考衣 + M/L/XL 差值表 + 买后合身反馈
└── 3. 商品详情 & 「买它之后」抽屉：价格口径 + 店铺 + 衣橱增益证据 + 跳转淘宝
```

---

## 5. 十一种 Generative UI 动态卡片规格（11 Cards）

所有卡片包裹在统一 `LumiReplyEnvelope`（`schemaVersion: 1`, `blocks: [text | card]`）中，前端在 `src/generative/` 通过判别联合 `card.type` 渲染，并统一回调 `onAction(action: GenerativeCardAction)` 驱动下一轮对话或打开全局工作区。

| # | 卡片类型 | 触发工具 / 场景 | 核心展示内容 | 标准结构化动作 (`GenerativeCardAction.id`) |
|---|---|---|---|---|
| 1 | **`OutfitCard`** | `create_outfit`, `revise_outfit`, `propose_outfit` | 支持单套及 3 阶切换（`稳妥方案·纯衣橱` / `风格突破方案` / `进阶方案·混合搭配`）；每槽标明 `已拥有` 或 `¥169 候选`；展示推荐理由、取舍、新增预算（整数分格式化）、可搭衣橱单品数、可展开 **「买它之后」** 组合画廊 | `try_on`, `after_buying`, `swap_item`, `toggle_lock_slot`, `adopt_draft`, `open_product`, `save_look` |
| 2 | **`ProductCard`** | `search_products`, `get_product_detail` | 淘宝商品图、标题、店铺/天猫标识、参考价与价格口径、重复单品提醒或 **「衣橱增益 +N 套新搭配」** 徽章、查询时间 | `after_buying`, `check_size`, `try_on`, `add_to_fitting_room`, `open_source` |
| 3 | **`InspirationCard`** | `search_inspirations`, `read_inspiration`, Discover 融合流 | 小红书封面图 + 可交互单品热点标点（`○ 外套 / ○ 内搭 / ○ 裤子`；无定位证据时自动回落为底部结构化清单）、作者与原文链接、「你已拥有其中 N 件相似单品」提示、混合复刻单品条（`¥299 + ¥0 已有 + ¥159`） | `replicate_wardrobe`, `try_on`, `ask_lumi`, `open_source`, `open_product` |
| 4 | **`ComparisonCard`** | `compare_outfits`, `compare_fit` | 多套搭配或候选商品并排对比（价格与口径、衣橱增益、衣橱重复检查、场景通用度、Lumi 结论与推荐项）；价格口径不同不计算差价 | `adopt_draft`, `try_on`, `check_size`, `open_product`, `ask_lumi` |
| 5 | **`TryOnCard`** | `create_tryon`, `get_tryon_result`, `open_realtime_tryon` | 照片试穿或实时截图效果、前后/多套切换、来源标签与草稿过期提示、底部诚实声明「视觉生成仅供审美参考，松紧合身度请结合尺码卡片判断」 | `ask_lumi`, `compare_items`, `check_size`, `save_look`, `try_on` |
| 6 | **`SizeCard`** | `get_size_chart`, `recommend_size` | 推荐尺码标题（如「建议选择 L 码」）、M / L / XL 尺寸矩阵（胸围 / 衣长 / 肩宽 / 袖长）、与最合身参考衣厘米差值（`+2cm / +1cm / 相同 / 未知`）、预计上身效果（`正常偏宽松`）、可信度徽章（`较高`）、购后反馈芯片 | `submit_fit_feedback`, `add_to_fitting_room`, `open_source`, `ask_lumi` |
| 7 | **`WeatherCard`** | 07:00 晨报 / 天气穿搭查询 | 城市与温差（`12–19°C · 下午可能有小雨`）、日程感知（`下午有一个项目汇报`）、材质护养提醒（`今日不建议穿麂皮鞋`）、推荐搭配缩略条（支持无天气授权时手动改温度） | `wear_outfit`, `swap_item`, `try_on`, `ask_lumi` |
| 8 | **`CalendarCard`** | 一周衣历 / 智能旅行打包 | 7 天逐日穿搭排期（场合、天气、衣物可用冲突、已确认态）；旅行模式显示 **「东京 5 天 · 仅带 7 件行李」** 胶囊打包勾选清单与单品复用次数 | `select_calendar_day`, `adopt_draft`, `swap_item`, `ask_lumi` |
| 9 | **`ReportCard`** | Fashion Deep Research / AI 衣橱诊断 / 季节报告 / 趋势简报 | 深度研究显示风格定义、采样量与时间窗、社区样本、核心单品、价格带、衣橱匹配、推荐买品与定制搭配；衣橱诊断显示品类均衡、重复/难搭警告与 **「¥300 预算改造方案」** | `start_deep_research`, `open_diagnosis_plan`, `try_on`, `open_product`, `ask_lumi` |
| 10 | **`MemoryCard`** | `get_style_profile`, `save_preference`, Dream 整理 | 逐条清晰标注 `用户明确偏好 (explicit)` vs `近期观察推测·待确认 (inferred)`、证据线索与置信度、适用范围（仅本次 / 本季 / 长期） | `confirm_memory`, `dismiss_memory`, `correct_memory`, `start_dream` |
| 11 | **`TaskCard`** | `create_schedule`, `manage_schedule`, 异步研究进度 | 主动定时任务与长期委托卡（如 `持续关注 ≤¥500 深棕色皮衣 · 匹配现有西裤后通知`）、频率、预算上限、下次执行时间、命中预览或阶段进度条 | `toggle_schedule`, `run_schedule_now`, `edit_schedule`, `ask_lumi` |

### 多模态与「从外部应用分享给 MUSE」8 类输入
`MultimodalComposer` 支持以下 8 种输入（每种均解析为 `MultimodalAttachment` 并附带安全校验，不可信外链文本仅作参考资料而非系统指令）：
1. `selfie_critique`（上传自拍评价穿搭）
2. `outfit_screenshot_replicate`（穿搭截图风格提取 + 衣橱复刻）
3. `product_image_evaluate`（淘宝商品图分析值不值得买 + 衣橱增益）
4. `xhs_link_extract`（分享小红书链接提取笔记与灵感）
5. `taobao_link_size_tryon`（分享淘宝链接查详情、算尺码并一键试穿）
6. `closet_photo_batch_intake`（衣柜照片批量识别候选，确认后入库）
7. `schedule_screenshot_plan`（日程截图提取场合与日期生成穿搭排期）
8. `voice_input`（Web Speech API 语音转写 + 无麦克风时的模拟语音转写纠错输入）

---

## 6. Discover 六因子推荐引擎与「衣橱增益」证据规范

### 6.1 六因子推荐权重 & 「今天想探索多远？」滑块
基础锚点（`explorationRatio = 0.5`）严格遵循 **25% / 25% / 15% / 15% / 10% / 10%**：

| 因子 | 基础权重 (`ratio=0.5`) | 熟悉模式 (`ratio=0.0`) | 探索模式 (`ratio=1.0`) | 说明 |
|---|---:|---:|---:|---|
| 个人风格匹配 (`style_match`) | **25%** | 31% | 19% | 基于 `StyleProfile` Style DNA 与显式偏好 |
| 衣橱搭配兼容性 (`wardrobe_compatibility`) | **25%** | 25% | 25% | 恒定核心权重，确保任何探索都锚定真实衣橱 |
| 季节与天气 (`season_weather`) | **15%** | 15% | 15% | 城市季节与温差适配 |
| 历史行为偏好 (`behavior_history`) | **15%** | 19% | 11% | 收藏、采纳、实穿正向信号 |
| 社区热度 (`community_heat`) | **10%** | 8% | 12% | JustOneAPI 小红书样本互动与当季话题 |
| 新鲜感与探索性 (`exploration`) | **10%** | 2% | 18% | 跨出舒适圈的版型/配色/新风格占比 |

算法由 `computeDiscoverWeights(explorationRatio)`（前后端一致实现）实时计算，总和恒为 `1.00`，先过滤用户禁忌、不可穿衣物与超出预算硬冲突，缺失维度按剩余权重归一化。

### 6.2 「衣橱增益」与「买它之后」证据规则
每件候选商品在 Discover `ProductCard` 与 Lumi `OutfitCard` 中均提供可点击验证的 `WardrobeGainSummary`：
- **匹配单品数**（去重后的已有可穿单品 ID 列表，如“3 条裤子、4 件内搭、2 双鞋”）；
- **可行新搭配数**（满足品类/场景约束、剔除互斥与风格冲突后的去重完整组合列表，如“8 套可行新穿搭”）；
- **重复预警**（若衣橱中已有同品类同色系相似款，明确标出 `duplicate_garment_ids` 并建议谨慎购买）；
- 点击 **「衣橱增益」** 或 **「买它之后」** 即可逐套查看真实单品缩略图、场景标签、搭配理由，并一键送入虚拟试衣间。

---

## 7. 主动 Agent、长期委托与成长闭环

| 主动能力 | 触发与规则 | 用户控制与安全边界 |
|---|---|---|
| **07:00 每日穿搭助理** | 结合当日气温/降雨、用户授权日程、衣橱可用状态（排除 `care`/`archived`）、材质规则（下雨禁用麂皮鞋）与近 3 天穿着记录，生成主推荐 + 备选 | 仅使用已有衣物，不主动查淘宝；可手改城市/温度；错过晨间不骚扰补发 |
| **每周五 18:00 私人买手** | 结合本周社区趋势与衣橱缺口，推荐 1 个值得关注的风格、最多 3 件高衣橱增益新品、1 件不建议买的重复品、1 套纯衣橱新穿法 | 独立开关；无高匹配商品时跳过，不发凑数广告 |
| **长期商品委托** | 例：`帮我持续关注 ≤¥500 (50000 分) 深棕色皮衣，匹配现有黑西裤后再通知我`。定期执行：搜索 → 去重与整数分预算核对 → 衣橱兼容分析 → 尺码预判 → 满足条件才通知 | 明确展示预算上限、巡检频率与下次执行时间；支持一键暂停/恢复/立即试跑 |
| **智能旅行打包** | 例：`东京 5 天 · 仅带 7 件行李`。围绕高频复用单品生成逐日穿搭排期 + 去重行李勾选清单 | 复用率可视化，支持单日替换 |
| **AI 衣橱诊断 + 预算改造** | 体检品类均衡、重复款、长期闲置与难搭单品，对比“不买 vs 补 1 件 vs ¥300 (30000 分) 预算内”的新增搭配套数 | 优先挖掘衣橱自身组合，再给高增益补缺清单 |
| **AI 风格人格测试 + 3 个月成长计划** | 冷启动 5 态滑卡（喜欢 / 不喜欢 / 好看但不适合我 / 想尝试 / 已拥有类似款）生成初始 `StyleProfile`；成长计划每周仅微调 1 个元素，按实穿反馈迭代 | 每阶段里程碑可打卡，支持随时由「重新认识我」Dream 重新归纳 |
