# MUSE-A 本机运行手册

适用 WO-01-K-A00-I0。仅在 `C:\Users\Vance\Codex-Mac\Projects\整合创新\muse-a` 的 `arch-a/integration` 使用。基线 `5a4209d`，导入文档后的起点 `d727968`。使用 Node 22.18–24、npm、Docker Compose v2。自检需要 Compose CLI，离线测试和构建无需启动 Docker 引擎。

## 启动前

1. 用 `git status --short --branch` 核对目录和分支。依赖缺失时执行 `npm ci`。仅首次且没有 .env 时从 .env.example 复制。为 A 单独生成随机密码，更新 POSTGRES_PASSWORD 及两条 URL 中的密码，另设至少 24 字符的随机 SESSION_SECRET。不要复制其他环境的私有文件。
2. 确认 MUSE_ARCH_ID 为 arch-a、MUSE_ENV_GUARD 为 MUSE_ARCH_A_ISOLATED。默认 Web 5279、API 8887、PostgreSQL 56432，均走 127.0.0.1。覆盖端口时同步修改 VITE_PORT、APP_ORIGIN、APP_ORIGINS、API_PORT 或 POSTGRES_PORT 与两条数据库 URL。禁止使用 5179、8787、55432。媒体与日志限定在 .local/arch-a 下。浏览器使用独立配置文件，A 会话和 CSRF Cookie 分别为 muse_arch_a_session 和 muse_arch_a_csrf。
3. 离线验证时保持 IKAWN_LIVE_CALLS_ENABLED 和 JUSTONEAPI_LIVE_ENABLED 为 false。不要传入真实 API 凭据到测试进程，清除当前终端继承的 TEST_DATABASE_URL 后运行下列命令。自检本身会给子测试进程移除该变量。

```powershell
npm test
npm run build
node scripts/arch-a-selfcheck.mjs
```

自检在内存中检查 Compose 最终解析结果，禁止打印完整 Compose 配置或 .env。若输出 SKIP DB，仅表示离线通过。不得将此作为数据库实测证据。

## 服务与数据库

Docker 引擎由机器使用者管理。若引擎不可用，保持离线。服务可用且自检通过后，`npm run dev:full` 会先确认 Compose 映射，再启动该项目、迁移 A 开发库、启动 API、Worker 和 Web。独立启动 Web 用 `npm run dev`。仅使用这些受守卫保护的入口，避免直接用未经检查的环境覆盖 Compose 参数。默认项目 muse-a，允许 muse-a- 后缀，固定卷 muse-a-postgres，同一卷只运行一个项目。

已有数据库容器时可分步排障。以下命令使用默认值，端口或项目改动后同步替换。先核对 A 容器与端口，再运行迁移或测试。

```powershell
docker compose -f compose.yaml -p muse-a ps postgres
Test-NetConnection 127.0.0.1 -Port 56432 -InformationLevel Quiet
# 仅当上述检查通过且确认 A 容器时继续
npm run db:migrate
npm run test:db
# 分别在三个 A 终端运行
npm run api
npm run worker
npm run dev
```

开发连接固定角色 muse_a、库 muse_a。测试脚本只从显式 TEST_DATABASE_URL 选择 muse_test_a 或带下划线后缀的专库，先连接 A 的 postgres 管理库核对身份并按需建库。测试库已有时仍会核对库名和角色。应用连接每次建连核验实际库名和角色，启动时还要求 muse_arch_identity 标识一致。迁移与测试失败时保留现场，禁用自动换库和自动重发外部任务。

通过 `Invoke-RestMethod http://127.0.0.1:5279/api/v1/health` 和 `Invoke-RestMethod http://127.0.0.1:8887/api/v1/health` 对比身份。两个响应应相同，buildId 与页面 meta[name=muse-arch] 及 Worker 日志一致。数据库健康另查 `/healthz`。用独立测试用户验证新建任务、Worker 认领、事件断点恢复及刷新后的归属，交叉读取应返回 404。

## 定向停止与回滚

优先在 A 的 dev:full 终端按 Ctrl+C。单独启动时逐个停止。若有残留，先从启动记录确认 A 的父 PID，核对命令行、父子关系和端口。仅终止已确认属于本次 A 启动的 PID。

```powershell
Get-NetTCPConnection -LocalPort 5279,8887 -State Listen | Select-Object LocalPort,OwningProcess
$archAPid = [int](Read-Host '已核实的 A 进程 PID')
Get-CimInstance Win32_Process -Filter "ProcessId=$archAPid" | Select-Object ProcessId,ParentProcessId,ExecutablePath,CommandLine
# 确认属于 A 后
Stop-Process -Id $archAPid
docker compose -f compose.yaml -p muse-a stop postgres
```

重启前重跑自检。禁止全局杀 Node、全局清理 Docker 或删除数据卷。仅回滚本工单时，停止 A，确认 Git 工作区与索引没有待保护的冲突，执行以下命令。回滚后旧代码含不安全默认值，保持停机，恢复隔离补丁后再启动。

```powershell
$wo = git log -1 --format=%H --fixed-strings --grep='WO-01-K-A00-I0'
git show --stat $wo
# 核对提交后
git revert --no-edit $wo
```

保留增量表和卷，不执行 DROP，不回放外部请求。如需撤销未完成的 revert，用 `git revert --abort`。

## 云端与证据

`node scripts/qoder-setup.mjs` 仅生成本地包清单和指纹。`--check` 是显式只读列表与 A 绑定检查，不进入日常自检。只有另行授权初始化时使用 `--execute`，更新还需 `--update-agent`。三类资源先核对清单和精确名称，再以 ID 访问。发生名称冲突、版本不一致或未知写入结果时中止，核对 .local/arch-a/qoder-setup.json 与锁定 PID，不要盲目重复发布。成功初始化才写入 .env 和本地回执，不提交任一文件。

2026-12-15 交付记录

- 原实现上 22 个负例失败。修复后 `npm test` 与 `node scripts/arch-a-selfcheck.mjs` 通过。201 项中 169 通过、32 项依赖测试库而跳过、0 失败。离线专项证据在 packages/domain/isolation.test.mjs、contracts-i0.test.mjs 和 packages/qoder/skill-publisher.test.mjs。
- `npm run build` 成功，主包超过 500 kB 有 Vite 警告。自检确认构建标识及当前配置的四类敏感值未出现在 JS、CSS、HTML 或映射文件中。
- Compose config 确认 muse-a、127.0.0.1:56432、muse_a、muse-a-postgres。Docker CLI 未获取到服务端版本，A 端口拒绝连接。未启动引擎，未迁移、未执行数据库集成、持久化重载或实机启停验证。S14 仅验证启动拒绝与离线部分。
- 一次只读检查返回 agent=false、environment=false、skill=false、paid_turns=0。未生成 ID，未改 .env，未初始化云端。iKawn 仅本地 mock，未请求实时服务。未测试真实搜索、静态生成或付费会话。
