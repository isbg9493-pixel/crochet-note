// 도안 편집 화면 (#edit-<id>): 정보·줄 편집, 실시간 검산, 기호 도안 미리보기, 영상 보며 고치기
import { getPattern, savePattern } from "../store.js";
import { validate, autoFix } from "../check.js";
import { checkChart, renderChart } from "../chart.js";
import { esc, toast, ask } from "../ui.js";
import { youtubeId, mountPlayer, fmtTime, parseTime } from "../video.js";
import { wireEditorAi } from "./editor-ai.js";

const META = [
  ["title", "도안 이름"], ["kind", "종류"], ["level", "난이도"], ["yarn", "실"],
  ["hook", "바늘"], ["size", "크기"], ["shape", "형태"], ["note", "메모"], ["url", "영상 주소"],
];

let seq = 0;
const key = () => "k" + ++seq;

export function mountEditor(root, id, { go }) {
  let base = null;   // 불러온 원본 (source 등 보존)
  let rows = [];     // [{_k, r, do, n, loop, pat, calc, unit}]
  let chart = null;  // rounds의 row 대신 rk(줄 키)를 쓴다
  let dirty = false;
  let player = null;
  let alive = true;
  const back = ss("cn:back") || "patterns";

  root.innerHTML = `<section class="editor">
    <header class="bar">
      <button class="ghost sm" id="eBack">← 뒤로</button>
      <h1 id="eTitle">도안 편집</h1>
      <button class="primary" id="eSave">저장</button>
    </header>
    <div class="ed-body">
      <div class="ed-main">
        <div class="card ed-meta" id="eMeta"></div>
        <div class="ed-rows-head"><h2>단별 도안</h2><button class="ghost sm" id="eTimes">영상 시간 찾기 (AI)</button><button class="ghost sm" id="eAdd">+ 맨 아래에 줄 추가</button></div>
        <p class="hint">'영상 시각'은 그 단이 영상 몇 분에 나오는지야. 영상을 그 장면에 멈추고 ⏱을 누르면 지금 시각이 들어가.</p>
        <ol class="ed-rows" id="eRows"></ol>
      </div>
      <aside class="ed-side">
        <div class="video" id="eVideo"><div class="frame" id="eFrame"></div>
          <div class="vctl"><button class="ghost sm" id="evBack">-5초</button><button class="ghost sm" id="evSpeed">1x</button><button class="ghost sm" id="evAB">A-B 반복</button></div></div>
        <section class="card"><h3>검산</h3><ul class="checks" id="eChecks"></ul>
          <div class="fixbox" id="eFixBox" hidden><p class="hint">이렇게 고치면 맞아:</p><ul class="checks" id="eFixes"></ul>
            <button class="primary" id="eFix">자동으로 고치기</button></div></section>
        <section class="card"><h3>영상으로 확인할 것 <small>(한 줄에 하나)</small></h3><textarea id="eUnsure" rows="4"></textarea></section>
        <details class="card" id="eChartBox"><summary>기호 도안 (고급)</summary>
          <p class="hint">줄을 옮기거나 지우면 번호가 자동으로 맞춰져. 비워두면 기호 도안 없이 저장돼.</p>
          <textarea id="eChart" rows="8" spellcheck="false"></textarea>
          <div class="chart-wrap mini-prev" id="eChartPrev"></div></details>
        <section class="card ed-ai" id="eAi" hidden><h3>영상 분석 정보</h3><p id="eAiInfo"></p>
          <button class="ghost sm" id="eReAi">다시 분석하기</button></section>
      </aside>
    </div></section>`;
  const q = (s) => root.querySelector(s);

  // ---- 불러오기 ----
  getPattern(id).then((p) => {
    if (!alive) return;
    if (!p) { toast("도안을 찾을 수 없어"); return go(back); }
    load(p);
  }).catch((e) => { console.error(e); toast("불러오지 못했어"); });

  function load(p) {
    base = p;
    rows = (p.rows || []).map((r) => ({ ...r, _k: key() }));
    chart = p.chart ? { ...p.chart, rounds: (p.chart.rounds || []).map((rd) => ({ ...rd, rk: rows[rd.row] ? rows[rd.row]._k : null })) } : null;
    q("#eMeta").innerHTML = META.map(([k, label]) => `<label class="${k === "note" || k === "url" ? "wide" : ""}"><span>${label}</span><input data-meta="${k}" value="${esc(p[k] || "")}"></label>`).join("");
    q("#eUnsure").value = (p.unsure || []).join("\n");
    q("#eTitle").textContent = p.draft ? "도안 검토 (AI 초안)" : "도안 편집";
    if (p.source) {
      q("#eAi").hidden = false;
      const d = new Date(p.source.at);
      q("#eAiInfo").textContent = `${p.source.model || "Gemini"} · ${d.getMonth() + 1}/${d.getDate()} 분석${p.source.parts > 1 ? ` · ${p.source.parts}구간` : ""}${p.source.duration ? ` · 영상 ${Math.round(p.source.duration / 60)}분` : ""}${p.source.tokens ? ` · 토큰 ${p.source.tokens.toLocaleString()}` : ""}`;
    }
    renderRows();
    syncChartText();
    paintVideo(p.url);
    refresh();
  }

  // ---- 줄 편집 ----
  function renderRows() {
    q("#eRows").innerHTML = rows.map((r, i) => `<li class="erow" data-k="${r._k}">
      <div class="erow-top"><span class="idx">${i + 1}</span>
        <input class="er" data-f="r" value="${esc(r.r)}" aria-label="단 이름">
        <input class="en" data-f="n" value="${r.n == null ? "" : esc(r.n)}" inputmode="numeric" placeholder="코수" aria-label="목표 코수">
        <input class="el" data-f="loop" value="${esc(r.loop || "")}" placeholder="반복 (예: 3단)" aria-label="반복 단수">
        <label class="ep"><input type="checkbox" data-f="pat" ${r.pat ? "checked" : ""}>메인</label>
        <span class="etime"><input class="et" data-f="t" value="${r.t == null ? "" : fmtTime(r.t)}" placeholder="영상 시각" inputmode="numeric" aria-label="영상 시각 (분:초)"><button class="ghost sm" data-a="now" aria-label="지금 영상 시각 넣기">⏱</button><button class="ghost sm" data-a="seek" aria-label="이 시각 영상 보기">▶</button></span>
        <span class="emove"><button class="ghost sm" data-a="up" aria-label="위로">↑</button><button class="ghost sm" data-a="down" aria-label="아래로">↓</button><button class="ghost sm" data-a="ins" aria-label="아래에 줄 추가">+</button><button class="ghost sm" data-a="del" aria-label="줄 삭제">✕</button></span></div>
      <textarea data-f="do" rows="2" aria-label="할 일">${esc(r.do)}</textarea></li>`).join("");
  }

  q("#eRows").addEventListener("input", (e) => {
    const li = e.target.closest(".erow");
    const f = e.target.dataset.f;
    if (!li || !f) return;
    const r = rows.find((x) => x._k === li.dataset.k);
    if (f === "pat") r.pat = e.target.checked || undefined;
    else if (f === "n") { const v = e.target.value.trim(); r.n = v === "" ? null : Number(v); }
    else if (f === "t") { const v = parseTime(e.target.value); r.t = v == null ? undefined : v; e.target.classList.toggle("bad", !!e.target.value.trim() && v == null); }
    else r[f] = e.target.value;
    change();
  });
  q("#eRows").addEventListener("click", async (e) => {
    const b = e.target.closest("button[data-a]");
    if (!b) return;
    const i = rows.findIndex((x) => x._k === b.closest(".erow").dataset.k);
    const a = b.dataset.a;
    if (a === "now" || a === "seek") {
      if (!player) return toast("위 '영상 주소'에 유튜브 주소를 넣으면 쓸 수 있어");
      if (a === "seek") return rows[i].t != null ? player.seek(rows[i].t) : toast("이 줄은 아직 영상 시각이 없어");
      rows[i].t = Math.floor(player.time());
      b.closest(".etime").querySelector(".et").value = fmtTime(rows[i].t);
      return change();
    }
    if (a === "up" && i > 0) [rows[i - 1], rows[i]] = [rows[i], rows[i - 1]];
    else if (a === "down" && i < rows.length - 1) [rows[i + 1], rows[i]] = [rows[i], rows[i + 1]];
    else if (a === "ins") rows.splice(i + 1, 0, { _k: key(), r: "", do: "", n: null });
    else if (a === "del") {
      const used = chart && chart.rounds.some((rd) => rd.rk === rows[i]._k);
      if (!(await ask(`'${rows[i].r || i + 1 + "번째 줄"}'을 지울까?${used ? " 이 줄의 기호 도안도 같이 지워져." : ""}`, "삭제"))) return;
      if (used) chart.rounds = chart.rounds.filter((rd) => rd.rk !== rows[i]._k);
      rows.splice(i, 1);
    } else return;
    renderRows();
    syncChartText();
    change();
  });
  q("#eAdd").onclick = () => {
    rows.push({ _k: key(), r: `${rows.length + 1}단`, do: "", n: null });
    renderRows();
    change();
    q("#eRows").lastElementChild.querySelector("textarea").focus();
  };
  q("#eMeta").addEventListener("input", (e) => { if (e.target.dataset.meta === "url") paintVideo(e.target.value); change(); });
  q("#eUnsure").addEventListener("input", change);

  // ---- 기호 도안 텍스트 (row 번호 ↔ 줄 키) ----
  function chartForSave() {
    if (!chart || !chart.rounds.length) return null;
    const idx = Object.fromEntries(rows.map((r, i) => [r._k, i]));
    const rounds = chart.rounds.filter((rd) => idx[rd.rk] != null).map(({ rk, ...rd }) => ({ ...rd, row: idx[rk] }));
    const { rounds: _, ...rest } = chart;
    return rounds.length ? { ...rest, rounds } : null;
  }
  function syncChartText() {
    const c = chartForSave();
    q("#eChart").value = c ? JSON.stringify(c, null, 1) : "";
    q("#eChartBox").open = q("#eChartBox").open || false;
  }
  q("#eChart").addEventListener("input", () => {
    const t = q("#eChart").value.trim();
    if (!t) { chart = null; return change(); }
    try {
      const c = JSON.parse(t);
      chart = { ...c, rounds: (c.rounds || []).map((rd) => ({ ...rd, rk: rows[rd.row] ? rows[rd.row]._k : null })) };
      q("#eChart").classList.remove("bad");
    } catch { q("#eChart").classList.add("bad"); }
    change();
  });

  // ---- 검산 ----
  function collect() {
    const p = { ...base };
    for (const el of q("#eMeta").querySelectorAll("[data-meta]")) p[el.dataset.meta] = el.value.trim();
    p.rows = rows.map(({ _k, ...r }) => {
      const o = { r: (r.r || "").trim(), do: (r.do || "").trim(), n: r.n };
      if (r.loop && r.loop.trim()) o.loop = r.loop.trim();
      if (r.pat) o.pat = true;
      if (r.calc) o.calc = true;
      if (r.unit) o.unit = r.unit;
      if (r.t != null) o.t = r.t;
      return o;
    });
    p.unsure = q("#eUnsure").value.split("\n").map((s) => s.trim()).filter(Boolean);
    const c = chartForSave();
    if (c) p.chart = c; else delete p.chart;
    return p;
  }
  let raf = 0;
  function change() { dirty = true; cancelAnimationFrame(raf); raf = requestAnimationFrame(refresh); }
  function refresh() {
    if (!base) return;
    const p = collect();
    const probs = validate(p);
    const cprobs = p.chart ? checkChart(p) : [];
    const items = [...probs.map((m) => ["bad", m]), ...cprobs.map((m) => ["bad", "기호: " + m])];
    if (!items.length) items.push(["ok", p.chart ? "도안·기호 도안 모두 검산 통과" : "도안 검산 통과"]);
    q("#eChecks").innerHTML = items.map(([c, m]) => `<li class="${c}">${esc(m)}</li>`).join("");
    const fx = autoFix(p);
    q("#eFixBox").hidden = !fx.fixes.length;
    q("#eFixes").innerHTML = fx.fixes.map((f) => `<li>${esc(f)}</li>`).join("");
    const prev = q("#eChartPrev");
    if (p.chart && !cprobs.length) {
      try { prev.innerHTML = renderChart(p, null); prev.hidden = false; } catch { prev.hidden = true; }
    } else prev.hidden = true;
    for (const li of q("#eRows").children) li.classList.toggle("warn", probs.some((m) => m.startsWith(li.querySelector(".er").value + ":")));
  }

  q("#eFix").onclick = () => {
    const fx = autoFix(collect());
    if (!fx.fixes.length) return;
    fx.pattern.rows.forEach((r, i) => {
      if (!rows[i]) return;
      rows[i].n = r.n;
      if (r.loop) rows[i].loop = r.loop;
    });
    renderRows();
    change();
    toast(`${fx.fixes.length}곳 고쳤어. 저장을 눌러야 반영돼`, 3000);
  };

  // ---- 저장 ----
  q("#eSave").onclick = async () => {
    const p = collect();
    const probs = validate(p);
    if (probs.length) return toast("고칠 곳이 있어: " + probs[0], 3500);
    if (p.chart && checkChart(p).length) {
      if (!(await ask("기호 도안 코수가 글 도안과 맞지 않아. 기호 도안은 빼고 저장할까?", "빼고 저장"))) return;
      delete p.chart;
      chart = null;
      syncChartText();
    }
    p.draft = false;
    try {
      await savePattern(id, p);
      base = p;
      dirty = false;
      q("#eTitle").textContent = "도안 편집";
      toast("저장했어");
    } catch (e) { console.error(e); toast("저장 실패. 연결을 확인해줘"); }
  };

  q("#eBack").onclick = async () => {
    if (dirty && !(await ask("저장하지 않은 변경이 있어. 그냥 나갈까?", "나가기"))) return;
    go(back);
  };

  // ---- AI (영상 시간 찾기, 다시 분석) → editor-ai.js ----
  wireEditorAi(q, {
    alive: () => alive, base: () => base, rows: () => rows,
    collect, renderRows, change, load, markDirty: () => { dirty = true; },
  });

  // ---- 영상 ----
  let playerFor = null;
  async function paintVideo(url) {
    const vid = youtubeId(url);
    q("#eVideo").hidden = !vid;
    if (!vid || vid === playerFor) return;
    playerFor = vid;
    if (player) player.destroy();
    q("#eFrame").textContent = "영상 불러오는 중…";
    try {
      const p = await mountPlayer(q("#eFrame"), vid);
      if (!alive || playerFor !== vid) return p.destroy();
      player = p;
      q("#evBack").onclick = () => player.back5();
      q("#evSpeed").onclick = () => player.cycleSpeed();
      q("#evAB").onclick = () => player.toggleAB();
      player.onChange(({ speed, a, b }) => {
        q("#evSpeed").textContent = `${speed}x`;
        q("#evAB").textContent = a == null ? "A-B 반복" : b == null ? "B 지점 찍기" : "반복 끄기";
      });
    } catch { q("#eFrame").textContent = "영상을 불러오지 못했어"; playerFor = null; }
  }

  return () => { alive = false; if (player) player.destroy(); };
}

function ss(k) { try { return sessionStorage.getItem(k); } catch { return null; } }
