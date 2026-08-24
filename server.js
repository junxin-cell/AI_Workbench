/*
 * 个人工作台 · 本地服务
 * - 托管 public/ 静态页面
 * - 提供 data/*.json 的读取与写入 API
 * - 指令记录区：纯本地保存，不调用任何外部付费 API
 * 无第三方依赖，Node 18+ 直接运行：node server.js
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

/* 运行 update_github.py 用的 Python（与脚本内一致） */
const PY_EXE = 'C:\\Users\\廖丽君\\.workbuddy\\binaries\\python\\versions\\3.13.12\\python.exe';

const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, 'public');
const DATA_DIR = path.join(ROOT, 'data');
const PORT = Number(process.env.PORT || 3456);

const DATA_NAMES = ['ai-news', 'english', 'github', 'accounting', 'chat-log'];

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon'
};

function nowISO() {
  return new Date().toISOString();
}

/* 以东八区取今天的 YYYY-MM-DD */
function todayCN() {
  return new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
}

function readJSON(name) {
  if (!DATA_NAMES.includes(name)) return null;
  const p = path.join(DATA_DIR, name + '.json');
  if (!fs.existsSync(p)) return null;
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch (e) {
    return null;
  }
}

function writeJSON(name, obj) {
  if (!DATA_NAMES.includes(name)) throw new Error('非法数据文件: ' + name);
  fs.writeFileSync(path.join(DATA_DIR, name + '.json'), JSON.stringify(obj, null, 2));
}

function send(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(obj));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); } catch (e) { reject(new Error('请求体不是合法 JSON')); }
    });
    req.on('error', reject);
  });
}

function serveStatic(req, res, urlPath) {
  let rel = urlPath === '/' ? '/index.html' : decodeURIComponent(urlPath);
  const filePath = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('Forbidden');
  }
  fs.readFile(filePath, (err, buf) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Not Found: ' + rel);
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    res.end(buf);
  });
}

/* ---------- 英语：本地题库 + 按日期自动取当天内容（零 AI、零积分） ----------
 * 题库 data/english-bank.json 由 daily_english_script/parse_materials.py 一次性生成。
 * 规则：一轮每篇拆 N1=5 天，学完一轮后循环，第二轮起每篇拆 N2=3 天。 */
const BANK_PATH = path.join(DATA_DIR, 'english-bank.json');

function loadBank() {
  try {
    return JSON.parse(fs.readFileSync(BANK_PATH, 'utf8'));
  } catch (e) {
    return null;
  }
}

function daysBetween(start, end) {
  const a = new Date(start + 'T12:00:00+08:00');
  const b = new Date(end + 'T12:00:00+08:00');
  return Math.round((b - a) / 86400000);
}

/* 把一篇文章的段落按英文长度均分成 per 组（每天一组） */
function splitArticle(article, per) {
  const segs = article.segments || [];
  const total = segs.reduce((s, g) => s + (g.en || '').length, 0);
  const target = total / per;
  const groups = [];
  let cur = [];
  let acc = 0;
  for (const seg of segs) {
    cur.push(seg);
    acc += (seg.en || '').length;
    if (acc >= target && groups.length < per - 1) {
      groups.push(cur);
      cur = [];
      acc = 0;
    }
  }
  groups.push(cur);
  return groups;
}

function todayEnglish() {
  const bank = loadBank();
  if (!bank || !bank.articles || !bank.articles.length) {
    return { error: '英语题库不存在，请先运行 daily_english_script/parse_materials.py' };
  }
  const st = readJSON('english') || {};
  const sch = Object.assign(
    { start_date: todayCN(), days_per_article_round1: 5, days_per_article_round2: 3 },
    st.schedule || {}
  );
  const today = todayCN();
  /* 进度由打卡驱动：只统计 start_date（含）之后、今天之前已打卡的天数。
     今天打卡 → 明天进度 +1；今天没打卡 → 明天仍显示当天内容，直到打卡为止。 */
  const checkinMap = st.checkins || {};
  let dayIndex = 0;
  for (const d in checkinMap) {
    if (checkinMap[d] === true && d >= sch.start_date && d < today) dayIndex++;
  }

  const N = bank.articles.length;
  const round1Days = N * sch.days_per_article_round1;
  let round = 1;
  let per = sch.days_per_article_round1;
  let idx = dayIndex;
  if (dayIndex >= round1Days) {
    const cycle = N * sch.days_per_article_round2;
    const k = dayIndex - round1Days;
    round = 2 + Math.floor(k / cycle);
    idx = k % cycle;
    per = sch.days_per_article_round2;
  }
  const artIdx = Math.floor(idx / per) % N;
  const dayInArt = idx % per;
  const article = bank.articles[artIdx];

  const groups = splitArticle(article, per);
  const content = groups[dayInArt] || [];

  /* 生词按出现位置分配到对应天，未命中的均匀分摊 */
  const texts = groups.map((g) => g.map((s) => s.en || '').join(' ').toLowerCase());
  const assigned = groups.map(() => []);
  const rest = [];
  (article.vocab || []).forEach((v) => {
    const w = String(v.word || '').toLowerCase().trim();
    let hit = -1;
    if (w.length > 1) hit = texts.findIndex((t) => t.indexOf(w) >= 0);
    if (hit >= 0) assigned[hit].push(v);
    else rest.push(v);
  });
  rest.forEach((v) => {
    let k = 0;
    for (let i = 1; i < assigned.length; i++) {
      if (assigned[i].length < assigned[k].length) k = i;
    }
    assigned[k].push(v);
  });

  const checkins = st.checkins || {};
  return {
    date: today,
    day_number: dayIndex + 1,
    round: round,
    days_per_article: per,
    article_no: artIdx + 1,
    article_total: N,
    article_title: article.title || '',
    day_in_article: dayInArt + 1,
    round1_days: round1Days,
    content: content,
    vocab: assigned[dayInArt] || [],
    checked: checkins[today] === true,
    history: st.history || []
  };
}

/* ---------- API 路由 ---------- */
async function handleAPI(req, res, urlPath) {
  const method = req.method;

  /* 各数据文件的修改时间，供侧边栏展示 */
  if (method === 'GET' && urlPath === '/api/status') {
    const files = {};
    for (const name of DATA_NAMES) {
      const p = path.join(DATA_DIR, name + '.json');
      files[name] = fs.existsSync(p) ? fs.statSync(p).mtime.toISOString() : null;
    }
    return send(res, 200, { files });
  }

  /* 读数据 */
  const mGet = urlPath.match(/^\/api\/data\/([a-z-]+)$/);
  if (method === 'GET' && mGet) {
    if (!DATA_NAMES.includes(mGet[1])) return send(res, 404, { error: '未知数据' });
    const d = readJSON(mGet[1]);
    return send(res, 200, d == null ? {} : d);
  }

  /* 记账：新增一条 */
  if (method === 'POST' && urlPath === '/api/accounting') {
    const body = await readBody(req);
    const date = String(body.date || '').trim();
    const amount = Number(body.amount);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return send(res, 400, { error: '日期格式应为 YYYY-MM-DD' });
    if (!isFinite(amount) || amount <= 0) return send(res, 400, { error: '金额必须为正数' });
    const data = readJSON('accounting') || { entries: [], wishlist: [] };
    data.entries = data.entries || [];
    data.entries.unshift({
      id: 'e' + Date.now() + Math.floor(Math.random() * 1000),
      date,
      amount: Math.round(amount * 100) / 100,
      category: String(body.category || '其他').slice(0, 20),
      note: String(body.note || '').slice(0, 200),
      created_at: nowISO()
    });
    data.entries.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
    data.updated_at = nowISO();
    writeJSON('accounting', data);
    return send(res, 200, { ok: true, entry: data.entries.find((e) => e.date === date && e.note === String(body.note || '').slice(0, 200)) });
  }

  /* 记账：删除一条 */
  if (method === 'POST' && urlPath === '/api/accounting/delete') {
    const body = await readBody(req);
    const data = readJSON('accounting') || { entries: [], wishlist: [] };
    data.entries = (data.entries || []).filter((e) => e.id !== body.id);
    data.updated_at = nowISO();
    writeJSON('accounting', data);
    return send(res, 200, { ok: true });
  }

  /* 预购清单：增/删/改状态；购买时可直接生成一条记账 */
  if (method === 'POST' && urlPath === '/api/wishlist') {
    const body = await readBody(req);
    const data = readJSON('accounting') || { entries: [], wishlist: [] };
    data.wishlist = data.wishlist || [];
    if (body.action === 'add') {
      const price = Number(body.price);
      if (!body.name || !isFinite(price) || price < 0) return send(res, 400, { error: '请填写名称和有效价格' });
      data.wishlist.push({
        id: 'w' + Date.now() + Math.floor(Math.random() * 1000),
        name: String(body.name).slice(0, 100),
        price: Math.round(price * 100) / 100,
        priority: ['高', '中', '低'].includes(body.priority) ? body.priority : '中',
        status: '待购',
        note: String(body.note || '').slice(0, 200)
      });
    } else if (body.action === 'remove') {
      data.wishlist = data.wishlist.filter((w) => w.id !== body.id);
    } else if (body.action === 'toggle') {
      data.wishlist = data.wishlist.map((w) =>
        w.id === body.id ? Object.assign({}, w, { status: w.status === '待购' ? '已购' : '待购' }) : w
      );
    } else if (body.action === 'buy') {
      const item = data.wishlist.find((w) => w.id === body.id);
      if (!item) return send(res, 404, { error: '预购项不存在' });
      const date = String(body.date || todayCN());
      data.entries = data.entries || [];
      data.entries.unshift({
        id: 'e' + Date.now() + Math.floor(Math.random() * 1000),
        date,
        amount: item.price,
        category: '购物',
        note: '预购清单：' + item.name,
        created_at: nowISO()
      });
      data.entries.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
      data.wishlist = data.wishlist.map((w) => (w.id === body.id ? Object.assign({}, w, { status: '已购' }) : w));
    } else {
      return send(res, 400, { error: '未知操作' });
    }
    data.updated_at = nowISO();
    writeJSON('accounting', data);
    return send(res, 200, { ok: true });
  }

  /* 英语：按日期返回当天学习内容（纯本地题库计算） */
  if (method === 'GET' && urlPath === '/api/english/today') {
    return send(res, 200, todayEnglish());
  }

  /* 通用打卡：{ module: 'ai' | 'github' } —— 写入对应数据文件的 checkins */
  if (method === 'POST' && urlPath === '/api/checkin') {
    const body = await readBody(req);
    const mod = String(body.module || '');
    const name = mod === 'ai' ? 'ai-news' : mod === 'github' ? 'github' : '';
    if (!name) return send(res, 400, { error: '未知模块' });
    const data = readJSON(name) || {};
    data.checkins = data.checkins || {};
    data.checkins[todayCN()] = true;
    /* 注意：不动 updated_at（它表示内容抓取时间，打卡不应覆盖） */
    writeJSON(name, data);
    return send(res, 200, { ok: true });
  }

  /* AI 资讯视图：数据 + 今日打卡状态（内容更新由每周自动任务按打卡情况决定） */
  if (method === 'GET' && urlPath === '/api/ai-news/view') {
    const data = readJSON('ai-news') || {};
    const checkins = data.checkins || {};
    return send(res, 200, Object.assign({}, data, { checked: checkins[todayCN()] === true }));
  }

  /* GitHub 视图：打卡驱动的自动刷新——
     有「上次刷新之后、今天之前」的打卡 → 本次请求自动运行 update_github.py 抓新榜，
     每次打卡最多触发一次刷新（last_refresh_checkin 记录已消耗的打卡）。 */
  if (method === 'GET' && urlPath === '/api/github/view') {
    const data = readJSON('github') || {};
    const checkins = data.checkins || {};
    const lastTrigger = data.last_refresh_checkin || '';
    let pending = '';
    for (const d in checkins) {
      if (checkins[d] === true && d < todayCN() && d > lastTrigger && d > pending) pending = d;
    }
    let refreshed = false;
    let refresh_error = '';
    if (pending) {
      try {
        await new Promise((resolve, reject) => {
          execFile(PY_EXE, [path.join(ROOT, 'update_github.py')], { timeout: 150000 }, (err, stdout, stderr) => {
            if (err) reject(err.message + ' ' + String(stderr || '').slice(-200));
            else resolve(String(stdout));
          });
        });
        refreshed = true;
        const fresh = readJSON('github') || {};
        fresh.last_refresh_checkin = pending;
        writeJSON('github', fresh);
        return send(res, 200, Object.assign({}, fresh, {
          checked: (fresh.checkins || {})[todayCN()] === true,
          refreshed: true
        }));
      } catch (e) {
        refresh_error = '自动刷新失败（稍后打开本页会重试）：' + String(e).slice(0, 200);
      }
    }
    return send(res, 200, Object.assign({}, data, {
      checked: checkins[todayCN()] === true,
      refreshed: refreshed,
      refresh_error: refresh_error
    }));
  }

  /* 英语打卡 */
  if (method === 'POST' && urlPath === '/api/english/check') {
    const data = readJSON('english') || {};
    if (!data.schedule) {
      data.schedule = {
        start_date: todayCN(),
        days_per_article_round1: 5,
        days_per_article_round2: 3
      };
    }
    const t = todayCN();
    data.checkins = data.checkins || {};
    data.checkins[t] = true;
    data.history = data.history || [];
    const d = todayEnglish();
    const topic = d.article_title
      ? '第' + d.article_no + '篇 · ' + d.article_title + '（' + d.day_in_article + '/' + d.days_per_article + '）'
      : '';
    const rec = data.history.find((h) => h.date === t);
    if (rec) rec.checked = true;
    else data.history.push({ date: t, topic: topic, checked: true });
    data.updated_at = nowISO();
    writeJSON('english', data);
    return send(res, 200, { ok: true });
  }

  /* 指令记录：纯本地保存，不调用任何外部 API。
     用户输入的问题/指令写入 chat-log.json，由 WorkBuddy 主会话中的助手处理，
     处理结果以 role=pending 回写后，下次刷新页面会显示。 */
  if (method === 'POST' && urlPath === '/api/chat') {
    const body = await readBody(req);
    const message = String(body.message || '').trim();
    if (!message) return send(res, 400, { error: '消息为空' });
    const log = readJSON('chat-log') || { messages: [] };
    log.messages = log.messages || [];
    log.messages.push({ role: 'user', content: message, time: nowISO(), status: 'pending' });
    const replyText =
      '已记录 ✓ 这条内容保存在本地指令记录中（不联网、无任何费用）。' +
      '如需我处理（如存入飞书知识库），请到 WorkBuddy 对话里说一声，处理后结果会显示在这里。';
    log.messages.push({ role: 'assistant', content: replyText, time: nowISO() });
    /* 只保留最近 200 条，避免文件无限膨胀 */
    if (log.messages.length > 200) log.messages = log.messages.slice(-200);
    writeJSON('chat-log', log);
    return send(res, 200, { reply: replyText });
  }

  /* 清空对话 */
  if (method === 'POST' && urlPath === '/api/chat/clear') {
    writeJSON('chat-log', { messages: [] });
    return send(res, 200, { ok: true });
  }

  send(res, 404, { error: '未知接口: ' + method + ' ' + urlPath });
}

const server = http.createServer(async (req, res) => {
  const urlPath = (req.url || '/').split('?')[0];
  try {
    if (urlPath.startsWith('/api/')) {
      await handleAPI(req, res, urlPath);
    } else {
      serveStatic(req, res, urlPath);
    }
  } catch (e) {
    send(res, 500, { error: e.message });
  }
});

server.listen(PORT, () => {
  console.log('[个人工作台] 已启动: http://localhost:' + PORT);
});
