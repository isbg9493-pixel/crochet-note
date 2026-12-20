# crochet-note 규칙집

코바늘 중급자(아내)를 위한 개인용 웹앱. 아이패드(가로)와 아이폰에서 같은 작품을 이어서 센다.
배포: GitHub Pages (https://isbg9493-pixel.github.io/crochet-note/) · 데이터: Firebase Realtime DB.

## 절대 규칙
1. **도안 데이터는 저장소에 넣지 않는다.** 영상에서 뽑은 도안은 영상 제작자의 것이라 공개 저장소에 올리지 않는다. Firebase(로그인한 두 계정만 읽기 가능)에만 둔다. 샘플 JSON은 setup.html로 불러온다.
2. 빌드 도구 없음. ES 모듈 + CDN(Firebase 11.10.0 gstatic)만 쓴다. 파일을 열면 바로 돌아가야 한다.
3. 외부에서 온 값(도안 텍스트, 작품 이름, 영상 제목)은 항상 `textContent` 또는 `esc()`로 넣는다. `innerHTML`에 그대로 넣지 않는다.
4. 코드는 역할별 파일로 나눈다. 한 파일이 300줄을 넘으면 나눌 곳을 찾는다.
5. 수정할 때는 파일 전체를 다시 쓰는 대신 필요한 부분만 고치고, 고친 뒤 `node --check`로 문법 검사.

## 파일 구조
```
index.html          앱 껍데기 (뷰 컨테이너)
setup.html          처음 설정: 도안 JSON 불러오기, 연결 확인
database.rules.json 보안 규칙 (Firebase 콘솔에 붙여넣기). 맨 끝 `_rv/{버전}` = 규칙 버전 표시(그 판이 게시돼 있을 때만 읽힘, 데이터 없음) — 자체개발앱 운영실(myapps/ops.html) 규칙 상태판이 확인한다. **규칙을 고치면 이 버전도 올린다**
css/tokens.css      디자인 토큰 (색·글자·간격)
css/app.css         화면 스타일
js/config.js        firebaseConfig, 허용 이메일 (3개: isbg9493, lsa7471, omnipotent9493 — 규칙과 같이 바꿀 것)
js/fb.js            Firebase 초기화·로그인 (팝업 → 실패 시 리다이렉트)
js/store.js         DB 읽기·쓰기 (patterns, projects)
js/counter.js       카운터 순수 로직 (DOM 없음, node로 테스트 가능)
js/check.js         도안 검산 엔진 (순수 로직)
js/chart.js         기호 도안 엔진: 기호 파서·코수 계산·SVG 렌더 (순수 로직)
js/video.js         유튜브 플레이어 (-5초, 배속, A-B 반복)
js/ui.js            공통 UI 도우미 (esc, toast, 화면 켜짐)
js/sound.js         +1 소리·진동 (WebAudio, 기기별 켬/끔 localStorage cn:sound)
js/photo.js         사진 줄이기 (큰 사진 ≤1200px, 썸네일 360px 정사각형, JPEG dataURL)
js/views/notes.js   작품 노트 대화상자: 완성 사진 + 메모
js/views/list.js    작품 목록(바둑판/목록 보기, 정렬, 별점, 진행 막대)·새 작품. 보기·정렬은 기기 localStorage에 기억
js/views/work.js    작업 화면 (도안 + 카운터 + 영상)
js/views/doc.js     도안 패널: 글 도안 ↔ 기호 도안, 확대, 기호 누르면 이름, '도안 고치기'
js/views/library.js 도안 목록(#patterns): 영상으로 도안 만들기, 빈 도안, 삭제
js/views/editor.js  도안 편집(#edit-<id>): 정보·줄 편집(영상 시각 ⏱/▶ 포함), 실시간 검산, 기호 JSON 미리보기, 영상 보며 고치기
js/views/editor-ai.js 편집 화면 AI: 줄마다 영상 시간 찾기(findTimes), 다시 분석
js/ai.js            Gemini(Firebase AI Logic) 호출, App Check(reCAPTCHA Enterprise), 오류 설명, 구간 분석
js/ai-times.js      findTimes: 줄마다 영상 시각 찾기 (낮은 화질 MEDIA_RESOLUTION_LOW로 토큰 절약, 서버가 모르면 보통 화질)
js/prompt.js        도안 추출 지시문 (문자열 연결로 작성)
js/terms.js         용어: 줄임말 풀기(짧3→짧은뜨기 3코), 용어 사전, 밑줄 용어 누르면 설명
js/app.js           진입점, 라우팅(#list, #work-<id>)
tests/counter.test.mjs  node로 돌리는 로직 테스트
```

## 데이터 구조 (Realtime DB)
```
/patterns/{patternId}
  title, kind, level, url, yarn, hook, shape, size, note
  rows: [{ r, do, n|null, pat?, loop?, unit?, calc?, t?(영상 시각, 초) }]
  check: [], unsure: []
  chart?: { type: round|oval|flat, chain?, center?: "mr",
            rounds: [{ row, step?, seq? | end+side+sideSt? }] }
```
기호 문법(seq): `sc*5, [sc,inc]x6, hdc@b` (@b = 배색). 기호: ch sl sc hdc dc inc inc3 hinc dec dec3.
- 한 기호 단은 도안 줄(row) 하나에 대응. 반복 줄은 step(0부터)으로 단마다 따로 그린다.
- 타원은 end(양 끝 세트)와 side(직선 코수)로 쓰고, 엔진이 끝→아래→끝→위 순서로 조립.
- `checkChart()`가 (1) 기호 코수 = 도안 n, (2) 이번 단이 쓰는 코 = 앞 단이 만든 코를 검사. 통과 못 하면 저장 안 함.
```
/videoIndex/{유튜브ID} = patternId   ← 같은 영상 다시 분석 방지
/patterns/{id}.draft = true          ← AI 초안. 편집 화면에서 저장하면 false
/patterns/{id}.source = { videoId, model, at, tokens }
/projects/{projectId}
  title, patternId|null, videoUrl|null, createdAt, rating?(1~5 선호도 별점)
  state: { row, count, done, stepRows, totalRows, updatedAt, device }
  history: [ 최근 상태 20개 ]   ← 되돌리기용
  memo?: 작품 메모(≤2000자)
  pause?: { text(≤200자), at, device }   ← '오늘 여기까지' 메모. 작업 화면 맨 위에 보이고 '지우기'로 없앰
/photos/{projectId} = JPEG dataURL(<600KB)   ← 노트 열 때만 읽음
/thumbs/{projectId} = JPEG dataURL(<60KB)    ← 목록 카드용
```
- 사진은 Storage(Blaze 요금제 필요) 대신 RTDB에 작게 줄여서 넣는다. 작품 지우면 사진도 같이 지움.
- 소리: +1 = 짧은 똑, 목표 코수 도달 = 높은 띵, −1 = 낮은 톡, 단 완료 = 두 음, 완성 = 세 음. 진동은 되는 기기만(아이폰 사파리는 진동 안 됨).
```
```
- `row`: 도안에서 지금 줄 번호(0부터). 도안 없는 자유 카운터는 0 고정.
- `count`: 지금 단에서 뜬 코 수.
- `stepRows`: 반복 줄(loop)에서 이 줄을 몇 단째 뜨는지.
- `totalRows`: 작품 전체에서 완료한 단 수.

## 상태 흐름
```
로그인 안 됨 ──Google 로그인──▶ 허용 이메일? ──아니오──▶ "접근 권한 없음" 화면
                                    │예
                                    ▼
                               작품 목록(#list)
             ┌── 새 작품: 도안 고르기 or 자유 카운터 + (선택) 영상 주소
             ▼
       작업 화면(#work-<id>)  왼쪽 절반: 도안(글↔기호) / 오른쪽: 영상 → 단·카운트 → +1 → 버튼
             │  +1 / -1 / 단 완료 / 다음 줄 / 되돌리기
             │  단 완료: count==n 이면 통과, 다르면 "목표 n코인데 m코야" 확인 후 진행
             │          loop 줄이면 stepRows+1 하고 같은 줄 유지, 아니면 다음 줄로
             ▼
       마지막 줄 완료 → 완성 표시
```

## 글 도안 ↔ 영상 시간
- 줄마다 `t`(초)가 있으면 글 도안에 ▶ 시각 칩, 지금 단 카드에 '▶ 이 단 영상' 버튼. 누르면 영상이 그 시각으로 가서 재생(A-B 반복은 꺼짐).
- 영상이 재생되는 동안 1초마다 '지금 영상이 보여주는 줄'(t ≤ 현재+1 중 가장 늦은 줄)에 코럴 표시(.vat). 카운터의 지금 단은 바꾸지 않는다.
- 작품 영상과 도안 영상(pattern.url)이 같을 때만 연결. 작품에 영상이 없으면 도안 영상을 띄운다.
- AI 분석 때 t를 같이 받는다. 구간 분석이면 `fixTime()`이 구간 기준 시각을 전체 기준으로 바꾼다.
- 시간이 없거나 영상이 다르면 글 도안 위에 안내 + '영상 시간 찾기' 버튼(작업 화면에서 바로 찾아 저장).
- 예전 도안은 편집 화면 '영상 시간 찾기 (AI)'(빈 칸만 채움) 또는 ⏱(지금 영상 시각 넣기)로 채운다.

## 기호 도안 그리기 규칙
- 원형: 단마다 맨 위(12시)를 비워 단 번호를 넣고, 나머지 둘레에 기호를 고르게. 시작점 = 단 번호 자리.
- 타원: 양 끝은 사슬 끝코와 안 겹치게 끝으로 갈수록 E(14px) 더 바깥. 위쪽 직선 오른쪽 끝에 단 번호 자리(G 12px).

## 새 버전 반영
- 사파리가 옛 파일을 기억해 새/옛 파일이 섞이는 걸 막으려고, app.js가 `version.json`(no-store)을 확인해서
  `js/version.js`의 APP_VERSION과 다르면 모든 파일을 cache:"reload"로 다시 받고 한 번 새로고침한다.
- **올리기 전에 `node tests/bump.mjs`** 로 두 파일의 버전을 같이 올린다.

## 화면 규칙 (UX)
- 아이패드 가로: 왼쪽 절반은 도안만(글/기호 전환). 오른쪽 절반은 위에서부터 영상(숨기기 가능) → 지금 단·카운트 → +1 → −1·되돌리기·단 완료.
- 오른손잡이 기준 +1 버튼은 오른쪽 기둥의 남는 높이 전부. 영상을 숨기면 더 커진다.
- −1, 단 완료, 되돌리기는 작게, +1에서 떨어진 곳에.
- 블루투스 리모컨: Space·Enter·→·PageDown = +1, ←·PageUp·Backspace = −1, `n` = 단 완료.
- 폰 세로(폭 700px 미만): 카운터 전용 모드. 도안은 위쪽 한 줄 요약만.
- 작업 화면에 있는 동안 Wake Lock으로 화면 켜짐 유지. 탭이 다시 보이면 재요청.
- 글자 최소 13px, 터치 대상 최소 44px, 숫자는 tabular-nums.

## 엣지케이스 체크리스트
- [ ] 두 기기에서 동시에 누름 → 쓰기는 `runTransaction`으로 count 증가 (덮어쓰기 금지)
- [ ] 오프라인에서 누름 → Firebase 로컬 캐시가 나중에 반영. 화면엔 즉시 표시
- [ ] count가 0일 때 −1 → 무시
- [ ] 목표보다 많이 셈 → 숫자 주황색 + "목표 초과" 표시, 막지는 않음
- [ ] 도안이 삭제된 작품 → 자유 카운터로 열고 안내
- [ ] 영상 주소가 유튜브가 아님 → 저장 전에 거절
- [ ] 로그인 팝업이 막힘(사파리/홈화면 앱) → 리다이렉트로 재시도
- [ ] 되돌리기 기록은 20개까지만 (DB 크기 관리)
- [x] 되돌리기 연타 → 한 번에 한 단계만. 지금 단에 센 코가 있으면 "'3단 15코'로 되돌릴까?" 확인. +1/−1은 기록 안 함(−1 버튼 사용)
- [ ] 허용 안 된 계정 → 규칙에서 막히고 화면에 안내

## 말투·용어 (아내는 줄임말을 어려워함)
- 화면에 보이는 도안 문장은 항상 `friendly()`(= expand + linkify)를 거쳐 줄임말 없이 보여준다. 저장된 원문은 그대로 둔다.
- 용어는 문장마다 처음 한 번만 밑줄, 누르면 설명 대화상자. 도안 패널의 '용어 사전'에서 전체 목록.
- AI 지시문도 줄임말 없이 친절한 말로 쓰게 한다.

## 디자인 시스템 (css/tokens.css)
- 주색 플럼 `#3b1f4a`, 강조 코럴 `#ff6b4a`, 형광펜 `#ffe3a3`
- 제목 Gowun Dodum, 본문 Noto Sans KR
- 다크 모드는 `prefers-color-scheme`로 자동

## 영상 → 도안 흐름
도안 목록에서 주소 입력 → videoIndex 확인(있으면 그 도안 열기) → `analyzeVideo()` → `sanitizePattern()`
(기호 도안이 검산 실패하면 빼고 unsure에 이유) → draft로 저장 → 편집 화면에서 사람이 확인·저장.
- 모델은 config.js `AI_MODEL`, App Check 키는 `RECAPTCHA_SITE_KEY` (비면 App Check 없이 호출)
- AI SDK는 처음 쓸 때 동적 import (앱 첫 로딩에 안 끼게)
- 긴 영상은 서버 제한 시간(503 Deadline expired)에 걸린다 → 숨은 유튜브 플레이어로 길이를 재고,
  10분 이하면 한 번에, 길면 8분 구간(videoMetadata start/endOffset)으로 나눠 차례로 분석.
  구간마다 앞 구간의 마지막 줄들을 알려줘서 이어 쓰게 하고, `mergeParts()`로 합친 뒤 검산.
  구간이 시간 초과면 한 번 재시도 → 그래도 안 되면 반으로 쪼갬. 길이를 모르면 45분으로 가정하고 400이 나오면 멈춘다.
- 사용량 한도 429: 분당 한도면 서버가 알려준 retryDelay(최대 70초)만큼 기다렸다 2번까지 다시. 일일 한도(PerDay)면 바로 안내(오후 5시 KST에 풀림).
- 연결 끊김(Load failed)은 2초 뒤 한 번 재시도.
- 분석 중엔 Wake Lock으로 화면을 켜 둔다 (화면이 꺼지면 사파리가 요청을 끊음)
- 검산: 늘림 단(calc)끼리 증가량을 비교하되, 앞 줄이 늘림 단이 아닌 '구간 시작'(기초 사슬→바닥 1단)은 틀렸다고 하지 않는다
- `autoFix()`는 확실한 것만 고친다: ①"4~6단"에 반복 표시 ②앞뒤가 규칙대로인데 한 단만 튀는 코수 ③기호 도안이 앞뒤 단끼리 다 맞으면 글 코수를 기호에 맞춤.
  AI 초안은 저장 전에 자동 적용하고 "자동으로 고침 - …"을 확인할 것 맨 위에 남긴다. 편집 화면엔 '자동으로 고치기' 버튼
- 편집 화면은 줄을 옮기거나 지워도 기호 도안의 row 번호를 줄 키(rk)로 따라가게 해서 어긋나지 않는다

## 다음 단계 (아직 안 함)
- 몸판 무늬(스파이크·버블·니트 스티치) 기호 추가 → 새 기호 정의 필요
- App Check 적용(Enforce) 켜기: 실제 호출이 잘 되는 걸 확인한 다음

## 디자인 기준 (2026-12-20 Apple 디자인 검토)
- 흰 글씨 버튼·배지는 배경 대비 4.5:1 이상. 밝은 초록·민트·주황·분홍 바탕에는 진한 글씨를 쓰거나 바탕을 어둡게 한다.
- 학생 화면에서 확대 막기(user-scalable=no, maximum-scale=1) 금지. 꼭 막아야 하면 이유를 이 파일에 적는다.
- 본문 글씨 16px 이상, 보조 글씨도 12px 이상(가능하면 13px).
- 교실 TV 화면 글씨는 clamp()로 화면 크기에 맞춰 키운다.
