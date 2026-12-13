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

async function getModel(name) {
  if (models[name]) return models[name];
  const { m, ai } = await loadSdk();
  models[name] = m.getGenerativeModel(ai, {
    model: name,
    generationConfig: { responseMimeType: "application/json", temperature: 0.2 },
  }, { timeout: 175000 });
  return models[name];
}

// 오류에서 HTTP 상태와 서버 메시지를 꺼낸다
export function errorInfo(e) {
  const d = (e && e.customErrorData) || {};
  const msg = String((e && e.message) || e || "");
  const status = d.status || Number((msg.match(/\[(\d{3})/) || [])[1]) || 0;
  const detail = JSON.stringify(d.errorDetails || "") + " " + msg;
  return { status, code: (e && e.code) || "", msg, detail };
}

const isSlow = (i) => i.status === 503 || i.status === 504 || /deadline|DEADLINE_EXCEEDED|overloaded|UNAVAILABLE|aborted/i.test(i.detail);
const isModelMissing = (i) => i.status === 404 || /not found|is not supported|unsupported model|does not exist/i.test(i.detail);

// 사람이 읽을 오류 메시지 (원문도 짧게 덧붙인다)
export function explainAiError(e) {
  const i = errorInfo(e);
  const raw = ` (${[i.status || "", i.code].filter(Boolean).join(" ")})`;
  if (/SERVICE_DISABLED|has not been used|api-not-enabled|not been enabled/i.test(i.detail)) return "Firebase AI Logic API가 아직 꺼져 있어. 콘솔에서 Gemini Developer API를 켜고 5분 뒤 다시 해줘" + raw;
  if (i.status === 401 || /app.?check/i.test(i.detail)) return "App Check(reCAPTCHA) 확인에 실패했어. 키·도메인을 확인하거나 몇 분 뒤 다시 해줘" + raw;
  if (i.status === 403) return "권한이 없대. AI Logic 설정이나 API 키 제한을 확인해줘" + raw;
  if (i.status === 429 || /quota|RESOURCE_EXHAUSTED/i.test(i.detail)) return "사용량 한도에 걸렸어. 조금 뒤에 다시 해줘" + raw;
  if (isModelMissing(i)) return "쓸 수 있는 모델을 찾지 못했어" + raw;
  if (isSlow(i)) return "영상이 길어서 제한 시간 안에 다 못 봤어. 잠시 뒤 다시 해줘 (구간을 나눠서 다시 시도했는데도 실패)" + raw;
  if (i.status === 400) return "요청을 거절했어. 영상이 공개(또는 일부 공개)인지 확인해줘" + raw;
  if (!i.status && /fetch|network|Failed to fetch|Load failed/i.test(i.msg)) return "서버에 연결하지 못했어. 인터넷이나 광고 차단 앱(콘텐츠 차단기)을 확인해줘" + raw;
  return "분석에 실패했어: " + i.msg.slice(0, 160);
}

// 모델 후보를 차례로 시도한다. '모델 없음'일 때만 다음 후보로.
async function generate(parts) {
  let saved = null;
  try { saved = localStorage.getItem("cn:model"); } catch {}
  const order = saved && AI_MODELS.includes(saved) ? [saved, ...AI_MODELS.filter((x) => x !== saved)] : AI_MODELS;
  let last;
  for (const name of order) {
    try {
      const model = await getModel(name);
      const res = await model.generateContent(parts);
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
const SEG = 8 * 60;      // 구간 길이(초)
const GUESS = 45 * 60;   // 길이를 모를 때 가정하는 영상 길이

function splitRange(start, end, size) {
  const out = [];
  for (let t = start; t < end; t += size) out.push([t, Math.min(end, t + size)]);
  // 마지막 구간이 너무 짧으면 앞 구간에 붙인다
  if (out.length > 1 && out[out.length - 1][1] - out[out.length - 1][0] < size / 3) {
    const last = out.pop();
    out[out.length - 1][1] = last[1];
  }
  return out;
}

const videoPart = (url, range) => {
  const part = { fileData: { mimeType: "video/mp4", fileUri: url } };
  if (range) part.videoMetadata = { startOffset: `${range[0]}s`, endOffset: `${range[1]}s` };
  return part;
};

async function ask(parts) {
  const { res, model } = await generate(parts);
  return { raw: parseJsonLoose(res.response.text()), tokens: (res.response.usageMetadata && res.response.usageMetadata.totalTokenCount) || 0, model };
}

// 구간 하나 분석. 시간 초과면 한 번 더, 그래도 안 되면 반으로 쪼갠다.
async function askSegment(url, range, idx, total, prevRows, depth = 0) {
  const prompt = buildSegmentPrompt(idx, total, range[0], range[1], prevRows);
  for (let attempt = 0; attempt < 2; attempt++) {
    try { return [await ask([videoPart(url, range), { text: prompt }])]; }
    catch (e) {
      if (!isSlow(errorInfo(e))) throw e;
      if (attempt === 0) continue;
      if (depth >= 2 || range[1] - range[0] < 180) throw e;
      const mid = Math.round((range[0] + range[1]) / 2);
      const first = await askSegment(url, [range[0], mid], idx, total, prevRows, depth + 1);
      const rows1 = first.flatMap((x) => x.raw.rows || []);
      const second = await askSegment(url, [mid, range[1]], idx + 1, total, prevRows.concat(rows1), depth + 1);
      return first.concat(second);
    }
  }
}

// 구간별 결과를 하나의 도안으로 합친다
export function mergeParts(raws) {
  const out = { rows: [], unsure: [] };
  for (const k of ["title", "kind", "level", "yarn", "hook", "size", "shape", "note"]) {
    const v = raws.map((r) => r && r[k]).find((x) => x && x !== "확인 필요");
    out[k] = v || (raws[0] && raws[0][k]) || "";
  }
  let chart = null;
  raws.forEach((r, i) => {
    const offset = out.rows.length;
    const rows = Array.isArray(r.rows) ? r.rows : [];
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
  const url = `https://www.youtube.com/watch?v=${videoId}`;
  onProgress("영상 길이 확인 중…");
  const dur = await getDuration(videoId).catch(() => null);
  let results = [];

  if (dur && dur <= SEG * 1.25) {
    onProgress("영상 보는 중…");
    try { results = [await ask([videoPart(url), { text: buildPrompt() }])]; }
    catch (e) { if (!isSlow(errorInfo(e))) throw e; results = []; }
  }
  if (!results.length) {
    const segs = splitRange(0, dur || GUESS, SEG);
    for (let i = 0; i < segs.length; i++) {
      onProgress(`구간 ${i + 1}/${segs.length} 보는 중… (${Math.floor(segs[i][0] / 60)}~${Math.ceil(segs[i][1] / 60)}분)`);
      const prev = results.flatMap((x) => x.raw.rows || []);
      try {
        results.push(...await askSegment(url, segs[i], i, segs.length, prev));
      } catch (e) {
        // 길이를 몰라서 영상 끝을 넘긴 구간이면 거기서 멈춘다
        if (!dur && results.length && errorInfo(e).status === 400) break;
        throw e;
      }
    }
  }

  const pattern = sanitizePattern(mergeParts(results.map((x) => x.raw)));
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
