// 카운터 순수 로직. DOM·Firebase에 의존하지 않는다 (node 테스트 가능).
// state: { row, count, stepRows, totalRows, done }

export function initState() {
  return { row: 0, count: 0, stepRows: 0, totalRows: 0, done: false };
}

export function normalize(s) {
  const b = initState();
  if (!s || typeof s !== "object") return b;
  for (const k of ["row", "count", "stepRows", "totalRows"]) {
    const v = Number(s[k]);
    b[k] = Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0;
  }
  b.done = !!s.done;
  return b;
}

function rowsOf(pattern) {
  return pattern && Array.isArray(pattern.rows) ? pattern.rows : [];
}

export function currentRow(state, pattern) {
  const rows = rowsOf(pattern);
  if (!rows.length) return null;
  return rows[Math.min(state.row, rows.length - 1)] || null;
}

// 지금 단의 목표. { n, unit } 또는 null(자유 카운터·조립 단계)
export function target(state, pattern) {
  const r = currentRow(state, pattern);
  if (!r || r.n == null) return null;
  return { n: r.n, unit: r.unit || "코" };
}

export function inc(s) {
  s = normalize(s);
  if (s.done) return s;
  s.count += 1;
  return s;
}

export function dec(s) {
  s = normalize(s);
  if (s.count > 0) s.count -= 1;
  return s;
}

// 단위 표기: 코는 '12코', 무늬 단위는 '메인 22개'
export function fmt(n, unit = "코") {
  return unit === "코" ? `${n}코` : `${unit} ${n}개`;
}

// 받침 있으면 '이야', 없으면 '야'
function iya(word) {
  const c = String(word).charCodeAt(String(word).length - 1) - 0xac00;
  return c >= 0 && c <= 11171 && c % 28 !== 0 ? "이야" : "야";
}

// 단 완료 전에 확인할 메시지. 없으면 null
export function completeWarning(state, pattern) {
  const t = target(state, pattern);
  if (!t) return null;
  if (state.count === t.n) return null;
  const f = (n) => fmt(n, t.unit);
  return state.count < t.n
    ? `목표 ${f(t.n)}인데 지금 ${f(state.count)}${iya(f(state.count))}. 그래도 단을 끝낼까?`
    : `목표 ${f(t.n)}보다 ${f(state.count - t.n)} 많아. 그래도 단을 끝낼까?`;
}

// 단 완료: 반복 줄이면 같은 줄에서 stepRows+1, 아니면 다음 줄로
export function completeRow(s, pattern) {
  s = normalize(s);
  if (s.done) return s;
  const rows = rowsOf(pattern);
  const r = currentRow(s, pattern);
  s.totalRows += r && r.n == null ? 0 : 1; // 조립 단계는 단 수에 안 셈
  s.count = 0;
  if (!rows.length) return s; // 자유 카운터
  if (r && r.loop) {
    s.stepRows += 1;
    return s;
  }
  return advance(s, rows.length);
}

function advance(s, len) {
  s.stepRows = 0;
  if (s.row >= len - 1) {
    s.row = len - 1;
    s.done = true;
  } else {
    s.row += 1;
  }
  return s;
}

// 반복 줄을 끝내고 다음 줄로 (단 수는 안 바뀜)
export function nextRow(s, pattern) {
  s = normalize(s);
  const len = rowsOf(pattern).length;
  if (!len) return s;
  s.count = 0;
  return advance(s, len);
}

export function prevRow(s) {
  s = normalize(s);
  s.done = false;
  s.count = 0;
  s.stepRows = 0;
  if (s.row > 0) s.row -= 1;
  return s;
}

export function jumpTo(s, i, pattern) {
  s = normalize(s);
  const len = rowsOf(pattern).length;
  if (!len) return s;
  s.row = Math.max(0, Math.min(len - 1, Math.floor(i)));
  s.count = 0;
  s.stepRows = 0;
  s.done = false;
  return s;
}

export function pushHistory(hist, state, max = 20) {
  const h = Array.isArray(hist) ? hist.slice(-(max - 1)) : [];
  h.push(normalize(state));
  return h;
}

export function popHistory(hist) {
  const h = Array.isArray(hist) ? hist.slice() : [];
  const prev = h.pop();
  return { hist: h, state: prev ? normalize(prev) : null };
}

// 진행률 0~1 (목표가 있을 때만)
export function progress(state, pattern) {
  const t = target(state, pattern);
  if (!t || t.n <= 0) return null;
  return Math.min(1, state.count / t.n);
}
