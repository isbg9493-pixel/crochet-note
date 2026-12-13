// 기호 도안 엔진 (순수 로직, DOM 없음). SVG 문자열을 만든다.
//
// pattern.chart = {
//   type: "round" | "oval" | "flat",
//   chain: 16,            // 타원·평면: 기초 사슬 수 (chainRow: 사슬을 셀 때의 도안 줄)
//   center: "mr",         // 원형: 매직링
//   rounds: [{ row, step?, seq?, end?, side?, sideSt? }]
// }
// seq 문법: "sc*5, [sc,inc]x6, hdc@b"  (@b = 배색)

export const STITCH = {
  ch: { name: "사슬뜨기", out: 1, take: 1 },
  sl: { name: "빼뜨기", out: 1, take: 1 },
  sc: { name: "짧은뜨기", out: 1, take: 1 },
  hdc: { name: "긴뜨기", out: 1, take: 1 },
  dc: { name: "한길긴뜨기", out: 1, take: 1 },
  inc: { name: "짧은뜨기 늘려뜨기 (한 코에 2개)", out: 2, take: 1 },
  inc3: { name: "짧은뜨기 3코 늘리기 (한 코에 3개)", out: 3, take: 1 },
  hinc: { name: "긴뜨기 늘려뜨기 (한 코에 2개)", out: 2, take: 1 },
  dec: { name: "짧은뜨기 2코 모아뜨기", out: 1, take: 2 },
  dec3: { name: "짧은뜨기 3코 모아뜨기", out: 1, take: 3 },
};

// "sc*3, [sc,inc]x2" → [{t:"sc"},...]
export function parseSeq(str) {
  const out = [];
  const src = String(str || "").replace(/\s+/g, "");
  let i = 0;
  function readList(endCh) {
    const list = [];
    while (i < src.length && src[i] !== endCh) {
      if (src[i] === ",") { i++; continue; }
      let items;
      if (src[i] === "[") {
        i++;
        items = readList("]");
        i++; // ]
      } else {
        const m = /^([a-z0-9]+)(@[a-z])?/.exec(src.slice(i));
        if (!m) throw new Error(`기호를 읽을 수 없어: ${src.slice(i, i + 8)}`);
        if (!STITCH[m[1]]) throw new Error(`모르는 기호: ${m[1]}`);
        i += m[0].length;
        items = [{ t: m[1], c: m[2] ? m[2].slice(1) : "" }];
      }
      const rep = /^(?:[x*])(\d+)/.exec(src.slice(i));
      let times = 1;
      if (rep) { times = +rep[1]; i += rep[0].length; }
      for (let k = 0; k < times; k++) list.push(...items.map((o) => ({ ...o })));
    }
    return list;
  }
  out.push(...readList(undefined));
  return out;
}

export const outCount = (tokens) => tokens.reduce((s, o) => s + STITCH[o.t].out, 0);
export const takeCount = (tokens) => tokens.reduce((s, o) => s + STITCH[o.t].take, 0);

// 한 단(round)의 토큰 목록. 타원은 end/side로 조립한다.
export function roundTokens(round, chart) {
  if (round.seq) return parseSeq(round.seq);
  if (chart.type === "oval") {
    const end = parseSeq(round.end);
    const side = parseSeq(`${round.sideSt || "sc"}*${round.side}`);
    return [...end.map((o) => ({ ...o, seg: "endR" })), ...side.map((o) => ({ ...o, seg: "bottom" })),
      ...end.map((o) => ({ ...o, seg: "endL" })), ...side.map((o) => ({ ...o, seg: "top" }))];
  }
  return [];
}

// 도안 줄의 목표 코수와 기호 코수가 맞는지
export function checkChart(pattern) {
  const ch = pattern && pattern.chart;
  if (!ch) return [];
  const probs = [];
  let prevOut = ch.type === "flat" && ch.chain ? ch.chain : null;
  (ch.rounds || []).forEach((rd, k) => {
    let toks;
    try { toks = roundTokens(rd, ch); } catch (e) { probs.push(`기호 ${k + 1}번째 단: ${e.message}`); prevOut = null; return; }
    // 이전 단에서 만든 코 수 = 이번 단이 쓰는 코 수 (타원 1단은 끝 코에 여러 개 넣어서 제외)
    const skip = ch.type === "oval" && k === 0;
    if (!skip && prevOut != null && takeCount(toks) !== prevOut) {
      probs.push(`기호 ${k + 1}번째 단: 앞 단 ${prevOut}코 위에 ${takeCount(toks)}코 자리를 쓰고 있어`);
    }
    prevOut = outCount(toks);
    const row = pattern.rows[rd.row];
    if (!row) { probs.push(`기호 ${k + 1}번째 단이 가리키는 도안 줄이 없어`); return; }
    if (typeof row.n === "number" && !row.unit && outCount(toks) !== row.n) {
      probs.push(`${row.r}: 기호로는 ${outCount(toks)}코인데 도안은 ${row.n}코`);
    }
  });
  return probs;
}

// 도안 줄별 기호 코수 + 기호 단끼리 앞뒤가 다 맞는지 (자동 고치기용)
export function chartRowCounts(pattern) {
  const ch = pattern && pattern.chart;
  if (!ch) return null;
  const counts = {};
  let continuous = true;
  let prevOut = ch.type === "flat" && ch.chain ? ch.chain : null;
  try {
    (ch.rounds || []).forEach((rd, k) => {
      const toks = roundTokens(rd, ch);
      if (!(ch.type === "oval" && k === 0) && prevOut != null && takeCount(toks) !== prevOut) continuous = false;
      prevOut = outCount(toks);
      counts[rd.row] = prevOut;
    });
  } catch { return null; }
  return { continuous, counts };
}

// 현재 위치: state.row / stepRows에 해당하는 기호 단 번호
export function activeRound(chart, state) {
  if (!chart || !state) return -1;
  const rs = chart.rounds || [];
  let idx = rs.findIndex((r) => r.row === state.row && (r.step == null || r.step === (state.stepRows || 0)));
  if (idx < 0) {
    // 반복 줄에서 기호가 그보다 적게 그려진 경우 → 그 줄의 마지막 단
    for (let i = rs.length - 1; i >= 0; i--) if (rs[i].row === state.row) { idx = i; break; }
  }
  return idx;
}

// count코를 떴을 때 몇 번째 기호까지 끝났는지 (끝난 기호 수)
export function tokensDone(tokens, count) {
  let made = 0;
  for (let i = 0; i < tokens.length; i++) {
    made += STITCH[tokens[i].t].out;
    if (made > count) return i;
  }
  return tokens.length;
}

// ---- 그리기 ----
const f = (n) => Math.round(n * 10) / 10;

// 원점에서 위(-y)를 바깥쪽으로 보는 기호
function glyph(t, s) {
  const h = s / 2;
  const L = (x1, y1, x2, y2) => `<line x1="${f(x1)}" y1="${f(y1)}" x2="${f(x2)}" y2="${f(y2)}"/>`;
  switch (t) {
    case "ch": return `<ellipse rx="${f(h * 0.95)}" ry="${f(h * 0.55)}" fill="none"/>`;
    case "sl": return `<ellipse rx="${f(h * 0.5)}" ry="${f(h * 0.32)}" class="fill"/>`;
    case "sc": return L(-h * 0.6, -h * 0.6, h * 0.6, h * 0.6) + L(h * 0.6, -h * 0.6, -h * 0.6, h * 0.6);
    case "hdc": return L(0, h, 0, -h) + L(-h * 0.6, -h, h * 0.6, -h);
    case "dc": return L(0, h, 0, -h) + L(-h * 0.6, -h, h * 0.6, -h) + L(-h * 0.4, h * 0.1, h * 0.4, -h * 0.3);
    case "inc": return L(0, h, -h * 0.75, -h) + L(0, h, h * 0.75, -h);
    case "hinc": return L(0, h, -h * 0.75, -h) + L(0, h, h * 0.75, -h) + L(-h * 1.05, -h, -h * 0.45, -h) + L(h * 0.45, -h, h * 1.05, -h);
    case "inc3": return L(0, h, -h * 0.9, -h) + L(0, h, 0, -h) + L(0, h, h * 0.9, -h);
    case "dec": return L(-h * 0.75, h, 0, -h) + L(h * 0.75, h, 0, -h);
    case "dec3": return L(-h * 0.9, h, 0, -h) + L(0, h, 0, -h) + L(h * 0.9, h, 0, -h);
    default: return "";
  }
}

function sym(o, x, y, rot, s, cls, data) {
  return `<g class="st ${cls}${o.c ? " c-" + o.c : ""}" transform="translate(${f(x)} ${f(y)}) rotate(${f(rot)})" ${data}>` +
    `<circle r="${f(s * 0.62)}" class="hit"/>${glyph(o.t, s)}</g>`;
}

// state가 주어지면 지금 단·다음 코를 강조
export function renderChart(pattern, state) {
  const ch = pattern.chart;
  const rounds = ch.rounds || [];
  const act = activeRound(ch, state);
  const parts = [];
  let box = { x0: 0, y0: 0, x1: 0, y1: 0 };
  const grow = (x, y, pad = 14) => {
    box.x0 = Math.min(box.x0, x - pad); box.y0 = Math.min(box.y0, y - pad);
    box.x1 = Math.max(box.x1, x + pad); box.y1 = Math.max(box.y1, y + pad);
  };
  const clsFor = (k, i, done) => (k !== act ? (act >= 0 && k > act ? "later" : "") : i < done ? "done now" : i === done ? "next now" : "now");
  const doneIn = (k, toks) => (k === act ? tokensDone(toks, (state && state.count) || 0) : -1);
  const data = (k, i, t) => `data-t="${t}" data-k="${k}" data-i="${i}"`;
  const S = 14;

  if (ch.type === "round") {
    if (ch.center === "mr") { parts.push(`<circle r="7" class="ring"/>`); grow(0, 0); }
    rounds.forEach((rd, k) => {
      const toks = roundTokens(rd, ch);
      const R = 22 + k * 20;
      const done = doneIn(k, toks);
      parts.push(`<circle r="${R}" class="guide${k === act ? " on" : ""}"/>`);
      // 맨 위에 단 번호 자리를 비워두고(시작점) 나머지 둘레에 기호를 고르게 놓는다
      const gap = Math.min(Math.PI / 2, 18 / R);
      const span = 2 * Math.PI - gap;
      const s = Math.min(S, (span * R / toks.length) * 0.85);
      toks.forEach((o, i) => {
        const a = -Math.PI / 2 + gap / 2 + (span * (i + 0.5)) / toks.length;
        const x = R * Math.cos(a), y = R * Math.sin(a);
        parts.push(sym(o, x, y, (a * 180) / Math.PI + 90, s, clsFor(k, i, done), data(k, i, o.t)));
        grow(x, y);
      });
      parts.push(`<text x="0" y="${f(-R + 3.5)}" class="lbl">${k + 1}</text>`);
    });
  } else if (ch.type === "oval") {
    const n = ch.chain || 0;
    const sp = 16;
    const L = (n - 3) * sp; // 양 끝 코너 코를 뺀 직선 길이
    for (let i = 0; i < n; i++) {
      const x = -L / 2 - sp + i * sp;
      parts.push(sym({ t: "ch" }, x, 0, 0, S, rounds.length && act < 0 && state ? "" : "", `data-t="ch"`));
      grow(x, 0);
    }
    const E = 14; // 양 끝은 사슬 끝코와 겹치지 않게 조금 더 바깥으로 (끝으로 갈수록 +E)
    const G = 12; // 위쪽 직선 오른쪽 끝에 단 번호 자리
    rounds.forEach((rd, k) => {
      const toks = roundTokens(rd, ch);
      const d = 18 + k * 20;
      const done = doneIn(k, toks);
      const segs = { endR: [], bottom: [], endL: [], top: [] };
      toks.forEach((o, i) => segs[o.seg].push([o, i]));
      const place = (o, i, x, y, rot) => { parts.push(sym(o, x, y, rot, S, clsFor(k, i, done), data(k, i, o.t))); grow(x, y); };
      const gapA = G / d; // 오른쪽 끝 시작 부분도 조금 비운다
      segs.endR.forEach(([o, i], j, arr) => {
        const a = -Math.PI / 2 + gapA + (Math.PI - gapA) * (j + 0.5) / arr.length;
        const r = d + E * Math.cos(a) ** 2;
        place(o, i, L / 2 + r * Math.cos(a), r * Math.sin(a), (a * 180) / Math.PI + 90);
      });
      segs.bottom.forEach(([o, i], j, arr) => place(o, i, L / 2 - (L * (j + 0.5)) / arr.length, d, 180));
      segs.endL.forEach(([o, i], j, arr) => {
        const a = Math.PI / 2 + Math.PI * (j + 0.5) / arr.length;
        const r = d + E * Math.cos(a) ** 2;
        place(o, i, -L / 2 + r * Math.cos(a), r * Math.sin(a), (a * 180) / Math.PI + 90);
      });
      const topL = Math.max(0, L - G);
      segs.top.forEach(([o, i], j, arr) => place(o, i, -L / 2 + (topL * (j + 0.5)) / arr.length, -d, 0));
      parts.push(`<text x="${f(L / 2 - G / 2 + 2)}" y="${f(-d + 3.5)}" class="lbl">${k + 1}</text>`);
    });
  } else if (ch.type === "flat") {
    const cell = 18;
    const rowsT = rounds.map((rd) => roundTokens(rd, ch));
    const width = Math.max(ch.chain || 0, ...rowsT.map((t) => t.length));
    const y0 = 0;
    if (ch.chain) {
      for (let i = 0; i < ch.chain; i++) {
        const x = (i - (ch.chain - 1) / 2) * cell;
        parts.push(sym({ t: "ch" }, x, y0, 0, S, "", `data-t="ch"`));
        grow(x, y0);
      }
    }
    rowsT.forEach((toks, k) => {
      const y = y0 - (k + 1) * cell;
      const done = doneIn(k, toks);
      const rtl = k % 2 === 0; // 첫 단은 오른쪽→왼쪽으로 진행
      toks.forEach((o, i) => {
        const pos = rtl ? toks.length - 1 - i : i;
        const x = (pos - (toks.length - 1) / 2) * cell;
        parts.push(sym(o, x, y, 0, S, clsFor(k, i, done), data(k, i, o.t)));
        grow(x, y);
      });
      const edge = ((width - 1) / 2 + 1.2) * cell;
      parts.push(`<text x="${f(rtl ? edge : -edge)}" y="${f(y + 4)}" class="lbl">${k + 1}</text>`);
      grow(rtl ? edge + 10 : -edge - 10, y);
    });
  }
  const w = box.x1 - box.x0, h = box.y1 - box.y0;
  return `<svg class="chart" viewBox="${f(box.x0)} ${f(box.y0)} ${f(w)} ${f(h)}" width="${f(w)}" height="${f(h)}" role="img" aria-label="기호 도안">${parts.join("")}</svg>`;
}

// 도안에 쓰인 기호 이름표
export function legend(pattern) {
  const ch = pattern.chart;
  const used = new Set(ch.chain ? ["ch"] : []);
  for (const rd of ch.rounds || []) for (const o of roundTokens(rd, ch)) used.add(o.t);
  return [...used].map((t) => ({ t, name: STITCH[t].name, svg: `<svg viewBox="-10 -10 20 20" width="22" height="22" class="chart mini"><g class="st">${glyph(t, 14)}</g></svg>` }));
}
