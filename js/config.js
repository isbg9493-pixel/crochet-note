// Firebase 웹앱 설정. apiKey는 웹앱용 공개 값이고, 실제 보호는 database.rules.json이 한다.
export const firebaseConfig = {
  apiKey: "AIzaSyBgNIAj545FHe_szhUu5szVR6IuNqqjLD8",
  authDomain: "crochet-note.firebaseapp.com",
  databaseURL: "https://crochet-note-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "crochet-note",
  storageBucket: "crochet-note.firebasestorage.app",
  messagingSenderId: "428133189142",
  appId: "1:428133189142:web:371cb753b8618c9ea25737"
};

// 앱을 쓸 수 있는 구글 계정. database.rules.json의 목록과 똑같이 맞춰야 한다.
export const ALLOWED_EMAILS = ["isbg9493@gmail.com", "lsa7471@gmail.com", "omnipotent9493@gmail.com"];

export const HISTORY_MAX = 20;

// ---- Gemini (Firebase AI Logic) ----
// 영상 분석에 쓸 모델. 영상(유튜브 주소) 입력을 지원하는 Flash 계열을 쓴다.
export const AI_MODEL = "gemini-3.8-flash";
// reCAPTCHA Enterprise 사이트 키 (App Check용). 비어 있으면 App Check 없이 호출한다.
export const RECAPTCHA_SITE_KEY = "6LeEe0YuAAAAAHxQxAhVBUTvKt5efEMANidv1RMB";
