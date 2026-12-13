// 작업 화면: 도안 + 카운터 + 영상
import { watchProject, getPattern, savePattern, applyOp, undo, setProjectVideo, setPause } from "../store.js";
import { play, soundOn, setSound } from "../sound.js";
import { openNote } from "./notes.js";
import * as C from "../counter.js";
import { esc, toast, ask, promptText, keepAwake, explain } from "../ui.js";
import { friendly, GLOSSARY } from "../terms.js";
import { youtubeId, mountPlayer, fmtTime } from "../video.js";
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
        <button class="ghost sm" id="soundBtn" aria-pressed="false"></button>
        <button class="ghost sm" id="noteBtn">노트</button>
        <button class="ghost sm" id="pauseBtn">오늘 여기까지</button>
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
          <div class="pausebar" id="pauseBar" hidden><div><b>지난번 메모</b> <span id="pauseMeta"></span><p id="pauseText"></p></div>
            <button class="ghost sm" id="pauseClear">지우기</button></div>
          <div class="now">
            <div class="now-top"><span id="rowName">–</span><span id="stepInfo"></span></div>
            <p class="now-do" id="rowDo"></p>
            <div class="num"><b id="count">0</b><span id="target"></span>
              <span class="rowbtns"><button class="ghost sm" id="rowVid" hidden>▶ 이 단 영상</button><button class="ghost sm" id="prev">이전 줄</button><button class="ghost sm" id="next">다음 줄로</button></span></div>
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
    const s = C.normalize(project && project.state);
    if (s.done) return toast("완성된 작품이야. 이전 줄로 돌아가면 다시 셀 수 있어");
    const t = C.target(s, pattern);
    play(t && s.count + 1 === t.n ? "hit" : "tick");
    run(C.inc, false);
  };
  const minus = () => {
    if (C.normalize(project && project.state).count > 0) play("minus");
    run(C.dec, false);
  };
  async function complete() {
    const s = C.normalize(project && project.state);
    if (s.done) return;
    const w = C.completeWarning(s, pattern);
    if (w && !(await ask(w, "단 끝내기"))) return;
    const after = C.completeRow(s, pattern);
    play(after.done ? "done" : "row");
    run((st) => C.completeRow(st, pattern));
    const r = C.currentRow(s, pattern);
    toast(r && r.loop ? `${r.r} ${s.stepRows + 1}단째 완료` : "단 완료");
  }
  q("#rowDo").onclick = (e) => {
    const t = e.target.closest(".term");
    if (t) explain(t.dataset.term, GLOSSARY[t.dataset.term] || "");
  };
  const paintSound = () => {
    q("#soundBtn").textContent = soundOn() ? "소리 켬" : "소리 끔";
    q("#soundBtn").setAttribute("aria-pressed", soundOn());
  };
  paintSound();
  q("#soundBtn").onclick = () => { setSound(!soundOn()); paintSound(); if (soundOn()) play("tick"); };
  q("#noteBtn").onclick = () => project && openNote(id, project);
  q("#pauseBtn").onclick = async () => {
    const v = await promptText("오늘 어디까지 했는지 한 줄 남겨줘. 다음에 열면 맨 위에 보여줄게.", (project && project.pause && project.pause.text) || "", "왼쪽 모서리 늘리는 중, 실 새로 이음");
    if (v === null) return;
    await setPause(id, v).catch(() => toast("저장 실패"));
    toast(v ? "다음에 열면 보여줄게. 수고했어!" : "메모를 지웠어");
  };
  q("#pauseClear").onclick = () => setPause(id, null);
  q("#plus").onclick = plus;
  q("#minus").onclick = minus;
  q("#complete").onclick = complete;
  // 되돌리기: '단 완료·줄 이동' 전으로 돌아간다 (+1/−1은 −1 버튼으로).
  // 연타하면 여러 단을 거슬러 올라가 버리니, 한 번에 하나씩·센 코가 있으면 물어보고 되돌린다.
  let undoBusy = false;
  q("#undoBtn").onclick = async () => {
    if (undoBusy || !project) return;
    const prev = C.popHistory(project.history).state;
    if (!prev) return toast("되돌릴 기록이 없어");
    const r = C.currentRow(prev, pattern);
    const label = `${r ? r.r : prev.totalRows + 1 + "단째"}${r && r.loop ? ` ${prev.stepRows + 1}단째` : ""} ${prev.count}코`;
    const s = C.normalize(project.state);
    undoBusy = true;
    try {
      if (s.count > 0 && !(await ask(`'${label}'(으)로 되돌릴까? 지금 단에서 센 ${s.count}코는 없어져.\n(코 하나만 빼려면 −1을 눌러)`, "되돌리기"))) return;
      const res = await undo(id);
      toast(res.committed ? `'${label}'(으)로 되돌렸어` : "되돌릴 기록이 없어");
      await new Promise((ok) => setTimeout(ok, 500));
    } catch (e) { console.error(e); toast("되돌리지 못했어"); }
    finally { undoBusy = false; }
  };
  q("#next").onclick = () => run((s) => C.nextRow(s, pattern));
  q("#rowVid").onclick = () => {
    const r = C.currentRow(C.normalize(project && project.state), pattern);
    if (r && r.t != null) seekTo(r.t);
  };
  q("#prev").onclick = () => run(C.prevRow);
  q("#back").onclick = () => go("list");
  q("#vidToggle").onclick = () => {
    vidOn = !vidOn;
    sessionStorageSet("cn:vid", vidOn ? "on" : "off");
    sec.dataset.vid = vidOn ? "on" : "off";
    paintSeg();
  };
  // --- 글 도안 ↔ 영상 시간 ---
  // 작품 영상과 도안 영상이 같을 때만 연결한다 (작품 영상이 없으면 도안 영상을 쓴다)
  const videoUrl = () => (project && project.videoUrl) || (pattern && pattern.url) || "";
  const syncWhy = () => {
    if (!pattern) return "none";
    const v = youtubeId(videoUrl());
    if (!v) return "novideo";
    if (!youtubeId(pattern.url)) return "notimes"; // 도안에 영상이 없으면 시간을 찾으면서 이 영상으로 정한다
    if (v !== youtubeId(pattern.url)) return "mismatch";
    return pattern.rows.some((r) => r.t != null) ? "" : "notimes";
  };
  const synced = () => syncWhy() === "";
  let finding = false;
  async function findTimesHere() {
    const v = youtubeId(videoUrl());
    if (!pattern || !v || finding) return;
    const mismatch = !!youtubeId(pattern.url) && v !== youtubeId(pattern.url);
    const msg = "AI가 영상을 보고 줄마다 영상 시간을 찾아줄게. 1~3분 걸리고, 영상을 한 번 보는 만큼 토큰을 써." +
      (mismatch ? " 도안의 영상 주소도 지금 이 영상으로 바뀌어." : "");
    if (!(await ask(msg, "시간 찾기"))) return;
    finding = true;
    try {
      const { findTimes } = await import("../ai-times.js");
      const known = (player && playerFor === v && player.duration()) || (pattern.source && pattern.source.videoId === v && pattern.source.duration) || null;
      const { times, sample } = await findTimes(v, pattern.rows, (m) => alive && docPanel.setBusy(m), known);
      const n = times.filter((t) => t != null).length;
      if (!n) {
        console.warn("findTimes", sample);
        explain("영상에서 시간을 못 찾았어", "도안 고치기에서 ⏱로 직접 넣을 수 있어. 아래는 AI가 보낸 답이야 (이 화면을 캡처해서 보내주면 원인을 찾아볼게).\n\n" + sample);
        return;
      }
      const rows = pattern.rows.map((r, i) => {
        const { t: _, ...rest } = r;
        const t = times[i] != null ? times[i] : mismatch ? null : r.t;
        return t == null ? rest : { ...rest, t };
      });
      const next = { ...pattern, rows, url: `https://www.youtube.com/watch?v=${v}` };
      await savePattern(project.patternId, next);
      pattern = next;
      if (alive) { docPanel.setPattern(pattern); paintState(); }
      toast(`${n}줄에 영상 시간을 넣었어. ▶를 눌러봐`, 3500);
    } catch (e) {
      const { explainAiError } = await import("../ai.js");
      toast(explainAiError(e), 4500);
    } finally {
      finding = false;
      if (alive) docPanel.setBusy("");
    }
  }
  function seekTo(t) {
    if (!player) return toast("영상이 아직 준비 안 됐어");
    if (!vidOn) q("#vidToggle").click();
    player.seek(t);
  }
  const vidTimer = setInterval(() => {
    if (!player || !vidOn || !synced()) return;
    const now = player.time() + 1;
    let best = -1, bt = -1;
    pattern.rows.forEach((r, i) => { if (r.t != null && r.t <= now && r.t >= bt) { best = i; bt = r.t; } });
    docPanel.markVideo(best);
  }, 1000);
  const docPanel = createDocPanel(q("#doc"), {
    onSeek: seekTo,
    onFindTimes: findTimesHere,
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
    const pz = project.pause;
    q("#pauseBar").hidden = !(pz && pz.text);
    if (pz && pz.text) {
      const d = new Date(pz.at || Date.now());
      q("#pauseMeta").textContent = `(${d.getMonth() + 1}/${d.getDate()} ${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}${pz.device ? ", " + pz.device : ""})`;
      q("#pauseText").textContent = pz.text;
    }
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
    const why = syncWhy();
    const sy = why === "";
    q("#rowVid").hidden = !(sy && r && r.t != null && !s.done);
    if (sy && r && r.t != null) q("#rowVid").textContent = `▶ ${fmtTime(r.t)}`;
    docPanel.setSync(sy, why);
    sec.classList.toggle("done", s.done);
    docPanel.paint(s);
  }

  async function paintVideo() {
    const vid = youtubeId(videoUrl());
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
    clearInterval(vidTimer);
    off();
    document.removeEventListener("keydown", onKey);
    keepAwake(false);
    if (player) player.destroy();
  };
}

function sessionStorageGet(k) { try { return sessionStorage.getItem(k); } catch { return null; } }
function sessionStorageSet(k, v) { try { sessionStorage.setItem(k, v); } catch {} }
