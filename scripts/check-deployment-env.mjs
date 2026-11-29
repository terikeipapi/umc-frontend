import { existsSync } from "node:fs";
import { isIP } from "node:net";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

function isPublicIpv4(hostname) {
  const [a, b, c] = hostname.split(".").map(Number);
  return !(
    a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0 && (c === 0 || c === 2)) ||
    (a === 198 && (b === 18 || b === 19)) ||
    (a === 198 && b === 51 && c === 100) ||
    (a === 203 && b === 0 && c === 113)
  );
}

function isPublicIpv6(hostname) {
  const [left, right] = hostname.split("::");
  const prefix = left ? left.split(":") : [];
  const suffix = right ? right.split(":") : [];
  const groups = right === undefined
    ? prefix
    : [...prefix, ...Array(8 - prefix.length - suffix.length).fill("0"), ...suffix];
  const address = groups.reduce((value, group) => (value << 16n) | BigInt(`0x${group}`), 0n);

  // WHATWG URL normalizes IPv4-mapped literals to hexadecimal IPv6 notation.
  if ((address >> 32n) === 0xffffn) {
    const ipv4 = [24n, 16n, 8n, 0n].map((shift) => Number((address >> shift) & 255n)).join(".");
    return isPublicIpv4(ipv4);
  }
  // Global unicast is 2000::/3; documentation addresses are not reachable.
  return (address >> 125n) === 1n && (address >> 96n) !== 0x20010db8n;
}

function isPublicHostname(hostname) {
  const host = hostname.replace(/^\[|\]$/g, "").replace(/\.$/, "").toLowerCase();
  const ipVersion = isIP(host);
  if (ipVersion === 4) return isPublicIpv4(host);
  if (ipVersion === 6) return isPublicIpv6(host);
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local")) return false;
  // Reject single-label intranet names and invalid DNS labels without DNS/network access.
  return host.includes(".") && host.length <= 253 && host.split(".").every((label) =>
    label.length <= 63 && /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(label),
  );
}

/** Validate configuration only; never return environment values or make network calls. */
export function validateDeploymentEnv(environment) {
  const errors = [];
  if (!environment.NEXT_PUBLIC_TMDB_ACCESS_TOKEN?.trim() && !environment.NEXT_PUBLIC_TMDB_API_KEY?.trim()) {
    errors.push("NEXT_PUBLIC_TMDB_ACCESS_TOKEN 또는 NEXT_PUBLIC_TMDB_API_KEY 중 하나를 설정해 주세요.");
  }

  const apiBase = environment.NEXT_PUBLIC_API_BASE_URL?.trim();
  if (!apiBase) {
    errors.push("NEXT_PUBLIC_API_BASE_URL에 외부에서 접근 가능한 HTTPS 회원 API 주소를 설정해 주세요.");
  } else {
    let valid = false;
    try {
      const url = new URL(apiBase);
      valid = /^https:\/\//i.test(apiBase) && !/[\u0000-\u0020\\]/.test(apiBase) &&
        !apiBase.slice(apiBase.indexOf("://") + 3).split("/")[0].includes("@") &&
        url.protocol === "https:" && !url.username && !url.password &&
        !url.search && !url.hash && !apiBase.includes("?") && !apiBase.includes("#") &&
        isPublicHostname(url.hostname);
    } catch {
      // The URL parser can include its input in errors; do not expose that input.
    }
    if (!valid) {
      errors.push("NEXT_PUBLIC_API_BASE_URL은 공개 HTTPS 주소여야 합니다. localhost·사설/루프백 IP·.local·사용자 인증 정보·쿼리·해시를 사용할 수 없습니다.");
    }
  }

  return { valid: errors.length === 0, errors };
}

function main() {
  const args = process.argv.slice(2);
  if (args.some((argument) => argument !== "--deployment")) {
    console.error("사용법: node scripts/check-deployment-env.mjs [--deployment]");
    return 2;
  }
  const explicitDeployment = args.includes("--deployment");
  if (!explicitDeployment && process.env.VERCEL !== "1") {
    console.log("로컬 빌드: 배포 환경 검사를 생략합니다. 배포 설정 확인은 --deployment로 실행하세요.");
    return 0;
  }
  if (explicitDeployment) {
    // loadEnvFile preserves existing shell values. Loading local first also gives
    // it precedence over .env, matching the files relevant to this explicit check.
    for (const filename of [".env.local", ".env"]) {
      const path = resolve(filename);
      if (!existsSync(path)) continue;
      try {
        process.loadEnvFile(path);
      } catch {
        console.error("로컬 환경 파일을 읽지 못했습니다. 파일 접근 권한과 형식을 확인해 주세요.");
        return 1;
      }
    }
  }
  const result = validateDeploymentEnv(process.env);
  if (!result.valid) {
    console.error("배포 환경 검사 실패:");
    for (const error of result.errors) console.error(`- ${error}`);
    console.error("Vercel의 Production/Preview 환경변수를 수정한 뒤 다시 빌드하고 재배포해 주세요. NEXT_PUBLIC_* 값은 빌드 시 고정됩니다.");
    return 1;
  }
  console.log("배포 환경 검사 통과: TMDB 인증과 공개 HTTPS 회원 API 설정을 확인했습니다. 실제 서버 연결은 별도로 검증해 주세요.");
  return 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  process.exitCode = main();
}
