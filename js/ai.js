// 영상 주소 → Gemini(Firebase AI Logic) → 도안 JSON
// 처음 쓸 때만 AI SDK를 불러온다 (앱 시작을 느리게 하지 않으려고).
import { app } from "./fb.js";
import { AI_MODELS, RECAPTCHA_SITE_KEY } from "./config.js";
import { buildPrompt } from "./prompt.js";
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
  });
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

export async function extractPattern(url) {
  const { res, model } = await generate([
    { fileData: { mimeType: "video/mp4", fileUri: url } },
    { text: buildPrompt() },
  ]);
  const raw = parseJsonLoose(res.response.text());
  return { pattern: sanitizePattern(raw), usage: res.response.usageMetadata || null, model };
}

// 설정 확인용: 아주 짧은 질문 하나
export async function pingAi() {
  const { res, model } = await generate([{ text: '{"ok": true} 라는 JSON만 그대로 답해' }]);
  return { ...parseJsonLoose(res.response.text()), model };
}

// 영상 하나를 분석해서 저장할 수 있는 도안(초안)으로 만든다
export async function analyzeVideo(videoId) {
  const url = `https://www.youtube.com/watch?v=${videoId}`;
  const { pattern, usage, model } = await extractPattern(url);
  pattern.url = url;
  pattern.draft = true; // 사람이 편집 화면에서 저장하면 false
  pattern.source = { videoId, model, at: Date.now(), tokens: (usage && usage.totalTokenCount) || null };
  return pattern;
}
