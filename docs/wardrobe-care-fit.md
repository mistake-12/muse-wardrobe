# 衣物养护与身材档案

在线界面保留今日、发现、Lumi、衣橱、我的五栏导航。今日搭配卡片和衣橱单品详情可以直接打开当前衣物的养护选项。「我的 → 风格档案 → 个人穿搭模型」同时显示穿搭偏好、身材档案、可选衣物和个性化推荐。尺码顾问使用同一个尺寸编辑器。旧链接 `/?screen=care` 与 `/?screen=body` 仍可用。

## 本地预览

在已有依赖的项目根目录运行以下命令。使用 Node.js 22.13 以上版本和本地 PostgreSQL，环境变量 `TEST_DATABASE_URL` 指向名称以 `muse_test` 开头的测试库。命令默认读取项目根目录的 `.env`，也可在预览命令后加 `-- 路径/.env`，仅读取其中的测试库地址。

```sh
npm run build
npm run preview:wardrobe
```

- [个人穿搭模型](http://127.0.0.1:5195/?screen=profile&scene=meeting) 在「设置偏好」里选择场景、版型、地域、气候、气温、体感和预算。预算填 0 时只用已有衣物。点「养护中」可查看进度，「待核对」会打开尺寸编辑器。清空偏好会保留已保存的身材尺寸。
- [今日搭配](http://127.0.0.1:5195/?screen=today&scene=meeting) 打开「见面时刻」。进入养护或编辑尺寸时，应用优先展示当前场景的变化。点击「查看搭配」返回对应场景。调整原因显示在今日搭配下方，「我的 → 好友帮选」也同步使用当前单品。
- [衣橱 → 衣物养护](http://127.0.0.1:5195/?screen=wardrobe&tab=care&scene=meeting) 选择红色针织衫。点「标为待洗」后，见面时刻会换上白色针织上装。自己洗护后确认归柜，或选择专业送护、切换商家、模拟取回，再确认归柜。取回前不能直接归柜。商家、服务、价格与天数均为模拟，无下单与支付。
- [我的 → 身材档案](http://127.0.0.1:5195/?screen=profile&tab=body&scene=meeting) 先保存 68 cm 示例腰围，再拖到 76 cm。人台立即预览新比例，虚线保留上一版轮廓。保存后见面时刻的牛仔裤换成阔腿裤。点「恢复上一版」会先预览，保存后生效。档案缺失的四项人台尺寸以示例值显示，首次保存前请逐项核对。
- 预览服务仅监听本机。它使用真实 API 和独立的 PostgreSQL schema，首次生成 12 件示例单品和 3 个场景。后续重启保留修改。预览未启用外部模型或支付。
- `npm run test:wardrobe` 通过 Chrome 在单独的临时 schema 验证导航、养护、尺寸调整、搭配和分享，将截图保存到 `.local/wardrobe-qa`。它默认使用 5194 端口。服务和测试均支持 `STUDIO_PORT` 和 `STUDIO_DIST`。

## 数据与选衣规则

- 上线时运行既有数据库迁移。新增 `garments.care_progress`、`fit_profiles.previous_body_measurements` 与 `outfit_drafts.automatic_swaps`。已有洗护状态按待洗展示。
- `POST /garments/{id}/lifecycle` 对单品版本做校验，`care_action` 可为 `wait`、`send`、`collect`、`return`。送护时传 `care_shop`，选 `wutong` 或 `yunshan`。仅确认归柜后恢复可穿。
- `PUT /fit-profile` 保存身材数据并保留上一版，`PUT /style-profile/styling` 只更新用户穿搭偏好。尺寸、养护和偏好变更会在各自的事务内重算受影响的搭配草稿。按可穿状态和尺寸范围筛选，再根据场景、温度、气候、穿着偏好对已有替代品排序。手动修改过或锁定的替代单品保持原样。穿搭历史不会被重写。
- 示例牛仔裤上限为腰围 72 cm、臀围 98 cm，达到上限仍可入选。用户衣物只读取明确标记的最大人体尺寸 `measurements.max_waist`、`max_hip` 和 `max_shoulder`，前两项为身体围度，肩宽为长度，单位均为 cm。平铺宽度不会自动当作人体围度。人台仅展示比例，真实合身度仍需试穿。
