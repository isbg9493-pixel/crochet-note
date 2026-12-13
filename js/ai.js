// 영상 주소 → Gemini(Firebase AI Logic) → 도안 JSON
// 처음 쓸 때만 AI SDK를 불러온다 (앱 시작을 느리게 하지 않으려고).
import { app } from "./fb.js";
import { AI_MODELS, RECAPTCHA_SITE_KEY } from "./config.js";
import { buildPrompt, buildSegmentPrompt } from "./prompt.js";
import { getDuration } from "./video.js";
import { sanitizePattern } from "./check.js";

const V = "11.10.0";
let sdkPromise = null;
const models = {};

function loadSdk() {
  if (sdkPromise) return sdkPromise;
  sdkPromise = (async () => {
    if (RECAPTCHA_SITE_KEY) {
      const ac = await import(`https://www.gstatic.com/firebasejs/${V}/firebase-app-check.js`);
      try {
        ac.initializeAppCheck(app, { provider: new ac.ReCaptchaEnterpriseProvider(RECAPTCHA_SITE_KEY), isTokenAutoRefreshEnabled: true });
      } catch (e) { console.warn("App Check", e); }
    }
    const m = await import(`https://www.gstatic.com/firebasejs/${V}/firebase-ai.js`);
    return { m, ai: m.getAI(app, { backend: new m.GoogleAIBackend() }) };
  })();
  sdkPromise.catch(() => { sdkPromise = null; });
  return sdkPromise;
}

// low: 영상 화질을 낮춰 토큰을 1/3쯤만 쓴다 (시간 찾기용). 서버가 모르면 보통 화질로 돌아간다
let lowOk = true;
async function getModel(name, low = false) {
  const k = name + (low ? ":low" : "");
  if (models[k]) return models[k];
  const { m, ai } = await loadSdk();
  const generationConfig = { responseMimeType: "application/json", temperature: 0.2 };
  if (low) generationConfig.mediaResolution = "MEDIA_RESOLUTION_LOW";
  models[k] = m.getGenerativeModel(ai, { model: name, generationConfig }, { timeout: 175000 });
  return models[k];
}

// 오류에서 HTTP 상태와 서버 메시지를 꺼낸다
export function errorInfo(e) {
  const d = (e && e.customErrorData) || {};
  const msg = String((e && e.message) || e || "");
  const status = d.status || Number((msg.match(/\[(\d{3})/) || [])[1]) || 0;
  const detail = JSON.stringify(d.errorDetails || "") + " " + msg;
  return { status, code: (e && e.code) || "", msg, detail };
}

export const isSlow = (i) => i.status === 503 || i.status === 504 || /deadline|DEADLINE_EXCEEDED|overloaded|UNAVAILABLE|aborted/i.test(i.detail);
const isNetwork = (i) => !i.status && /fetch|network|Load failed|NetworkError|connection/i.test(i.msg);
const isModelMissing = (i) => i.status === 404 || /not found|is not supported|unsupported model|does not exist/i.test(i.detail);

// 사람이 읽을 오류 메시지 (원문도 짧게 덧붙인다)
export function explainAiError(e) {
  const i = errorInfo(e);
  const raw = ` (${[i.status || "", i.code].filter(Boolean).join(" ")})`;
  if (/SERVICE_DISABLED|has not been used|api-not-enabled|not been enabled/i.test(i.detail)) return "Firebase AI Logic API가 아직 꺼져 있어. 콘솔에서 Gemini Developer API를 켜고 5분 뒤 다시 해줘" + raw;
  if (i.status === 401 || /app.?check/i.test(i.detail)) return "App Check(reCAPTCHA) 확인에 실패했어. 키·도메인을 확인하거나 몇 분 뒤 다시 해줘" + raw;
  if (i.status === 403) return "권한이 없대. AI Logic 설정이나 API 키 제한을 확인해줘" + raw;
  if ((i.status === 429 || /quota|RESOURCE_EXHAUSTED/i.test(i.detail)) && isDaily(i)) return "오늘 쓸 수 있는 양을 다 썼어. 매일 오후 5시(한국 시간)에 다시 채워져" + raw;
  if (i.status === 429 || /quota|RESOURCE_EXHAUSTED/i.test(i.detail)) return "사용량 한도에 걸렸어. 영상은 토큰을 많이 써서 1분 한도에 잘 걸려. 1~2분 뒤에 다시 해줘 (오늘 한도를 다 쓴 거면 오후 5시에 풀려)" + raw;
  if (isModelMissing(i)) return "쓸 수 있는 모델을 찾지 못했어" + raw;
  if (isSlow(i)) return "영상이 길어서 제한 시간 안에 다 못 봤어. 잠시 뒤 다시 해줘 (구간을 나눠서 다시 시도했는데도 실패)" + raw;
  if (i.status === 400) return "요청을 거절했어. 영상이 공개(또는 일부 공개)인지 확인해줘" + raw;
  if (isNetwork(i)) return "서버에 연결하지 못했어. 인터넷, 광고 차단 앱(콘텐츠 차단기)을 확인하고, 분석하는 동안엔 다른 앱으로 넘어가지 말아줘 [" + i.msg.slice(0, 120) + "]";
  return "분석에 실패했어: " + i.msg.slice(0, 160);
}

// 모델 후보를 차례로 시도한다. '모델 없음'일 때만 다음 후보로.
// 사용량 한도(429) 중 '분당' 한도는 잠깐 기다리면 풀린다 → 서버가 알려준 만큼(최대 70초) 기다렸다 2번까지 다시
const isDaily = (i) => /PerDay|per day|daily/i.test(i.detail);
function retryDelay(i) {
  const m = i.detail.match(/retryDelay\W+(\d+(?:\.\d+)?)s/) || i.detail.match(/retry in (\d+(?:\.\d+)?)\s*s/i);
  return m ? Math.ceil(+m[1]) : 40;
}
async function generate(parts, opts = {}) {
  // AI가 일하는 동안엔 새 버전 새로고침을 미룬다 (app.js checkUpdate)
  globalThis.__cnBusy = (globalThis.__cnBusy || 0) + 1;
  try {
    for (let tries = 0; ; tries++) {
      try { return await generateInner(parts, opts); }
      catch (e) {
        const i = errorInfo(e);
        if (opts.low && lowOk && i.status === 400 && /media_?resolution/i.test(i.detail)) { lowOk = false; continue; }
        if (i.status !== 429 || isDaily(i) || tries >= 2) throw e;
        const sec = Math.min(70, retryDelay(i) + 2);
        if (opts.onWait) opts.onWait(sec);
        await new Promise((ok) => setTimeout(ok, sec * 1000));
      }
    }
  } finally { globalThis.__cnBusy--; }
}
async function generateInner(parts, opts = {}) {
  let saved = null;
  try { saved = localStorage.getItem("cn:model"); } catch {}
  const order = saved && AI_MODELS.includes(saved) ? [saved, ...AI_MODELS.filter((x) => x !== saved)] : AI_MODELS;
  let last;
  for (const name of order) {
    try {
      const model = await getModel(name, !!opts.low && lowOk);
      let res;
      try { res = await model.generateContent(parts); }
      catch (e) {
        // 연결이 잠깐 끊긴 경우(아이패드에서 'Load failed')는 한 번만 다시 시도
        if (!isNetwork(errorInfo(e))) throw e;
        await new Promise((ok) => setTimeout(ok, 2000));
        res = await model.generateContent(parts);
      }
      try { localStorage.setItem("cn:model", name); } catch {}
      return { res, model: name };
    } catch (e) {
      console.warn("Gemini", name, e);
      last = e;
      if (!isModelMissing(errorInfo(e))) throw e;
    }
  }
  throw last;
}

// 응답에서 JSON만 꺼낸다 (가끔 ```json 으로 감싸서 줌)
export function parseJsonLoose(text) {
  const t = String(text || "").trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
  try { return JSON.parse(t); } catch {}
  const a = t.indexOf("{"), b = t.lastIndexOf("}");
  if (a >= 0 && b > a) return JSON.parse(t.slice(a, b + 1));
  throw new Error("도안 형식으로 답하지 않았어");
}

// 설정 확인용: 아주 짧은 질문 하나
export async function pingAi() {
  const { res, model } = await generate([{ text: '{"ok": true} 라는 JSON만 그대로 답해' }]);
  return { ...parseJsonLoose(res.response.text()), model };
}

// ---- 영상 분석 ----
export const SEG = 8 * 60;      // 구간 길이(초)
export const GUESS = 45 * 60;   // 길이를 모를 때 가정하는 영상 길이

export function splitRange(start, end, size) {
  const out = [];
  for (let t = start; t < end; t += size) out.push([t, Math.min(end, t + size)]);
  // 마지막 구간이 너무 짧으면 앞 구간에 붙인다
  if (out.length > 1 && out[out.length - 1][1] - out[out.length - 1][0] < size / 3) {
    const last = out.pop();
    out[out.length - 1][1] = last[1];
  }
  return out;
}

export const videoPart = (url, range) => {
  const part = { fileData: { mimeType: "video/mp4", fileUri: url } };
  if (range) part.videoMetadata = { startOffset: `${range[0]}s`, endOffset: `${range[1]}s` };
  return part;
};

export async function ask(parts, opts = {}) {
  const { res, model } = await generate(parts, opts);
  return { raw: parseJsonLoose(res.response.text()), tokens: (res.response.usageMetadata && res.response.usageMetadata.totalTokenCount) || 0, model };
}

// 구간 하나 분석. 시간 초과면 한 번 더, 그래도 안 되면 반으로 쪼갠다.
// mk(range, done): 지시문 만들기 (done = 이 구간에서 먼저 끝난 결과들). 결과마다 range를 붙여 돌려준다
export async function askSegment(url, range, mk, depth = 0, done = [], opts = {}) {
  for (let attempt = 0; attempt < 2; attempt++) {
    try { return [{ ...(await ask([videoPart(url, range), { text: mk(range, done) }], opts)), range }]; }
    catch (e) {
      if (!isSlow(errorInfo(e))) throw e;
      if (attempt === 0) continue;
      if (depth >= 2 || range[1] - range[0] < 180) throw e;
      const mid = Math.round((range[0] + range[1]) / 2);
      const first = await askSegment(url, [range[0], mid], mk, depth + 1, done, opts);
      const second = await askSegment(url, [mid, range[1]], mk, depth + 1, done.concat(first), opts);
      return first.concat(second);
    }
  }
}

// AI가 준 시각(초)을 영상 전체 기준으로 맞춘다. 구간 기준으로 답한 것 같으면 구간 시작을 더한다
// 숫자, "150", "2:30", "1:02:30", "2분 30초", "150초", "00:02:30.5" 를 초로
export function toSeconds(v) {
  if (v == null || v === "") return null;
  if (typeof v === "number") return v;
  const s = String(v).trim();
  if (/^\d+(\.\d+)?$/.test(s)) return Number(s);
  let m = s.match(/^(\d+):(\d{1,2})(?::(\d{1,2}))?(?:\.\d+)?$/);
  if (m) return m[3] != null ? (+m[1]) * 3600 + (+m[2]) * 60 + (+m[3]) : (+m[1]) * 60 + (+m[2]);
  m = s.match(/^(?:(\d+)\s*시간)?\s*(?:(\d+)\s*분)?\s*(?:(\d+(?:\.\d+)?)\s*초)?$/);
  if (m && (m[1] || m[2] || m[3])) return (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0);
  return null;
}

export function fixTime(t, range) {
  t = toSeconds(t);
  if (t == null) return null;
  if (!Number.isFinite(t) || t < 0) return null;
  if (!range) return Math.round(t);
  const [a, b] = range;
  if (t >= a && t <= b + 5) return Math.round(t);
  if (t < a && a + t <= b + 5) return Math.round(a + t);
  return null;
}

// 구간별 결과를 하나의 도안으로 합친다
export function mergeParts(raws, ranges = []) {
  const out = { rows: [], unsure: [] };
  for (const k of ["title", "kind", "level", "yarn", "hook", "size", "shape", "note"]) {
    const v = raws.map((r) => r && r[k]).find((x) => x && x !== "확인 필요");
    out[k] = v || (raws[0] && raws[0][k]) || "";
  }
  let chart = null;
  raws.forEach((r, i) => {
    const offset = out.rows.length;
    const rows = (Array.isArray(r.rows) ? r.rows : []).map((row) => {
      if (!row || typeof row !== "object" || row.t == null) return row;
      const t = fixTime(row.t, ranges[i]);
      const { t: _, ...rest } = row;
      return t == null ? rest : { ...rest, t };
    });
    out.rows.push(...rows);
    for (const u of Array.isArray(r.unsure) ? r.unsure : []) if (!out.unsure.includes(u)) out.unsure.push(u);
    const c = r.chart;
    if (c && Array.isArray(c.rounds) && c.rounds.length) {
      if (!chart) chart = { ...c, rounds: [] };
      if (c.type === chart.type) chart.rounds.push(...c.rounds.map((rd) => ({ ...rd, row: (rd.row | 0) + offset })));
      else out.unsure.push(`${i + 1}번째 구간의 기호 도안은 형태가 달라서 뺐어`);
    }
  });
  if (chart) out.chart = chart;
  return out;
}

// 영상 하나를 분석해서 저장할 수 있는 도안(초안)으로 만든다.
// 짧은 영상은 한 번에, 긴 영상은 8분 구간으로 나눠 차례로 본다.
export async function analyzeVideo(videoId, onProgress = () => {}) {
  const waitMsg = (sec) => onProgress(`1분 사용량 한도라 ${sec}초 기다렸다 이어서 할게…`);
  const url = `https://www.youtube.com/watch?v=${videoId}`;
  onProgress("영상 길이 확인 중…");
  const dur = await getDuration(videoId).catch(() => null);
  let results = [];

  if (dur && dur <= SEG * 1.25) {
    onProgress("영상 보는 중…");
    try { results = [{ ...(await ask([videoPart(url), { text: buildPrompt() }], { onWait: waitMsg })), range: null }]; }
    catch (e) { if (!isSlow(errorInfo(e))) throw e; results = []; }
  }
  if (!results.length) {
    const segs = splitRange(0, dur || GUESS, SEG);
    for (let i = 0; i < segs.length; i++) {
      onProgress(`구간 ${i + 1}/${segs.length} 보는 중… (${Math.floor(segs[i][0] / 60)}~${Math.ceil(segs[i][1] / 60)}분)`);
      const prev = results.flatMap((x) => x.raw.rows || []);
      const mk = (rg, done) => buildSegmentPrompt(i, segs.length, rg[0], rg[1], prev.concat(done.flatMap((x) => x.raw.rows || [])));
      try {
        results.push(...await askSegment(url, segs[i], mk, 0, [], { onWait: waitMsg }));
      } catch (e) {
        // 길이를 몰라서 영상 끝을 넘긴 구간이면 거기서 멈춘다
        if (!dur && results.length && errorInfo(e).status === 400) break;
        throw e;
      }
    }
  }

  const pattern = sanitizePattern(mergeParts(results.map((x) => x.raw), results.map((x) => x.range)));
  pattern.url = url;
  pattern.draft = true; // 사람이 편집 화면에서 저장하면 false
  pattern.source = {
    videoId,
    model: results[0] ? results[0].model : AI_MODELS[0],
    at: Date.now(),
    tokens: results.reduce((a, x) => a + x.tokens, 0) || null,
    parts: results.length,
    duration: dur || null,
  };
  return pattern;
}

// 이미 있는 도안의 줄마다 영상 시각(초)을 찾는다. 반환: { times: [t|null, ...], tokens }
