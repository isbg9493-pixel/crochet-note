// DB 읽기·쓰기. 화면 코드는 Firebase를 직접 부르지 않고 여기만 쓴다.
import {
  ref, onValue, get, set, update, push, remove, runTransaction, serverTimestamp,
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-database.js";
import { db } from "./fb.js";
import { HISTORY_MAX } from "./config.js";
import { normalize, pushHistory, popHistory } from "./counter.js";

const device = /iPad|Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1
  ? "iPad" : /iPhone|Android/.test(navigator.userAgent) ? "폰" : "컴퓨터";

// 구독: 콜백을 부르고, 해제 함수를 돌려준다
export const watchPatterns = (cb, err) => onValue(ref(db, "patterns"), (s) => cb(s.val() || {}), err);
export const watchProjects = (cb, err) => onValue(ref(db, "projects"), (s) => cb(s.val() || {}), err);
export const watchProject = (id, cb, err) => onValue(ref(db, `projects/${id}`), (s) => cb(s.val()), err);
export const getPattern = async (id) => (id ? (await get(ref(db, `patterns/${id}`))).val() : null);

export async function savePatterns(map) {
  await update(ref(db, "patterns"), map);
}

// 도안 하나 저장 (통째로 교체). undefined 값은 DB가 거부하므로 JSON으로 한 번 걸러낸다.
export const savePattern = (id, p) => set(ref(db, `patterns/${id}`), JSON.parse(JSON.stringify(p)));
export const newPatternId = () => push(ref(db, "patterns")).key;

export async function deletePattern(id) {
  const p = await getPattern(id);
  const vid = p && p.source && p.source.videoId;
  await remove(ref(db, `patterns/${id}`));
  if (vid) await remove(ref(db, `videoIndex/${vid}`));
}

// 같은 영상을 두 번 분석하지 않도록: 영상 ID → 도안 ID
export const getVideoIndex = async (vid) => (await get(ref(db, `videoIndex/${vid}`))).val();
export const setVideoIndex = (vid, patternId) => set(ref(db, `videoIndex/${vid}`), patternId);

export async function createProject({ title, patternId, videoUrl }) {
  const r = push(ref(db, "projects"));
  await set(r, {
    title,
    patternId: patternId || null,
    videoUrl: videoUrl || null,
    createdAt: Date.now(),
    state: { row: 0, count: 0, stepRows: 0, totalRows: 0, done: false, updatedAt: Date.now(), device },
  });
  return r.key;
}

export const renameProject = (id, title) => update(ref(db, `projects/${id}`), { title });
// 선호도 별점 1~5. 0이면 지운다
export const setRating = (id, n) => update(ref(db, `projects/${id}`), { rating: n > 0 ? n : null });
export const setProjectVideo = (id, videoUrl) => update(ref(db, `projects/${id}`), { videoUrl: videoUrl || null });
export async function deleteProject(id) {
  await remove(ref(db, `projects/${id}`));
  await remove(ref(db, `photos/${id}`)).catch(() => {});
  await remove(ref(db, `thumbs/${id}`)).catch(() => {});
}

// ---- 작품 노트 (메모·완성 사진) ----
export const setMemo = (id, memo) => update(ref(db, `projects/${id}`), { memo: memo ? String(memo).slice(0, 2000) : null });
// '오늘 여기까지' 한 줄 메모
export const setPause = (id, text) => update(ref(db, `projects/${id}`), {
  pause: text ? { text: String(text).slice(0, 200), at: Date.now(), device } : null,
});
// 사진은 무거워서 작품과 따로 둔다: 목록엔 작은 썸네일만, 노트를 열 때만 큰 사진
export const watchThumbs = (cb, err) => onValue(ref(db, "thumbs"), (s) => cb(s.val() || {}), err);
export const getPhoto = async (id) => (await get(ref(db, `photos/${id}`))).val();
export async function savePhoto(id, full, thumb) {
  await set(ref(db, `photos/${id}`), full);
  await set(ref(db, `thumbs/${id}`), thumb);
}
export async function removePhoto(id) {
  await remove(ref(db, `photos/${id}`));
  await remove(ref(db, `thumbs/${id}`));
}

// 상태 변경: 두 기기가 동시에 눌러도 덮어쓰지 않게 트랜잭션으로.
// op(state) → 새 state. undoable이면 이전 상태를 history에 쌓는다.
export function applyOp(id, op, undoable = true) {
  return runTransaction(ref(db, `projects/${id}`), (p) => {
    if (!p) return p;
    const before = normalize(p.state);
    const after = normalize(op(before));
    if (JSON.stringify(before) === JSON.stringify(after)) return; // 변화 없음 → 쓰지 않음
    if (undoable) p.history = pushHistory(p.history, before, HISTORY_MAX);
    p.state = { ...after, updatedAt: Date.now(), device };
    return p;
  }, { applyLocally: true });
}

export function undo(id) {
  return runTransaction(ref(db, `projects/${id}`), (p) => {
    if (!p) return p;
    const { hist, state } = popHistory(p.history);
    if (!state) return;
    p.history = hist;
    p.state = { ...state, updatedAt: Date.now(), device };
    return p;
  }, { applyLocally: true });
}

export { serverTimestamp };
