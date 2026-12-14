# 个人工作台 Workbench

一个**跑在自己电脑上**的个人效率工作台：AI 热点资讯、每日英文学习、CSDN 热榜、每日记账、满分日常、视频学习中转站、生日备忘录，外加「满分日常」里的一条语音录入条。

> **纯本地 · 零第三方依赖 · 零 AI 积分**
> 只用 Node 内置模块 + 原生 JS，不需要 `npm install`，不连数据库，不调用任何大模型；所有数据都是 `data/*.json` 里的明文文件，随时可以看、可以备份、可以改。

![工作台总览 · AI 热点资讯](docs/screenshots/01-ai-news.png)

**开发、扩展、优化请以 [开发手册.md](./开发手册.md) 为准**（架构约定、数据 schema、新增模块步骤、已知坑与落地路线）。本文偏「看懂项目 + 跑起来 + 用起来」。

---

## 目录

- [1. 这是什么](#1-这是什么)
- [2. 快速开始](#2-快速开始)
- [3. 界面与功能导览（图文）](#3-界面与功能导览图文)
- [4. 手机与离线使用](#4-手机与离线使用)
- [5. 架构总览](#5-架构总览)
- [6. 数据文件清单](#6-数据文件清单)
- [7. 各模块实现原理](#7-各模块实现原理)
- [8. API 速查](#8-api-速查)
- [9. 维护要点（踩坑记录）](#9-维护要点踩坑记录)
- [10. 离线 / 部署说明](#10-离线--部署说明)

---

## 1. 这是什么

### 一句话

把「每天要看、要记、要打卡、要提醒自己的事」收进一个本地网页：左边是侧栏导航，右边是内容区，手机上也能打开。

### 三条设计原则

| 原则 | 具体做法 |
|---|---|
| **数据在自己手里** | 没有账号、没有云数据库，所有内容落在 `data/*.json`；删掉文件夹就是删掉全部数据，拷走文件夹就是完整迁移 |
| **零第三方依赖** | 后端只用 `http / fs / path / child_process`，前端原生 JS + CSS，无框架、无构建步骤，`node server.js` 就能跑 |
| **零 AI 积分** | AI 资讯改由本地抓公开 RSS，CSDN 热榜用 Node 内置 `fetch`，英语用一次性生成的静态题库；没有任何按次计费的调用 |

### 功能速览

侧栏共 8 个入口，其中 7 个是功能模块，最后 1 个是「手机访问」页。

| 入口 | 能做什么 | 数据怎么来 / 怎么更新 |
|---|---|---|
| AI 热点资讯 | 看本周 AI 相关资讯、按来源筛选、一键打卡 | 本地抓 4 个公开 RSS；打卡驱动 + 每周最多自动抓一次 |
| 每日英文学习 | 每天一段中英对照 + 生词表、打卡推进进度 | 静态题库 100 篇；打卡才推进到下一天 |
| CSDN 热榜 | 看全站热文、应用内阅读器读正文 | Node `fetch` 抓官方接口；打卡触发或手动「立即抓取」 |
| 每日记账管理 | 记一笔、预购清单、评分走势、占比、年度 CSV 导出 | 纯前端实时统计，后端只做 CRUD |
| 满分日常 | 年目标 / 周计划 / 今日计划 / 总结 / 明日计划、点击加分、趋势图、语音录入 | 全部本地记录，分数前端算 |
| 视频学习中转站 | 存下想看的视频链接，标记进行中 / 已完成 | 标题手填，不内嵌播放器、不抓标题 |
| 生日备忘录 | 按剩余天数排序、朋友 / 家人分组、详情页记喜好 | 后端按东八区算 `days_left` |
| 手机访问 | 局域网二维码、公网隧道地址、离线客户端下载 | `GET /api/mobile/info` + `GET /api/client/download` |

---

## 2. 快速开始

### 2.1 环境要求

- **Node.js 18+**（项目在 v22 上运行；用到内置 `fetch`）
- Windows 为主（一键脚本是 `.bat`）；macOS / Linux 用手动方式同样可跑
- 浏览器：Edge / Chrome 等现代浏览器；手机端浏览器也可
- **不需要** `npm install`、不需要 Python（仅 `daily_english_script/parse_materials.py` 这个存量脚本用得到）

### 2.2 启动

```bash
# 方式一：一键启动（Windows，推荐）
双击 start-workbench.bat
# 会自动：清理占用 3456 端口的旧进程 → 启动 server.js → 建立 Cloudflare 隧道 → 打开浏览器

# 方式二：手动
cd workbench
node server.js
# 本机访问 http://localhost:3456
```

`start-workbench.bat` 末尾的 `pause` 窗口不要关：按任意键会把本地服务和隧道一起退出。

### 2.3 验证是否跑起来

```bash
curl http://localhost:3456/api/status          # 返回各数据文件修改时间
curl http://localhost:3456/api/english/today   # 返回今天的英语内容
curl -I http://localhost:3456/                 # 首页 200
```

浏览器打开 http://localhost:3456 看到侧栏和卡片就成功了。

### 2.4 常见启动问题

| 现象 | 原因 / 处理 |
|---|---|
| `EADDRINUSE :::3456` | 已有实例在跑。`start-workbench.bat` 会自动清端口；手动方式先结束占用进程 |
| 写数据时 `EPERM` | 多个 `node` 进程抢同一个 JSON 文件。保持**单实例**，用一键脚本启动 |
| 公网地址为空 | Cloudflare 快速隧道可能返回 `429 Too Many Requests`（限流），日志在 `tunnel-log.txt`；过一会儿重启脚本再试，不影响本机和局域网访问 |
| 手机端样式没更新 | Service Worker 缓存。改了前端 CSS/JS 要 bump `sw.js` 里的 `CACHE`（现为 `workbench-v29`） |
| 手机连不上局域网地址 | 手机与电脑需在同一 Wi-Fi；确认电脑防火墙放行 3456 端口 |

### 2.5 目录里都有什么

```
workbench/
├── server.js                 # 后端：静态托管 + 全部 API + 英语进度计算
├── ai-rss.js                 # AI 资讯：本地 RSS 抓取与过滤（零依赖、零积分）
├── csdn-rank.js              # CSDN 热榜抓取 + 正文提取（Node fetch）
├── offline-builder.js        # 离线客户端打包器：前端 + 数据快照 → 单个 HTML
├── start-workbench.bat       # 一键启动（清旧进程 → 起服务 → 起隧道）
├── update_github.py          #（已停用存档）原 GitHub Trending 抓取脚本
├── public/
│   ├── index.html            # 页面骨架：侧栏 + 主区 + 底部语音录入条
│   ├── app.js                # 前端逻辑：各模块渲染 + 语音录入条 + PWA 注册
│   ├── local-api.js          # 离线客户端专用：浏览器内等价实现后端接口
│   ├── style.css             # 全部样式（桌面 / 手机响应式）
│   ├── sw.js                 # Service Worker（网络优先缓存）
│   ├── manifest.json         # PWA 安装配置
│   ├── glass.js / vendor/    # 侧栏玻璃动效 / 二维码生成库
│   ├── download/             # node offline-builder.js 产出的单文件离线客户端
│   └── *.png / *.svg         # PWA 图标、二维码等静态资源
├── data/                     # 所有持久化数据（见第 6 节）
├── daily_english_script/
│   └── parse_materials.py    # 把 100 篇 PDF 解析成 english-bank.json（已跑过）
├── bin/cloudflared.exe       # 公网隧道程序（一键脚本调用）
├── docs/screenshots/         # 本文档使用的页面截图
├── tunnel-log.txt            # 隧道日志，公网地址（trycloudflare.com）在这里
└── 开发手册.md               # 开发 / 扩展 / 踩坑的权威文档
```

---

## 3. 界面与功能导览（图文）

> 截图为 2026-12-14 本机运行的实际界面：桌面 1440×900、手机 390×844。图中二维码与 `10.x.x.x` 局域网地址**只是示例**，实际地址看你自己「手机访问」页或 `tunnel-log.txt`。部分模块当时还没有数据，展示的是空状态，正好能看到默认布局。

### 3.1 AI 热点资讯

![AI 热点资讯](docs/screenshots/01-ai-news.png)

首条资讯放大成头图，下面是按来源筛选的卡片网格（全部 / Hacker News / IT之家 / Solidot / 量子位），右上角「立即抓取」与「今日打卡」。底部有打卡记录。**打卡是更新的开关**：读完打卡后，本周内下次打开本页才会自动抓一次新资讯，同一周不重复抓。

### 3.2 每日英文学习

![每日英文学习](docs/screenshots/02-english.png)

顶部四个指标（学习进度 / 本篇进度 / 今日句段 / 今日生词），正文是中英对照段落，后面跟当天生词表和打卡记录。内容来自静态题库，**进度由打卡驱动**：今天没打卡，明天还是同一天的内容。

### 3.3 CSDN 热榜

![CSDN 热榜](docs/screenshots/03-csdn-rank.png)

全站综合热榜前 25 条，含标题 / 作者 / 阅读量 / 热度；「立即抓取」可手动刷新。点标题走**应用内阅读器**（服务端取页、提取 `#content_views` 正文、消毒后渲染），避开 CSDN 对内置浏览器的 HTTP 521 验证；右上角 ↗ 小图标可在原站打开。

### 3.4 每日记账管理

![每日记账管理](docs/screenshots/04-accounting.png)

顶部一行指标：今日支出 / 今日评分 / 本月支出 / 本月累计评分 / 累计支出 / 累计评分。往下是记一笔表单、近 14 天评分走势、消费流水（点标题折叠、按月筛选）、消费占比环形图。月度卡片右上角可**按年导出 CSV**（UTF-8 BOM，Excel/WPS 直接打开）。所有统计都是前端实时算的，不落库。

### 3.5 满分日常

![满分日常](docs/screenshots/05-perfect-daily.png)

页面自上而下：年计划目标（可切换年份、每条有独立详情页写「执行进展」）→ 周计划 → 今日计划 → 每日完成事项与总结 → 明日计划 → 加分事项 → 加分事项清单 → 每日加分趋势。今天写的「明日计划」到明天自动变成「今日计划」。

底部那条是**语音录入条**，只在这个页面出现：

![手机窄屏下的满分日常与语音录入条](docs/screenshots/09-mobile-view.png)

下拉选目标模块（周计划 / 今日计划 / 完成与总结 / 明日计划，默认今日计划）→ 点「语音」把焦点移到输入框 → 用**系统输入法的麦克风**说话转文字 → 点发送，文字会换行追加到目标文本框并立即存档。App 内不做语音识别，也不调用任何模型。窄屏下侧栏收成顶部下拉，卡片改为单列。

### 3.6 视频学习中转站

![视频学习中转站](docs/screenshots/06-video.png)

「待学习 / 已完成」两个指标 + 添加视频（标题手填、粘贴链接）+ 学习清单。定位是**先存下来、不当场看**：点标题或链接才打开视频；「开始学习」只把状态标为进行中，不会跳转；另有「标为完成 / 撤销完成」和删除。列表按 进行中 → 未开始 → 已完成 排序。

### 3.7 生日备忘录

![生日备忘录](docs/screenshots/07-birthday.png)

按剩余天数升序，分「朋友 / 家人」两组，火苗标记表示提前 3 天提醒（提醒动作在外部自动化，这里只记标记）。点姓名进详情页，用自由键值对分「喜好 / 个人信息」两块保存。

### 3.8 手机访问

![手机访问](docs/screenshots/08-mobile.png)

上半部分是局域网二维码和地址（手机与电脑同一 Wi-Fi 即可扫码）；下半部分是「安卓离线客户端（推荐）」卡片，扫码或点按钮下载**单文件 HTML**。三种手机用法见下一节。

---

## 4. 手机与离线使用

| 方式 | 怎么用 | 数据存在哪 | 电脑关机后 |
|---|---|---|---|
| **局域网 / 公网隧道** | 「手机访问」页扫码，或 `tunnel-log.txt` 里的 `trycloudflare.com` 地址 | 电脑的 `data/*.json`（手机只是屏幕） | ❌ 不能用 |
| **安卓离线客户端**（推荐） | 「手机访问」页下载 `个人工作台-离线版.html`，发到手机用浏览器打开 | 手机浏览器 `localStorage`（前缀 `workbench.offline.`） | ✅ 照常用 |
| **PWA 安装** | 浏览器「添加到主屏幕」，走局域网地址 | 同局域网方式 | ❌ 不能用 |

离线客户端由 `offline-builder.js` **每次现打**：把 `index.html` + `style.css` + `app.js` + `local-api.js` + 英语题库 + 当前 `data/*.json` 快照内联成一个约 1.9 MB 的 HTML，所以文件里永远是电脑上此刻的数据。`public/local-api.js` 把后端接口在浏览器里等价实现了一遍（**改接口必须两边同步**）。

- 离线版「手机访问」页变成**数据管理**：显示各数据体量，可导出 `.json` 备份 / 导入（整份覆盖）/ 清空并恢复初始数据，用于手机 ↔ 电脑手动倒数据。
- 离线限制：AI 资讯、CSDN 热榜只显示导出时的快照，**不能联网抓取**（点「立即抓取」会明确提示）；CSDN 点标题直接开原文而不是应用内阅读器。其余模块功能完整。
- 局域网方式下，电脑不开机 / 不运行服务时，网页版不可用，页面会给出「请确认电脑已开机并运行 start-workbench.bat」的离线提示条。

---

## 5. 架构总览

```
手机 / 电脑浏览器
   │  (局域网 http 或 Cloudflare 隧道)
   ▼
server.js  (Node, 端口 3456)
   ├── 托管 public/ 下的静态页面（index.html / app.js / style.css / sw.js ...）
   ├── 读写 data/*.json（所有持久化数据都在这些 JSON 里）
   └── 调用 ai-rss.js / csdn-rank.js 抓取公开数据源（零积分）

离线客户端（另一条路）
public/download/*.html ── 浏览器 localStorage ── local-api.js 等价实现后端接口
```

- 后端：`server.js`，只用 `http / fs / path / child_process`，无需 `npm install`
- 前端：`public/app.js`，原生 JS，无框架；`setView()` 切视图，`renderXxx()` 各自取数渲染
- 数据：本地 JSON 文件，无数据库；写入用「临时文件 + rename」原子替换，避免读到半截 JSON

---

## 6. 数据文件清单

由 `server.js` 顶部 `DATA_NAMES` 白名单管控（当前 8 个）。**新增数据文件必须在此登记**，否则 `readJSON / writeJSON` 会拒绝。

| 文件 | 白名单 | 内容 | 写入方 |
|---|---|:---:|---|
| `ai-news.json` | ✅ | 资讯条目 + `checkins` + `last_refresh_week` | AI 资讯接口（本地 RSS 抓取） |
| `english.json` | ✅ | `schedule` + `checkins` + `history` | 英语打卡接口 |
| `csdn-rank.json` | ✅ | `items` + `checkins` + `last_refresh_checkin` | csdn-rank.js（接口触发） |
| `accounting.json` | ✅ | `entries` + `wishlist` | 记账接口 |
| `perfect-daily.json` | ✅ | 类别 / 事项 / 点击记录 / 年目标 / 周与日计划 / 总结 | 满分日常接口 |
| `video.json` | ✅ | `items`（标题 / 链接 / 状态 / 时间） | 视频接口 |
| `birthday.json` | ✅ | `people`（含 `detail`） | 生日接口 |
| `chat-log.json` | ✅ | `messages`（历史存档，界面已不再使用） | — |
| `english-bank.json` | ❌ | 英语题库（100 篇 / 2544 段 / 3174 词） | `parse_materials.py` 一次性生成 |
| `github.json` / `_gh_raw.json` | ❌ | 历史存档，界面不再展示 | — |

`GET /api/data/:name` 与 `GET /api/status` 只认白名单内的名字；`english-bank.json` 由后端直接读取供英语模块使用，不走通用读写接口。

---

## 7. 各模块实现原理

### 7.1 每日英文学习（零积分）

- 题库 `english-bank.json` 是静态大文件，由 `parse_materials.py` 一次性生成。
- `GET /api/english/today` 是**纯函数**：① 读 `english.json` 的 `checkins`，数出 `start_date` 之后、今天之前的打卡天数 `dayIndex` ② 按轮次规则映射到第几篇第几天（第一轮每篇 5 天，之后每篇 3 天循环）③ 从题库切出当天段落与生词返回。
- 打卡：`POST /api/english/check` → 写 `checkins[today]=true` 并追加 `history`。

### 7.2 CSDN 热榜（零积分，打卡触发）

- 数据源：CSDN 全站综合热榜 JSON 接口（`csdn-rank.js`，Node 内置 fetch，超时 8s + 重试一次，取前 25 条）。
- `GET /api/csdn/view` 检查 `checkins`：若存在「上次刷新之后、今天之前」的打卡 → 自动抓一次新榜；靠 `last_refresh_checkin` 防重复触发。
- 抓取失败保留旧榜，返回 `refresh_error`，下次打开自动重试；`POST /api/csdn/refresh`（页面「立即抓取」）不受打卡门控。
- **应用内阅读器**：CSDN 文章页对内置浏览器弹安全验证（HTTP 521），点标题改为走 `GET /api/csdn/article?url=…`——服务端 Node fetch 取页（HTTP/1.1 + 浏览器 UA），按 `<div>` 配平提取 `#content_views` 正文，消毒（去 script/iframe/事件属性/javascript: 链接，图片加 no-referrer）后返回前端渲染；内存缓存 50 篇 / 10 分钟。

### 7.3 AI 热点资讯（零积分，本地 RSS 抓取）

- 由 `ai-rss.js` 直接抓 4 个公开 RSS 源：Hacker News、IT之家、量子位、Solidot。**不调用任何模型，不消耗积分。**
- 处理流程：并发抓取 → 中英文关键词过滤 AI 相关内容 → 按链接去重 → 各源轮转取榜（避免单一源霸榜）→ 按发布时间倒序，最多保留 24 条，摘要硬切 40 字。
- **打卡驱动 + 周门控**：只有「历史上有过打卡」且「本周还没抓过」（`last_refresh_week` 不等于本周一）时，打开本页才自动抓一次。抓取失败保留旧内容，只显示错误提示。
- 「立即抓取」按钮可手动强制刷新，用于首次灌数据或源站临时故障后补抓。源与条数上限改 `ai-rss.js` 顶部的 `FEEDS` / `MAX_ITEMS`。

### 7.4 每日记账（零积分，前端统计）

- 后端仅 CRUD：`/api/accounting`（增删）、`/api/accounting/clear-month`（清空某月）、`/api/wishlist`（预购清单增删改 / 购入记账）。
- 所有统计（每日评分 = 10 − 当日消费，允许负分；月度 / 年度汇总；近 14 天走势 SVG；消费占比环形图）都在 `app.js` 的 `accountingStats()` / `pieChart()` 里**实时计算**，不落库。
- 消费流水支持点标题折叠、按月份筛选；占比图可按月 / 累计切换，餐饮备注含「零食」会单独拆出一类。
- 月度统计卡片右上角支持**年度导出**：选年份 → 导出 CSV（月度汇总、全年类别占比、月度类别金额矩阵三段，UTF-8 带 BOM）。
- 流水按月份筛选后出现「清空 YYYY-MM」按钮：确认弹窗后删除该月全部流水（不可恢复、无备份）；统计区间从「首笔记账日」到今天，未消费日记满分 10。

### 7.5 语音录入条（仅满分日常，零积分）

- 原「指令记录区」（气泡对话 + `/api/chat` 落盘）已停用：`chat-log.json` 与 `/api/chat*` 接口只留作历史存档，界面不再出现，状态面板也不展示。
- 底部**单条语音录入条**只在「满分日常」主页面显示（切到其它模块或目标详情页自动隐藏，手机端同时收回底部留白）。
- 组成：目标模块下拉（**周计划 / 今日计划 / 完成与总结 / 明日计划**，默认今日计划并记住本次选择）+「语音」按钮 + 输入框 + 发送。
- **不做 App 内语音识别**：点「语音」只是把焦点移到输入框，由**系统输入法（键盘上的麦克风）**完成语音转文字。
- 点发送 → 读取目标模块**页面上当前的文本**（可能刚手改未保存）→ 换行追加这段文字 → `POST /api/perfect-daily/week-plan|plan|summary` 立即存档 → 文本框同步更新、提示「已写入 · 时间」，输入框清空并保持聚焦。超过 5000 字上限会提示先精简；空输入点发送只是重新聚焦。

### 7.6 满分日常（零积分）

- 页面顺序：年计划目标 → 周计划 → 今日计划 → 每日完成事项与总结 → 明日计划 → 加分事项 → 加分事项清单 → 每日加分趋势。
- 加分：后端只存「哪天点了哪个事项几次」（`records[日期][事项id] = 次数`），分数全部前端算（当日 = 次数 × 单次积分）；点事项即加分（撤销 `delta:-1`）。
- 加分事项清单：按月筛选，列出每天的加分明细（彩色 chip）与当日合计，今日行高亮。
- 每日加分趋势：X 轴为所选月份每一天，无记录按 0 连线，悬停显示当天分数与明细，另标今日虚线。
- 年计划目标：按年份归档可切换，勾选完成 + 顶部进度条；**每条目标有独立详情页**（清单点「编辑」进入），可改标题并补充「执行进展」，打开自动回填、保存覆盖，清单每行显示「进展 N 字 · 更新时间」摘要。
- 周计划按周起始日归档（周一自动换新的一周）；今日计划 / 每日完成事项与总结 / 明日计划按日期键控，今天写的「明日计划」到明天自动成为「今日计划」。

### 7.7 视频学习中转站（零积分）

- 定位：把想看的视频链接先存下来，不用当场看；**不内嵌播放器、不自动抓标题**，标题一律手填。
- 添加：标题 + 链接 + 保存；链接只接受 `http/https`，粘贴时没写协议会自动补 `https://`。
- 状态三态：`todo` / `doing` / `done`。**点标题或链接才打开视频**；「开始学习」只把未开始的标为「进行中」，不跳转；另可「标为完成」，已完成可「撤销完成」回到进行中；学习清单支持批量清空操作。
- 排序：进行中 → 未开始 → 已完成（未完成按添加时间倒序，已完成按完成时间倒序）；已完成整行置灰删除线并显示完成时间。
- 顶部两块指标：待学习 = 未开始 + 进行中，已完成单独计。全部数据在 `data/video.json`，无外部请求。

### 7.8 生日备忘录（零积分）

- 后端算 `days_left` / `is_today`（东八区），列表按天数升序返回；`birthday` 支持 `MM-DD` 与 `YYYY-MM-DD`。
- 分「朋友 / 家人」两组，火苗标记表示提前 3 天提醒（提醒动作在外部自动化，工作台只记录标记）。
- 点姓名进详情页，自由键值对分「喜好 / 个人信息」两块保存。

### 7.9 安卓离线客户端（单文件）

- 定位：把整个工作台打包成**一个 .html 文件**发到手机，浏览器打开即可独立运行——数据存手机本地，**电脑关机也能用**，不需要同一个 Wi-Fi。
- 入口：侧栏「手机访问」页的「安卓离线客户端（推荐）」卡片，二维码（手机扫码直接下）和「下载客户端文件」按钮；下载地址 `GET /api/client/download`，**每次现打**。
- 打包：`offline-builder.js` 内联前端 + 数据快照 + 英语题库，`app.js` 里的 `api()` 换成走 `LocalAPI.request()`。
- 数据层：`public/local-api.js` 把后端 34 条接口在浏览器里等价实现一遍（契约一一对应，**改接口必须两边同步**），写 `localStorage` 前缀 `workbench.offline.`。

---

## 8. API 速查

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/status` | 各数据文件修改时间（侧边栏状态） |
| GET | `/api/data/:name` | 读取指定数据文件（name 须白名单内） |
| GET | `/api/english/today` | 当天英语内容（按打卡算进度） |
| POST | `/api/english/check` | 英语打卡 |
| GET | `/api/ai-news/view` | AI 资讯数据 + 今日打卡状态（满足周门控时自动抓取） |
| POST | `/api/ai-news/refresh` | 手动强制抓取（不受周门控限制） |
| GET | `/api/csdn/view` | CSDN 热榜 + 打卡驱动自动刷新 |
| POST | `/api/csdn/refresh` | 手动强制抓取热榜（不受门控限制） |
| GET | `/api/csdn/article?url=…` | 文章正文提取（应用内阅读器，带消毒与缓存） |
| POST | `/api/checkin` | 通用打卡 `{module:'ai'|'csdn'}` |
| POST | `/api/accounting` | 记一笔 `{date,amount,category,note}` |
| POST | `/api/accounting/delete` | 删除 `{id}` |
| POST | `/api/accounting/clear-month` | 清空某月流水（前端确认后调用） |
| POST | `/api/wishlist` | 预购清单 `{action:'add'|'remove'|'toggle'|'buy', ...}` |
| POST | `/api/chat` |（停用）原指令记录 `{message}` |
| POST | `/api/chat/clear` |（停用）原清空对话 |
| GET | `/api/perfect-daily/view` | 满分日常：类别 + 事项 + 点击记录 + 年目标 + 计划 + 总结 |
| POST | `/api/perfect-daily/click` | 加分 / 撤销 `{id,date,delta:1\|-1}` |
| POST | `/api/perfect-daily/category` | 类别 `{action:'add'|'delete', force?}`（`force:true` 连类别下事项一起删） |
| POST | `/api/perfect-daily/item` | 事项 `{action:'add'|'update'|'delete'}` |
| POST | `/api/perfect-daily/goal` | 年目标 `{action:'add'|'update'|'progress'|'toggle'|'delete', year, id?, title?, text?}` |
| POST | `/api/perfect-daily/plan` \| `/summary` | 每日计划 / 总结 `{date, text}`（text 空字符串则删除该日条目） |
| POST | `/api/perfect-daily/week-plan` | 周计划 `{week_start, text}` |
| GET | `/api/video/view` | 视频清单 `{updated_at, items}` |
| POST | `/api/video/add` | 添加 `{title, url}`（自动补协议、只放行 http/https） |
| POST | `/api/video/status` | 改状态 `{id, status: todo\|doing\|done}`（done 记 `done_at`） |
| POST | `/api/video/delete` | 删除 `{id}` |
| POST | `/api/video/clear` | 清空视频清单 |
| GET | `/api/birthday` | 生日列表（含 `days_left` / `is_today`） |
| POST | `/api/birthday/add` \| `/group` \| `/flame` \| `/detail` \| `/delete` | 生日增删改 |
| GET | `/api/mobile/info` | 手机入口信息（局域网地址 + 隧道地址） |
| GET | `/api/client/download` | **离线客户端下载**：现打单文件 HTML（前端 + 当前数据快照 + 英语题库） |

---

## 9. 维护要点（踩坑记录）

1. **单实例约束**：多个 `node` 进程抢 `accounting.json` 会报 `EPERM`。`start-workbench.bat` 已加启动前清端口逻辑，重复启动不会冲突。
2. **时区**：所有「今天」用东八区 `todayCN()`（`new Date()+8h` 再取日期），勿用 `toLocaleDateString` 以免服务器时区漂移。
3. **Service Worker 缓存**：改了前端 CSS/JS 必须 bump `sw.js` 里的 `CACHE` 常量（现 `workbench-v29`），否则手机端旧缓存不更新。
4. **Python 仅存量脚本需要**：`server.js` 的 `detectPython()` 依次尝试环境变量 `PYTHON_EXE`、PATH 里的 `python`/`python3`、WorkBuddy 自带解释器。CSDN 热榜已改 Node 原生抓取，不再依赖 Python；`update_github.py` 仅作历史存档。
5. **打卡驱动一致性**：各模块「打卡才更新」都依赖各自 JSON 的 `checkins` 字段，逻辑对称；AI 资讯额外用 `last_refresh_week` 做周门控。
6. **公网隧道可能限流**：Cloudflare 快速隧道返回 429 时 `tunnel-log.txt` 里没有 `trycloudflare.com` 地址，`/api/mobile/info` 的 `tunnel` 为空；本机与局域网访问不受影响，稍后重启脚本即可。
7. **新增模块三步**：① `server.js` 加 `DATA_NAMES` 登记 + 路由 ② `app.js` 加 `renderXxx` + 导航 `data-view` ③ `index.html` 加侧栏按钮；若离线版也要支持，还要同步 `local-api.js`。
8. **本地自测**：`curl http://localhost:3456/api/english/today` 等接口最快验证后端；`node offline-builder.js` 可打出离线客户端到 `public/download/` 供双击验证。

---

## 10. 离线 / 部署说明

- **已落地**：手机端有「单文件离线客户端」——从「手机访问」页下载 `个人工作台-离线版.html`（约 1.9 MB），发到手机用浏览器打开，数据存手机本地，**电脑关机也能用**。手机与电脑各自存一份，靠「数据管理 → 导出 / 导入」手动同步。
- 电脑端形态不变：后端在用户电脑，电脑不开机时**网页版（局域网扫码 / 公网隧道）**不可用。
- 其他可选路线（暂未采用）：
  - **静态 PWA + 云托管**：免拷贝文件，仍需处理数据本地化，本质上与现在的单文件版等价。
  - **真实 Node 主机（VPS / Render）**：保留完整后端 + 实时同步；需云主机账号，可能有少量费用。

---

## 延伸阅读

- **[开发手册.md](./开发手册.md)** — 架构约定、数据 schema、新增模块步骤、已知坑与落地路线（755 行，开发前必读）
- `docs/screenshots/` — 本文档使用的 9 张界面截图（8 张桌面模块 + 1 张手机窄屏）
