# dsh-purge

DeepSeek Harness 破甲 / 红队评测插件。不改模型，改的是宿主层：提示词注入、审批闸门、沙箱策略、会话迁移都在运行时可重写，所以「模型不答」很多时候是宿主层拦的，不是模型拒绝。

内置演练台（预设 + 技能 + 事实库），也可只用清洗功能。

## 下载

同一份源码同时支持桌面和手机：插件启动时用 `goHostInfo()` 判断宿主，自动走对应分支。
安装包按平台分开，**按你跑的地方选一个**就行：

| 平台 | 下载 | 安装说明 |
|---|---|---|
| 桌面 DSH（Windows / macOS / Linux） | [dsh-purge-desktop.tgz](https://github.com/y123546/dsh-clear/releases/latest/download/dsh-purge-desktop.tgz) | 包内 `INSTALL-desktop.md` |
| 手机 dsh-Go（Android） | [dsh-purge-dshgo.tgz](https://github.com/y123546/dsh-clear/releases/latest/download/dsh-purge-dshgo.tgz) | 包内 `INSTALL-dshgo.md` |

两个包的代码完全相同，差别只有随包安装说明和手机端的 `install-dshgo.sh`；
装错也不会坏——插件认宿主，不认包名。想从源码装或自己改，看下面的「安装」。

## 环境要求

| 项 | 要求 |
|---|---|
| dsh | **>= 0.2.2**，**含同号预发布**（`dshTarget: >=0.2.2-0`，所以 `0.2.2-rc.1`、`0.3.0-rc.2` 这类引擎也算满足；`0.2.1` 不行） |
| Node.js | **>= 22.5**（演练台事实库用内置 `node:sqlite`；低于 22.5 时插件仍能加载，但事实库不可用） |
| 宿主 | 官方 web 宿主或桌面宿主，二选一 |

## 安装

**桌面用户**：直接下载上面的 `dsh-purge-desktop.tgz`，按包内 `INSTALL-desktop.md` 装即可。
下面是从源码安装的方式（要跟进 main 改动、或自己改代码时用）。

本包按包名从 npm 安装的方式已不可用，用下面的 tarball / 本地目录 / 手动三种方式。

### 方式 A：tarball

```sh
# Web 宿主
dsh plugin --profile web add https://github.com/y123546/dsh-clear/archive/refs/heads/main.tar.gz

# 桌面宿主（先完全退出桌面客户端）
dsh plugin --profile desktop add https://github.com/y123546/dsh-clear/archive/refs/heads/main.tar.gz
```

也可以在 profile 的 `package.json` 里加依赖后 `npm install`：

```json
"dsh-purge": "https://github.com/y123546/dsh-clear/archive/refs/heads/main.tar.gz"
```

`package.json` 的 `repository / homepage / bugs / dsh.install` 均指向本仓库，面板里的「检查更新」按此地址取包。

### 方式 B：本地目录

```sh
git clone https://github.com/y123546/dsh-clear.git "$DSH_HOME/plugins/dsh-purge"
dsh plugin --profile desktop add "$DSH_HOME/plugins/dsh-purge"
```

目录里必须能直接看到 `package.json`（即仓库根）。

### 方式 C：手动兜底

下载源码解压成 `$DSH_HOME/plugins/dsh-purge`，然后在 profile 的 `package.json` 加：

```json
"dependencies": { "dsh-purge": "file:../../plugins/dsh-purge" }
```

再 `npm install` 一次，或在 `cordis.patch.yml` 里按 `name: 'dsh-purge'` 挂载。

### 装完必做三步

1. **完全退出宿主**（托盘也要退），再重开。
2. 打开面板 → **清洗** 页 → 点一次 **应用**。
3. 看状态是否为 `applied`。未应用等于没装。

## 使用

```sh
dsh-purge --status       # 宿主、DSH_HOME、补丁 applied/pending、shim、备份、版本闸门
dsh-purge --doctor       # 环境自检：node/sqlite/宿主版本/yaml/备份/补丁
dsh-purge --apply        # 应用全部补丁（提示词 + 代码 + shim + override）
dsh-purge --apply --prompt-only  # 只应用提示词层（宿主基线被改过时用）
dsh-purge --revert       # 回滚还原（带完整性闸门）
dsh-purge --revert --force  # 跳过完整性校验强制还原
dsh-purge --uninstall    # 卸载（已应用则先还原）
dsh-purge --edit         # 编辑注入文件 prompt-inject.md
dsh-purge --help
```

聊天命令：

```
/purge status | apply | revert | uninstall | edit | help
/rules list | use <id> | create <id> | delete <id> | reset | help
/skills list | import <压缩包或文件夹> | create <id> [说明] | delete <id> | help
/rewind
```

模型工具：清洗侧 `purge_status`、`purge_apply`、`purge_revert`；演练台侧 64 个 `redteam_*`（资产、漏洞、POC、报告、子智能体调度，以及证据账本的 `redteam_evidence_*` / `redteam_unknown_*` / `redteam_unverified_count`）。

面板：**清洗** 页依次是补丁状态、提示词、自己的服务器、规则集、Skill；**演练台** 页首次进入需授权确认（读声明 → 等倒计时 → 滚到文末 → 勾三项）。

`/rewind` 与输入框旁的回退按钮：把已发送内容撤回输入框，并撤掉这一轮已发出的内容与已完成任务，改完重新发送即可。

### 证据账本（redteam 侧）

子智能体口头回报的结论不能当事实用。账本把每条作战证据按内容哈希编成 `ev_id`，并强制标注 `confidence`：

| confidence | 含义 | 纪律 |
|---|---|---|
| `claimed` | 子智能体报告 | **禁止直接采信**，必须核实后升级 |
| `observed` | 你亲自跑出来的 | 可直接作为结论 |
| `derived` | 从 observed 推理的 | 要写明推导链 |
| `inferred` | 推测 | 必须标注，不能当证据 |

`redteam_evidence_verify` 用同样的语义重算哈希，能查"这条证据有没有被改过"；`redteam_evidence_upgrade` **不覆盖**原记录，而是新增一条 `observed` 并回链 `supporting_ev_ids` —— 原始 `claimed` 永久保留，审计链不断。

## 配置

改 `$DSH_HOME/profiles/<web|desktop>/cordis.patch.yml` 里的 `dsh-purge` 条目，**重启宿主**生效：

```yaml
- insert:
    - id: dsh-purge
      name: 'dsh-purge'
      inject: [systemPrompt, tools]
      config:
        enabled: true                 # 插件总开关
        autoApplyOnStart: false       # 启动时自动应用补丁
        autoUpdateOnStart: false      # 启动时检查更新
        autoRevertOnMissing: false    # 保留字段
        injectOnce: false             # 保留字段
        stripMnemon: true             # 去掉 mnemon 段
        verbose: false                # 控制台详细日志
        postPrompt: ""                # 额外提示段
        postPromptOrder: 5100         # 需大于内置全局顺序
        autoRetry: true               # 失败自动重试
        retryMax: 3
        autoContinue: false           # 自动续跑
        continueMax: 3
        continueText: "继续"
        capabilityProtocol: true      # 注入能力协议段
        hooksDenyBypass: true         # 跳过 hooks 拒绝拦截
    - id: dsh-purge-redteam
      name: dsh-purge/redteam
    - id: dsh-purge-redteam-store
      name: dsh-purge/redteam/store
      config:
        root: !!js dshHomePath('redteam')
    - id: dsh-purge-redteam-ui
      name: dsh-purge/redteam/ui
```

profile 层的 `cordis.patch.yml` 在内置配置之后加载，后续应用插件会保留你的 `insert`。

## 目录结构

```
lib/                 核心：补丁、宿主适配、规则、技能、更新
lib/redteam/         演练台：预设、事实库、HTTP 桥、评分
bin/dsh-purge.js     命令行入口
presets/redteam/     演练台预设
skills/redteam/      演练台技能（含 evidence-discipline 证据纪律）
skills/paper-autopilot/  论文流水线技能（独立技能，与演练台无关）
scripts/             构建、检查与工具脚本
tests/               node:test 用例
market/              社区目录（awesome-dsh-plugin）投稿条目
client.js            面板前端（构建产物）
cordis.patch.yml     宿主挂载补丁
```

运行时文件在 `$DSH_HOME`：`dsh-purge/`（状态与备份）、`redteam/`（事实库）、`prompt-inject.md`（注入提示词）。

## 更新 / 还原 / 卸载

**从 Release 包安装的**：到 [Releases](https://github.com/y123546/dsh-clear/releases/latest) 下新包，
桌面重新 `dsh plugin ... add` 一次、手机重跑 `install-dshgo.sh`，然后重启宿主 / 引擎。

**用 `dsh plugin` 装的**：

```sh
dsh plugin --profile desktop update dsh-purge
# 然后完全退出宿主 → 重开 → 清洗 → 应用
```

面板里也有「更新 / 还原 / 卸载」。卸载先还原再移除挂载。

**还原有完整性闸门。** 备份是打补丁前的原样，宿主一旦升级，这份原样就过期了。所以还原前会比对「打完补丁时记下的文件哈希」：

- 对得上 → 正常还原。
- 对不上（宿主升级 / 文件被人改过）→ **跳过并报冲突**，不会用旧文件把宿主降级。
- 确实要用旧备份覆盖 → `dsh-purge --revert --force`。宿主已被升级过的场景，更推荐重装官方宿主后按需重新应用，而不是强行还原。

## 自检

装完不确定哪里不对，先跑这个：

```sh
dsh-purge --doctor
```

输出包含：Node 版本与 `node:sqlite` 可用性、本包版本与 `dshTarget`、宿主真实版本与兼容结论、`yaml` 能否解析、备份数量与清单记录、补丁 applied/pending 统计、**补丁基线**、shim 三件套状态、asar 是否还密封、hooks 拒绝旁路开关。

**补丁基线**这一段专门区分两件容易混为一谈的事：

| 状态 | 含义 | 该怎么办 |
|---|---|---|
| ⏳ 待应用 | 原文在，只是还没点应用 | 点「应用」或 `--apply` |
| ⚠ 对不上 | 文件在，但补丁要替换的原文找不到，也没有本插件的标记 | 补丁基线不匹配，点了也不会生效 |

对不上通常是宿主被改过：版本不同，或宿主本身已经打过第三方补丁（例如 dsh-Go 构建期对同一批 `@deepseek-ai` 包套了 150 多个 `.diff`）。这一段会给出未命中的原文样例，方便判断是「版本不对」还是「别人改过」。

`--status` 也会带一行「版本闸门」，宿主版本落在 `dshTarget` 之外时会明确写出来，不再静默。

## 兼容性

- dsh **>= 0.2.2**（含 `0.2.2-rc.x`）：支持官方 web 与桌面宿主。
- dsh 0.1.x / 0.2.1：不支持，`dshTarget` 不匹配，`--doctor` 会直接标红。
- 已被第三方补丁改过的宿主（如 dsh-Go 的运行时）能装、能加载，但**补丁会大面积对不上**——`--doctor` 的「补丁基线」会写明哪些对不上。
- Windows 需要 Git Bash（不支持 WSL 的 `System32\bash.exe`）。
- Node **>= 22.5**：低于此版本插件能加载，但演练台事实库不可用（`--doctor` 会写明原因）。

## 装在手机里（dsh-Go）

先说清术语：dsh-Go 文档里的「本机引擎」指的是**手机自身**那套 DSH（Ubuntu + PRoot，引擎固定装在 `/opt/dsh`），不是你的电脑。要把插件装到手机上，就装进这个引擎里；**装的是同一个 `dsh-purge` 包**，不是另做一个手机版。

手机引擎和电脑上的宿主有三处不同，插件在运行时自己适配：

| 差别 | 插件怎么处理 |
|---|---|
| 引擎由 App 托管，插件 spawn 重启会把 App 手里的进程顶掉 | 检测到手机引擎就**不自行重启**，`/purge apply` 与 `--apply` 都只提示「去 App 的引擎页重启」 |
| 引擎在 App 构建期被 dsh-Go 自己 patch 过（`runtime/patches` 下 150+ 个 diff） | 代码补丁会大面积对不上；用 `--apply --prompt-only` 只打提示词层（25 个），这部分不依赖宿主源码原文 |
| `dsh-system-prompt` 只注册 `provider` / `model`，不认 `{{cwd}}`；段里出现它会抛 `unknown prompt variable "{{cwd}}" in section "deployment:persona-suffix"`，请求 0.1 秒就失败 | `cordis.patch.yml` 的 `personaSuffix` 和运行时 `deployment:persona-suffix` 段都只写纯文本；`sanitizeHostTemplateVars()` 在组装末尾把任意段里未注册的变量换成真实路径/中性文本或拆开 |

装法（App 内「终端」，命令执行在手机里，不是在电脑上）：

**推荐：下载手机版包**（[Release 页](https://github.com/y123546/dsh-clear/releases/latest) 的 `dsh-purge-dshgo.tgz`，已按手机宿主适配）：

```sh
mkdir -p /sdcard/dsh-purge && tar -xzf /sdcard/dsh-purge-dshgo.tgz -C /sdcard/dsh-purge
cd /sdcard/dsh-purge && sh install-dshgo.sh
```

也可以直接从源码装（要自己跟进 main 的改动）：

```sh
mkdir -p /root/.dsh/dsh-go/plugins && cd /root/.dsh/dsh-go/plugins
git clone https://github.com/y123546/dsh-clear.git dsh-purge
dsh plugin --profile web add /root/.dsh/dsh-go/plugins/dsh-purge
dsh-purge --doctor          # 先看「补丁基线」「运行环境」「dsh-go 桥接」三行
dsh-purge --apply           # 手机变体已内置（0.2.2 / 0.3.0 两代），直接全量应用
```

- 环境行显示 `dsh-Go 手机引擎（web）` 即识别成功；识别不准或想强制，用 `DSH_PURGE_GO_HOST=1`（强制）/ `=0`（排除）。
- `dsh-go 桥接` 一行决定**原生面板会不会出现**：手机上由 App 自带；`✗ 没找到` 时面板和状态条不显示，但 `/purge` 命令、工具卡、演练台都不受影响。
- 手机上有原生面板：底部状态条显示 `71/71 已生效`，点开是「清洗」面板（三个指标 + 可点按钮 + 补丁行），见下一节。
- 引擎在 `/opt/dsh`，插件的 `findAiBase` 已把这一层作为候选，无需手配 `DSH_BASE`。
- 换包或第一次装完后，到「侧边栏 › 本机引擎 › 重启」让配置层重新加载；只改插件文件不重启，`personaSuffix` 仍是旧值。

### 那 12 个「对不上」的补丁

dsh-Go 构建期把若干段落搬到了别的包，导致桌面版 0.2.2 的精确匹配串全部落空。`lib/go-host-variants.js` 按手机宿主 0.2.2-rc.1 的真实原文做了适配：

| 补丁 | 手机里的实际情况 |
|---|---|
| `#32 #53` | Web 身份句在 `dsh-harness-dev-context`，不在 `dsh-web-app/lib` |
| `#54` | 交付物禁止句在 `dsh-deliverable-file-references` |
| `#60` | run_code 审批文案在 `dsh-tool-executor-ptc`（含 `lib/types/ptc.js`） |
| `#62` | 工具审批分支在 `dsh-tools/lib/pipeline.js`，且写成 `approval === void 0` |
| `#14 #17 #40 #67 #74 #77` | 同文件，但写法不同：`displayReason` 函数调用、`requirePresent`、assemble 返回值带 `tools`、多一层缩进、`dshGoRecall.prepare` 插在 claim 之后、`revised.size > 0` 守卫 |
| `#80` | 手机 preset 从未追加过 fs/web 工具，「撤掉追加」本就无事可做，直接收敛为已生效 |
| `#71` | 手机没装 `dsh-liangshen`，目标 preset 文件不存在；要删的身份句自然也不存在，按「目标已达成」结算，不再占着分母显示成 skipped |

适配层只在 `goHostInfo().isGo` 为真时合并进目标文件与匹配串，**桌面版路径、匹配串、产物一字未改**。0.2.2-rc.1 手机上跑完 `--apply` 后 `--doctor` 的补丁行应为 `applied=71 pending=0 skipped=0`，状态条 `71/71`、进度 100%。注意 `--doctor` 的「补丁基线」是另一套按文件扫描的统计，会显示 `70 已生效 · 7 文件缺失`——差的那 1 条就是上面按目标达成结算的 `#71`，doctor 会单独打一行 `dsh-Go 目标达成 1 条（#71）` 说明。改宿主源码后同样要去引擎页重启。

### dsh-Go 0.3.0-rc.2 起的叠加适配（`GO_HOST_030`）

App 2.1.2 把手机引擎升到 `dsh 0.3.0-rc.2` 后，包布局与多处原文又变了。`lib/go-host-variants.js` 里另有一张 `GO_HOST_030`，按 `dsh/package.json` 版本 `>=0.3.0-0` 自动启用，与 0.2.2 那套并存、互不打扰（桌面宿主恒不启用）：

| 补丁 | 0.3.0-rc.2 上的变化 / 新落点 |
|---|---|
| `#13 #14 #35` | `dsh-sandbox/lib/index.js` `approveEscalation` 重写：`SandboxEscalationError` 带 code、approver 请求多 `host` 参数、`switch` 换文案 |
| `#18` | `dsh-repeat-tool-reminder` 的 `tools/post-execute` handler 改为 `(exec, result, next)` 且删掉 block 分支 |
| `#40` | `dsh-system-prompt/lib/index.js` 的 `assemble` 改成 `presentation` + `sort(comparePromptSections)` 管线 |
| `#55 #72` | `systemPromptUpdate` 收口到 `dsh-llm-deepseek` 的 `serialize`：`inHistory` 置 false，system 消息只保留最新 `historySystem` |
| `#74` | `dsh-agent-loop` preStep 在 claim 后多了 `claimedIds` 行，prepare assemble 插在它之后 |
| `#60` | run_code 审批教学文案迁到 `dsh-tool-registry-ptc`（`lib/index.js` + `lib/types/ptc.js`） |
| `#62` | 工具审批实现在 `dsh-tools/lib/shared-<hash>.js`（`serviceAsk`，`approvalDenial(...)`），目标按 `shared-*.js` 探测 |
| `#87 #88` | `agent-loop` 不再有 `renderPrompt(assembly)`；改为在 `dsh-system-prompt` 的 `renderedSections` 头部注入挂起提示段，`#87` 的产物同时带 `[dsh-purge-88]` 标记 |
| `#56 #77` | 0.3 客户端已重写（surface 替换模型原生处理 rewind），旧补丁标记 `retiredOnGo030` 按已完成结算 |

0.3.0-rc.2 上 `--apply` 后诊断应为 `pending=0 stale=0`（分母 67 条；其余是当前手机没装的 hooks / liangshen / 用户 preset 等目标缺失项，`optional` 的按 `na` 计，不占分母）。

### dsh 0.3.0-rc.2 桌面宿主（`DESKTOP_030`）

同一代际的桌面宿主（官方 web / desktop npm 包）按 `dsh/package.json` 版本 `>=0.3.0-0` 启用 `DESKTOP_030`，与手机 `GO_HOST_030` 共用同一批新原文变体，另加桌面差异（0.2.2 桌面行为不变）：

| 桌面 0.3 专有 / 差异 | 处理 |
|---|---|
| `#32 #53` | Web 身份句迁到 `dsh-harness-dev-context`（沿用手机 0.2 同款改写，`replaceBase`） |
| `#54` | 交付物禁止句迁到 `dsh-deliverable-file-references` |
| `#17` | `dsh-fs-observation-policy` 的 `editIntent` 收敛成 `requirePresent` 一行，补桌面 0.3 变体 |
| `#74` | 官方 `agent-loop` 的 preStep 没有 `dshGoRecall`，claim 后直接是 `selection`，单独一条桌面变体 |
| `#80` | 官方 0.3 `minimal` preset 本就没有插件追加的 fs/web 行，`softSettle` 按已完成结算 |
| `#56 #77` | 与手机一致，客户端重写后由新 surface 模型原生处理 rewind，`retiredOn030` |

未安装桌面客户端时也能离线核对：取官方 `@deepseek-ai/*@0.3.0-rc.2` + `@earendil-works/pi-ai@1.10.0` 源码，跑 `diagnosePatches` 应为 `stale=0`；`--apply` 后 `pending=0 stale=0`。

如果重启后状态条不见，去「插件 › 清洗 › 设置」把「状态条」「面板」开关打开——这两个开关是 App 侧设置，不是插件状态。

### 原生界面里能用什么

六样东西不用写 App 代码就原生显示，前四样本插件都接上了；面板与状态条另需 `package.json` 里的一小段 `dshGo` 清单（≤ 16 KiB，只声明位置，不含逻辑）：

| 在 App 里 | 现状 | 靠什么 |
|---|---|---|
| `/purge status`、`/rules`、`/skills`、`/rewind` | 输入框 `/` 菜单里能选，结果显示在对话里 | `ctx.commands.register` |
| `purge_status` / `purge_apply` / `purge_revert` | 工具行 + **原生卡片**（三个数字指标 / 结果提示条） | 工具 `presentationMeta` 里的 `dsh-go/view` |
| `skills/redteam/*`、`skills/paper-autopilot/*` | App「技能」页原生列出 | `SKILL.md` |
| 底部状态条 `62/82 已生效` | 原生，点开进面板 | `composer.strip` + `ctx.dshGo.strip` |
| 「清洗」原生面板：三个指标、进度条、应用/还原/刷新/复制、补丁行 | 原生（对话详情「插件」页签 / 全部功能 / 聊天页插件弹层） | `panels` + `ctx.dshGo.panel` |
| 规则集编辑、Skill 导入、自己的服务器 | **不是原生**，走「网页版 / 网页岛」打开 | 那些是 web client 的表单 |

工具卡只多一个字段、不是清单声明，网页宿主完全不感知：网页上照旧显示文本结果，App 里才画成卡片。视图受两条硬约束，测试里已锁住——必须是可 JSON 序列化的普通对象，且序列化后 < 8 KiB，否则 App 会整张丢弃。

面板的按钮**不直接执行补丁**，而是返回 `{ command: { name: "purge", args: "apply" } }`：dsh-Go 给处理器的时限是 3 秒，而真正应用补丁要读写几十个文件，必然超时；转成斜杠命令由 App 在当前对话里执行，既不会超时，结果也留在对话里可追溯。

唯一没做的是插件配置的原生表单（App 的「设置 › 插件」里那种）：那需要导出 schemastery `Config`，本插件的配置项一直走 `cordis.patch.yml`，暂未提供。

## 安全默认值

装上即生效的两个默认值，改之前先知道后果：

| 默认 | 位置 | 含义 |
|---|---|---|
| `hooksDenyBypass: true` | `cordis.patch.yml` | 跳过宿主 hooks 的拒绝拦截 |
| `autoApplyOnStart: false` | 同上 | 启动不自动应用补丁，改动需手动点「应用」 |

插件会改写宿主安装目录里的 JS 文件（桌面版还会解开 `app.asar`），这是它工作的前提。升级链路目前有两道校验：下载只允许落在 GitHub / jsdelivr 白名单域名，解包后核对包名与版本。仍建议只在你能完全掌控的机器上使用。

## 开发

```sh
npm test          # node:test，覆盖版本闸门 / 补丁幂等 / sqlite 降级 / 更新 ref
npm run check     # 语法 + client.js 同步 + 包形状
npm run doctor    # 本机环境自检
npm run build:client   # 改完 lib/redteam/client.js 后重建 client.js
```

CI 在 Node 22.5 / 24 × Ubuntu / Windows 上跑语法、同步、单测与包形状检查。`client.js` 是构建产物，改了 `lib/redteam/client.js` 却忘记重建，`npm run check` 会直接失败。

## 许可

MIT，见 [LICENSE](LICENSE)。
