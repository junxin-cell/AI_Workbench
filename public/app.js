'use strict';

/* ================= 工具 ================= */
const $ = (sel) => document.querySelector(sel);

const state = { view: 'ai', cache: {} };

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function api(path, opts) {
  const res = await fetch(path, opts);
  let data = null;
  try { data = await res.json(); } catch (e) { /* ignore */ }
  if (!res.ok) throw new Error((data && data.error) || '请求失败 ' + res.status);
  return data;
}

async function getData(name, force) {
  if (force || !state.cache[name]) {
    state.cache[name] = await api('/api/data/' + name);
  }
  return state.cache[name];
}

function fmtTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  const p = (n) => String(n).padStart(2, '0');
  return p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
}

function round1(n) { return Math.round(n * 10) / 10; }

function localToday() {
  const d = new Date(Date.now() + 8 * 3600 * 1000);
  return d.toISOString().slice(0, 10);
}

function emptyView(text) {
  return '<div class="empty">' + esc(text) + '</div>';
}

/* ================= 侧边栏状态 ================= */
async function refreshStatus() {
  const box = $('#statusBox');
  try {
    const st = await api('/api/status');
    const label = { 'ai-news': 'AI 周报', english: '英语', github: 'GitHub', accounting: '记账', 'chat-log': '对话' };
    box.innerHTML = Object.entries(st.files)
      .map(([k, v]) => '<div class="status-row"><span>' + (label[k] || k) + '</span><span>' + (v ? fmtTime(v) : '暂无') + '</span></div>')
      .join('');
  } catch (e) {
    box.textContent = '状态获取失败';
  }
}

/* ================= 导航 ================= */
document.querySelectorAll('.nav-item').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.nav-item').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    state.view = btn.dataset.view;
    renderView();
  });
});

async function renderView() {
  const c = $('#content');
  c.innerHTML = '<div class="loading">加载中…</div>';
  try {
    if (state.view === 'ai') await renderAI(c);
    else if (state.view === 'english') await renderEnglish(c);
    else if (state.view === 'github') await renderGithub(c);
    else if (state.view === 'accounting') await renderAccounting(c);
  } catch (e) {
    c.innerHTML = '<div class="error">加载失败：' + esc(e.message) + '</div>';
  }
  refreshStatus();
}

/* ================= AI 热点 ================= */
async function renderAI(c) {
  const d = await api('/api/ai-news/view');
  const items = (d && d.items) || [];
  if (!items.length) {
    c.innerHTML = '<div class="view-head"><h1>AI 热点资讯</h1></div>' + emptyView('暂无数据，等待下一次更新');
    return;
  }
  c.innerHTML =
    '<div class="view-head"><h1>AI 热点资讯</h1>' +
    '<div class="view-sub">' + esc(d.period || '') + ' · 更新于 ' + fmtTime(d.updated_at) + ' · 点击卡片查看原文</div></div>' +
    '<div class="news-grid">' +
    items
      .map(
        (it) =>
          '<a class="card news-card" href="' + esc(it.url) + '" target="_blank" rel="noopener">' +
          '<div class="card-top"><span class="badge">' + esc(it.category || '资讯') + '</span><span class="src">' + esc(it.source || '') + '</span></div>' +
          '<h3>' + esc(it.title) + '</h3>' +
          '<p>' + esc(it.summary || '') + '</p></a>'
      )
      .join('') +
    '</div>' +
    '<div class="card full" style="margin-top:12px"><div class="checkin-row"><button id="aiCheckinBtn" class="btn btn-primary btn-sm" ' + (d.checked ? 'disabled' : '') + '>' +
    (d.checked ? '今日已打卡' : '今日打卡') + '</button>' +
    (d.checked
      ? '<span class="checkin-done">已打卡，下期周报生成后将自动展示</span>'
      : '<span class="checkin-done" style="color:var(--text-3)">读完本周资讯后点击打卡；不打卡则下期周报不更新</span>') +
    '</div></div>';

  const btn = $('#aiCheckinBtn');
  if (btn) {
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      btn.textContent = '打卡中…';
      try {
        await api('/api/checkin', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ module: 'ai' })
        });
        renderView();
      } catch (e) {
        btn.disabled = false;
        btn.textContent = '今日打卡';
        alert('打卡失败：' + e.message);
      }
    });
  }
}

/* ================= 每日英语（本地题库 · 按日期自动取当天内容） ================= */
async function renderEnglish(c) {
  const d = await api('/api/english/today');
  if (!d || d.error) {
    c.innerHTML = '<div class="view-head"><h1>每日英文学习</h1></div>' + emptyView((d && d.error) || '加载失败');
    return;
  }
  const hist = (d.history || []).slice().reverse();
  const sentences = d.content || [];
  const vocab = d.vocab || [];

  let html = '<div class="view-head"><h1>每日英文学习</h1><div class="view-sub">' +
    esc(d.date) + ' · 第 ' + d.day_number + ' 个学习日 · 第 ' + d.article_no + '/' + d.article_total +
    ' 篇《' + esc(d.article_title) + '》 · 本篇第 ' + d.day_in_article + '/' + d.days_per_article + ' 天</div></div>';

  html += '<div class="metric-grid" style="margin-bottom:12px">' +
    '<div class="metric"><div class="num">' + d.article_no + '<span class="unit">/' + d.article_total + ' 篇</span></div><div class="label">学习进度（第 ' + d.round + ' 轮）</div></div>' +
    '<div class="metric"><div class="num">' + d.day_in_article + '<span class="unit">/' + d.days_per_article + ' 天</span></div><div class="label">本篇进度</div></div>' +
    '<div class="metric"><div class="num">' + sentences.length + '<span class="unit"> 段</span></div><div class="label">今日句段</div></div>' +
    '<div class="metric"><div class="num">' + vocab.length + '<span class="unit"> 词</span></div><div class="label">今日生词</div></div>' +
    '</div>';

  html += '<div class="eng-grid">';
  html += '<div class="card eng-today full"><h2>今日内容 · 《' + esc(d.article_title) + '》</h2>';
  if (sentences.length) {
    html += sentences
      .map(
        (s) =>
          '<div class="sentence"><div class="en">' + esc(s.en) + '</div>' +
          (s.zh ? '<div class="zh">' + esc(s.zh) + '</div>' : '') + '</div>'
      )
      .join('');
  } else {
    html += emptyView('本篇内容已学完');
  }
  html += '<div class="checkin-row"><button id="checkinBtn" class="btn btn-primary btn-sm" ' + (d.checked ? 'disabled' : '') + '>' +
    (d.checked ? '今日已打卡' : '今日打卡') + '</button>' +
    (d.checked ? '<span class="checkin-done">明日将进入下一天内容</span>' : '<span class="checkin-done" style="color:var(--text-3)">完成学习后点击打卡；不打卡则明天重复今天的内容</span>') +
    '</div></div>';

  html += '<div class="card"><h2 style="font-size:14px;font-weight:500;margin-bottom:10px">重点词汇</h2>';
  if (vocab.length) {
    html += '<table class="vocab-table"><tr><th style="width:110px">词汇</th><th>释义</th></tr>' +
      vocab.map((v) => '<tr><td class="w">' + esc(v.word) + '</td><td>' + esc(v.meaning) + '</td></tr>').join('') +
      '</table>';
  } else {
    html += emptyView('今日无生词');
  }
  html += '</div>';

  html += '<div class="card full"><h2 style="font-size:14px;font-weight:500;margin-bottom:10px">打卡记录</h2><div class="history-list">';
  if (hist.length) {
    html += hist
      .map((h) => '<div class="history-item"><span class="t">' + esc(h.date) + ' ' + esc(h.topic || '') + '</span>' +
        (h.checked ? '<span class="mark-done">已打卡</span>' : '<span class="mark-miss">未打卡</span>') + '</div>')
      .join('');
  } else {
    html += '<div class="history-item"><span class="t">还没有打卡记录</span></div>';
  }
  html += '</div></div>';
  html += '</div>';

  c.innerHTML = html;

  const btn = $('#checkinBtn');
  if (btn) {
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      btn.textContent = '打卡中…';
      try {
        await api('/api/english/check', { method: 'POST' });
        renderView();
      } catch (e) {
        btn.disabled = false;
        btn.textContent = '今日打卡';
        alert('打卡失败：' + e.message);
      }
    });
  }
}

/* ================= GitHub 热门 ================= */
const LANG_COLORS = {
  Python: '#3572A5', JavaScript: '#f1e05a', TypeScript: '#3178c6', Go: '#00ADD8', Rust: '#dea584',
  Java: '#b07219', 'C++': '#f34b7d', C: '#555555', 'C#': '#178600', Ruby: '#701516', PHP: '#4F5D95',
  Swift: '#F05138', Kotlin: '#A97BFF', Vue: '#41b883', HTML: '#e34c26', CSS: '#563d7c',
  Shell: '#89e051', Jupyter: '#DA5B0B', 'Jupyter Notebook': '#DA5B0B', Lua: '#000080', Zig: '#ec915c',
  Dart: '#00B4AB', Elixir: '#6e4a7e', Haskell: '#5e5086', Scala: '#c22d40'
};

async function renderGithub(c) {
  const d = await api('/api/github/view');
  const repos = (d && d.repos) || [];
  if (!repos.length) {
    c.innerHTML = '<div class="view-head"><h1>GitHub 热门项目</h1></div>' + emptyView('暂无数据，等待下一次更新');
    return;
  }
  c.innerHTML =
    '<div class="view-head"><h1>GitHub 热门项目</h1>' +
    '<div class="view-sub">更新于 ' + fmtTime(d.updated_at) + ' · 共 ' + repos.length + ' 个项目 · 点击名称进入仓库' +
    (d.refreshed ? ' · <span style="color:var(--ok,#2e9e5b)">已按打卡自动刷新</span>' : '') + '</div></div>' +
    (d.refresh_error ? '<div class="card full" style="margin-bottom:12px;color:var(--danger,#c0392b)">' + esc(d.refresh_error) + '</div>' : '') +
    '<div class="repo-list">' +
    repos
      .map((r, i) => {
        const color = LANG_COLORS[r.language] || '#888780';
        return (
          '<div class="card repo-item' + (i < 3 ? ' top' : '') + '">' +
          '<span class="repo-rank">' + (i + 1) + '</span>' +
          '<div class="repo-body">' +
          '<div class="repo-name"><a href="' + esc(r.url) + '" target="_blank" rel="noopener">' + esc(r.name) + '</a></div>' +
          '<div class="repo-desc">' + esc(r.description || '暂无简介') + '</div>' +
          '<div class="repo-meta">' +
          (r.language ? '<span><span class="lang-dot" style="background:' + color + '"></span>' + esc(r.language) + '</span>' : '') +
          (r.stars != null ? '<span>★ ' + Number(r.stars).toLocaleString() + '</span>' : '') +
          (r.starsToday != null ? '<span class="stars-today">今日 + ' + Number(r.starsToday).toLocaleString() + '</span>' : '') +
          (r.forks != null ? '<span>Fork ' + Number(r.forks).toLocaleString() + '</span>' : '') +
          '</div></div></div>'
        );
      })
      .join('') +
    '</div>' +
    '<div class="card full" style="margin-top:12px"><div class="checkin-row"><button id="ghCheckinBtn" class="btn btn-primary btn-sm" ' + (d.checked ? 'disabled' : '') + '>' +
    (d.checked ? '今日已打卡' : '今日打卡') + '</button>' +
    (d.checked
      ? '<span class="checkin-done">已打卡，明天打开本页自动抓取新榜单</span>'
      : '<span class="checkin-done" style="color:var(--text-3)">看完榜单后点击打卡；不打卡则明天不更新榜单</span>') +
    '</div></div>';

  const btn = $('#ghCheckinBtn');
  if (btn) {
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      btn.textContent = '打卡中…';
      try {
        await api('/api/checkin', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ module: 'github' })
        });
        renderView();
      } catch (e) {
        btn.disabled = false;
        btn.textContent = '今日打卡';
        alert('打卡失败：' + e.message);
      }
    });
  }
}

/* ================= 记账 ================= */
const CATEGORIES = ['餐饮', '交通', '购物', '娱乐', '住房', '医疗', '学习', '其他'];

/* 统计：每天满分 10 分，评分 = 10 - 当天消费总额，允许负分；
   统计区间为「首笔记账日期 ~ 今天」，区间内没有消费的天记满分 10 分 */
function accountingStats(entries) {
  const byDate = {};
  let totalSpent = 0;
  entries.forEach((e) => {
    const a = Number(e.amount) || 0;
    byDate[e.date] = round1((byDate[e.date] || 0) + a);
    totalSpent += a;
  });

  const dates = Object.keys(byDate).sort();
  const start = dates.length ? dates[0] : null;
  const todayStr = localToday();
  const month = todayStr.slice(0, 7);

  let totalScore = 0, monthScore = 0, monthSpent = 0;
  const daily = [];
  const months = {};

  if (start) {
    let cur = new Date(start + 'T00:00:00Z');
    const end = new Date(todayStr + 'T00:00:00Z');
    while (cur <= end) {
      const ds = cur.toISOString().slice(0, 10);
      const spent = byDate[ds] || 0;
      const score = round1(10 - spent);
      totalScore = round1(totalScore + score);
      daily.push({ date: ds, spent, score });
      const m = ds.slice(0, 7);
      if (!months[m]) months[m] = { spent: 0, score: 0 };
      months[m].spent = round1(months[m].spent + spent);
      months[m].score = round1(months[m].score + score);
      if (m === month) { monthScore = round1(monthScore + score); monthSpent = round1(monthSpent + spent); }
      cur.setUTCDate(cur.getUTCDate() + 1);
    }
  }

  return {
    byDate, start, daily,
    todaySpent: byDate[todayStr] || 0,
    todayScore: start && byDate.hasOwnProperty(todayStr) ? round1(10 - (byDate[todayStr] || 0)) : (start ? 10 : null),
    totalSpent: round1(totalSpent),
    totalScore,
    monthSpent,
    monthScore,
    months
  };
}

function scoreClass(s) {
  if (s == null) return '';
  if (s < 0) return 'bad';
  if (s < 6) return 'warn';
  return 'good';
}

function scoreChart(daily) {
  const data = daily.slice(-14);
  if (!data.length) return '<div class="empty" style="padding:24px 0">记账后这里会展示近 14 天的每日评分走势</div>';
  const W = 640, H = 160, padL = 30, padR = 8, padT = 14, padB = 26;
  const innerW = W - padL - padR, innerH = H - padT - padB;
  const values = data.map((d) => d.score);
  const minV = Math.min(0, Math.min.apply(null, values));
  const maxV = Math.max(10, Math.max.apply(null, values));
  const y = (v) => padT + innerH - ((v - minV) / (maxV - minV || 1)) * innerH;
  const bw = innerW / data.length;
  const barW = Math.min(22, bw * 0.55);

  let svg = '<svg class="chart-svg" viewBox="0 0 ' + W + ' ' + H + '" xmlns="http://www.w3.org/2000/svg">';
  /* 0 分与 10 分参考线 */
  [0, 10].forEach((v) => {
    if (v >= minV && v <= maxV) {
      svg += '<line x1="' + padL + '" y1="' + y(v) + '" x2="' + (W - padR) + '" y2="' + y(v) + '" stroke="rgba(0,0,0,0.12)" stroke-width="0.5" stroke-dasharray="3 3"/>';
      svg += '<text x="' + (padL - 6) + '" y="' + (y(v) + 3) + '" font-size="10" fill="#8a897f" text-anchor="end">' + v + '</text>';
    }
  });
  data.forEach((d, i) => {
    const cx = padL + bw * i + bw / 2;
    const zero = y(Math.max(minV, 0));
    const vy = y(d.score);
    const color = d.score < 0 ? '#e24b4a' : d.score < 6 ? '#ef9f27' : '#1d9e75';
    const top = Math.min(vy, zero);
    const h = Math.max(Math.abs(vy - zero), 1.5);
    svg += '<rect x="' + (cx - barW / 2) + '" y="' + top + '" width="' + barW + '" height="' + h + '" rx="2" fill="' + color + '"/>';
    svg += '<text x="' + cx + '" y="' + (H - 8) + '" font-size="9" fill="#8a897f" text-anchor="middle">' + d.date.slice(5) + '</text>';
    svg += '<title>' + d.date + '：消费 ' + d.spent + ' 元，评分 ' + d.score + '</title>';
  });
  svg += '</svg>';
  return svg;
}

async function renderAccounting(c) {
  const d = await getData('accounting');
  const entries = (d && d.entries) || [];
  const wishlist = (d && d.wishlist) || [];
  const st = accountingStats(entries);
  const todayStr = localToday();

  let html = '<div class="view-head"><h1>每日记账管理</h1>' +
    '<div class="view-sub">规则：每天满分 10 分，当日评分 = 10 − 当日消费总额（允许负分），未消费记满分，按日累计 · 更新于 ' + fmtTime(d.updated_at) + '</div></div>';

  /* 指标卡 */
  html += '<div class="metric-grid">' +
    metric('今日支出', (st.todaySpent || 0) + ' 元', st.todaySpent ? 'bad' : 'good') +
    metric('今日评分', st.todayScore == null ? '—' : st.todayScore + ' 分', scoreClass(st.todayScore)) +
    metric('本月支出', st.monthSpent + ' 元', '') +
    metric('本月累计评分', st.monthScore + ' 分', scoreClass(st.monthScore)) +
    metric('累计支出', st.totalSpent + ' 元', '') +
    metric('累计总评分', st.totalScore + ' 分', scoreClass(st.totalScore)) +
    '</div>';

  /* 记账表单 */
  html += '<div class="entry-form">' +
    '<input type="date" id="accDate" value="' + todayStr + '">' +
    '<input type="number" id="accAmount" placeholder="金额（元）" min="0.01" step="0.01">' +
    '<select id="accCategory">' + CATEGORIES.map((x) => '<option>' + x + '</option>').join('') + '</select>' +
    '<input type="text" id="accNote" placeholder="备注（可选）">' +
    '<button id="accAddBtn" class="btn btn-primary">记一笔</button>' +
    '</div>';

  /* 评分走势 */
  html += '<div class="card chart-card"><h2>近 14 天评分走势</h2>' + scoreChart(st.daily) + '</div>';

  /* 流水 */
  html += '<div class="card entries-card section-gap"><h2>消费流水（' + entries.length + ' 条' + (st.start ? '，自 ' + st.start + ' 起统计' : '') + '）</h2>';
  if (entries.length) {
    html += '<table class="entries-table"><tr><th style="width:90px">日期</th><th style="width:80px">金额</th><th style="width:70px">分类</th><th>备注</th><th style="width:50px">操作</th></tr>' +
      entries.slice(0, 100).map((e) =>
        '<tr><td>' + esc(e.date) + '</td><td class="amt">' + e.amount + '</td><td>' + esc(e.category) + '</td>' +
        '<td style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(e.note || '—') + '</td>' +
        '<td><button class="del" data-id="' + esc(e.id) + '">删除</button></td></tr>'
      ).join('') + '</table>';
  } else {
    html += emptyView('还没有记账记录，用上方表单记第一笔吧');
  }
  html += '</div>';

  /* 月度统计 */
  const monthKeys = Object.keys(st.months).sort().reverse();
  html += '<div class="card month-card section-gap"><h2>月度统计</h2>';
  if (monthKeys.length) {
    html += '<table class="month-table"><tr><th>月份</th><th>消费总额</th><th>当月日均消费</th><th>当月累计评分</th><th>评分状态</th></tr>' +
      monthKeys.map((m) => {
        const daysInMonth = m === todayStr.slice(0, 7) ? Number(todayStr.slice(8, 10)) : new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0).getDate();
        const mm = st.months[m];
        return '<tr><td>' + m + '</td><td class="amt">' + mm.spent + ' 元</td><td>' + round1(mm.spent / daysInMonth) + ' 元/天</td>' +
          '<td>' + mm.score + ' 分</td><td>' + (mm.score < 0 ? '<span style="color:#a32d2d">超支严重</span>' : mm.score < daysInMonth * 6 ? '<span style="color:#854f0b">消费偏高</span>' : '<span style="color:#0f6e56">控制良好</span>') + '</td></tr>';
      }).join('') + '</table>';
    /* 年度统计行 */
    const year = todayStr.slice(0, 4);
    const yearMonths = monthKeys.filter((m) => m.startsWith(year));
    const yearSpent = round1(yearMonths.reduce((s, m) => s + st.months[m].spent, 0));
    const yearScore = round1(yearMonths.reduce((s, m) => s + st.months[m].score, 0));
    html += '<div style="margin-top:10px;font-size:12.5px;color:var(--text-2)">' + year + ' 年累计：支出 <b style="color:var(--red)">' + yearSpent + ' 元</b> · 评分 <b>' + yearScore + ' 分</b></div>';
  } else {
    html += emptyView('暂无统计数据');
  }
  html += '</div>';

  /* 预购清单 */
  html += '<div class="card wish-card section-gap"><h2>预购清单</h2>' +
    '<div class="wish-form">' +
    '<input type="text" id="wishName" placeholder="想买的物品" style="width:180px">' +
    '<input type="number" id="wishPrice" placeholder="价格（元）" min="0" step="0.01" style="width:120px">' +
    '<select id="wishPriority"><option>高</option><option selected>中</option><option>低</option></select>' +
    '<button id="wishAddBtn" class="btn btn-sm">加入清单</button>' +
    '</div><div class="wish-list">';
  if (wishlist.length) {
    html += wishlist.map((w) =>
      '<div class="wish-item' + (w.status === '已购' ? ' done' : '') + '">' +
      '<span class="wish-name">' + esc(w.name) + '</span>' +
      '<span class="wish-price">' + w.price + ' 元</span>' +
      '<span class="wish-pri ' + (w.priority === '高' ? 'high' : w.priority === '中' ? 'mid' : 'low') + '">' + esc(w.priority || '中') + '</span>' +
      '<span style="font-size:11px;color:var(--text-3)">' + esc(w.status) + '</span>' +
      (w.status === '待购'
        ? '<button class="btn btn-sm" data-buy="' + esc(w.id) + '">购入并记账</button>'
        : '') +
      '<button class="del" data-wdel="' + esc(w.id) + '" style="background:none;border:none;color:var(--text-3);cursor:pointer;font-size:12px">移除</button>' +
      '</div>'
    ).join('');
  } else {
    html += '<div class="history-item"><span class="t">清单为空</span></div>';
  }
  html += '</div></div>';

  c.innerHTML = html;

  /* ---- 事件绑定 ---- */
  $('#accAddBtn').addEventListener('click', async () => {
    const date = $('#accDate').value;
    const amount = Number($('#accAmount').value);
    const category = $('#accCategory').value;
    const note = $('#accNote').value;
    if (!date) return alert('请选择日期');
    if (!isFinite(amount) || amount <= 0) return alert('请输入正确的金额');
    try {
      await api('/api/accounting', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ date, amount, category, note })
      });
      await getData('accounting', true);
      renderView();
    } catch (e) { alert('保存失败：' + e.message); }
  });

  c.querySelectorAll('.del[data-id]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm('确定删除这条记录吗？')) return;
      try {
        await api('/api/accounting/delete', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: btn.dataset.id })
        });
        await getData('accounting', true);
        renderView();
      } catch (e) { alert('删除失败：' + e.message); }
    });
  });

  $('#wishAddBtn').addEventListener('click', async () => {
    const name = $('#wishName').value.trim();
    const price = Number($('#wishPrice').value);
    const priority = $('#wishPriority').value;
    if (!name) return alert('请填写物品名称');
    if (!isFinite(price) || price < 0) return alert('请输入正确的价格');
    try {
      await api('/api/wishlist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'add', name, price, priority })
      });
      await getData('accounting', true);
      renderView();
    } catch (e) { alert('保存失败：' + e.message); }
  });

  c.querySelectorAll('[data-buy]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm('确认购入？将按今日日期记一笔消费。')) return;
      try {
        await api('/api/wishlist', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'buy', id: btn.dataset.buy, date: todayStr })
        });
        await getData('accounting', true);
        renderView();
      } catch (e) { alert('操作失败：' + e.message); }
    });
  });

  c.querySelectorAll('[data-wdel]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        await api('/api/wishlist', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'remove', id: btn.dataset.wdel })
        });
        await getData('accounting', true);
        renderView();
      } catch (e) { alert('删除失败：' + e.message); }
    });
  });
}

function metric(label, value, cls) {
  return '<div class="metric"><div class="label">' + esc(label) + '</div><div class="num ' + (cls || '') + '">' + value + '</div></div>';
}

/* ================= 对话区 ================= */
function appendBubble(role, content, time, isTemp) {
  const box = $('#chatMessages');
  const div = document.createElement('div');
  div.className = 'bubble ' + role;
  div.textContent = content;
  if (time) {
    const t = document.createElement('span');
    t.className = 'time';
    t.textContent = fmtTime(time);
    div.appendChild(t);
  }
  if (isTemp) div.dataset.temp = '1';
  box.appendChild(div);
  box.scrollTop = box.scrollHeight;
  return div;
}

function scrollChat() {
  const box = $('#chatMessages');
  box.scrollTop = box.scrollHeight;
}

async function initChat() {
  let d = null;
  try { d = await getData('chat-log'); } catch (e) { /* ignore */ }
  const msgs = (d && d.messages) || [];
  if (!msgs.length) {
    appendBubble('assistant', '这里是本地指令记录区。输入的问题或指令（例如"把本周 AI 热点存入飞书知识库"）会保存在本地，零费用、不联网。\n需要我处理时，到 WorkBuddy 对话里说一声即可，处理结果会回写显示在这里。');
  } else {
    msgs.forEach((m) => appendBubble(m.role, m.content, m.time));
    scrollChat();
  }
}

let chatBusy = false;

async function sendChat() {
  if (chatBusy) return;
  const input = $('#chatInput');
  const text = input.value.trim();
  if (!text) return;
  chatBusy = true;
  $('#chatSendBtn').disabled = true;
  input.value = '';
  appendBubble('user', text, new Date().toISOString());
  try {
    const r = await api('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: text })
    });
    appendBubble('assistant', r.error || r.reply, new Date().toISOString());
  } catch (e) {
    appendBubble('assistant', '保存失败：' + e.message, new Date().toISOString());
  }
  chatBusy = false;
  $('#chatSendBtn').disabled = false;
  input.focus();
}

$('#chatSendBtn').addEventListener('click', sendChat);
$('#chatInput').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') sendChat();
});

$('#clearChatBtn').addEventListener('click', async () => {
  if (!confirm('确定清空所有对话记录吗？')) return;
  try {
    await api('/api/chat/clear', { method: 'POST' });
    state.cache['chat-log'] = null;
    $('#chatMessages').innerHTML = '';
    initChat();
  } catch (e) { alert('清空失败：' + e.message); }
});

/* ================= 启动 ================= */
initChat();
renderView();

/* ================= 手机端：底部指令栏展开/收起 ================= */
(function initChatToggle() {
  const chat = document.querySelector('.chat');
  const head = document.getElementById('chatHead');
  if (!chat || !head) return;
  head.addEventListener('click', () => {
    chat.classList.toggle('open');
    if (chat.classList.contains('open')) scrollChat();
  });
  /* 清空按钮不触发折叠 */
  const clearBtn = document.getElementById('clearChatBtn');
  if (clearBtn) clearBtn.addEventListener('click', (e) => e.stopPropagation());
})();

/* ================= PWA：Service Worker 注册 ================= */
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch(() => { /* 注册失败不影响使用 */ });
  });
}

/* ================= PWA：离线提示条 ================= */
(function watchOffline() {
  const bar = document.createElement('div');
  bar.id = 'offlineBar';
  bar.textContent = '⚠ 无法连接工作台服务：请确认电脑已开机并运行 start-workbench.bat';
  document.body.appendChild(bar);

  const api = window.fetch;
  window.fetch = function () {
    return api.apply(this, arguments).catch((err) => {
      bar.classList.add('show');
      throw err;
    });
  };
  /* 网络恢复时隐藏提示 */
  window.addEventListener('online', () => bar.classList.remove('show'));
})();
