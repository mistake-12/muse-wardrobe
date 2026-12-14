# 趋势研究协议、话题种子与去重规范

> 核对基准：`docs/swarm/03-Skills.md`、`docs/swarm/06-JustOneAPI.md`、`docs/swarm/01-产品.md`，核对日期：`2026-12-15`。

## 1. 五要素研究计划门禁（Research Plan Gate）

在调用 `get_trends` 或展开多步采样前，必须固定以下 5 个字段（供前端展示进度、预算与取消点）：
1. **researchQuestion**：具体可核验的问题（例如“2026 冬季城市山系通勤的常见配色、外套版型与叠穿方式”）。
2. **timeWindow**：显式时间窗（如 `ONE_WEEK`、`HALF_YEAR` 与具体起止 UTC 日期），禁止模糊宣称“最近全网”。
3. **channels**：明确使用的 JustOneAPI 端点集合：
   - 主样本：`search_inspirations`（XHS V6 `/api/xiaohongshu/search-note/v6`）
   - 备选话题种子：`get_trends` 内部读取 XHS 热门灵感 V1（`/api/xiaohongshu/get-creator-hot-inspiration-feed/v1`）
   - 可选价格带：`search_products`（Taobao V2 `/api/taobao/search-item-list/v2`，仅当用户关注价格或预算时启用）
4. **sampleBudget**：最大外部请求次数与目标样本上限（受后端全局与单任务配额约束），达到即停。
5. **stopAndCancelConditions**：任一满足即停——达到 `sampleBudget`、分页 `has_more=false`/游标重复、触发 JustOneAPI `303/601/602` 熔断、或用户主动取消任务。

## 2. 热门灵感 V1 话题种子的严格边界

JustOneAPI 接口 `/api/xiaohongshu/get-creator-hot-inspiration-feed/v1`（入参 `cursor`）返回 `data.items[]` 中的 `title`、`cover`、`score_text`。

- **允许用途**：发现当期可能值得展开检索的公开话题种子。
- **强制前置过滤**：必须先执行时尚/穿搭相关性过滤（剔除美食、数码、旅游打卡、娱乐八卦等非穿搭话题），按响应游标和结束标记停止。
- **三条红线**：
  1. 绝不能把 `data.items` 当成具体穿搭笔记卡片展示；
  2. 绝不能把 `score_text` 包装成“作者热度榜单”或“全网最火排名”；
  3. 绝不能把话题热度等同于商品实际销量或线下穿着普及率。

## 3. 多层去重算法与最小样本分级（M14 核心规则）

### 3.1 去重顺序

1. **原始 ID 去重**：以 `(platform, String(id))` 去除跨页或重复拉取的相同笔记/商品（大整数保持原始字符串，不转浮点）。
2. **搬运/同质标题检测**：同一时间窗内若标题高度重复且封面图一致，标记为疑似搬运并折叠计数，避免放大单一模板的占比。
3. **作者维度去重（强制）**：
   - 以 `user.userid`（规范化字符串）聚合。
   - 计算“独立作者覆盖数 `uniqueAuthorCount`”与“单作者最高占比 `topAuthorShare = maxNotesByOneAuthor / dedupNotesCount`”。
   - **元素频率统计必须按作者去重计算**：同一作者在 5 篇笔记中反复穿同一件冲锋衣，在“元素作者渗透率”中只计 **1 位作者**，不得记作 5 票。

### 3.2 样本置信度分级表

| 独立作者数（`uniqueAuthorCount`） | 单作者集中度 | 允许的结论定性 | 禁止表述 |
|---|---|---|---|
| `< 5`（例如只有 2 篇同作者笔记或 3 位作者） | 任意 | **小样本个案观察 / 局部线索** | 严禁称“趋势”“流行”“全网都在穿” |
| `5 – 14` | `topAuthorShare <= 0.25` | **局部样本初步归纳（附样本量与偏差声明）** | 严禁称“主流大趋势”“全平台爆发” |
| `>= 15` 且覆盖 `>= 3` 个不同发布日期 | `topAuthorShare <= 0.20` | **限定时间窗与平台口径下的可观察趋势** | 仍须声明平台与排序采样偏差，严禁称“全网一致” |

> **典型例外**：若某位特定博主本身就是研究对象（例如“总结林雾通勤志的冬季配色习惯”），则不属于全网趋势研究，应明确声明为“单博主风格分析”并由 `fashion-discovery` 的 `list_creator_notes` 完成。

## 4. 反例演算（M14：山系穿搭研究中的重复作者）

假设输入请求为“山系穿搭研究”，第一页拉取 `10` 条小红书笔记：
- 其中 `4` 条来自同一博主 `u_gorp_01`，`2` 条来自 `u_gorp_02`，其余 `4` 条来自 `4` 位不同作者（其中 `1` 条标有 `is_cooperation_note: true`）。
- **错误做法**：直接宣布“山系风冲锋衣占比 80%，全网爆火”。
- **正确计算**：
  - `rawCount = 10`、`dedupNotesCount = 10`、`uniqueAuthorCount = 6`；
  - `topAuthorShare = 4 / 10 = 40%`（触发高集中度警告：`> 25%`）；
  - `sponsoredCount = 1`（合作内容占比 `10%`）；
  - 去重后按 `6` 位独立作者作为分母统计：若其中 `4/6` 位作者使用“大地色/鼠尾草绿 + 机能外层 + 宽松直筒下装”，则表述为“在本次去重后的 6 位独立作者样本中，有 4 位出现该公式（原始 10 篇中 4 篇来自同一作者，已去重，样本量偏小且存在单作者集中偏差，仅作局部参考）”。
