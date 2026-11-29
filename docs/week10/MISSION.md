# 10주차 필수미션 수행 기록

작성일: 2026년 11월 29일(한국 시간)

## 요구사항과 현재 상태

제공된 PDF 18쪽의 필수미션은 **배포된 UMCine에서 기존 기능을 확인하고, 발견한 문제를 수정한 뒤 최종 배포 주소와 확인 결과를 제출하는 것**이다. 21쪽의 트러블슈팅 형식인 이슈 → 원인 → 해결 → 배운 점을 별도 [보고서](TROUBLESHOOTING.md)에 적용한다.

**현재 상태: 코드 보완·로컬 검증 완료, 실제 Vercel 배포와 공개 주소 기능 검증은 미완료.** 프런트엔드 테스트 80개, 실제 로컬 브라우저 확인 15개, 백엔드 CORS 테스트 18개와 두 프로젝트 빌드·타입 검사가 통과했다. Vercel 계정 연결과 공개 HTTPS 회원 API 주소가 확인되지 않았다. 로컬 결과를 배포 결과로 기록하지 않는다.

| 항목 | 수행 내용 |
| --- | --- |
| 배포 대상 | `terikeipapi/umc-frontend` 저장소의 Next.js UMCine |
| GitHub의 Root Directory | `./` (이 작업 공간의 `umcine` 폴더가 별도 저장소 루트) |
| 프레임워크 | Next.js 16.4.6 / App Router |
| 실행 환경 | Node.js 24.x, pnpm 12.6.0 고정 |
| 빌드 | `pnpm build` → Vercel 환경 검사 후 `next build` |
| 결과물 | Next.js 기본 설정 사용; `dist`로 덮어쓰지 않음 |
| 화면 변경 | 홈 제목을 “지금 인기 있는 영화”로 수정 |
| 필수 환경변수 | TMDB 토큰 또는 API key, `NEXT_PUBLIC_API_BASE_URL` |
| 백엔드 | 별도 NestJS/MySQL 서비스. Vercel에 프런트엔드만 배포해도 백엔드는 자동 배포되지 않음 |

## 핵심 변경

[배포 환경 검사](../../scripts/check-deployment-env.mjs)는 `VERCEL=1`인 빌드에서 TMDB 인증과 회원 API 주소를 검사한다. API 주소 누락, HTTP, localhost 및 사설 IP를 사용하면 값 자체를 출력하지 않고 빌드를 중단한다. 로컬 빌드에서는 기존 개발 서버 주소를 유지하며, `pnpm check:deployment`로 배포 설정을 별도로 확인한다. 이 검사는 문자열 설정 검사이며 DNS·TLS·API 가용성은 실제 브라우저에서 확인해야 한다.

[package.json](../../package.json)에 Node 24.x와 pnpm 12.6.0을 명시했고 [Git 제외 설정](../../.gitignore)에 `.vercel/`을 추가했다. Vercel의 현재 공식 문서는 pnpm 12를 지원하므로 기존 잠금 파일을 유지했다.

백엔드는 `CORS_ORIGINS`에 프런트엔드의 정확한 origin들을 쉼표로 등록할 수 있도록 보완했다. 환경변수를 생략하면 기존 `http://localhost:5173` 개발 계약을 유지한다. 임의의 `*.vercel.app` 전체를 허용하지 않는다.

## 배포에 남은 작업

1. Vercel 계정을 연결하고 GitHub `terikeipapi/umc-frontend`를 Import한다. 이미 프로젝트가 있다면 해당 프로젝트를 사용한다.
2. 공개 HTTPS NestJS API와 MySQL 연결을 준비한다. 로컬 MySQL 비밀번호·JWT 비밀키는 프런트엔드의 `NEXT_PUBLIC_*`에 넣지 않는다.
3. Vercel Production/Preview에 `NEXT_PUBLIC_TMDB_ACCESS_TOKEN` 또는 `NEXT_PUBLIC_TMDB_API_KEY`, `NEXT_PUBLIC_API_BASE_URL`을 등록한다. 로컬 `.env.local`은 자동 업로드되지 않는다.
4. 백엔드 `CORS_ORIGINS`에 실제 Vercel 운영 origin을 등록하고 백엔드를 재시작/재배포한다. Preview가 필요하면 사용할 origin만 추가한다.
5. 검증한 소스를 운영 브랜치 `main`에 반영하고 Vercel의 빌드 상태가 Ready인지 확인한다. 환경변수를 변경했다면 새 배포를 만든다.
6. 기존 운영 주소에서 홈의 변경 문구와 아래 기능을 확인한다. 최종 URL, 배포 커밋, 검사 시각과 실제 결과를 제출 기록에 추가한다.

## 재현 명령

```powershell
# umcine
pnpm install --frozen-lockfile
pnpm type-check
pnpm test
pnpm build
pnpm check:deployment    # 현재는 공개 API 주소 누락으로 실패하는 것이 정상
pnpm start

# 별도 터미널: 실제 로컬 TMDB/NestJS/MySQL 연동 검사
pnpm verify:deployment --full

# 공개 배포를 완료한 후, 실제 주소를 사용
$env:UMCINE_BROWSER_URL = 'https://실제-프런트엔드-주소'
$env:UMCINE_API_URL = 'https://실제-백엔드-주소'
pnpm verify:deployment            # 조회만 수행하는 smoke 검사
pnpm verify:deployment --full     # 격리된 시험 회원 생성 및 쓰기 기능 검사
```

브라우저 도구가 없다면 `npm.cmd install --prefix .tmp/browser-tools --no-save playwright`로 준비한다. 기본 Chrome 경로는 스크립트에 있으며 `CHROME_PATH`로 바꿀 수 있다. 공개 `--full` 검사는 시험 회원 1개를 생성한다. 회원 삭제 API가 없어 공개 서버의 시험 회원은 남으며, 스크립트는 원격 DB에 직접 연결하지 않는다. 로컬 검증은 생성한 회원의 ID와 이메일을 함께 확인해 해당 회원만 정리한다.

브라우저 결과 JSON은 `target: local`과 `target: deployment`를 구분한다. 배포를 확인하지 않았다면 `browser-deployment.json`을 생성하거나 성공으로 표시하지 않는다.

## 근거 자료

- [프로덕션 빌드 로그](logs/build.txt)
- [타입 검사 로그](logs/type-check-baseline.txt), [자동 테스트 로그](logs/tests-baseline.txt)
- [배포 환경 검사 실패 원문](logs/deployment-env.txt)
- [실제 브라우저 결과](browser-local.json)
- [필수미션 제출 기록](SUBMISSION.md), [트러블슈팅 보고서](TROUBLESHOOTING.md)

## 공식 문서

- [Vercel Git 배포](https://vercel.com/docs/git)
- [Vercel 빌드 설정](https://vercel.com/docs/builds/configure-a-build)
- [Vercel 패키지 매니저](https://vercel.com/docs/package-managers)
- [Vercel 환경변수](https://vercel.com/docs/environment-variables)
- [Next.js 환경변수와 빌드 시점](https://nextjs.org/docs/app/guides/environment-variables)
