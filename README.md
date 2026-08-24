# 个人工作台 Workbench

一个纯本地运行的个人效率工作台：AI 热点资讯、每日英语、GitHub 热门、每日记账，外加一个本地指令记录区。
**零第三方依赖**，用 Node 内置模块即可运行；除每周 AI 周报外，所有功能均不消耗 AI 积分。

---

## 1. 架构总览

```
手机 / 电脑浏览器
   │  (局域网 http 或 Cloudflare 隧道)
   ▼
server.js  (Node, 端口 3456)
   ├── 托管 public/ 下的静态页面（index.html / app.js / style.css / sw.js ...）
   └── 读写 data/*.json（所有持久化数据都在这五个文件里）
```

- 后端：`server.js`，只用 `http / fs / path / child_process`，无需 `npm install`
- 前端：`public/app.js`，原生 JS，无框架
- 数据：本地 JSON 文件，无数据库

---

## 2. 目录结构

```
workbench/
├── server.js                 # 后端：静态托管 + 所有 API + 英语进度计算
├── start-workbench.bat       # 一键启动（清旧进程 → 起服务 → 起隧道）
├── update_github.py          # 抓取 GitHub Trending 写入 github.json
├── public/
│   ├── index.html            # 页面骨架：左侧栏 + 主区 + 底部对话区
│   ├── app.js                # 前端逻辑：四个模块渲染 + 对话区 + PWA 注册
│   ├── style.css             # 全部样式（桌面/手机响应式）
│   ├── sw.js                 # Service Worker（网络优先缓存）
│   ├── manifest.json         # PWA 安装配置
│   └── *.png / *.svg         # PWA 图标等静态资源
├── data/
│   ├── ai-news.json          # AI 周报数据（自动化任务生成）
│   ├── english.json          # 英语打卡状态 + 进度配置
│   ├── english-bank.json     # 英语题库（100 篇，一次性生成的大文件）
│   ├── github.json           # GitHub 榜单 + 打卡状态
│   ├── accounting.json       # 记账流水 + 预购清单
│   └── chat-log.json         # 指令记录区消息
└── daily_english_script/
    └── parse_materials.py    # 把 100 篇 PDF 解析成 english-bank.json（已跑过）
```

---

## 3. 运行方式

```bash
# 方式一：一键启动（Windows）
双击 start-workbench.bat
# 会自动：清理占用 3456 端口的旧进程 → 启动 server.js → 建立 Cloudflare 隧道

# 方式二：手动
cd workbench
node server.js
# 本机访问 http://localhost:3456
```

公网访问：`start-workbench.bat` 会起一个 Cloudflare 隧道，地址写在 `tunnel-log.txt`（`trycloudflare.com`）。
手机与电脑需在同一可访问的网络；电脑离线 / 关机时手机无法访问（服务在电脑上）。

---

## 4. 五个数据文件

由 `server.js` 顶部 `DATA_NAMES` 白名单管控。**新增数据文件必须在此登记**，否则 `readJSON / writeJSON` 会拒绝。

| 文件 | 内容 | 写入方 |
|---|---|---|
| `ai-news.json` | 周报条目 + `checkins` | 每周一自动化任务 |
| `english.json` | `schedule` + `checkins` + `history` | 英语打卡接口 |
| `english-bank.json` | 题库（articles/segments/vocab） | parse_materials.py（一次） |
| `github.json` | `repos` + `checkins` + `last_refresh_checkin` | update_github.py |
| `accounting.json` | `entries` + `wishlist` | 记账接口 |
| `chat-log.json` | `messages` | 对话接口 |

---

## 5. 各模块实现原理

### 5.1 每日英语（零积分）
- 题库 `english-bank.json` 是静态大文件（100 篇 / 2544 段 / 3174 词），由 `parse_materials.py` 一次性生成。
- `GET /api/english/today` 是**纯函数**：
  1. 读 `english.json` 的 `checkins`，数出 `start_date` 之后、今天之前的打卡天数 `dayIndex`
  2. 按轮次规则映射到第几篇第几天（第一轮每篇 5 天，之后每篇 3 天循环）
  3. 从题库切出当天段落与生词返回
- **进度由打卡驱动**：今天没打卡，明天仍显示同一天内容，直到打卡才推进。
- 打卡：`POST /api/english/check` → 写 `checkins[today]=true` 并追加 `history`。

### 5.2 GitHub 热门（零积分，打卡触发）
- `GET /api/github/view` 检查 `checkins`：若存在「上次刷新之后、今天之前」的打卡 → 用 `execFile` 运行 `update_github.py` 抓新榜（≤150s 超时）。
- 每次打卡最多刷新一次，靠 `last_refresh_checkin` 防重复触发。
- 抓取失败保留旧榜，返回 `refresh_error`，下次打开自动重试。
- 手动触发：`python update_github.py [条数]`，默认 10 条。

### 5.3 AI 热点周报（唯一消耗积分）
- 数据是静态 `ai-news.json`，由**每周一 08:30 的自动化任务**生成（已加门控：本周 `checkins` 为空则跳过，不花钱）。
- 前端只做 `GET /api/ai-news/view` + 打卡 `POST /api/checkin {module:'ai'}`。
- 调整周报内容 / 数量：改对应自动化任务的 prompt。

### 5.4 每日记账（零积分，前端统计）
- 后端仅 CRUD：`/api/accounting`（增删）、`/api/wishlist`（预购清单增删改 / 购入记账）。
- 所有统计（每日评分 = 10 − 当日消费；月度 / 年度汇总；近 14 天走势 SVG）都在 `app.js` 的 `accountingStats()` 里**实时计算**，不落库。
- 统计区间从「首笔记账日」到今天，未消费日记满分 10。

### 5.5 对话 / 指令区（零积分）
- `POST /api/chat` 只把消息写入 `chat-log.json` 并立即返回「已记录」，**不调用任何 AI**。
- 真正处理（如存入飞书知识库）需在 WorkBuddy 主对话里说一声，结果回写后页面刷新显示。

---

## 6. API 速查

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/status` | 各数据文件修改时间（侧边栏状态） |
| GET | `/api/data/:name` | 读取指定数据文件（name 须白名单内） |
| GET | `/api/english/today` | 当天英语内容（按打卡算进度） |
| POST | `/api/english/check` | 英语打卡 |
| GET | `/api/ai-news/view` | AI 资讯数据 + 今日打卡状态 |
| GET | `/api/github/view` | GitHub 数据 + 打卡驱动自动刷新 |
| POST | `/api/checkin` | 通用打卡 `{module:'ai'|'github'}` |
| POST | `/api/accounting` | 记一笔 `{date,amount,category,note}` |
| POST | `/api/accounting/delete` | 删除 `{id}` |
| POST | `/api/wishlist` | 预购清单 `{action:'add'|'remove'|'toggle'|'buy', ...}` |
| POST | `/api/chat` | 指令记录 `{message}` |
| POST | `/api/chat/clear` | 清空对话 |

---

## 7. 维护要点（踩坑记录）

1. **单实例约束**：多个 `node` 进程抢 `accounting.json` 会报 `EPERM`。`start-workbench.bat` 已加启动前清端口逻辑，重复启动不会冲突。
2. **时区**：所有「今天」用东八区 `todayCN()`（`new Date()+8h` 再取日期），勿用 `toLocaleDateString` 以免服务器时区漂移。
3. **Service Worker 缓存**：改了前端 CSS/JS 必须 bump `sw.js` 里的缓存版本号（现 `workbench-v2`），否则手机端旧缓存不更新。
4. **Python 路径硬编码**：`server.js` 与 `update_github.py` 都写死 `C:\Users\廖丽君\.workbuddy\binaries\python\...`，换环境需改两处。
5. **打卡驱动一致性**：三个模块的「打卡才更新」都依赖各自 JSON 的 `checkins` 字段，逻辑对称。
6. **新增模块三步**：① `server.js` 加 `DATA_NAMES` 登记 + 路由 ② `app.js` 加 `renderXxx` + 导航 `data-view` ③ `index.html` 加侧栏按钮。
7. **本地自测**：`curl http://localhost:3456/api/english/today` 等接口最快验证后端。

---

## 8. 离线 / 部署说明

- 当前形态：后端在用户电脑，电脑离线则手机不可用。
- 若需「电脑关机手机仍可用」，可选：
  - **静态 PWA（CloudStudio 免费）**：把后端逻辑搬进浏览器，数据存各设备本地；代价是手机/电脑数据不再自动同步。
  - **真实 Node 主机（VPS/Render）**：保留完整后端 + 实时同步；需云主机账号，可能有少量费用。
