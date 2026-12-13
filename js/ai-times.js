// 이미 있는 도안의 줄마다 영상 시각(초)을 찾는다 (ai.js의 구간 분석을 같이 쓴다)
import { SEG, GUESS, splitRange, videoPart, ask, askSegment, isSlow, errorInfo, fixTime } from "./ai.js";
import { buildTimesPrompt } from "./prompt.js";
import { getDuration } from "./video.js";

// knownDur: 이미 아는 영상 길이(초). 있으면 숨은 플레이어로 다시 재지 않는다 (광고 차단기가 막아도 괜찮게)
export async function findTimes(videoId, rows, onProgress = () => {}, knownDur = null) {
  const url = `https://www.youtube.com/watch?v=${videoId}`;
  onProgress("영상 길이 확인 중…");
  const dur = knownDur || await getDuration(videoId).catch(() => null);
  const opts = { low: true, onWait: (sec) => onProgress(`1분 사용량 한도라 ${sec}초 기다렸다 이어서 할게…`) };
  let results = [];
  if (dur && dur <= SEG * 1.25) {
    onProgress("영상 보는 중…");
    try { results = [{ ...(await ask([videoPart(url), { text: buildTimesPrompt(rows) }], opts)), range: null }]; }
    catch (e) { if (!isSlow(errorInfo(e))) throw e; }
  }
  if (!results.length) {
    const segs = splitRange(0, dur || GUESS, SEG);
    for (let i = 0; i < segs.length; i++) {
      onProgress(`구간 ${i + 1}/${segs.length} 보는 중…`);
      try { results.push(...await askSegment(url, segs[i], (rg) => buildTimesPrompt(rows, rg[0], rg[1]), 0, [], opts)); }
      catch (e) { if (!dur && results.length && errorInfo(e).status === 400) break; throw e; }
    }
  }
  const times = rows.map(() => null);
  const pick = (o, ks) => { for (const k of ks) if (o && o[k] != null) return o[k]; return null; };
  for (const x of results) {
    // 답 모양이 조금 달라도 받아준다: {times:[...]}, [...], {"0": 30, ...}
    const raw = x.raw;
    let list = Array.isArray(raw) ? raw : raw && (raw.times || raw.rows || raw.result || raw.items);
    if (!Array.isArray(list) && list && typeof list === "object") list = Object.entries(list).map(([i, t]) => ({ i, t }));
    if (!Array.isArray(list)) list = [];
    for (const it of list) {
      // 줄 번호가 숫자가 아니면("1단") 줄 이름으로 찾는다
      const iv = pick(it, ["i", "index", "idx", "row", "line", "n", "r", "name"]);
      let i = Number(iv);
      if (!Number.isInteger(i)) i = rows.findIndex((r) => String(r.r).trim() === String(iv).trim());
      const t = fixTime(pick(it, ["t", "time", "start", "sec", "seconds", "timestamp", "startTime"]), x.range);
      if (!Number.isInteger(i) || i < 0 || i >= rows.length || t == null) continue;
      if (times[i] == null || t < times[i]) times[i] = t;
    }
  }
  const sample = JSON.stringify(results.map((x) => x.range ? { 구간: x.range, 답: x.raw } : x.raw)).slice(0, 900);
  return { times, tokens: results.reduce((a, x) => a + (x.tokens || 0), 0), sample };
}
