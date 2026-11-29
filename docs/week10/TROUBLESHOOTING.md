# 10주차 트러블슈팅 보고서

주제: UMCine Vercel 배포 준비와 최종 기능 점검
작성·검증일: 2026년 11월 29일(한국 시간)

실제로 확인한 설정·실패 원문·실행 결과를 기준으로 작성했다. **Vercel 계정 연결과 공개 HTTPS 회원 API 주소가 아직 없어 실제 배포는 미완료**다. 아래 브라우저 통과 기록은 로컬 Next.js 프로덕션 서버와 실제 TMDB·NestJS·MySQL을 사용한 결과다.

## 이슈 1. 배포에서도 회원 API가 localhost를 바라보는 구성

### 이슈

회원 API 설정이 없으면 `src/config/env.ts`에서 `http://localhost:3000`을 기본값으로 사용했다. 로컬 `.env.local`에는 TMDB 인증만 있고 `NEXT_PUBLIC_API_BASE_URL`은 없었다. 배포 준비 검사에서 다음 실패를 실제 확인했다.

```text
배포 환경 검사 실패:
- NEXT_PUBLIC_API_BASE_URL에 외부에서 접근 가능한 HTTPS 회원 API 주소를 설정해 주세요.
Vercel의 Production/Preview 환경변수를 수정한 뒤 다시 빌드하고 재배포해 주세요. NEXT_PUBLIC_* 값은 빌드 시 고정됩니다.
```

### 원인

localhost는 서비스를 이용하는 각 사용자의 컴퓨터를 가리킨다. 프런트엔드가 Vercel에 있어도 NestJS/MySQL 서버가 함께 배포되지는 않는다. 로컬 환경변수 파일도 Vercel에 자동 등록되지 않는다.

### 해결

[검사 스크립트](../../scripts/check-deployment-env.mjs)를 빌드 명령 앞에 추가했다. `VERCEL=1`이면 TMDB 인증과 공개 HTTPS 회원 API 설정을 검사하며, 누락·HTTP·로컬/사설 주소는 배포 전에 중단한다. 로컬 개발의 기본 주소는 유지했다. `pnpm check:deployment`는 로컬 파일을 읽어 배포 설정을 별도로 점검하며 인증값을 출력하지 않는다.

[환경변수 예시](../../.env.example)에 공개 HTTPS API, 백엔드 CORS, 변경 후 재배포 조건을 설명했다. **검사 코드만으로 공개 서버가 생기는 것은 아니다.** 실제 HTTPS 백엔드 준비와 Vercel 변수 등록은 아직 남아 있다.

### 배운 점

프런트엔드 배포 성공과 전체 서비스 동작은 별개다. API의 실제 주소와 접근 가능 여부를 함께 확인해야 한다. `NEXT_PUBLIC_*`는 브라우저 빌드에 포함되므로 DB 비밀번호·JWT 비밀키를 넣지 않는다. 값을 바꾸면 새 빌드와 배포가 필요하다.

**검증:** 환경변수 회귀 테스트 7개 통과. 현재 설정의 배포 검사는 의도한 오류로 종료 코드 1이다. 이 결과를 배포 성공으로 처리하지 않았다. [실패 원문](logs/deployment-env.txt), [검사 테스트](../../tests/deployment-env.test.mjs)

**참고:** [Next.js 환경변수](https://nextjs.org/docs/app/guides/environment-variables), [Vercel 환경변수](https://vercel.com/docs/environment-variables)

## 이슈 2. CORS가 로컬 프런트엔드만 허용함

### 이슈

실행 중인 백엔드에 시험 origin `https://umcine-deployment.example`로 `OPTIONS /auth/login`을 보냈다. 이 주소는 실제 배포 주소가 아니라 헤더 동작을 확인하는 시험값이다.

```http
Origin: https://umcine-deployment.example
Access-Control-Request-Method: POST

HTTP/1.1 204 No Content
Access-Control-Allow-Origin: http://localhost:5173
Access-Control-Allow-Methods: GET,POST,PATCH,DELETE,OPTIONS
```

204 응답이더라도 요청 origin과 허용 origin이 다르므로 해당 origin의 브라우저 요청에는 사용할 수 없는 응답이었다.

### 원인

백엔드 `src/common/configure-app.ts`의 CORS origin이 `http://localhost:5173` 한 개로 고정돼 있었다. 프런트엔드 API 주소만 바꾸어서는 해결되지 않는다.

### 해결

백엔드에 `CORS_ORIGINS` 설정을 추가했다. 쉼표로 구분한 정확한 origin들을 허용하고, 미설정 시 기존 로컬 주소를 유지한다. 잘못된 값·와일드카드·경로·쿼리·인증 정보는 서버 시작 시 거절한다. 설정값에 끝 슬래시를 붙이지 않는다.

```dotenv
# 설명용 예시이며 실제 배포 주소가 아님
CORS_ORIGINS=http://localhost:5173,https://실제프로젝트.vercel.app
```

`*.vercel.app` 전체를 허용하지 않았다. 실제 운영 주소를 확정하면 해당 origin을 설정하고 백엔드를 재배포해야 한다.

### 배운 점

HTTP 성공 상태만으로 브라우저의 API 연결 성공을 판단할 수 없다. CORS 응답 헤더, JSON 요청의 preflight, Authorization 헤더 허용까지 실제 미들웨어로 확인해야 한다.

**검증:** DB를 사용하지 않는 Nest 테스트 앱에서 허용 origin·다른 Vercel 도메인 거절·로컬 호환성을 포함한 18개 테스트가 통과했고, 백엔드 빌드·타입 검사도 통과했다. 실행 중이던 백엔드는 변경 전 프로세스이며 실제 공개 origin의 재배포 검증은 남아 있다. [수정 전 실제 응답](backend-cors-before.json), [검증 범위·결과](backend-cors-verification.json), [테스트 원본](backend-cors-tests.json)

**참고:** [NestJS CORS](https://docs.nestjs.com/security/cors), [MDN CORS](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS)

## 이슈 3. 브라우저가 영화 목록을 기다리다 시간 초과됨

### 이슈

첫 실제 브라우저 검사는 영화 카드가 나타나지 않아 실패했다.

```text
Failed to load resource: net::ERR_NETWORK_ACCESS_DENIED
locator.waitFor: Timeout 30000ms exceeded.
Call log:
  - waiting for locator('main article').first() to be visible
```

실패한 요청은 TMDB의 `/3/movie/popular`였고, 최초 실행은 계정을 생성하기 전에 중단됐다.

### 원인

테스트를 실행한 작업 환경의 네트워크 제한이 Chrome의 외부 TMDB 요청을 차단했다. 서버가 반환한 TMDB 401이나 Vercel 장애가 아니었다. 영화 카드 대기 시간 초과는 선행 네트워크 실패의 후속 증상이었다.

### 해결

[최초 실패 JSON](browser-local-initial.json)과 [실패 로그](logs/browser-local-initial.txt)를 보존한 뒤 네트워크 접근이 가능한 권한으로 동일한 실제 브라우저 검사를 다시 실행했다. 모의 영화 데이터로 바꾸거나 앱의 인증·TLS 설정을 완화하지 않았다.

### 배운 점

시간 초과 메시지뿐 아니라 그 전에 실패한 네트워크 요청을 확인해야 한다. 검증 환경의 제한과 제품 코드의 문제를 구분하고, 실패 기록과 재실행 결과를 함께 보관하면 원인을 설명하기 쉽다.

**검증:** 재실행에서 실제 API 기반 15개 확인 항목이 통과했다. 화면 7장을 저장하고 확인했으며, 콘솔 오류·실행 오류·요청 실패는 각각 0건이었다. 생성한 시험 회원은 ID와 이메일을 함께 확인하여 로컬 DB에서 정리했고, 평점·찜은 UI에서 제거했다. [최종 브라우저 JSON](browser-local.json), [실행 로그](logs/browser-local.txt), [화면 목록](SUBMISSION.md#실제-화면)

이 검사는 로컬 프로덕션 서버에서 수행했다. 공개 배포 주소에서 같은 결과가 나왔다는 의미는 아니다.

## 이슈 4. 잠금 파일 설치 확인 중 Windows 권한 오류

### 이슈

의존성 재현성을 확인하는 오프라인 설치에서 다음 오류가 발생했다. 첫 실행이 중간에 멈추며 실행 파일 연결도 다시 준비해야 했다.

```text
Error: ERR_PNPM_PACKAGE_MANAGER_REMOVE_MODULES_DIR
Failed to remove C:\umc\umcine\node_modules\.pnpm from the modules directory:
액세스가 거부되었습니다. (os error 5)

Error: ERR_PNPM_STORE_DIR_OPEN_OPERATION_LOCK
Failed to open the store operation lock at
C:\Users\rlaxo\AppData\Local\pnpm-store-operation-locks\all-stores.lock:
액세스가 거부되었습니다. (os error 5)
```

### 원인

기존 사용자 소유의 모듈 폴더와 pnpm 저장소 잠금 파일에 작업 환경의 일반 권한으로 접근하지 못했다. Vercel 빌드 실패를 재현한 것은 아니며, pnpm 12 잠금 파일이 손상됐다고 판단하지 않았다.

### 해결

캐시에 있는 pnpm 12.6.0을 사용하고 필요한 파일 접근 권한으로 `install --frozen-lockfile --offline --ignore-scripts`를 다시 실행했다. 설치 복원과 잠금 파일 검증이 성공한 뒤 타입 검사·테스트·프로덕션 빌드를 진행했다. `package.json`에도 Node 24.x와 pnpm 12.6.0을 명시했다.

### 배운 점

설치가 중간에 중단되면 실행 파일 연결까지 복원한 후 후속 검증을 해야 한다. 로컬 권한 오류와 호스팅 플랫폼의 버전 지원 문제는 다른 문제다. 현재 Vercel 공식 문서는 pnpm 12를 지원하므로 근거 없이 버전을 낮추지 않았다.

**검증:** 설치 종료 코드 0, 타입 검사 통과, 자동 테스트 80개 통과, Next.js 프로덕션 빌드 통과. [설치 기록](logs/install.txt), [타입 검사](logs/type-check-baseline.txt), [테스트](logs/tests-baseline.txt), [빌드](logs/build.txt)

**참고:** [Vercel 패키지 매니저 지원](https://vercel.com/docs/package-managers)

## 최종 확인과 남은 조건

프런트엔드 자동 테스트 80개와 로컬 실제 브라우저 시나리오 15개, 백엔드 CORS 테스트 18개를 각각 구분해 확인했다. 두 프로젝트의 빌드·타입 검사도 통과했다.

필수미션을 최종 완료하려면 Vercel 연결, 공개 HTTPS 백엔드, 실제 origin CORS 설정, 운영 브랜치의 배포와 공개 주소 재검증이 필요하다. 최종 배포 URL과 Ready 상태는 아직 확인하지 않았으며 성공한 것으로 기록하지 않는다. [제출 상태와 기능별 결과](SUBMISSION.md)
