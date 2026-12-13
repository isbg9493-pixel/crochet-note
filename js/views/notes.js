// 작품 노트 대화상자: 완성 사진 + 메모
import { getPhoto, savePhoto, removePhoto, setMemo } from "../store.js";
import { toast } from "../ui.js";
import { shrinkPhoto } from "../photo.js";

export function openNote(id, project) {
  const d = document.createElement("dialog");
  d.className = "ask note";
  d.innerHTML = `
    <h3></h3>
    <div class="note-photo" id="nPhoto"><span>사진 불러오는 중…</span></div>
    <div class="row left">
      <label class="filebtn"><input type="file" accept="image/*" id="nFile" hidden>사진 넣기</label>
      <button type="button" class="ghost sm" id="nDel" hidden>사진 지우기</button>
    </div>
    <label class="note-memo"><span>메모 <small>(실이 얼마나 남았는지, 다음엔 바꿀 점 등)</small></span>
      <textarea id="nMemo" rows="5" maxlength="2000" placeholder="실 반 타래 남음. 다음엔 바늘을 한 단계 작게."></textarea></label>
    <div class="row"><button type="button" class="ghost" id="nClose">닫기</button><button type="button" class="primary" id="nSave">저장</button></div>`;
  const q = (s) => d.querySelector(s);
  q("h3").textContent = `작품 노트 · ${project.title}`;
  q("#nMemo").value = project.memo || "";

  let photo = undefined; // undefined: 그대로, null: 지움, {full,thumb}: 새 사진
  let hasPhoto = false;
  const show = (src) => {
    const box = q("#nPhoto");
    box.replaceChildren();
    if (src) {
      const img = document.createElement("img");
      img.src = src;
      img.alt = "완성 사진";
      box.appendChild(img);
    } else {
      const s = document.createElement("span");
      s.textContent = "아직 사진이 없어. 완성하면 한 장 남겨봐!";
      box.appendChild(s);
    }
    q("#nDel").hidden = !src;
  };
  getPhoto(id).then((src) => { hasPhoto = !!src; if (photo === undefined) show(src); }).catch(() => show(null));

  q("#nFile").onchange = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    q("#nPhoto").textContent = "사진 줄이는 중…";
    try {
      photo = await shrinkPhoto(f);
      show(photo.full);
    } catch (err) {
      toast(err.message || "사진을 넣지 못했어");
      show(null);
    }
    e.target.value = "";
  };
  q("#nDel").onclick = () => { photo = null; show(null); };

  const close = () => { d.close(); d.remove(); };
  q("#nClose").onclick = close;
  d.addEventListener("cancel", (e) => { e.preventDefault(); close(); });
  q("#nSave").onclick = async () => {
    const b = q("#nSave");
    b.disabled = true;
    try {
      await setMemo(id, q("#nMemo").value.trim());
      if (photo) await savePhoto(id, photo.full, photo.thumb);
      else if (photo === null && hasPhoto) await removePhoto(id);
      toast("노트를 저장했어");
      close();
    } catch (e) {
      console.error(e);
      toast("저장하지 못했어. 연결을 확인해줘");
      b.disabled = false;
    }
  };

  document.body.appendChild(d);
  d.showModal();
}
