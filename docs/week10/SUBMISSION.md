# 10주차 필수미션 제출 기록

작성일: 2026년 11월 29일(한국 시간)

> **현재 제출 상태: 실제 배포 확인 대기.** 아래는 배포 준비 및 로컬 검증 결과다. Vercel 연결과 공개 HTTPS 회원 API가 확인되지 않아 최종 배포 URL·Ready 상태·공개 주소에서의 기능 결과는 아직 없다.

## 필수미션 기록

UMCine의 Vercel 배포에 필요한 환경변수 검사와 실행 버전 고정, 홈 문구 변경, 백엔드 CORS origin 설정을 구현했다. 타입 검사·빌드를 통과했고 실제 TMDB와 로컬 NestJS/MySQL을 연결해 기존 기능을 검증했다.

| 검증 | 실제 결과 | 근거 |
| --- | --- | --- |
| 프런트엔드 타입 검사 | 통과 | [로그](logs/type-check-baseline.txt) |
| 프런트엔드 자동 테스트 | 80개 통과, 실패 0 | [로그](logs/tests-baseline.txt) |
| Next.js 프로덕션 빌드 | 통과, App Router 8개 경로 생성 | [로그](logs/build.txt) |
| 배포 환경 검사 | 공개 API 주소 미설정으로 실패, 종료 코드 1 | [원문](logs/deployment-env.txt) |
| 백엔드 CORS 코드 | 테스트 18개, 빌드·타입 검사 통과 | [검증 JSON](backend-cors-verification.json) |
| 실제 로컬 브라우저 | 15개 항목 통과, 화면 7장 | [결과](browser-local.json), [로그](logs/browser-local.txt) |
| 로컬 브라우저 오류 | 콘솔 0 / 실행 0 / 요청 실패 0 | [결과](browser-local.json) |
| 시험 데이터 정리 | 생성한 회원 1명 삭제, 찜·평점 UI 삭제 확인 | [정리 결과](browser-local.json) |
| Vercel 배포·운영 자동 배포 | 미실행 | 계정 연결·공개 API 확인 후 진행 |
| 최종 공개 URL에서 기능 검증 | 미실행 | 로컬 통과와 구분 |

로컬 브라우저 검증 시각은 **2026년 11월 29일 13:24경(한국 시간)**이다. 기록의 ISO 시간은 UTC이며 `timezone: Asia/Seoul`로 표시했다. 브라우저 검증 대상은 `http://localhost:5173`, 회원 API는 `http://localhost:3000`이다. 백엔드 CORS 수정은 별도 DB 없는 Nest 앱에서 검증했으며 당시 실행 중인 기존 백엔드를 재시작한 결과는 아니다.

## 기능별 최종 확인

| 기능 | 로컬 프로덕션 + 실제 API | 공개 배포 |
| --- | --- | --- |
| “지금 인기 있는 영화”·영화 목록 | 통과 | 미확인 |
| 1·2페이지 이동·캐시 재사용 | 통과 | 미확인 |
| 1917 검색·URL 유지 | 통과 | 미확인 |
| 상세 URL 직접 접근 | 통과 | 미확인 |
| 비로그인 보호 경로 차단·복귀 주소 | 통과 | 미확인 |
| 회원 API 조회·브라우저 CORS | 통과 (로컬 origin) | 미확인 |
| 회원가입·이메일·닉네임 중복 확인 | 통과 | 미확인 |
| 로그인·원래 경로 복귀 | 통과 | 미확인 |
| 회원정보 수정·새로고침 후 세션 유지 | 통과 | 미확인 |
| 찜 등록·마이페이지 목록·해제 | 통과 | 미확인 |
| 평점·후기 등록·수정·삭제 | 통과 | 미확인 |
| 로그아웃·토큰 정리·보호 경로 차단 | 통과 | 미확인 |
| 잘못된 영화 ID 처리 | 통과 | 미확인 |

자동 테스트는 모의 HTTP를 포함하는 회귀 검사다. 위 브라우저 결과는 모의 데이터 없이 실제 요청으로 확인했다. 관찰된 document/fetch/XHR 응답은 188건이며 프리패치·중복 경로 요청도 포함하므로 이를 188개의 독립 기능 테스트라고 세지 않았다.

## 실제 화면

아래 이미지는 모두 **로컬 Next.js 프로덕션 서버의 실제 브라우저 캡처**다.

1. [홈의 변경 문구·인기 영화](screenshots/local/01-popular-movies.png)
2. [1917 검색](screenshots/local/02-search.png)
3. [영화 상세 직접 접근](screenshots/local/03-detail-direct.png)
4. [보호 경로의 로그인 이동](screenshots/local/04-protected-route.png)
5. [찜 등록·평점 4점 수정](screenshots/local/05-favorite-rating.png)
6. [마이페이지 찜 목록](screenshots/local/06-profile-favorites.png)
7. [잘못된 영화 ID](screenshots/local/07-invalid-movie.png)

## 실제 배포를 마친 뒤 보완할 항목

- 최종 Vercel 운영 URL, 연결 프로젝트, Production Branch와 배포 커밋
- Vercel 배포 Ready 화면과 변경한 홈 문구가 기존 운영 주소에 반영된 화면
- 공개 HTTPS API와 실제 프런트엔드 origin의 CORS 검증
- 공개 주소의 영화·회원·찜·평점 기능 결과와 검사 시각
- `pnpm verify:deployment` 및 `--full`의 `browser-deployment.json` (공개 전체 검사는 시험 회원 1명이 남을 수 있음)

확인하지 않은 URL이나 배포 성공 화면을 만들어 넣지 않았다. Notion 및 UMC 제출 사이트에는 아직 제출하지 않았다.

[핵심 코드·재현 방법](MISSION.md) · [트러블슈팅 보고서](TROUBLESHOOTING.md)
