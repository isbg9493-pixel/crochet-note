// 도안 목록: 영상으로 도안 만들기, 빈 도안 만들기, 도안 열기·삭제
import { watchPatterns, watchProjects, savePattern, newPatternId, deletePattern, getVideoIndex, setVideoIndex, getPattern } from "../store.js";
import { esc, toast, ask, keepAwake } from "../ui.js";
import { youtubeId } from "../video.js";

export function mountLibrary(root, { go: go0 }) {
  const go = (h) => { if (h.startsWith("edit-")) try { sessionStorage.setItem("cn:back", "patterns"); } catch {} go0(h); };
  let patterns = {};
  let projects = {};
  let busy = false;
  let timer = null;

  root.innerHTML = `
    <section class="list">
      <div class="list-head">
        <h1>도안</h1>
        <button class="ghost" id="toWork">← 내 작품</button>
      </div>
      <form class="card new" id="aiForm">
        <label><span>유튜브 영상 주소로 도안 만들기</span><input id="aiUrl" inputmode="url" placeholder="https://youtu.be/..." autocomplete="off"></label>
        <p class="hint">짧은 영상은 1~3분, 긴 영상은 8분씩 나눠서 차례로 보느라 더 걸려(30분짜리면 5~10분). 화면을 켜 둔 채 기다려줘. 같은 영상은 다시 분석하지 않고 저장된 도안을 열어줘.</p>
        <p class="err" id="aiErr" hidden></p>
        <div class="progress" id="aiProg" hidden><span class="spin" aria-hidden="true"></span><span id="aiProgTxt">영상 보는 중…</span></div>
        <div class="row"><button type="button" class="ghost" id="blankBtn">빈 도안 만들기</button><button class="primary" id="aiBtn">도안 만들기</button></div>
      </form>
      <ul class="projects" id="pats"></ul>
      <p class="empty" id="empty" hidden>아직 도안이 없어. 영상 주소를 넣어서 첫 도안을 만들어봐.</p>
    </section>`;
  const q = (s) => root.querySelector(s);

  q("#toWork").onclick = () => go("list");
  q("#blankBtn").onclick = async () => {
    const id = newPatternId();
    await savePattern(id, { title: "새 도안", rows: [{ r: "1단", do: "할 일을 적어줘", n: null }], unsure: [], check: [], draft: true });
    go(`edit-${id}`);
  };

  const err = (m) => {
    const el = q("#aiErr");
    if (!el) return m && toast(m, 4000); // 다른 화면으로 이동한 뒤 끝난 경우
    el.textContent = m;
    el.hidden = !m;
  };

  q("#aiForm").onsubmit = async (e) => {
    e.preventDefault();
    if (busy) return;
    err("");
    const vid = youtubeId(q("#aiUrl").value);
    if (!vid) return err("유튜브 주소가 아니야. youtu.be/… 또는 youtube.com/watch?v=… 형태로 넣어줘");
    const known = await getVideoIndex(vid).catch(() => null);
    if (known && (await getPattern(known))) {
      if (await ask("이 영상은 이미 도안으로 만들었어. 저장된 도안을 열까?", "열기")) go(`edit-${known}`);
      return;
    }
    busy = true;
    keepAwake(true); // 분석 중 화면이 꺼지면 사파리가 요청을 끊을 수 있어서
    q("#aiBtn").disabled = true;
    q("#aiProg").hidden = false;
    const t0 = Date.now();
    let stage = "영상 보는 중…";
    const tick = () => {
      const el = q("#aiProgTxt");
      if (!el) return;
      const s = Math.round((Date.now() - t0) / 1000);
      el.textContent = `${stage} ${Math.floor(s / 60)}분 ${s % 60}초 경과`;
    };
    timer = setInterval(tick, 1000);
    try {
      const { analyzeVideo } = await import("../ai.js");
      const p = await analyzeVideo(vid, (m) => { stage = m; tick(); });
      const id = newPatternId();
      await savePattern(id, p);
      await setVideoIndex(vid, id);
      toast("도안 초안을 만들었어. 영상과 비교하면서 확인해줘", 3500);
      go(`edit-${id}`);
    } catch (e2) {
      console.error(e2);
      const { explainAiError } = await import("../ai.js").catch(() => ({ explainAiError: () => "분석 기능을 불러오지 못했어" }));
      err(explainAiError(e2));
    } finally {
      busy = false;
      keepAwake(false);
      clearInterval(timer);
      if (q("#aiBtn")) { q("#aiBtn").disabled = false; q("#aiProg").hidden = true; }
    }
  };

  function render() {
    const used = {};
    for (const p of Object.values(projects)) if (p.patternId) used[p.patternId] = (used[p.patternId] || 0) + 1;
    const list = Object.entries(patterns).sort((a, b) =>
      (b[1].draft ? 1 : 0) - (a[1].draft ? 1 : 0) || ((b[1].source && b[1].source.at) || 0) - ((a[1].source && a[1].source.at) || 0) || String(a[1].title).localeCompare(String(b[1].title), "ko"));
    q("#empty").hidden = list.length > 0;
    q("#pats").innerHTML = list.map(([id, p]) => `<li class="card proj">
      <button class="open" data-edit="${esc(id)}">
        <strong>${esc(p.title)}${p.draft ? ' <em class="tag p">검토 필요</em>' : ""}</strong>
        <span>${esc([p.kind, (p.rows || []).length + "줄", p.chart ? "기호 도안 있음" : "", p.source ? "영상 분석" : ""].filter(Boolean).join(" · "))}</span>
        ${used[id] ? `<span class="status">작품 ${used[id]}개에서 사용 중</span>` : ""}
      </button>
      <div class="proj-tools"><button class="ghost sm" data-del="${esc(id)}">삭제</button></div>
    </li>`).join("");
    q("#pats").dataset.used = JSON.stringify(used);
  }

  q("#pats").onclick = async (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.edit) return go(`edit-${b.dataset.edit}`);
    if (b.dataset.del) {
      const p = patterns[b.dataset.del];
      const n = JSON.parse(q("#pats").dataset.used || "{}")[b.dataset.del] || 0;
      const msg = n ? `'${p.title}' 도안을 쓰는 작품이 ${n}개 있어. 지우면 그 작품들은 자유 카운터로 열려. 그래도 지울까?` : `'${p.title}' 도안을 지울까?`;
      if (await ask(msg, "삭제")) { await deletePattern(b.dataset.del); toast("도안을 지웠어"); }
    }
  };

  const onErr = (e) => { console.error(e); toast("도안을 못 읽었어. 권한을 확인해줘", 4000); };
  const off1 = watchPatterns((v) => { patterns = v; render(); }, onErr);
  const off2 = watchProjects((v) => { projects = v; render(); }, onErr);
  return () => { off1(); off2(); clearInterval(timer); };
}
