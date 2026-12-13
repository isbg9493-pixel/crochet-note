# 코바늘 노트 (crochet-note)

코바늘 코·단 카운터 + 도안 + 영상을 한 화면에. 아이패드와 아이폰에서 같은 작품을 이어서 셉니다.

- 앱: https://isbg9493-pixel.github.io/crochet-note/
- 처음 설정: https://isbg9493-pixel.github.io/crochet-note/setup.html

## 처음 한 번
1. Firebase 콘솔 → Realtime Database → 규칙 탭에 `database.rules.json` 내용을 붙여넣고 게시
2. setup.html에서 로그인 → 도안 JSON 불러오기

## 개발
- 빌드 없음. ES 모듈 + Firebase CDN
- 로직 테스트: `node tests/counter.test.mjs`
- 규칙과 구조는 CLAUDE.md 참고
