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
