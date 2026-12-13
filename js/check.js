import { checkChart, chartRowCounts } from "./chart.js";

// 도안 검산 엔진 (순수 로직). Gemini가 뽑은 도안도 이걸로 걸러낸다.

// 숫자가 있는 줄끼리 이전 대비 증감을 계산한다.
export function deltas(pattern) {
  const rows = (pattern && pattern.rows) || [];
  let prev = null;
  return rows.map((r) => {
    if (typeof r.n !== "number") return null;
    const d = prev == null || (r.unit || "") !== (prev.unit || "") ? null : r.n - prev.n;
    prev = r;
    return d;
  });
}

// 늘림 단(calc)의 증가량. start=true는 앞 줄이 늘림 단이 아닌 '구간 시작'
// (기초 사슬 → 바닥 1단처럼 성격이 다른 줄 사이) → 규칙 계산엔 쓰되 틀렸다고 하진 않는다
export function incRuns(pattern) {
  const rows = (pattern && pattern.rows) || [];
  const items = [];
  let prevI = -1;
  rows.forEach((r, i) => {
    if (!r || typeof r.n !== "number") return;
    const p = prevI >= 0 ? rows[prevI] : null;
    if (r.calc && p && (r.unit || "") === (p.unit || "") && r.n > p.n) items.push({ i, prevI, d: r.n - p.n, start: !p.calc });
    prevI = i;
  });
  if (items.length < 2) return { main: null, items };
  const counts = {};
  for (const it of items) counts[it.d] = (counts[it.d] || 0) + 1;
  const main = +Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0];
  return { main: counts[main] >= 2 ? main : null, items };
}

// 기본 구조 검사. 문제 목록(문자열 배열)을 돌려준다.
export function validate(pattern) {
  const out = [];
  if (!pattern || typeof pattern !== "object") return ["도안 형식이 아니야"];
  if (!pattern.title) out.push("제목이 없어");
  if (!Array.isArray(pattern.rows) || !pattern.rows.length) {
    out.push("단 정보가 없어");
    return out;
  }
  pattern.rows.forEach((r, i) => {
    if (!r || !r.r || !r.do) out.push(`${i + 1}번째 줄에 이름이나 할 일이 비었어`);
    if (r && r.n != null && !(Number.isInteger(r.n) && r.n > 0)) out.push(`${r.r || i + 1}: 코수가 이상해 (${r.n})`);
  });
  // 늘림 구간이 일정하게 늘어나는지 (예: 원형 +6). 들쭉날쭉하면 확인 필요
  const { main, items } = incRuns(pattern);
  if (main != null) {
    for (const it of items) if (it.d !== main && !it.start) out.push(`${pattern.rows[it.i].r}: 다른 단은 +${main}씩인데 여기만 +${it.d}`);
  }
  return out;
}

// DB 키로 쓸 수 있는 id
export function safeId(s) {
  return String(s || "").toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "p" + Date.now();
}

// AI나 파일에서 온 도안을 앱이 믿을 수 있는 모양으로 정리한다.
// 기호 도안이 검산에 실패하면 버리고 unsure에 이유를 남긴다.
const str = (v, max = 200) => (v == null ? "" : String(v).replace(/\s+/g, " ").trim().slice(0, max));

export function sanitizePattern(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  const p = {
    title: str(src.title, 60) || "새 도안",
    kind: str(src.kind, 20),
    level: str(src.level, 20),
    yarn: str(src.yarn, 80) || "확인 필요",
    hook: str(src.hook, 40) || "확인 필요",
    size: str(src.size, 60),
    shape: str(src.shape, 60),
    note: str(src.note, 200),
    url: str(src.url, 200),
    rows: [],
    check: [],
    unsure: [],
  };
  const rows = Array.isArray(src.rows) ? src.rows.slice(0, 200) : [];
  p.rows = rows.map((r, i) => {
    r = r && typeof r === "object" ? r : {};
    const n = Number(r.n);
    const o = { r: str(r.r, 30) || `${i + 1}단`, do: str(r.do, 400) || "(내용 없음)", n: Number.isInteger(n) && n > 0 ? n : null };
    if (r.loop) o.loop = str(r.loop, 20);
    if (r.pat === true) o.pat = true;
    if (r.calc === true) o.calc = true;
    if (r.unit) o.unit = str(r.unit, 10);
    const t = Number(r.t);
    if (r.t != null && r.t !== "" && Number.isFinite(t) && t >= 0 && t < 36000) o.t = Math.round(t);
    return o;
  });
  p.unsure = (Array.isArray(src.unsure) ? src.unsure : []).map((u) => str(u, 200)).filter(Boolean).slice(0, 30);
  p.check = (Array.isArray(src.check) ? src.check : []).map((u) => str(u, 200)).filter(Boolean).slice(0, 30);

  const ch = src.chart;
  if (ch && typeof ch === "object" && ["round", "oval", "flat"].includes(ch.type) && Array.isArray(ch.rounds) && ch.rounds.length) {
    const c = { type: ch.type, rounds: [] };
    if (Number.isInteger(ch.chain) && ch.chain > 0 && ch.chain < 400) c.chain = ch.chain;
    if (ch.center === "mr") c.center = "mr";
    c.rounds = ch.rounds.slice(0, 200).map((rd) => {
      const o = { row: Number.isInteger(rd && rd.row) ? rd.row : -1 };
      if (Number.isInteger(rd.step) && rd.step >= 0) o.step = rd.step;
      if (rd.seq) o.seq = str(rd.seq, 2000);
      if (rd.end) o.end = str(rd.end, 400);
      if (Number.isInteger(rd.side) && rd.side >= 0) o.side = rd.side;
      if (rd.sideSt) o.sideSt = str(rd.sideSt, 10);
      return o;
    });
    p.chart = c;
  }
  // 확실한 실수는 자동으로 고치고, 고친 내용은 확인 목록 맨 위에 남긴다
  const fixed = autoFix(p);
  const q = fixed.pattern;
  if (q.chart) {
    const probs = checkChart(q);
    if (probs.length) {
      delete q.chart;
      q.unsure.push("기호 도안은 코수가 맞지 않아서 뺐어: " + probs.slice(0, 2).join(" / "));
    }
  }
  q.unsure.unshift(...fixed.fixes.map((f) => "자동으로 고침 - " + f));
  if (!q.rows.length) q.unsure.push("영상에서 단 정보를 찾지 못했어. 직접 채워줘");
  return q;
}

// 확실한 것만 자동으로 고친다. { pattern, fixes: [설명] }
//  1) "4~6단"인데 반복 표시가 없으면 → loop "3단"
//  2) 늘림 단 하나만 튀고 앞뒤가 규칙대로면 → 규칙대로 코수 고침 (예: 18, 25, 30 → 18, 24, 30)
//  3) 기호 도안이 단끼리 앞뒤가 다 맞는데 글 도안 코수만 다르면 → 기호 쪽 코수로
export function autoFix(pattern) {
  const p = JSON.parse(JSON.stringify(pattern || {}));
  const fixes = [];
  const rows = Array.isArray(p.rows) ? p.rows : [];

  rows.forEach((r) => {
    const m = /(\d+)\s*[~\-]\s*(\d+)\s*단/.exec(r.r || "");
    if (m && !r.loop && r.n != null && +m[2] > +m[1]) {
      r.loop = `${+m[2] - +m[1] + 1}단`;
      fixes.push(`${r.r}: 반복 ${r.loop} 표시 추가`);
    }
  });

  const { main, items } = incRuns(p);
  if (main != null) {
    items.forEach((it, k) => {
      if (it.d === main || it.start) return;
      const next = items[k + 1];
      const base = rows[it.prevI].n;
      if (next && next.prevI === it.i && rows[next.i].n - base === 2 * main) {
        fixes.push(`${rows[it.i].r}: ${rows[it.i].n}코 → ${base + main}코 (앞뒤 단이 +${main}씩 늘어서)`);
        rows[it.i].n = base + main;
      }
    });
  }

  if (p.chart) {
    const rc = chartRowCounts(p);
    if (rc && rc.continuous) {
      for (const [ri, n] of Object.entries(rc.counts)) {
        const r = rows[ri];
        if (r && !r.unit && typeof r.n === "number" && r.n !== n) {
          fixes.push(`${r.r}: ${r.n}코 → ${n}코 (기호 도안 코수에 맞춤)`);
          r.n = n;
        }
      }
    }
  }
  return { pattern: p, fixes };
}
