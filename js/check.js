import { checkChart } from "./chart.js";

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
  const ds = deltas(pattern);
  const run = [];
  ds.forEach((d, i) => {
    if (d != null && d > 0 && pattern.rows[i].calc) run.push([i, d]);
  });
  if (run.length >= 3) {
    const counts = {};
    run.forEach(([, d]) => (counts[d] = (counts[d] || 0) + 1));
    const main = +Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0];
    run.forEach(([i, d]) => {
      if (d !== main && counts[main] >= 2) out.push(`${pattern.rows[i].r}: 다른 단은 +${main}씩인데 여기만 +${d}`);
    });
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
    const probs = checkChart({ ...p, chart: c });
    if (probs.length) p.unsure.push("기호 도안은 코수가 맞지 않아서 뺐어: " + probs.slice(0, 2).join(" / "));
    else p.chart = c;
  }
  if (!p.rows.length) p.unsure.push("영상에서 단 정보를 찾지 못했어. 직접 채워줘");
  return p;
}
