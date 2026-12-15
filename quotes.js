// JARVIS 行情小组件（Scriptable，中号优先，小号可用）
// 手机直接拉公开接口，不需要金钥，电脑关了也能看。由手机上的短加载器下载后执行。
const CNBC = "https://quote.cnbc.com/quote-html-webservice/restQuote/symbolType/symbol?symbols=XAU%3D%7C.SPX%7CBTC.CM%3D&requestMethod=itv&noform=1&partnerId=2&fund=1&exthrs=1&output=json";
const ITEMS = [
  { key: "gold", sym: "XAU=", name: "黄金", sub: "XAU/USD", digits: 1 },
  { key: "btc", sym: "BTC.CM=", name: "比特币", sub: "BTC/USD", digits: 0 },
  { key: "spx", sym: ".SPX", name: "标普500", sub: "S&P 500", digits: 1 },
];
const C = {
  bg: new Color("#1c1c1e"), line: new Color("#2c2c2e"),
  green: new Color("#30d158"), red: new Color("#ff453a"),
  text: new Color("#ffffff"), dim: new Color("#98989f"),
};

async function getJSON(url) {
  const r = new Request(url);
  r.timeoutInterval = 10;
  r.headers = { "User-Agent": "Mozilla/5.0" };
  return await r.loadJSON();
}
const num = (s) => Number(String(s).replace(/[,%+]/g, ""));

// 主来源 CNBC：一次拿三个
async function fromCNBC() {
  const out = {};
  const j = await getJSON(CNBC);
  for (const q of j.FormattedQuoteResult.FormattedQuote) {
    const it = ITEMS.find((x) => x.sym === q.symbol);
    if (!it) continue;
    const price = num(q.last), pct = num(q.change_pct);
    if (!(price > 0) || !isFinite(pct)) continue;
    const raw = String(q.last_time || "");
    const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(raw);
    const t = dateOnly ? null : Date.parse(raw.replace(/([+-]\d{2})(\d{2})$/, "$1:$2"));
    out[it.key] = { price, pct, t: t || null, day: dateOnly ? raw : null };
  }
  return out;
}

// 备用来源（CNBC 拿不到时才用）
async function yahoo(sym) {
  const j = await getJSON("https://query1.finance.yahoo.com/v8/finance/chart/" + sym + "?interval=1d&range=1d");
  const m = j.chart.result[0].meta;
  return { price: m.regularMarketPrice, pct: (m.regularMarketPrice / m.chartPreviousClose - 1) * 100, t: m.regularMarketTime * 1000 };
}
const BACKUP = {
  gold: async () => {
    // 现价用现货，涨跌% 用 COMEX 期金
    const g = await getJSON("https://api.gold-api.com/price/XAU");
    const f = await yahoo("GC=F");
    return { price: g.price, pct: f.pct, t: Date.parse(g.updatedAt) };
  },
  btc: async () => {
    const j = await getJSON("https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=usd&include_24hr_change=true&include_last_updated_at=true");
    const b = j.bitcoin;
    return { price: b.usd, pct: b.usd_24h_change, t: b.last_updated_at * 1000 };
  },
  spx: () => yahoo("%5EGSPC"),
};

async function loadQuotes() {
  const fm = FileManager.local();
  const cache = fm.joinPath(fm.cacheDirectory(), "jarvis-quotes.json");
  let old = {};
  try { if (fm.fileExists(cache)) old = JSON.parse(fm.readString(cache)); } catch (e) {}
  let got = {};
  try { got = await fromCNBC(); } catch (e) {}
  for (const it of ITEMS) {
    if (got[it.key]) continue;
    try {
      const q = await BACKUP[it.key]();
      if (q.price > 0 && isFinite(q.pct)) got[it.key] = q;
    } catch (e) {}
  }
  const save = Object.assign({}, old, got);
  fm.writeString(cache, JSON.stringify(save));
  const out = {};
  for (const it of ITEMS) {
    if (got[it.key]) out[it.key] = got[it.key];
    else if (old[it.key]) out[it.key] = Object.assign({ old: true }, old[it.key]);
  }
  return out;
}

function money(v, d) {
  const [a, b] = v.toFixed(d).split(".");
  return a.replace(/\B(?=(\d{3})+(?!\d))/g, ",") + (b ? "." + b : "");
}
const pctText = (p) => (p > 0 ? "+" : "") + p.toFixed(2) + "%";
const pctColor = (p) => (p >= 0 ? C.green : C.red);
function fmt(ms, f) {
  const d = new DateFormatter();
  d.dateFormat = f;
  return d.string(new Date(ms));
}
function when(q) {
  if (!q) return "读不到";
  let s;
  if (q.day) s = q.day.slice(5).replace("-", "/") + " 收盘";
  else if (!q.t) s = "";
  else if (Date.now() - q.t > 12 * 3600000) s = fmt(q.t, "M/d HH:mm");
  else s = fmt(q.t, "HH:mm");
  return (q.old ? "旧 " : "") + s;
}
function text(parent, s, font, color) {
  const t = parent.addText(s);
  t.font = font;
  t.textColor = color;
  t.lineLimit = 1;
  t.minimumScaleFactor = 0.6;
  return t;
}
function row(parent) {
  const r = parent.addStack();
  r.layoutHorizontally();
  r.centerAlignContent();
  return r;
}

const small = config.widgetFamily === "small";
const data = await loadQuotes();
const w = new ListWidget();
w.backgroundColor = C.bg;

if (small) {
  w.setPadding(12, 12, 10, 12);
  for (let i = 0; i < ITEMS.length; i++) {
    const it = ITEMS[i], q = data[it.key];
    if (i) w.addSpacer();
    const a = row(w);
    text(a, it.name, Font.systemFont(11), C.dim);
    a.addSpacer();
    if (q) text(a, pctText(q.pct), Font.semiboldSystemFont(12), pctColor(q.pct));
    const b = row(w);
    text(b, q ? money(q.price, it.digits) : "—", Font.boldSystemFont(17), C.text);
    b.addSpacer();
    text(b, when(q), Font.systemFont(8), q && q.old ? C.red : C.dim);
  }
} else {
  w.setPadding(12, 14, 10, 14);
  for (let i = 0; i < ITEMS.length; i++) {
    const it = ITEMS[i], q = data[it.key];
    if (i) w.addSpacer();
    const r = row(w);
    const left = r.addStack();
    left.layoutVertically();
    left.size = new Size(84, 0);
    const n = row(left);
    text(n, it.name, Font.semiboldSystemFont(14), C.text);
    n.addSpacer();
    const s = row(left);
    text(s, when(q), Font.systemFont(9), q && q.old ? C.red : C.dim);
    s.addSpacer();
    r.addSpacer();
    text(r, q ? money(q.price, it.digits) : "—", Font.boldSystemFont(21), C.text);
    r.addSpacer(10);
    const pill = r.addStack();
    pill.size = new Size(72, 24);
    pill.cornerRadius = 7;
    pill.centerAlignContent();
    pill.backgroundColor = q ? pctColor(q.pct) : C.line;
    pill.addSpacer();
    text(pill, q ? pctText(q.pct) : "—", Font.boldSystemFont(13), new Color("#000000"));
    pill.addSpacer();
  }
  w.addSpacer();
  const f = row(w);
  f.addSpacer();
  text(f, "美元 · 当日涨跌 · " + fmt(Date.now(), "M/d HH:mm") + " 拉取", Font.systemFont(9), C.dim);
}

w.refreshAfterDate = new Date(Date.now() + 10 * 60 * 1000);
if (config.runsInWidget) Script.setWidget(w);
else await w.presentMedium();
Script.complete();
