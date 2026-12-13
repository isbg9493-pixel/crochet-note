// 영상 주소 → Gemini(Firebase AI Logic) → 도안 JSON
// 처음 쓸 때만 AI SDK를 불러온다 (앱 시작을 느리게 하지 않으려고).
import { app } from "./fb.js";
import { AI_MODEL, RECAPTCHA_SITE_KEY } from "./config.js";
import { buildPrompt } from "./prompt.js";
import { sanitizePattern } from "./check.js";

const V = "11.10.0";
let modelPromise = null;

function getModel() {
  if (modelPromise) return modelPromise;
  modelPromise = (async () => {
    if (RECAPTCHA_SITE_KEY) {
      const ac = await import(`https://www.gstatic.com/firebasejs/${V}/firebase-app-check.js`);
      try {
        ac.initializeAppCheck(app, { provider: new ac.ReCaptchaEnterpriseProvider(RECAPTCHA_SITE_KEY), isTokenAutoRefreshEnabled: true });
      } catch (e) { console.warn("App Check", e); }
    }
    const m = await import(`https://www.gstatic.com/firebasejs/${V}/firebase-ai.js`);
    const ai = m.getAI(app, { backend: new m.GoogleAIBackend() });
    return m.getGenerativeModel(ai, {
      model: AI_MODEL,
      generationConfig: { responseMimeType: "application/json", temperature: 0.2 },
    });
  })();
  modelPromise.catch(() => { modelPromise = null; });
  return modelPromise;
}

// 응답에서 JSON만 꺼낸다 (가끔 ```json 으로 감싸서 줌)
export function parseJsonLoose(text) {
  const t = String(text || "").trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
  try { return JSON.parse(t); } catch {}
  const a = t.indexOf("{"), b = t.lastIndexOf("}");
  if (a >= 0 && b > a) return JSON.parse(t.slice(a, b + 1));
  throw new Error("도안 형식으로 답하지 않았어");
}

// 사람이 읽을 오류 메시지
export function explainAiError(e) {
  const msg = String((e && (e.code || e.message)) || e);
  if (/api-not-enabled|API has not been used|SERVICE_DISABLED/i.test(msg)) return "Firebase 콘솔에서 AI Logic(Gemini Developer API)을 아직 안 켰어";
  if (/app-check|appCheck/i.test(msg)) return "App Check(reCAPTCHA) 확인에 실패했어. 사이트 키와 도메인을 확인해줘";
  if (/quota|429|RESOURCE_EXHAUSTED/i.test(msg)) return "오늘 무료 사용량을 다 썼어. 내일 다시 해줘";
  if (/not found|404|model/i.test(msg)) return `모델(${AI_MODEL})을 찾지 못했어. config.js의 AI_MODEL을 확인해줘`;
  if (/private|unavailable|INVALID_ARGUMENT/i.test(msg)) return "영상을 열 수 없어. 공개(또는 일부 공개) 영상인지 확인해줘";
  return "분석에 실패했어: " + msg.slice(0, 120);
}

export async function extractPattern(url) {
  const model = await getModel();
  const res = await model.generateContent([
    { fileData: { mimeType: "video/mp4", fileUri: url } },
    { text: buildPrompt() },
  ]);
  const raw = parseJsonLoose(res.response.text());
  const usage = res.response.usageMetadata || null;
  return { pattern: sanitizePattern(raw), usage };
}

// 설정 확인용: 아주 짧은 질문 하나
export async function pingAi() {
  const model = await getModel();
  const res = await model.generateContent('{"ok": true} 라는 JSON만 그대로 답해');
  return parseJsonLoose(res.response.text());
}

// 영상 하나를 분석해서 저장할 수 있는 도안(초안)으로 만든다
export async function analyzeVideo(videoId) {
  const url = `https://www.youtube.com/watch?v=${videoId}`;
  const { pattern, usage } = await extractPattern(url);
  pattern.url = url;
  pattern.draft = true; // 사람이 편집 화면에서 저장하면 false
  pattern.source = {
    videoId,
    model: AI_MODEL,
    at: Date.now(),
    tokens: (usage && usage.totalTokenCount) || null,
  };
  return pattern;
}
