<div align="center">

<br />

# m u s e .

### **MUSE 2.0 · 从你的真实衣橱出发，重塑日常穿搭决策**

*Wardrobe-First AI Personal Stylist · Multi-Modal Virtual Fitting Room · Evolving 5-Layer Style Memory*

<br />

<img src="docs/showcase/hero-showcase.png" alt="MUSE 2.0 全场景移动穿搭设计展示" width="100%" />

<br />
<br />

[![MUSE 2.0](https://img.shields.io/badge/MUSE-2.0-2563EB?style=for-the-badge)](https://github.com/mistake-12/muse-wardrobe)
[![React 19](https://img.shields.io/badge/React%2019%20%2B%20TS-Vite%207-0F172A?style=for-the-badge&logo=react&logoColor=60A5FA)](https://react.dev)
[![Fastify + PG17](https://img.shields.io/badge/Fastify%20%2B%20PostgreSQL%2017-Full--Stack-1E293B?style=for-the-badge&logo=postgresql&logoColor=60A5FA)](https://fastify.dev)
[![Generative UI](https://img.shields.io/badge/Generative%20UI-11%20Cards-2563EB?style=for-the-badge)](#3--lumi-私人造型师与-generative-ui)
[![License](https://img.shields.io/badge/License-MIT-059669?style=for-the-badge)](LICENSE)

<br />

[**功能与界面展示**](#-功能与界面展示) &nbsp;·&nbsp;
[**系统架构**](#-系统整体架构) &nbsp;·&nbsp;
[**记忆与 Dream 闭环**](#-五层风格记忆与-dream-记忆整理) &nbsp;·&nbsp;
[**快速启动**](#-快速启动) &nbsp;·&nbsp;
[**项目结构**](#-项目结构)

</div>

<br />

---

## ✨ 产品理念

大多数穿搭应用从“推销新衣服”开始，而 **MUSE 2.0** 始终从**你已经拥有的真实衣橱**出发。

通过将**结构化数字衣橱**、**多技能 AI 私人造型师 Lumi**、**可演化的五层风格记忆与 Dream 整理引擎**、**三模式虚拟试衣间**以及**可视化个人风格数据中心**融为一体，MUSE 帮助你把每一件现有衣物穿出更多高质感组合，并在真正需要添置时做出高复用、零冲动的决策。

---

## 📱 功能与界面展示

### 1 · 今日搭配 & 穿搭社区

- **今日搭配（Today）**：三场景可交互平铺画布（轻松日常 / 周末漫步 / 见面时刻），自由点选换衣、锁定核心单品并一键进入试穿；下方集成天气日程简报与主动定时提醒。
- **发现社区（Discover）**：站内完整多图社区灵感与单品画廊，去除价格与营销噪点，回归纯服装视觉体验，实时标注「衣橱已有可复刻单品」与「买它之后」组合增益。

<div align="center">
<table>
  <tr>
    <td align="center" width="50%">
      <img src="docs/showcase/screen-today.png" alt="今日搭配平铺画布" width="290" /><br />
      <sub><b>今日搭配 · 三场景平铺画布</b></sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/showcase/screen-discover.png" alt="MUSE 穿搭社区与单品发现" width="290" /><br />
      <sub><b>穿搭社区 · 灵感复刻与单品画廊</b></sub>
    </td>
  </tr>
</table>
</div>

---

### 2 · 三模式虚拟试衣间 & 交互式效果对比

- **照片试穿 & 实时换装**：支持「穿整套」与「换单件」两种视角，舞台下方直观预览当前试穿的全部衣物并支持按品类一键切换；一键开启实时镜像换装与自然语言口令微调。
- **交互式 A/B 效果对比**：支持 **左右并排** 与 **滑屏叠图** 双模式对比，随时点选下方候选缩略图替换方案 A / 方案 B，并可直接把当前对比的两套交由 Lumi 给出选型建议。

<div align="center">
<table>
  <tr>
    <td align="center" width="50%">
      <img src="docs/showcase/screen-tryon.png" alt="虚拟试衣间照片试穿与衣物预览" width="290" /><br />
      <sub><b>虚拟试衣间 · 整套预览与单品切换</b></sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/showcase/screen-compare.png" alt="虚拟试衣间 A/B 左右并排与滑屏对比" width="290" /><br />
      <sub><b>效果对比 · 左右并排 / 滑屏叠图 A/B 对比</b></sub>
    </td>
  </tr>
</table>
</div>

---

### 3 · Lumi 私人造型师与结构化数字衣橱

- **Lumi 对话与 Generative UI**：沉浸式可折叠底部导航栏 + 历史对话抽屉 + 多模态快捷工具栏（传穿搭图 / 拍衣橱 / 查单品图 / 贴链接）。内置 **11 种 Generative UI 动态卡片**，并自动将多套方案合并为**可切换平铺卡**、多件商品合并为**横向单品画廊**，告别纵向刷屏。
- **结构化数字衣橱**：每件衣物完整沉淀颜色、材质、品牌、尺码、穿着次数与多维风格/季节/场合标签，支持单件与批量入库、在穿 / 洗护 / 闲置状态流转及衣橱结构体检。

<div align="center">
<table>
  <tr>
    <td align="center" width="50%">
      <img src="docs/showcase/screen-lumi.png" alt="Lumi 私人造型师多模态对话" width="290" /><br />
      <sub><b>Lumi · 沉浸式多模态造型师对话</b></sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/showcase/screen-wardrobe.png" alt="结构化数字衣橱与健康诊断" width="290" /><br />
      <sub><b>数字衣橱 · 色彩材质标签与穿次沉淀</b></sub>
    </td>
  </tr>
</table>
</div>

---

### 4 · 个人风格档案、季节报告与 3 个月成长路线

- **个人风格 DNA**：蓝色五维风格雷达图、衣橱真实代表色盘与高频穿搭公式，支持互动式风格测试与好友帮选分享。
- **季节穿搭报告 & 3 个月成长路线图**：SVG 环形衣橱利用率仪表盘、真实衣橱色彩比例条、品类结构均衡柱状图（自动标出偏少品类）、带缩略图的高频实穿 TOP 5 排行，以及可勾选的纵向里程碑成长时间轴。

<div align="center">
<table>
  <tr>
    <td align="center" width="50%">
      <img src="docs/showcase/screen-profile-dna.png" alt="个人风格 DNA 五维雷达图" width="290" /><br />
      <sub><b>风格档案 · 五维雷达与色盘</b></sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/showcase/screen-profile-report.png" alt="季节穿搭报告与成长计划可视化" width="290" /><br />
      <sub><b>报告与成长 · 环形仪表、品类均衡与排行</b></sub>
    </td>
  </tr>
</table>
</div>

---

### 5 · 个人穿搭记忆档案 & Dream 洞察确认

- **「Lumi 眼中的你」统一记忆档案**：告别碎片化长列表与阅读压力，用一段自然语言画像凝练你的穿搭气质与核心标签；点击 **`查看全部风格记忆`** 一键下拉展开完整 4 维档案（日常场景、色彩材质、版型边界、实穿经验），随时修改、删除或补充新偏好。
- **Dream 待确认新发现**：自动结合近期衣橱变化、社区收藏与对话提炼新趋势，以轻量卡片交由你决定「记住 / 微调 / 忽略」，显式偏好永不被系统覆盖。

<div align="center">
<table>
  <tr>
    <td align="center" width="50%">
      <img src="docs/showcase/screen-profile-memory.png" alt="Lumi 眼中的你个人记忆概览与待确认洞察" width="290" /><br />
      <sub><b>记忆概览 · 一句话风格画像与待确认新发现</b></sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/showcase/screen-profile-memory-full.png" alt="展开全部 12 条多维度个人风格记忆档案" width="290" /><br />
      <sub><b>完整档案 · 一键下拉浏览并管理全部记忆</b></sub>
    </td>
  </tr>
</table>
</div>

---

## 🏛 系统整体架构

MUSE 2.0 采用 **单主控 Agent + 专业造型 Skills + 共享 Custom Tools + 五层风格记忆引擎** 的清晰分层架构，所有工具返回的结构化数据均经由前端聚合渲染器直接呈现为低负担的 Generative UI 卡片：

```mermaid
flowchart TB
    subgraph Entry["交互与触发层"]
        direction LR
        U1("多模态用户对话"):::item
        U2("定时穿搭任务"):::item
        U3("应用内快捷操作"):::item
        U4("个人风格档案"):::item
    end

    subgraph Core["Lumi 智能编排与记忆中枢"]
        direction LR
        M("五层风格记忆<br/>5-Layer Memory"):::mem
        A("Lumi 主造型 Agent"):::hero
        UI("Generative UI 动态卡片<br/>搭配 · 画廊 · 报告 · 对比"):::ui
        D("Dream 记忆整理引擎"):::hero
    end

    SK("专业造型 Skills 路由"):::mem

    subgraph Skills["专业造型 Skills 矩阵"]
        direction LR
        S1("穿搭造型"):::item
        S2("趋势灵感"):::item
        S3("购物决策"):::item
        S4("尺码分析"):::item
        S5("虚拟试衣"):::item
        S6("风格研究"):::item
        S7("生活排期"):::item
    end

    CT("共享 Custom Tools 调度层"):::mem

    subgraph Tools["底层能力与数据服务"]
        direction LR
        T1("结构化个人衣橱<br/>色彩 · 材质 · 标签"):::tool
        T2("社区灵感与商品检索"):::tool
        T3("照片与实时视觉试穿"):::tool
        T4("天气与日程上下文"):::tool
        T5("PostgreSQL 17"):::tool
    end

    U1 & U2 & U3 & U4 --> A
    A <--> M
    M --> D
    D -.->|"待确认洞察 → 用户确认后生效"| U4
    A --> UI
    A --> SK
    SK --> S1 & S2 & S3 & S4 & S5 & S6 & S7
    S1 & S2 & S3 & S4 & S5 & S6 & S7 --> CT
    CT --> T1 & T2 & T3 & T4 & T5

    classDef hero fill:#2563EB,stroke:#60A5FA,stroke-width:2px,color:#FFFFFF
    classDef mem fill:#1E3A8A,stroke:#60A5FA,stroke-width:1.5px,color:#EFF6FF
    classDef ui fill:#065F46,stroke:#34D399,stroke-width:1.5px,color:#ECFDF5
    classDef item fill:#1E293B,stroke:#475569,stroke-width:1px,color:#F1F5F9
    classDef tool fill:#0F172A,stroke:#334155,stroke-width:1px,color:#CBD5E1

    style Entry fill:transparent,stroke:#475569,stroke-width:1px,stroke-dasharray:4 4
    style Core fill:transparent,stroke:#3B82F6,stroke-width:1.5px,stroke-dasharray:4 4
    style Skills fill:transparent,stroke:#475569,stroke-width:1px,stroke-dasharray:4 4
    style Tools fill:transparent,stroke:#475569,stroke-width:1px,stroke-dasharray:4 4
```

---

## 🧠 五层风格记忆与 Dream 记忆整理

人的穿搭审美会随着季节、生活节奏与衣橱演进不断变化。MUSE 构建了 **五层风格记忆体系** 与 **Dream 记忆整理闭环**，将近期衣橱变化、历史对话、穿搭采纳、实穿反馈与尺码体验持续转化为可执行的结构化偏好——同时严格守卫用户主导权。

```mermaid
flowchart TB
    subgraph Signals["多源行为与衣橱资产信号"]
        direction LR
        I1("近期衣橱变化<br/>色彩 · 材质 · 标签"):::item
        I2("历史造型对话"):::item
        I3("穿搭采纳记录"):::item
        I4("实穿与天气反馈"):::item
        I5("尺码合身反馈"):::item
    end

    B1("用户级历史信号聚合"):::mem
    B2("按维度与时间分批整理"):::mem
    DR("Dream 记忆整理引擎"):::hero

    subgraph Insights["四维结构化洞察提炼"]
        direction LR
        O1("色彩与材质偏好归纳"):::item
        O2("矛盾与审美变化识别"):::item
        O3("季节特征与衣橱缺口"):::item
        O4("长期穿搭公式沉淀"):::item
    end

    G("用户确认闸门<br/>显式偏好不可被推测覆盖"):::ui
    P("个人风格档案 & 4 维聚合图谱"):::ui
    N("驱动下一轮 Lumi 个性化推荐"):::hero

    I1 & I2 & I3 & I4 & I5 --> B1 --> B2 --> DR
    DR --> O1 & O2 & O3 & O4
    O1 & O2 & O3 & O4 --> G --> P --> N

    classDef hero fill:#2563EB,stroke:#60A5FA,stroke-width:2px,color:#FFFFFF
    classDef mem fill:#1E3A8A,stroke:#60A5FA,stroke-width:1.5px,color:#EFF6FF
    classDef ui fill:#065F46,stroke:#34D399,stroke-width:1.5px,color:#ECFDF5
    classDef item fill:#1E293B,stroke:#475569,stroke-width:1px,color:#F1F5F9

    style Signals fill:transparent,stroke:#475569,stroke-width:1px,stroke-dasharray:4 4
    style Insights fill:transparent,stroke:#475569,stroke-width:1px,stroke-dasharray:4 4
```

<br />

| 层级 | 记忆类型 | 典型内容 | 覆盖与生效规则 |
| :---: | :--- | :--- | :--- |
| **L1** | **基础档案** | 常驻城市、通勤场景、日常活动节奏 | 用户显式维护，最高优先级 |
| **L2** | **显式偏好** | 版型喜好、色彩禁忌、材质倾向 | **不可被系统推测自动覆盖** |
| **L3** | **实穿反馈** | 雨天避开麂皮、鞋履舒适度、尺码差值 | 实时沉淀，直接参与搭配过滤 |
| **L4** | **行为记忆** | 高频单品、采纳公式、衣橱标签聚类 | 自动统计，按季节周期动态更新 |
| **L5** | **推测洞察** | Dream 提炼的新趋势与衣橱缺口建议 | **进入待确认流，仅经用户确认后长期生效** |

---

## 🛠 技术栈

| 层级 | 核心技术选型 |
| :--- | :--- |
| **移动端 Web 前端** | React 19 · TypeScript · Vite 7 · Lucide Icons · 自定义蓝白 / 暖白设计令牌 |
| **业务 API & 异步 Worker** | Node.js 22+ · Fastify · PostgreSQL 17 · 事务租约任务队列 · SSE 实时进度流 |
| **AI 编排与多模态能力** | 多技能 Agent 编排引擎 · 5-Layer Memory & Dream 整理引擎 · 高清/实时视觉试穿 · 实时商品与灵感检索 |
| **契约与质量保障** | OpenAPI 3.1 契约校验 · TypeScript Strict Build · Node Test Runner 单元与集成测试 |

---

## 🚀 快速启动

### 环境要求

- **Node.js** `22.18+`（已在 Node 22 / 24 联调验证）
- **PostgreSQL 17**（支持 Docker Desktop 或本地原生 PostgreSQL 17 运行时）

### 一键启动全栈开发环境

```bash
# 1. 安装依赖
npm ci

# 2. 初始化环境变量（配置 SESSION_SECRET 与服务端模型凭据）
cp .env.example .env

# 3. 启动全栈服务（数据库迁移 + API + Worker + Vite 前端）
npm run dev:full
```

启动完成后访问 **[http://localhost:5179](http://localhost:5179)**。  
如需导入 12 件带完整色彩/材质/风格标签的体验衣橱素材，可在启动后运行 `npm run demo:seed`。

### 常用开发命令

```bash
npm run dev       # 仅启动前端（无后端 API 时自动进入本地交互演示模式）
npm run build     # TypeScript 类型检查 + 生产包构建
npm test          # 运行领域逻辑、记忆引擎、卡片工厂与检索契约单元测试
npm run test:db   # 连接专用测试库运行全套数据库集成测试
npm run check     # 完整构建与测试流水线
```

---

### Lumi 线上配置与检索费用

- `npm run qoder:setup` 仅预览。加 `-- --execute` 会查找或创建 `muse-lumi-v2`，核对系统提示、21 个业务工具和 9 个 Skill 版本的归档后，写入本机服务端配置。只有确认要更新已有云端定义时才加 `--update-agent`。修改配置后重启 API 与 Worker。
- JustOneAPI 的淘宝、小红书共用预算。默认每个 Worker 任务最多 3 次外部尝试（`SEARCH_TASK_LIMIT`），每用户每日 20 次、全站每月 300 次（`JUSTONEAPI_DAILY_LIMIT`、`JUSTONEAPI_MONTHLY_LIMIT`，按上海时间）。设为 0 停止对应新查询。缓存命中不占额度，详情、热搜、短链解析也计次。限额是本地请求次数，不是实际账单。
- 同一用户相同搜索默认缓存一小时。余额不足（601）、凭据无效或账户额度耗尽时暂停新查询 15 分钟；超时等结果未知时同一查询暂停 30 分钟，先查供应商记录。普通失败同一查询冷却 90 秒。不因失败自动切换付费平台。EveryInfra 使用独立限额。
- Managed 模式下，开启 `SCHEDULER_ENABLED=true` 并保持 Worker 运行才会自动派发。每周买手可消耗淘宝和小红书额度；Managed 的个人页手动试跑只查已有记录。关闭自动派发不取消已入队任务。
- 实时试衣需配置 iKawn 服务端密钥和 `REALTIME_TRYON_ENABLED=true`，并由用户确认摄像头及额度使用。安全预览不代表实时推理成功。

### Lumi Forward 模式与回退

1. 在目标 PostgreSQL 上运行 `npm run db:migrate`。保留 Managed 的 Agent ID、版本和环境 ID。服务端设置 `QODER_ACCESS_TOKEN`，不要把凭据放进浏览器。
2. 已有 Forward 模板直接复用。新工作区先用 `npm run qoder:forward` 预览；确认后加 `-- --execute` 发布并读回核对 9 个 Skill 版本、21 个 Custom Tools 和云环境。发布记录保存在本机 `.local/qoder-forward.json`，回执不明时先核对，不要删除记录重发。
3. 把输出的两个 ID 分别填入 `QODER_FORWARD_TEMPLATE_ID` 和 `QODER_FORWARD_ENVIRONMENT_ID`，设置 `QODER_MODE=forward`、`MEMORY_ENABLED=true`。按需启用 `DREAM_ENABLED=true` 和 `SCHEDULER_ENABLED=true`。重启 API 与 Worker。新对话按用户绑定 Identity，首个会话建立默认库，同步已确认的偏好和授权实穿反馈；旧 Managed 会话不改绑、不批量上传。
4. 「重新认识我」需确认。应用整理本地历史；开启原生 Dream 时另按同一用户、同一模板挑选尚未整理的成功 Forward 穿搭会话，跳过仅本次或拒绝记忆的会话。每批最多 100 条，先核验每个 Session 和当前默认库。按 [Forward Dream 输入规则](https://docs.qoder.cn/cloud-agents/forward-dreams-schemas) 提交 `identity_template` 和 `sessions.session_ids`；不要再附加互斥的 `memory_store`。核对回执、输出新库与实际默认挂载一致才更新本地绑定。无新会话或无输出时仅显示本地整理结果。丢回执按任务标记查云端历史，不盲目重发。`npm run memory` 仅用于 Managed。
5. 日搭、每周买手、长期委托、降价、闲置激活和月度复盘会同步为原生 Schedule。云端会按期启动新会话，Worker 拉取结果后再按本地用户数据、预算和权限执行。月度复盘不会代替用户确认发起原生 Dream。Forward 的「试跑」会真实执行一次，可能消耗额度。暂停、修改或删除后保持 Worker 在线直到旧计划归档；仅停止 Worker 不会停止云端计费。
6. 回退：等在途整理结束，保留 Forward ID 和令牌，设置 `QODER_MODE=managed`、`DREAM_ENABLED=false` 并重启 API、Worker。确认 `forward_schedules` 映射已清空、云端旧计划已归档。未归档的计划不会同时走本地调度。历史任务仍用创建时的模式，不在失败后自动向另一模式重发。

## 📂 项目结构

```text
muse-wardrobe/
├── src/
│   ├── surfaces/            # 五大核心界面（今日 / 发现 / Lumi / 衣橱 / 我的）与虚拟试衣间、尺码顾问
│   ├── generative/          # Generative UI 动态卡片体系、多卡聚合渲染器与多模态输入框
│   ├── components/          # 实时试穿滑屏对比、任务状态与基础交互组件
│   ├── api/                 # API Client、数据归一化适配层与离线优雅降级
│   └── types/               # 全域 TypeScript 领域对象定义
├── apps/
│   ├── api/                 # Fastify REST & SSE 路由、会话鉴权、私有媒体管理
│   └── worker/              # 异步任务执行器、工具调用路由、Dream 整理与定时调度
├── packages/
│   ├── db/                  # PostgreSQL 迁移脚本、事务与事件流
│   ├── domain/              # 核心领域校验、衣物生命周期、衣橱增益与记忆覆盖守卫
│   ├── products/            # 商品检索归一化、尺码解析与衣橱搭配增益算法
│   ├── inspiration/         # 社区灵感缓存、多维度融合排序与趋势聚合
│   ├── size/                # 三档案尺码推荐引擎与合身反馈校准
│   └── scheduler/           # 主动穿搭简报、长期委托巡检、衣橱体检与胶囊行李规划
├── docs/
│   └── showcase/            # 主视觉展示图、系统与记忆架构图、各模块实机截图
└── public/assets/           # 独立单品体验素材与基础模特参考图
```

---

## 📄 许可协议

原创代码与文档采用 [MIT License](LICENSE) 开源许可。第三方依赖与视觉素材授权详见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。  
请勿将 `.env` 密钥文件、个人私有照片及本地运行时数据提交至版本库。
