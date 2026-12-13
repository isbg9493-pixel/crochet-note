// 도안 편집 화면의 AI 기능: 줄마다 영상 시간 찾기, 영상 다시 분석
import { toast, ask, explain } from "../ui.js";
import { youtubeId } from "../video.js";

// x: 편집 화면 상태에 접근하는 함수 모음
export function wireEditorAi(q, x) {
  // ---- 영상 시간만 AI로 찾기 (예전에 만든 도안용) ----
  q("#eTimes").onclick = async () => {
    const urlEl = q('[data-meta="url"]');
    const vid = youtubeId(urlEl && urlEl.value);
    if (!vid) return toast("위 '영상 주소'에 유튜브 주소를 먼저 넣어줘");
    const p = x.collect();
    if (!p.rows.length) return;
    if (!(await ask("AI가 영상을 보고 줄마다 영상 시각을 찾아줄게. 영상을 한 번 보는 만큼 토큰을 써. 이미 적힌 시각은 그대로 두고 빈 칸만 채울게.", "시간 찾기"))) return;
    const b = q("#eTimes");
    b.disabled = true;
    try {
      const { findTimes } = await import("../ai-times.js");
      const src = x.base() && x.base().source;
      const known = src && src.videoId === vid ? src.duration : null;
      const { times, sample } = await findTimes(vid, p.rows, (m) => { if (x.alive()) b.textContent = m; }, known);
      if (!x.alive()) return;
      let n = 0;
      times.forEach((t, i) => { if (t != null && x.rows()[i] && x.rows()[i].t == null) { x.rows()[i].t = t; n++; } });
      x.renderRows();
      x.change();
      if (n) toast(`${n}줄에 영상 시각을 넣었어. 확인하고 저장해줘`, 3500);
      else explain("새로 찾은 시각이 없어", "아래는 AI가 보낸 답이야 (캡처해서 보내주면 원인을 찾아볼게).\n\n" + sample);
    } catch (e) {
      const { explainAiError } = await import("../ai.js");
      toast(explainAiError(e), 4000);
    } finally { if (x.alive()) { b.disabled = false; b.textContent = "영상 시간 찾기 (AI)"; } }
  };

  // ---- 다시 분석 ----
  q("#eReAi").onclick = async () => {
    const vid = x.base() && x.base().source && x.base().source.videoId;
    if (!vid) return;
    if (!(await ask("영상을 다시 분석할까? 토큰을 한 번 더 쓰고, 결과는 저장 전까지 화면에만 바뀌어.", "다시 분석"))) return;
    const b = q("#eReAi");
    b.disabled = true;
    b.textContent = "분석 중… (1~3분)";
    try {
      const { analyzeVideo } = await import("../ai.js");
      const p = await analyzeVideo(vid, (m) => { if (x.alive()) b.textContent = m; });
      if (!x.alive()) return;
      x.load(p);
      x.markDirty();
      toast("새 분석 결과를 불러왔어. 확인하고 저장해줘", 3500);
    } catch (e) {
      const { explainAiError } = await import("../ai.js");
      toast(explainAiError(e), 4000);
    } finally { if (x.alive()) { b.disabled = false; b.textContent = "다시 분석하기"; } }
  };
}
