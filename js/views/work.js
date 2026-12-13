// 작업 화면: 도안 + 카운터 + 영상
import { watchProject, getPattern, applyOp, undo, setProjectVideo } from "../store.js";
import * as C from "../counter.js";
import { esc, toast, ask, promptText, keepAwake, explain } from "../ui.js";
import { friendly, GLOSSARY } from "../terms.js";
import { youtubeId, mountPlayer } from "../video.js";
import { createDocPanel } from "./doc.js";

export function mountWork(root, id, { go }) {
  let project = null;
  let pattern = null;
  let patternLoadedFor;
  let vidOn = sessionStorageGet("cn:vid") !== "off"; // 영상 칸 보이기
  let player = null;
  let playerFor = null;
  let alive = true;

  root.innerHTML = `
    <section class="work" data-vid="${vidOn ? "on" : "off"}">
      <header class="bar">
        <button class="ghost sm" id="back" aria-label="목록으로">← 목록</button>
        <h1 id="pTitle">불러오는 중…</h1>
        <button class="ghost sm" id="vidToggle"></button>
      </header>
      <div class="stage">
        <div class="left">
          <div class="doc" id="doc"></div>
        </div>
        <div class="right">
          <div class="video" id="videoBox">
            <div class="frame" id="frame"></div>
            <div class="vctl" id="vctl">
              <button class="ghost sm" id="vBack">-5초</button>
              <button class="ghost sm" id="vSpeed">1x</button>
              <button class="ghost sm" id="vAB">A-B 반복</button>
              <button class="ghost sm" id="vEdit">영상 바꾸기</button>
            </div>
          </div>
          <div class="now">
            <div class="now-top"><span id="rowName">–</span><span id="stepInfo"></span></div>
            <p class="now-do" id="rowDo"></p>
            <div class="num"><b id="count">0</b><span id="target"></span>
              <span class="rowbtns"><button class="ghost sm" id="prev">이전 줄</button><button class="ghost sm" id="next">다음 줄로</button></span></div>
            <div class="meter"><i id="bar"></i></div>
          </div>
          <button class="plus" id="plus" aria-label="한 코 더하기">+1<small>어디든 탭 · 리모컨 OK</small></button>
          <div class="tools">
            <button class="ghost" id="minus" aria-label="한 코 빼기">−1</button>
            <button class="ghost" id="undoBtn">되돌리기</button>
            <button class="primary" id="complete">단 완료</button>
          </div>
        </div>
      </div>
    </section>`;

  const q = (s) => root.querySelector(s);
  const sec = q(".work");

  // --- 조작 ---
  const run = (op, undoable = true) => applyOp(id, op, undoable).catch((e) => { console.error(e); toast("저장 실패. 연결을 확인해줘"); });
  const plus = () => {
    if (project && C.normalize(project.state).done) return toast("완성된 작품이야. 이전 줄로 돌아가면 다시 셀 수 있어");
    run(C.inc, false);
  };
  const minus = () => run(C.dec, false);
  async function complete() {
    const s = C.normalize(project && project.state);
    if (s.done) return;
    const w = C.completeWarning(s, pattern);
    if (w && !(await ask(w, "단 끝내기"))) return;
    run((st) => C.completeRow(st, pattern));
    const r = C.currentRow(s, pattern);
    toast(r && r.loop ? `${r.r} ${s.stepRows + 1}단째 완료` : "단 완료");
  }
  q("#rowDo").onclick = (e) => {
    const t = e.target.closest(".term");
    if (t) explain(t.dataset.term, GLOSSARY[t.dataset.term] || "");
  };
  q("#plus").onclick = plus;
  q("#minus").onclick = minus;
  q("#complete").onclick = complete;
  q("#undoBtn").onclick = () => undo(id).then((r) => { if (!r.committed) toast("되돌릴 기록이 없어"); });
  q("#next").onclick = () => run((s) => C.nextRow(s, pattern));
  q("#prev").onclick = () => run(C.prevRow);
  q("#back").onclick = () => go("list");
  q("#vidToggle").onclick = () => {
    vidOn = !vidOn;
    sessionStorageSet("cn:vid", vidOn ? "on" : "off");
    sec.dataset.vid = vidOn ? "on" : "off";
    paintSeg();
  };
  const docPanel = createDocPanel(q("#doc"), {
    onEdit: () => {
      if (!project || !project.patternId) return;
      try { sessionStorage.setItem("cn:back", `work-${id}`); } catch {}
      go(`edit-${project.patternId}`);
    },
    onJump: async (i) => {
      if (!pattern || !project) return;
      const s = C.normalize(project.state);
      if (i === s.row) return;
      if (await ask(`'${pattern.rows[i].r}'(으)로 옮길까? 지금 단에서 센 ${s.count}코는 0으로 돌아가.`, "옮기기")) run((st) => C.jumpTo(st, i, pattern));
    },
  });
  q("#vEdit").onclick = async () => {
    const v = await promptText("유튜브 영상 주소", (project && project.videoUrl) || "", "https://youtu.be/...");
    if (v === null) return;
    if (v && !youtubeId(v)) return toast("유튜브 주소가 아니야");
    setProjectVideo(id, v);
  };

  // 키보드·블루투스 리모컨
  function onKey(e) {
    if (e.target.closest("input,textarea,select,dialog")) return;
    const k = e.key;
    if ([" ", "Enter", "ArrowRight", "PageDown", "ArrowDown"].includes(k)) { e.preventDefault(); plus(); }
    else if (["ArrowLeft", "PageUp", "Backspace", "ArrowUp"].includes(k)) { e.preventDefault(); minus(); }
    else if (k === "n" || k === "N") complete();
  }
  document.addEventListener("keydown", onKey);
  keepAwake(true);

  // --- 그리기 ---
  function paintSeg() {
    q("#vidToggle").textContent = vidOn ? "영상 숨기기" : "영상 보이기";
  }
  paintSeg();

  function paintState() {
    const s = C.normalize(project.state);
    const r = C.currentRow(s, pattern);
    const t = C.target(s, pattern);
    q("#pTitle").textContent = project.title;
    q("#rowName").textContent = s.done ? "완성!" : r ? r.r : `${s.totalRows + 1}단째`;
    if (s.done) q("#rowDo").textContent = "마지막 줄까지 끝냈어. 수고했어.";
    else q("#rowDo").innerHTML = r ? friendly(r.do) : "";
    q("#stepInfo").textContent = r && r.loop ? `${r.loop} 중 ${s.stepRows + 1}단째` : `전체 ${s.totalRows}단 완료`;
    q("#count").textContent = s.count;
    q("#target").textContent = t ? ` / ${t.n}${t.unit === "코" ? "" : " (" + t.unit + " 개수)"}` : "";
    const over = t && s.count > t.n;
    const hit = t && s.count === t.n;
    q(".num").dataset.state = over ? "over" : hit ? "hit" : "";
    const p = C.progress(s, pattern);
    q("#bar").style.width = p == null ? "0%" : `${Math.round(p * 100)}%`;
    q(".meter").hidden = p == null;
    q("#complete").textContent = r && r.n == null ? "이 단계 끝" : "단 완료";
    q("#next").hidden = !(r && r.loop);
    sec.classList.toggle("done", s.done);
    docPanel.paint(s);
  }

  async function paintVideo() {
    const vid = youtubeId(project.videoUrl);
    q("#videoBox").classList.toggle("none", !vid);
    if (!vid) {
      q("#frame").innerHTML = `<button class="ghost addv" id="addV">영상 주소 넣기</button>`;
      q("#addV").onclick = () => q("#vEdit").click();
      if (player) { player.destroy(); player = null; playerFor = null; }
      return;
    }
    if (playerFor === vid) return;
    playerFor = vid;
    if (player) player.destroy();
    q("#frame").textContent = "영상 불러오는 중…";
    try {
      const p = await mountPlayer(q("#frame"), vid);
      if (!alive || playerFor !== vid) return p.destroy();
      player = p;
      q("#vBack").onclick = () => player.back5();
      q("#vSpeed").onclick = () => player.cycleSpeed();
      q("#vAB").onclick = () => player.toggleAB();
      player.onChange(({ speed, a, b }) => {
        q("#vSpeed").textContent = `${speed}x`;
        q("#vAB").textContent = a == null ? "A-B 반복" : b == null ? "B 지점 찍기" : "반복 끄기";
        q("#vAB").classList.toggle("active", a != null);
      });
    } catch (e) {
      q("#frame").textContent = "영상을 불러오지 못했어";
      playerFor = null;
    }
  }

  const off = watchProject(id, async (p) => {
    if (!p) {
      toast("작품을 찾을 수 없어");
      return go("list");
    }
    project = p;
    if (patternLoadedFor !== p.patternId) {
      patternLoadedFor = p.patternId;
      pattern = p.patternId ? await getPattern(p.patternId) : null;
      if (p.patternId && !pattern) toast("도안이 지워져서 자유 카운터로 열었어", 3500);
      docPanel.setPattern(pattern);
    }
    paintState();
    paintVideo();
  }, (e) => { console.error(e); toast("불러오지 못했어. 권한을 확인해줘", 4000); });

  return () => {
    alive = false;
    off();
    document.removeEventListener("keydown", onKey);
    keepAwake(false);
    if (player) player.destroy();
  };
}

function sessionStorageGet(k) { try { return sessionStorage.getItem(k); } catch { return null; } }
function sessionStorageSet(k, v) { try { sessionStorage.setItem(k, v); } catch {} }
