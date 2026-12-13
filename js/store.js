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
export const setProjectVideo = (id, videoUrl) => update(ref(db, `projects/${id}`), { videoUrl: videoUrl || null });
export const deleteProject = (id) => remove(ref(db, `projects/${id}`));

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
