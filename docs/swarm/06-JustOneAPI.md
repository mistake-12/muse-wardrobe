# 06　JustOneAPI 接入决策与工具映射

**已确定的产品决策**　小红书与淘宝统一走 JustOneAPI。保留 MUSE 的业务接口和恢复机制。旧 EveryInfra 实现仅供识别在途任务、对照迁移和人工回退，禁止新流量自动双查或失败切换产生第二笔费用。以下是 2026-12-15 公开文档核对结果，未用账号试调，价格、权限、实际字段覆盖和图片有效期仍需实测。

## 先改哪里

1. C 在 `packages/inspiration` 引入 provider port。拆出 SearchIntent、ProviderRequest、NormalizedResult。`domain.mjs` 当前将旧参数写入领域对象，移至旧适配器。`packages/products/domain.mjs` 同步处理。`routes.mjs` 和 `tools.mjs` 接受业务意图，`enqueue.mjs` 保存 provider、adapterVersion 和规范化参数，`service.mjs` 分派到对应适配器。核对配置、capabilities、额度、Worker、集成测试与页面文案，不能只换域名。
2. 新请求只走 `justoneapi`。旧任务缺 provider 时按旧协议恢复，旧密钥不可用时标记待核对。缓存与 usage key 加提供商、接口版本和计价单位。先双读内部快照，禁止向两端同时发请求。对历史卡保留来源和当时价格。
3. 后端从 `JUSTONEAPI_TOKEN` 注入鉴权。客户端、模型、Skill、数据库任务、缓存键、测试夹具和文档不含 token。使用固定 HTTPS 主机 `api.justoneapi.com`，仅 GET 已注册路径，在发送前最后一步拼装 URL 查询参数 `token`。禁跟随重定向、记录原始 URL、代理完整请求行、APM query、异常堆栈里的 URL。日志仅保留操作 ID、接口代号、耗时、返回码和条数。用假凭据哨兵检查日志及序列化结果。详见[指南](https://docs.justoneapi.com/zh/usage)。

## 查询矩阵

每个链接指向对应版本。以下输入省略服务端 token。API 升级先对照该页 OpenAPI 和样例，再更新解析器和契约测试。

| MUSE 工具或内部操作 | 官方 API 与参数 | 解码与用户呈现 |
|---|---|---|
| search_inspirations | [小红书搜索 V6](https://docs.justoneapi.com/zh/api/xiaohongshu-rednote/note-search-v6) · `/api/xiaohongshu/search-note/v6` · keyword，page 从 1 起，sortType，noteType，timeFilter | `data.items[].note` 过滤非笔记。id、title、desc、timestamp、user.userid/nickname、images_list、liked_count、collected_count。图文卡带指标范围 |
| read_inspiration_note | [笔记详情 V6](https://docs.justoneapi.com/zh/api/xiaohongshu-rednote/note-details-v6) · `/api/xiaohongshu/get-note-detail/v6` · noteId | `data[]` 按 id 校验，取 title、desc、user、topics、time 和可验证图片。链接先解析 ID，无法识别就请用户补全分享链接 |
| list_creator_notes | [用户笔记 V4](https://docs.justoneapi.com/zh/api/xiaohongshu-rednote/user-published-notes-v4) · `/api/xiaohongshu/get-user-note-list/v4` · userId 或该参数允许的主页 URL，续页 lastCursor | `data.notes[]` 取 display_title/title、images_list、user、likes、create_time。首屏不传游标，下页用末条笔记 cursor。has_more 为假、空页或游标重复时停止。用于“看这位博主更多穿搭” |
| get_trends 的备选话题源 | [热门灵感 V1](https://docs.justoneapi.com/zh/api/xiaohongshu-rednote/hot-inspiration-feed-v1) · `/api/xiaohongshu/get-creator-hot-inspiration-feed/v1` · cursor | data.items 的 title、cover、score_text 作为话题种子。按响应游标和结束标记停止。先过滤时尚相关性，不能冒充穿搭笔记、作者热榜或销量 |
| search_products | [淘宝搜索 V1](https://docs.justoneapi.com/zh/api/taobao-and-tmall/product-search-v1) · `/api/taobao/search-item-list/v1` · keyword，page 从 1 起，可传 sort、tmall、startPrice 和 endPrice | 读取 data.model.itemList，按 itemId 去重。标题取 itemName，图片优先 picUrlFull，折后价优先 priceZKFen，原价取 priceFen。上游价格筛选单位为元，返回后用整数分复核预算 |
| get_product_detail | [淘宝详情 V12](https://docs.justoneapi.com/zh/api/taobao-and-tmall/product-details-v12) · `/api/taobao/get-item-detail/v12` · itemId | 核验商品身份。按返回分支解析 `data.data.skus[]` 的 skuID、name、propsCode、imgUrl、price、stock。`data.ItemInfo` 属独立结构，字段不可混作同一 SKU。缺字段保持未知 |
| get_size_chart 的授权下游 | [描述图 V1](https://docs.justoneapi.com/zh/api/taobao-and-tmall/product-description-images-v1) · `/api/taobao/get-item-description/v1` · itemId | 仅用户选款查码且无有效表时读 `data.detail_imgs[]`。筛图再 OCR，不展示 detail_html，不承诺一定有表 |

### 请求映射的金样

- “近一周高收藏的通勤图文”映射 `keyword=冬季通勤穿搭&page=1&sortType=collect_descending&noteType=NORMAL_NOTE&timeFilter=ONE_WEEK`。高赞采用 `popularity_descending`，时间用 `time_descending`，评论用 `comment_descending`，综合用 `general`。时间另有 ALL、ONE_DAY、HALF_YEAR。不要照搬旧参数。
- “她还有别的穿法吗”取笔记作者引用，绝不把作者 ID 当关键词。“淘宝 300 元以内”用无隐私的品类、颜色、材质搜索，按同币种明确口径在本地比较上限 30000 分。区间跨预算、未明优惠或未知价分组显示，不进严格匹配。热销文本无法比较时只显示原文。
- 搜索结果按来源和原始字符串 ID 去重。大整数需无损解析。图片与商品链接只允许经审核域名、协议和路径。跳转用安全 sourceRef，缺失则禁用。保留作者归属，合作或推广信息不得裁掉。展示与存储按许可执行，未获转载权采用来源链接与原创搭配解读。

### 费用与异常

按[业务码说明](https://docs.justoneapi.com/zh/usage)同时检查 HTTP、响应类型和业务 code。成功码 0 可能收费，即使无有效候选也核账。响应无法解析、断线或异常断流不能推断免费。官方建议超时 120 秒，采用 Worker 长任务、租约续期、界面可离开并恢复。自建 operationId 不能充当供应商幂等保证。

| 情形 | 业务动作 |
|---|---|
| 100、101、600 | 停调该能力，管理员检查令牌、白名单、权限 |
| 202、300、400、404 | 参数、版本或资源错误。记录 schema 差异，不盲换版本。业务 202 与旧异步任务无关 |
| 301、302、500、503 且明确未收费失败 | 限速队列与退避，在预算内最多追加一次，前台可用旧快照 |
| 303、601、602 | 按日配额、账户余额、令牌额度分别熔断。展示最后更新时间 |
| 网络结果未知 | 保留预占、停止自动重发、账单核对。缺少查单证据时人工对账 |
| code 0 但 schema 改变 | 记录计费与解析失败两种状态，禁用解析分支，保留合规脱敏样本 |

费用模型按接口求和。每项费用等于计费次数乘当前账户该版本单价，套餐另列固定费、包含量和超额部分。成本表记录币种、来源、抓取日期，未知单价写 null。例，100 人每月各走 8 次双搜索，未命中缓存时共 800 次笔记搜索和 800 次商品搜索。若 20% 展开单篇、10% 查单款、其中一半需描述图，再增加 160、80、40 次，共 1880 次。作者、翻页、定时和研究另计。用控制台真实消耗校准，不能套用旧价或宣称已省多少钱。

先用列表卡，点击再取详情。新 Agent、页面和定时共用同一个服务。每轮沿用现有来源调用上限并检查全局额度，研究任务另列预算和取消点。合规公共查询才可跨账户合并请求，私有查询按 owner 隔离。禁止将用户尺寸、私人图、原始对话或记忆发送给检索服务。
