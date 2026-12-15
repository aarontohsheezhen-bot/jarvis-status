// JARVIS 今天发布格子小组件（Scriptable，中号优先，小号可用）
// 数据：slots.json（只有时间、平台、状态）。由手机上的短加载器下载后执行。
const DATA_URL = "https://raw.githubusercontent.com/aarontohsheezhen-bot/jarvis-status/main/slots.json";
const GRACE = 10 * 60 * 1000; // 过点 10 分钟还没发才变红
const C = {
  bg: new Color("#1c1c1e"),
  green: new Color("#30d158"), orange: new Color("#ff9f0a"), red: new Color("#ff453a"),
  text: new Color("#ffffff"), dim: new Color("#98989f"),
};
const LOOK = {
  done: { word: "已发 ✓", short: "✓", color: C.green },
  check: { word: "待核", short: "待核", color: C.orange },
  pending: { word: "待发", short: "待发", color: C.dim },
  late: { word: "过点没发", short: "过点", color: C.red },
  unknown: { word: "—", short: "—", color: C.dim },
};

async function loadData() {
  const fm = FileManager.local();
  const cache = fm.joinPath(fm.cacheDirectory(), "jarvis-slots.json");
  try {
    const r = new Request(DATA_URL + "?t=" + Date.now());
    r.timeoutInterval = 10;
    const j = await r.loadJSON();
    fm.writeString(cache, JSON.stringify(j));
    return j;
  } catch (e) {
    if (fm.fileExists(cache)) return JSON.parse(fm.readString(cache));
    return null;
  }
}

// 马来西亚时间的今天
const my = new Date(Date.now() + 8 * 3600000);
const today = my.toISOString().slice(0, 10);
const weekday = "日一二三四五六"[my.getUTCDay()];
const mmdd = (my.getUTCMonth() + 1) + "/" + my.getUTCDate();

// 没同步到今天时，只列固定格子，状态显示 —
function fixedSlots() {
  const list = [["09:00", ["Threads"]], ["12:00", ["FB"]], ["13:00", ["Shopee"]], ["20:00", ["FB", "IG"]], ["21:30", ["Threads"]]];
  const shopeeDay = [2, 4, 6].includes(my.getUTCDay());
  return list.filter((x) => x[0] !== "13:00" || shopeeDay)
    .map(([time, ps]) => ({ time, parts: ps.map((p) => ({ p, s: "unknown" })) }));
}

function partState(time, s) {
  if (s === "done" || s === "unknown") return s;
  const due = Date.parse(today + "T" + time + ":00+08:00");
  if (Date.now() > due + GRACE) return "late";
  return s === "check" ? "check" : "pending";
}
function cellState(states) {
  for (const s of ["late", "unknown", "check", "pending"]) if (states.includes(s)) return s;
  return "done";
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
function fixedCol(r, width, s, font, color) {
  const c = r.addStack();
  c.size = new Size(width, 0);
  text(c, s, font, color);
  c.addSpacer();
}

const small = config.widgetFamily === "small";
const data = await loadData();
const fresh = !!data && data.date === today;
const cells = (fresh ? data.slots : fixedSlots()).map((c) => {
  const parts = c.parts.map((x) => ({ p: x.p, s: partState(c.time, x.s) }));
  return { time: c.time, parts, state: cellState(parts.map((x) => x.s)) };
});
const done = cells.filter((c) => c.state === "done").length;
const late = cells.filter((c) => c.state === "late").length;

const w = new ListWidget();
w.backgroundColor = C.bg;
if (small) w.setPadding(11, 11, 9, 11);
else w.setPadding(11, 14, 9, 14);

const head = row(w);
text(head, small ? mmdd + " 发布" : "今天发布 " + mmdd + " 周" + weekday, Font.boldSystemFont(small ? 12 : 13), C.text);
head.addSpacer();
text(head, !fresh ? "未同步" : late ? late + " 格过点" : done + "/" + cells.length,
  Font.semiboldSystemFont(small ? 11 : 12), !fresh || late ? C.red : C.green);

for (const c of cells) {
  w.addSpacer();
  const r = row(w);
  const look = LOOK[c.state];
  const size = small ? 11 : 13;
  const names = c.parts.map((x) => x.p).join("＋");
  fixedCol(r, small ? 36 : 46, c.time, Font.regularMonospacedSystemFont(small ? 10 : 12), C.dim);
  r.addSpacer(small ? 4 : 8);
  text(r, names, Font.mediumSystemFont(size), c.state === "late" ? C.red : C.text);
  r.addSpacer();
  const mixed = c.parts.length > 1 && new Set(c.parts.map((x) => x.s)).size > 1;
  if (mixed && !small) {
    c.parts.forEach((x, i) => {
      if (i) r.addSpacer(8);
      text(r, x.p + " " + LOOK[x.s].short, Font.semiboldSystemFont(12), LOOK[x.s].color);
    });
  } else {
    text(r, small ? look.short : look.word, Font.semiboldSystemFont(size), look.color);
  }
}

w.addSpacer();
let foot;
if (!data) foot = "读不到数据";
else if (!fresh) foot = "今天还没同步";
else foot = "同步 " + String(data.updated).slice(11, 16);
const f = row(w);
f.addSpacer();
text(f, foot, Font.systemFont(9), fresh ? C.dim : C.red);

// 在下一格过点时请 iOS 刷新
const next = cells.map((c) => Date.parse(today + "T" + c.time + ":00+08:00") + GRACE).find((t) => t > Date.now());
w.refreshAfterDate = new Date(Math.min(next || Infinity, Date.now() + 15 * 60 * 1000));
if (config.runsInWidget) Script.setWidget(w);
else await w.presentMedium();
Script.complete();
