# JustOneAPI 参数映射、定价口径与熔断规范

> 核对基准：JustOneAPI 公开接口文档与 `docs/swarm/06-JustOneAPI.md`，核对日期：`2026-12-15`。
> 架构约束：MUSE-A 小红书与淘宝新增流量 **100% 走统一 JustOneAPI 服务**；旧 EveryInfra 仅用于历史在途任务识别与人工回退，**严禁自动双查或失败切换**。

## 1. 安全传输与凭据隔离

- 固定 HTTPS 主机：`api.justoneapi.com`，仅允许 `GET` 已注册白名单路径。
- 服务端从 `JUSTONEAPI_TOKEN` 环境变量在发送前最后一步拼装查询参数 `token`；Skill、提示词、数据库任务记录、缓存键、日志、测试夹具与异常堆栈中 **严禁出现真实 token 或原始请求 URL**。
- 禁止跟随 HTTP 重定向；日志仅记录 `operationId`、接口代号、耗时、HTTP/业务返回码和结果条数。

## 2. 小红书与淘宝参数映射矩阵

| MUSE 工具 | JustOneAPI 官方路径 | 精确参数映射 | 解码与关键约束 |
|---|---|---|---|
| `search_inspirations` | `/api/xiaohongshu/search-note/v6` | `keyword`（1–100 字无隐私词）, `page`（从 `1` 起）, `sortType`, `noteType`, `timeFilter` | 从 `data.items[].note` 过滤非笔记卡；保留 `id`（原始字符串）, `title`, `desc`, `timestamp`, `user.userid/nickname`, `images_list`, `liked_count`, `collected_count` |
| `read_inspiration_note` | `/api/xiaohongshu/get-note-detail/v6` | `noteId`（先从受审核小红书链接解析 24 位 ID） | 校验 `data[]` 中 `id === noteId`；取 `title`, `desc`, `user`, `topics`, `time` 与白名单 CDN 图片；无法解析 ID 时要求用户补全分享链接 |
| `list_creator_notes` | `/api/xiaohongshu/get-user-note-list/v4` | `userId`（笔记返回的 `authorRef` 或允许的主页 URL）, `lastCursor`（首屏不传） | 从 `data.notes[]` 取 `display_title/title`, `images_list`, `user`, `likes`, `create_time`；下页取上页末条笔记的 `cursor`；`has_more=false`、空页或游标重复立即停止（`M08`） |
| `search_products` | `/api/taobao/search-item-list/v2` | `keyword`（公开品类/颜色/材质词）, `page`（从 `1` 起） | 从 `data.itemsArray[]` 提取无损字符串 `item_id`, `title`, `auctionURL`, `pic_path`, `price`, `priceShow`, `realSales`, `p4pLabel`；剔除非商品卡；文档未列预算参数，应用端本地过滤 |
| `get_product_detail` | `/api/taobao/get-item-detail/v12` | `itemId`（仅用户明确选中单款时调用） | 核验商品身份；按分支解析 `data.data.skus[]`（`skuID`, `name`, `propsCode`, `imgUrl`, `price`, `stock`）；`data.ItemInfo` 属独立结构，严禁混作同一 SKU 字段；缺项保持 `unknown` |

### 2.1 小红书 V6 枚举金样

- `sortType` 枚举：
  - 综合：`general`
  - 高赞/热门：`popularity_descending`
  - 高收藏：`collect_descending`
  - 最新时间：`time_descending`
  - 高评论：`comment_descending`
- `timeFilter` 枚举：`ALL`、`ONE_DAY`、`ONE_WEEK`、`HALF_YEAR`
- `noteType` 枚举：图文笔记使用 `NORMAL_NOTE`（不得照搬旧 EveryInfra 的 `content_type=image` / `date_range=any_time`）。
- **金样 1**：“近一周高收藏通勤图文” → `keyword=冬季通勤穿搭&page=1&sortType=collect_descending&noteType=NORMAL_NOTE&timeFilter=ONE_WEEK`。
- **金样 2（M09）**：“只看近一周高赞图文” → `sortType=popularity_descending&noteType=NORMAL_NOTE&timeFilter=ONE_WEEK`；呈现时注明“近一周高赞排序首屏样本”，**禁止**称“全站最火”。
- **金样 3（M08）**：“再看这位博主的笔记” → 使用当前笔记的 `authorRef`（`userId`）调用 `list_creator_notes`；翻第二页传第一页末条笔记的 `cursor`；若下页返回游标与已见集合重复，立刻终止。

### 2.2 淘宝 V2/V12 预算过滤与价格口径（M11）

1. **统一最小币种单位**：CNY 按分存储（`300 元 = 30000 分`），跨币种不得直接相减。
2. **价格口径分离**：
   - `page`（页面参考价）、`list`（划线价）、`promotion`（推广参考价）均不能表述为“确定到手价”。
   - 存在价格区间且上限跨越预算（例如 `¥259–¥329`，预算上限 `30000` 分）时，**严禁标记 `budgetMatch: true` / 严格匹配**，必须归入“跨预算/需选规格核实”分组并说明原因。
   - 未明优惠条件或缺失价格（`priceMinor: null`）归入“价格待核实”分组，绝不视为 `¥0`。
3. **推广与销量诚实展示**：
   - 保留 `p4pLabel` 并在 `ProductCard` 上显式标注“推广/广告位”，不得静默隐藏。
   - `realSales` 为非标准化展示文本（如“100+人付款”“月销 2万+”）时原样展示，不做伪精确排序或跨格式计算。

## 3. 业务码、熔断与网络未知状态处理

> 原则：同时检查 HTTP 状态码、响应 MIME 类型与 JustOneAPI 业务 `code`。`code=0` 即可能产生计费（即使过滤后有效候选为 0）。官方建议超时 120 秒，通过后端 Worker 租约异步执行。

| 业务码 / 故障情形 | 计费假设 | 强制业务动作 | 禁止动作 |
|---|---|---|---|
| `100`, `101`, `600` | 未明确免费 | 停调该能力，通知管理员检查令牌、白名单与权限 | 禁止自动切换旧 EveryInfra 或轮换未知密钥 |
| `202`, `300`, `400`, `404` | 视账单核对 | 记录参数/版本/资源差异；注意业务 `202` 与旧异步轮询无关 | 禁止盲目切换 API 版本号 |
| `301`, `302`, `500`, `503`（明确未收费失败） | 明确未收费 | 限速队列退避，在单轮预算内 **最多追加重试 1 次**；前台可展示旧快照 | 禁止无限循环或改写关键词绕过 |
| `303`, `601`, `602`（M12） | 不追加扣费 | 按日配额（303）、账户余额（601）、令牌额度（602）独立熔断；返回缓存快照与最后更新时间 | **旧提供商调用次数必须为 0** |
| 网络断流 / 超时（M13） | **不能推断免费** | 状态记为 `unknown`，保留唯一一次 `operationKey` 预占并人工/账单对账 | **严禁自动重发**产生二次扣费 |
| `code=0` 但 schema 漂移 | **已计费** | 同时记录 `billed` 与 `parse_failed`，禁用该解析分支，留存脱敏结构样本 | 禁止静默吞错或伪造默认字段 |

## 4. 域名与大整数安全校验

- 去重键：`(platform, rawStringId)`；商品 `item_id` / `skuID` 与小红书 24 位十六进制 `noteId` 一律按字符串无损解析，禁止转 `Number` 导致 64 位整数丢精度。
- 图片与跳转链接白名单：仅允许 `https:` 且主机属于审核白名单（小红书 `xhscdn.com`/`xiaohongshu.com`，将 `heif/heic` 转安全同 CDN `webp`；淘宝 `alicdn.com`/`taobaocdn.com` 与标准商品页 `sourceRef`）。缺失合规 `sourceRef` 时禁用跳转按钮。
