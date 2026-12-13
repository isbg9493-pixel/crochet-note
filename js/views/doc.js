// 작업 화면 왼쪽 도안 패널: 글 도안 ↔ 기호 도안
import { esc, toast, explain } from "../ui.js";
import { friendly, GLOSSARY } from "../terms.js";
import { renderChart, legend, STITCH } from "../chart.js";
import { fmtTime } from "../video.js";

const ZOOMS = [0, 1, 1.5, 2, 3]; // 0 = 화면 맞춤

export function createDocPanel(el, { onJump, onEdit, onSeek, onFindTimes }) {
  let pattern = null;
  let state = null;
  let view = ss("cn:docview") || "text";
  let zi = 0;
  let lastRow = null;
  let sync = false;   // 글 도안 시각을 영상과 연결할 수 있나 (같은 영상일 때만)
  let syncWhy = "";   // 연결 안 될 때 이유: notimes | mismatch | novideo
  let busy = "";      // 시간 찾는 중 안내
  let vidRow = -1;    // 영상이 지금 보여주는 줄

  el.addEventListener("click", (e) => {
    const term = e.target.closest(".term");
    if (term) { e.preventDefault(); e.stopPropagation(); return explain(term.dataset.term, GLOSSARY[term.dataset.term] || ""); }
    if (e.target.closest("#glossBtn")) return showGlossary();
    if (e.target.closest("#findT")) return onFindTimes && onFindTimes();
    const tt = e.target.closest(".tt[data-tt]");
    if (tt) { e.preventDefault(); e.stopPropagation(); return onSeek && onSeek(+tt.dataset.tt); }
    const tab = e.target.closest(".doc-tabs button[data-view]");
    if (tab) { view = tab.dataset.view; ssSet("cn:docview", view); render(); return paint(state); }
    const z = e.target.closest(".doc-tabs button[data-zoom]");
    if (z) {
      zi = Math.max(0, Math.min(ZOOMS.length - 1, zi + (+z.dataset.zoom || -zi)));
      return paint(state);
    }
    const st = e.target.closest("g.st[data-t]");
    if (st) {
      const info = STITCH[st.dataset.t];
      const k = st.dataset.k != null ? `${+st.dataset.k + 1}단 ${+st.dataset.i + 1}번째 · ` : "";
      return toast(`${k}${info ? info.name : st.dataset.t}`);
    }
    if (e.target.closest("#docEdit")) return onEdit && onEdit();
    const row = e.target.closest("button[data-i]");
    if (row) onJump(+row.dataset.i);
  });

  function render() {
    lastRow = null;
    if (!pattern) {
      el.innerHTML = `<div class="doc-empty"><h2>자유 카운터</h2><p>도안 없이 코와 단만 세는 작품이야. 단 완료를 누르면 단 수가 올라가.</p></div>`;
      return;
    }
    const hasChart = !!pattern.chart;
    if (!hasChart) view = "text";
    const head = `<div class="doc-head"><h2>${esc(pattern.title)}</h2><span>${esc([pattern.hook, pattern.yarn].filter(Boolean).join(" · "))}</span><button class="ghost sm" id="docEdit">도안 고치기</button></div>
      <div class="doc-tabs">
        <div class="seg2" role="group" aria-label="도안 보기">
          <button data-view="text" aria-pressed="${view === "text"}">글 도안</button>
          <button data-view="chart" aria-pressed="${view === "chart"}" ${hasChart ? "" : "disabled"}>기호 도안</button>
        </div>
        <button class="ghost sm" id="glossBtn">용어 사전</button>
        ${view === "chart" ? `<div class="zoom"><button class="ghost sm" data-zoom="-1" aria-label="작게">−</button><button class="ghost sm" data-zoom="0">맞춤</button><button class="ghost sm" data-zoom="1" aria-label="크게">+</button></div>` : ""}
      </div>`;
    const unsure = pattern.unsure && pattern.unsure.length
      ? `<div class="unsure"><b>영상으로 확인할 것</b><ul>${pattern.unsure.map((u) => `<li>${friendly(u)}</li>`).join("")}</ul></div>` : "";
    if (view === "chart") {
      el.innerHTML = head + `<div class="chart-wrap" id="chartWrap"></div>
        <ul class="legend">${legend(pattern).map((g) => `<li>${g.svg}${esc(g.name)}</li>`).join("")}</ul>
        <p class="chart-note">기호를 누르면 이름이 나와. 초록은 이번 단에서 뜬 코, 주황 동그라미가 다음에 뜰 코야. 보라 바탕은 배색 실.</p>${unsure}`;
    } else {
      const note = busy ? `<div class="syncnote">${esc(busy)}</div>`
        : syncWhy === "notimes" ? `<div class="syncnote"><span>이 도안은 시간 연결 기능이 생기기 전에 만들어서 줄마다 영상 시간이 비어 있어. 오른쪽 버튼을 한 번 누르면 AI가 채워줘 (1~3분).</span><button class="primary sm" id="findT">영상 시간 찾기</button></div>`
        : syncWhy === "mismatch" ? `<div class="syncnote"><span>작품 영상이 도안을 만든 영상과 달라서 시간이 안 맞아.</span><button class="ghost sm" id="findT">이 영상으로 시간 찾기</button></div>` : "";
      el.innerHTML = head + note + `<ol class="rows">${pattern.rows.map((r, i) => `<li><button data-i="${i}">
        <span class="r">${esc(r.r)}${sync && r.t != null ? `<span class="tt" role="button" tabindex="0" data-tt="${+r.t}" aria-label="영상 ${fmtTime(r.t)}로 가기">▶ ${fmtTime(r.t)}</span>` : ""}</span>
        <span class="d">${friendly(r.do)}${r.pat ? ' <em class="tag p">메인</em>' : ""}${r.loop ? ` <em class="tag">${esc(r.loop)}</em>` : ""}</span>
        <span class="n">${r.n == null ? "" : esc(r.n)}</span></button></li>`).join("")}</ol>
        <p class="chart-note">밑줄 친 말을 누르면 무슨 뜻인지 알려줘.${sync ? " ▶ 시간을 누르면 영상이 그 단으로 가." : ""}${pattern.chart ? "" : " 이 도안은 아직 기호 도안이 없어."}</p>${unsure}`;
    }
  }

  function paint(s) {
    state = s;
    if (!pattern || !s) return;
    if (view === "chart") {
      const wrap = el.querySelector("#chartWrap");
      if (!wrap) return;
      const keep = [wrap.scrollLeft, wrap.scrollTop];
      wrap.innerHTML = renderChart(pattern, s);
      const svg = wrap.querySelector("svg");
      const z = ZOOMS[zi];
      if (z === 0) { svg.style.width = "100%"; svg.style.height = "auto"; svg.removeAttribute("height"); }
      else { svg.setAttribute("width", +svg.getAttribute("width") * z); svg.setAttribute("height", +svg.getAttribute("height") * z); }
      [wrap.scrollLeft, wrap.scrollTop] = keep;
      const next = wrap.querySelector(".st.next");
      if (next && z !== 0) {
        const a = next.getBoundingClientRect(), b = wrap.getBoundingClientRect();
        if (a.left < b.left || a.right > b.right || a.top < b.top || a.bottom > b.bottom) next.scrollIntoView({ block: "center", inline: "center" });
      }
      return;
    }
    for (const b of el.querySelectorAll(".rows button")) {
      b.classList.toggle("on", +b.dataset.i === s.row);
      b.classList.toggle("vat", +b.dataset.i === vidRow);
    }
    const on = el.querySelector(".rows button.on");
    if (on && s.row !== lastRow) {
      on.scrollIntoView({ block: "center", behavior: "smooth" });
      lastRow = s.row;
    }
  }

  el.addEventListener("keydown", (e) => {
    const term = e.target.closest && e.target.closest(".term");
    if (term && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); e.stopPropagation(); explain(term.dataset.term, GLOSSARY[term.dataset.term] || ""); }
    const tt = e.target.closest && e.target.closest(".tt[data-tt]");
    if (tt && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); e.stopPropagation(); onSeek && onSeek(+tt.dataset.tt); }
  });

  return {
    setPattern(p) { pattern = p; zi = 0; render(); if (state) paint(state); },
    setSync(on, why = "") {
      if (sync === !!on && syncWhy === why) return;
      sync = !!on; syncWhy = why; vidRow = -1; render(); if (state) paint(state);
    },
    setBusy(msg) { busy = msg || ""; render(); if (state) paint(state); },
    // 영상이 보여주는 줄 표시 (글 도안에서 '영상 여기' 표시)
    markVideo(i) {
      if (i === vidRow) return;
      vidRow = i;
      for (const b of el.querySelectorAll(".rows button")) b.classList.toggle("vat", +b.dataset.i === i);
    },
    paint,
  };
}

export function showGlossary() {
  const html = `<dl class="gloss">${Object.entries(GLOSSARY).map(([t, d]) => `<dt>${esc(t)}</dt><dd>${esc(d)}</dd>`).join("")}</dl>`;
  explain("뜨개 용어 사전", "", html);
}

function ss(k) { try { return sessionStorage.getItem(k); } catch { return null; } }
function ssSet(k, v) { try { sessionStorage.setItem(k, v); } catch {} }
