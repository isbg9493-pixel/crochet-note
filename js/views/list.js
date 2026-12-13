// 작품 목록과 새 작품 만들기
import { watchProjects, watchPatterns, createProject, deleteProject, renameProject } from "../store.js";
import { esc, toast, ask, promptText } from "../ui.js";
import { youtubeId } from "../video.js";

export function mountList(root, { go }) {
  let projects = {};
  let patterns = {};
  root.innerHTML = `
    <section class="list">
      <div class="list-head">
        <h1>내 작품</h1>
        <div class="row"><button class="ghost" id="libBtn">도안</button><button class="primary" id="newBtn">새 작품</button></div>
      </div>
      <form id="newForm" class="card new" hidden>
        <label><span>작품 이름</span><input id="nTitle" required maxlength="40" placeholder="라탄 크로스백 베이지"></label>
        <label><span>도안</span><select id="nPattern"><option value="">도안 없이 자유 카운터</option></select></label>
        <label><span>영상 주소 <small>(선택)</small></span><input id="nVideo" inputmode="url" placeholder="https://youtu.be/..."></label>
        <p class="err" id="nErr" hidden></p>
        <div class="row"><button type="button" class="ghost" id="nCancel">취소</button><button class="primary">만들기</button></div>
      </form>
      <ul class="projects" id="projects"></ul>
      <p class="empty" id="empty" hidden>아직 작품이 없어. 새 작품을 만들어서 세기 시작해봐.</p>
    </section>`;

  const form = root.querySelector("#newForm");
  const sel = root.querySelector("#nPattern");
  const err = root.querySelector("#nErr");

  root.querySelector("#libBtn").onclick = () => go("patterns");
  root.querySelector("#newBtn").onclick = () => { form.hidden = false; root.querySelector("#nTitle").focus(); };
  root.querySelector("#nCancel").onclick = () => { form.hidden = true; form.reset(); err.hidden = true; };

  sel.onchange = () => {
    const p = patterns[sel.value];
    const t = root.querySelector("#nTitle");
    const v = root.querySelector("#nVideo");
    if (p && !t.value) t.value = p.title;
    if (p && p.url && !v.value) v.value = p.url;
  };

  form.onsubmit = async (e) => {
    e.preventDefault();
    const title = root.querySelector("#nTitle").value.trim();
    const videoUrl = root.querySelector("#nVideo").value.trim();
    if (!title) return showErr("작품 이름을 적어줘");
    if (videoUrl && !youtubeId(videoUrl)) return showErr("유튜브 주소가 아니야. youtu.be/… 또는 youtube.com/watch?v=… 형태로 넣어줘");
    try {
      const id = await createProject({ title, patternId: sel.value || null, videoUrl: videoUrl || null });
      go(`work-${id}`);
    } catch (e2) {
      showErr("저장하지 못했어. 인터넷 연결을 확인해줘");
      console.error(e2);
    }
  };
  function showErr(m) { err.textContent = m; err.hidden = false; }

  function render() {
    const opts = Object.entries(patterns).sort((a, b) => (a[1].no || 0) - (b[1].no || 0));
    const cur = sel.value;
    sel.innerHTML = `<option value="">도안 없이 자유 카운터</option>` +
      opts.map(([id, p]) => `<option value="${esc(id)}">${esc(p.title)}</option>`).join("");
    sel.value = cur;

    const list = Object.entries(projects).sort((a, b) =>
      ((b[1].state && b[1].state.updatedAt) || b[1].createdAt) - ((a[1].state && a[1].state.updatedAt) || a[1].createdAt));
    root.querySelector("#empty").hidden = list.length > 0;
    root.querySelector("#projects").innerHTML = list.map(([id, p]) => {
      const s = p.state || {};
      const pat = p.patternId ? patterns[p.patternId] : null;
      const rowName = pat && pat.rows && pat.rows[s.row] ? pat.rows[s.row].r : null;
      const status = s.done ? "완성" : rowName ? `${rowName} · ${s.count || 0}코` : `${s.totalRows || 0}단 · ${s.count || 0}코`;
      return `<li class="card proj">
        <button class="open" data-id="${esc(id)}">
          <strong>${esc(p.title)}</strong>
          <span>${esc(pat ? pat.title : "자유 카운터")}</span>
          <span class="status ${s.done ? "done" : ""}">${esc(status)}</span>
        </button>
        <div class="proj-tools">
          <button class="ghost sm" data-rename="${esc(id)}">이름</button>
          <button class="ghost sm" data-del="${esc(id)}">삭제</button>
        </div>
      </li>`;
    }).join("");
  }

  root.querySelector("#projects").onclick = async (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.id) return go(`work-${b.dataset.id}`);
    if (b.dataset.rename) {
      const t = await promptText("새 이름", projects[b.dataset.rename].title);
      if (t) renameProject(b.dataset.rename, t.slice(0, 40));
    }
    if (b.dataset.del) {
      const p = projects[b.dataset.del];
      if (await ask(`'${p.title}'을(를) 지울까? 센 기록도 같이 사라져.`, "삭제")) {
        await deleteProject(b.dataset.del);
        toast("삭제했어");
      }
    }
  };

  const onErr = (e) => { console.error(e); toast("데이터를 못 읽었어. 허용된 계정인지 확인해줘", 4000); };
  const off1 = watchProjects((v) => { projects = v; render(); }, onErr);
  const off2 = watchPatterns((v) => { patterns = v; render(); }, onErr);
  return () => { off1(); off2(); };
}
