<div align="center">

<br />

# m u s e .

### **MUSE 2.0 · 从你的真实衣橱出发，重塑日常穿搭决策**

*Wardrobe-First AI Personal Stylist, Multi-Modal Fitting Room & Evolving Style Memory*

<br />

[![Version](https://img.shields.io/badge/MUSE-2.0-2563EB?style=flat-square)](https://github.com/mistake-12/muse-wardrobe)
[![Frontend](https://img.shields.io/badge/React%2019%20%2B%20TypeScript-Vite%207-1F1E20?style=flat-square&logo=react&logoColor=white)](https://react.dev)
[![Backend](https://img.shields.io/badge/Fastify%20%2B%20PostgreSQL%2017-Full--Stack-0F172A?style=flat-square&logo=postgresql&logoColor=white)](https://fastify.dev)
[![Generative UI](https://img.shields.io/badge/Generative%20UI-11%20Dynamic%20Cards-2563EB?style=flat-square)](#generative-ui-动态卡片体系)
[![License](https://img.shields.io/badge/License-MIT-395541?style=flat-square)](LICENSE)

<br />

[**核心体验**](#-五大核心交互界面) &nbsp;·&nbsp;
[**系统架构**](#-系统整体架构) &nbsp;·&nbsp;
[**记忆与 Dream**](#-五层风格记忆与-dream-记忆整理) &nbsp;·&nbsp;
[**Generative UI**](#-generative-ui-动态卡片体系) &nbsp;·&nbsp;
[**快速启动**](#-快速启动) &nbsp;·&nbsp;
[**开发文档**](docs/SPEC.md)

<br />

<img src="docs/scene-refresh/published.png" alt="MUSE 今日搭配平铺画布与移动穿搭体验" width="88%" />

</div>

<br />

---

## ✨ 产品理念

大多数穿搭应用从“推销新衣服”开始，而 **MUSE 2.0** 始终从**你已经拥有的真实衣橱**出发。

通过将**结构化数字衣橱**、**多技能 AI 私人造型师 Lumi**、**可演化的五层风格记忆（Dream 记忆整理）**、**三模式虚拟试衣间**与**可视化个人风格档案**融合在同一套移动体验中，MUSE 帮助你把每一件现有衣物穿出更多组合，并在真正需要补缺时做出零冲动、高复用的决策。

---

## 📱 五大核心交互界面

| 模块 | 定位 | 核心体验与产品亮点 |
| :--- | :--- | :--- |
| **今日 · Today** | 每日穿衣起点 | 三场景可交互平铺穿搭画布（轻松日常 / 周末漫步 / 见面时刻），自由换衣与锁定槽位；集成天气与日程穿衣简报、主动定时穿搭任务 |
| **发现 · Discover** | 穿搭社区与单品灵感 | 站内完整图文社区画廊与单品瀑布流；无价格干扰的纯服装视觉浏览，直连「衣橱可复用件数」与「买它之后」组合预演 |
| **Lumi · AI 造型师** | 多模态对话式造型中枢 | 沉浸式可折叠导航对话流，支持传穿搭图 / 拍衣橱 / 查单品图 / 贴链接与历史会话回溯；推理轨迹可折叠，所有回复以 **Generative UI 动态卡片** 聚合呈现 |
| **衣橱 · Wardrobe** | 结构化数字资产库 | 每件单品沉淀颜色、材质、版型、品牌、穿着频次与多维风格/场合标签；支持单件录入、批量入库、生命周期流转（在穿 / 洗护 / 闲置）与衣橱诊断 |
| **我的 · Profile** | 风格进化与数据中心 | 五维风格 DNA 雷达图、按 4 大维度聚合的风格记忆图谱、Dream 深度整理确认流、SVG 环形衣橱利用率报告、高频单品排行与 3 个月成长路线图 |

> **三大全局共享工作台**：**虚拟试衣间**（照片试穿 · 实时换装 · 左右并排 / 滑屏叠图 A/B 对比）、**智能尺码顾问**（身体围度 + 参考衣锚点 + 成衣平铺差值矩阵）、**买它之后**（真实衣橱增益预演）。

---

## 🏛 系统整体架构

MUSE 2.0 采用 **单主控 Agent + 专业造型 Skills + 共享 Custom Tools + 五层记忆引擎** 的分层编排架构，所有结构化工具结果直接映射为前端 Generative UI 交互卡片：

```mermaid
flowchart TB
    subgraph Entry["交互与触发层"]
        direction LR
        U1["多模态用户对话"]
        U2["定时穿搭任务"]
        U3["应用内快捷操作"]
        U4["个人风格档案"]
    end

    subgraph Core["Lumi 智能编排与记忆中枢"]
        direction LR
        M["五层风格记忆<br/>5-Layer Memory"]
        D["Dream 记忆整理引擎"]
        A["Lumi 主造型 Agent"]
        UI["Generative UI 卡片渲染<br/>搭配卡 · 单品画廊 · 报告 · 对比"]
    end

    subgraph Skills["专业造型 Skills 矩阵"]
        direction LR
        S1["穿搭造型"]
        S2["趋势灵感"]
        S3["购物决策"]
        S4["尺码分析"]
        S5["虚拟试衣"]
        S6["风格研究"]
        S7["生活排期"]
    end

    subgraph Tools["共享 Custom Tools 与底层能力"]
        direction LR
        T1["结构化个人衣橱<br/>色彩 · 材质 · 标签"]
        T2["社区灵感与商品检索"]
        T3["照片与实时视觉试穿"]
        T4["天气与日程上下文"]
        T5["PostgreSQL 业务数据"]
    end

    U1 & U2 & U3 & U4 --> A
    A <--> M
    M --> D
    D -.->|"待确认洞察 → 用户确认后生效"| U4
    A --> UI
    A --> Skills
    S1 & S2 & S3 & S4 & S5 & S6 & S7 --> Tools

    style Entry fill:#F8FAFC,stroke:#E2E8F0,color:#0F172A
    style Core fill:#EFF6FF,stroke:#BFDBFE,color:#1E3A8A
    style Skills fill:#FAF9F7,stroke:#E7E5E4,color:#1F1E20
    style Tools fill:#F8FAFC,stroke:#E2E8F0,color:#0F172A
    style A fill:#2563EB,stroke:#1D4ED8,color:#FFFFFF
    style D fill:#1E40AF,stroke:#1E3A8A,color:#FFFFFF
    style M fill:#FFFFFF,stroke:#93C5FD,color:#1E3A8A
    style UI fill:#FFFFFF,stroke:#93C5FD,color:#1E3A8A
```

---

## 🧠 五层风格记忆与 Dream 记忆整理

人的穿搭风格是立体的、动态演化的，而非几条孤立的静态标签。MUSE 内建 **五层风格记忆体系** 与 **Dream 记忆整理引擎**，让 AI 随着你的衣橱变化、实穿反馈与审美迁移持续进化，同时将控制权 100% 交还给用户。

### 记忆归纳与确认闭环

```mermaid
flowchart TB
    subgraph Signals["多源行为与资产信号"]
        direction LR
        I1["历史造型对话"]
        I2["近期衣橱结构<br/>色彩 · 材质 · 标签"]
        I3["穿搭采纳记录"]
        I4["实穿与天气反馈"]
        I5["尺码合身反馈"]
    end

    B1["用户级历史信号聚合"]
    B2["按维度与时间窗口分批整理"]
    DR["Dream 记忆整理引擎"]

    subgraph Insights["四维结构化洞察提炼"]
        direction LR
        O1["色彩与材质偏好归纳"]
        O2["矛盾偏好与审美变化识别"]
        O3["季节特征与衣橱缺口分析"]
        O4["长期穿搭公式沉淀"]
    end

    G["用户确认闸门<br/>显式偏好不可被推测覆盖"]
    P["个人风格档案 & 聚合图谱"]
    N["驱动下一轮 Lumi 个性化推荐"]

    I1 & I2 & I3 & I4 & I5 --> B1 --> B2 --> DR
    DR --> O1 & O2 & O3 & O4
    O1 & O2 & O3 & O4 --> G --> P --> N

    style Signals fill:#F8FAFC,stroke:#E2E8F0,color:#0F172A
    style Insights fill:#FAF9F7,stroke:#E7E5E4,color:#1F1E20
    style DR fill:#2563EB,stroke:#1D4ED8,color:#FFFFFF
    style G fill:#EFF6FF,stroke:#93C5FD,color:#1E3A8A
    style P fill:#ECFDF5,stroke:#A7F3D0,color:#065F46
```

### 五层记忆优先级模型

| 层级 | 记忆类型 | 典型内容 | 覆盖与生效规则 |
| :---: | :--- | :--- | :--- |
| **L1** | **基础档案** | 常驻城市、通勤场景、日常节奏 | 用户显式维护，最高优先级 |
| **L2** | **显式偏好** | 版型喜好、色彩禁忌、材质倾向 | **不可被系统推测自动覆盖** |
| **L3** | **实穿反馈** | 雨天避开麂皮、鞋履舒适度、尺码差值 | 实时沉淀，直接参与下一轮搭配过滤 |
| **L4** | **行为记忆** | 高频单品、采纳公式、衣橱标签聚类 | 自动统计，按季节周期动态更新 |
| **L5** | **推测洞察** | Dream 提炼的新趋势与衣橱缺口建议 | **进入待确认流，仅经用户确认后长期生效** |

---

## 🎨 Generative UI 动态卡片体系

Lumi 的每一次回复不再是大段纯文本，而是遵循 **“服装视觉优先、多图自动聚合、渐进式信息披露”** 原则的 11 种动态交互卡片：

- **可切换平铺穿搭卡 (`OutfitCard`)**：多套方案自动合并为 1 张卡片，顶部胶囊一键切换 `稳妥方案 | 风格突破 | 进阶混搭`，还原真实衣物平铺质感。
- **横向单品画廊 (`ProductCard` / `ProductShelfCard`)**：多件检索结果自动去重聚合为横向滑动单品栏，聚焦版型图与衣橱可搭套数，一键直达试穿与「买它之后」。
- **社区灵感条 (`InspirationCard` / `InspirationStripCard`)**：多图社区穿搭聚合展示，标注衣橱可复用单品数，支持一键「用衣橱复刻」。
- **轻量可展开报告 & 视觉对比 (`ReportCard` / `ComparisonCard`)**：默认仅呈核心结论与关键指标，详细维度对比与品类柱状图按需展开，零信息过载。
- **全场景闭环卡片**：`TryOnCard`、`SizeCard`、`WeatherCard`、`CalendarCard`、`MemoryCard`、`TaskCard`。

---

## 🛠 技术栈

| 层级 | 技术选型 |
| :--- | :--- |
| **移动端 Web 前端** | React 19 · TypeScript · Vite 7 · Lucide Icons · 自定义 Editorial Design Tokens |
| **业务 API & 异步 Worker** | Node.js 22+ · Fastify · PostgreSQL 17 · 事务租约队列 · SSE 流式进度推送 |
| **AI 编排与多模态能力** | 多技能 Agent 编排引擎 · 5-Layer Memory & Dream 整理引擎 · 高清/实时视觉试穿 · 实时商品与灵感检索 |
| **质量保障与契约** | OpenAPI 3.1 契约校验 · TypeScript Strict Build · Node Test Runner 单元测试与集成测试 |

---

## 🚀 快速启动

### 环境要求

- **Node.js** `22.18+`（已在 Node 22 / 24 验证）
- **PostgreSQL 17**（支持 Docker Desktop 或本地原生 PostgreSQL 17 运行时）

### 一键本地启动

```bash
# 1. 安装依赖
npm ci

# 2. 初始化环境变量（首次创建后配置 SESSION_SECRET 与服务端模型凭据）
cp .env.example .env

# 3. 启动全栈服务（PostgreSQL 迁移 + API + Worker + Vite 前端）
npm run dev:full
```

启动完成后访问 **[http://localhost:5179](http://localhost:5179)**。  
如需导入体验衣橱素材，可在启动后运行 `npm run demo:seed`。

### 常用开发命令

```bash
npm run dev       # 仅启动前端（无后端 API 时自动进入本地交互演示模式）
npm run build     # TypeScript 类型检查 + 生产包构建
npm test          # 运行领域逻辑、记忆引擎、卡片工厂与检索契约单元测试
npm run test:db   # 连接专用测试库运行全套数据库集成测试
npm run check     # 完整构建与测试流水线
```

---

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
├── docs/                    # 完整产品 SPEC、本地开发指南与 OpenAPI 契约
└── public/assets/           # 独立单品体验素材与基础模特参考图
```

---

## 📄 许可协议

原创代码与文档采用 [MIT License](LICENSE) 开源许可。第三方依赖与视觉素材授权详见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。  
请勿将 `.env` 密钥文件、个人私有照片及本地运行时数据提交至版本库。
