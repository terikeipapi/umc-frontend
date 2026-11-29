import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { validateDeploymentEnv } from "./check-deployment-env.mjs";

// Real browser/API checks. No fixtures or mocked HTTP responses are used.
// Default smoke is read-only. --full creates one isolated account and exercises writes.
// Tooling: npm install --prefix .tmp/browser-tools --no-save playwright
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const full = process.argv.includes("--full");
const base = new URL(process.env.UMCINE_BROWSER_URL || "http://localhost:5173");
const apiBase = new URL(process.env.UMCINE_API_URL || "http://localhost:3000");
const localHost = (hostname) => ["localhost", "127.0.0.1", "[::1]"].includes(hostname);
const local = localHost(base.hostname) && localHost(apiBase.hostname);
for (const address of [base, apiBase]) {
  assert.ok(!address.username && !address.password && !address.search && !address.hash, "Use service URLs without credentials, query or fragment");
  if (!local) {
    const validation = validateDeploymentEnv({ NEXT_PUBLIC_TMDB_ACCESS_TOKEN: "validation-placeholder", NEXT_PUBLIC_API_BASE_URL: address.href });
    assert.ok(validation.valid, "Deployment frontend and API must both use public HTTPS URLs");
  }
}
assert.equal(base.pathname, "/", "UMCINE_BROWSER_URL must be the application origin");
const baseURL = base.origin;
const apiURL = apiBase.href.replace(/\/+$/, "");
const target = local ? "local" : "deployment";
const output = resolve(root, "docs/week10");
const screenshotDirectory = resolve(output, "screenshots", target);
await mkdir(screenshotDirectory, { recursive: true });
const browserRequire = createRequire(resolve(root, ".tmp/browser-tools/package.json"));
const { chromium } = browserRequire("playwright");
const runId = randomBytes(6).toString("hex");
const account = { email: `week10-${runId}@example.com`, nickname: `배포${runId.slice(0, 8)}`, password: `Deploy!${randomBytes(16).toString("hex")}8A` };
const checks = [];
const screenshots = [];
const network = [];
const consoleErrors = [];
const pageErrors = [];
const failedRequests = [];
const cleanup = { members: 0, favorites: 0, ratings: 0, accountRetained: false };
let browser;
let page;
let createdMemberId;
let failure;

function safeText(value) {
  let text = String(value);
  for (const secret of Object.values(account)) text = text.split(secret).join("[REDACTED]");
  return text.replace(/https?:\/\/[^\s<>"']+/gu, (address) => {
    try { const url = new URL(address); return `${url.origin}${safePath(url.pathname)}`; }
    catch { return "[URL]"; }
  }).replace(/Bearer\s+[^\s"']+/giu, "Bearer [REDACTED]")
    .replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/gu, "[TOKEN]");
}
function safePath(path) { return path.replace(/(\/members\/(?:email|nickname)\/)[^/]+/gu, "$1[REDACTED]"); }
function record(name) { checks.push({ name, passed: true }); console.log(`PASS ${name}`); }
async function until(predicate, message) {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    if (await predicate()) return;
    await new Promise((done) => setTimeout(done, 100));
  }
  throw new Error(message);
}
async function capture(name, masks = []) {
  await page.evaluate(async () => { await document.fonts.ready; });
  await page.screenshot({ path: resolve(screenshotDirectory, name), fullPage: false, animations: "disabled", mask: [...masks, page.locator('input[type="email"], input[type="password"]')], maskColor: "#e5e7eb" });
  screenshots.push(`screenshots/${target}/${name}`);
}
async function api(path, method = "GET", body) {
  const result = await page.evaluate(async ({ apiURL, path, method, body }) => {
    const token = localStorage.getItem("umcine-access-token");
    const response = await fetch(`${apiURL}${path}`, { method, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body ? { "content-type": "application/json" } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
    return { status: response.status, body: await response.json() };
  }, { apiURL, path, method, body });
  assert.ok(result.status < 400 && result.body.isSuccess, `${method} ${path} should succeed`);
  return result.body.result;
}
const popularRequests = () => network.filter((item) => item.host === "api.themoviedb.org" && item.path === "/3/movie/popular" && item.page === "1").length;

try {
  assert.equal((await fetch(baseURL, { signal: AbortSignal.timeout(15_000) })).status, 200, "Frontend should answer HTTP 200");
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, locale: "ko-KR", timezoneId: "Asia/Seoul", deviceScaleFactor: 1 });
  page = await context.newPage();
  page.setDefaultTimeout(30_000);
  page.on("console", (message) => { if (message.type() === "error") consoleErrors.push(safeText(message.text())); });
  page.on("pageerror", (error) => pageErrors.push(safeText(error.message)));
  page.on("requestfailed", (request) => {
    const reason = request.failure()?.errorText || "unknown";
    if (reason.includes("ERR_ABORTED")) return;
    const url = new URL(request.url());
    failedRequests.push({ host: url.host, path: safePath(url.pathname), reason: safeText(reason) });
  });
  page.on("response", (response) => {
    const request = response.request();
    if (!["xhr", "fetch", "document"].includes(request.resourceType())) return;
    const url = new URL(response.url());
    network.push({ method: request.method(), host: url.host, path: safePath(url.pathname), ...(url.host === "api.themoviedb.org" ? { page: url.searchParams.get("page") } : {}), status: response.status() });
  });
  await page.goto(baseURL, { waitUntil: "networkidle" });
  await page.locator("main article").first().waitFor();
  await page.getByRole("heading", { name: "지금 인기 있는 영화", exact: true }).waitFor();
  await capture("01-popular-movies.png");
  record("홈 문구와 실제 TMDB 인기 영화 렌더링");
  const firstPageRequests = popularRequests();
  await page.getByRole("button", { name: "2페이지", exact: true }).click();
  await page.waitForURL(/page=2/);
  await until(async () => (await page.locator('[aria-label="2페이지"]').getAttribute("aria-current")) === "page", "Popular page 2 did not load");
  await page.getByRole("button", { name: "1페이지", exact: true }).click();
  await page.waitForURL(`${baseURL}/`);
  assert.equal(popularRequests(), firstPageRequests);
  record("페이지 이동 및 인기 영화 캐시 재사용");
  await page.getByRole("link", { name: "검색", exact: true }).click();
  await page.getByRole("searchbox", { name: "검색어" }).fill("1917");
  await page.getByRole("button", { name: "검색", exact: true }).click();
  await page.waitForURL(/query=1917/);
  await page.locator('section[aria-label="영화 검색 결과"] li').first().waitFor();
  await capture("02-search.png");
  const detailHref = await page.locator('section[aria-label="영화 검색 결과"] li h3 a').first().getAttribute("href");
  assert.match(detailHref, /^\/movies\/\d+$/u);
  record("1917 검색과 검색 URL 유지");
  await page.goto(`${baseURL}${detailHref}`, { waitUntil: "networkidle" });
  await page.getByRole("heading", { name: "나의 평점" }).waitFor();
  await capture("03-detail-direct.png");
  record("영화 상세 URL 직접 접근");
  const movieId = Number(detailHref.split("/").at(-1));
  await page.goto(`${baseURL}/mypage/edit?proof=week10#form`);
  await page.waitForURL(/\/login\?redirect=/);
  assert.equal(new URL(page.url()).searchParams.get("redirect"), "/mypage/edit?proof=week10#form");
  await capture("04-protected-route.png");
  record("비로그인 보호 경로 차단 및 복귀 주소 유지");
  await page.goto(`${baseURL}/signup`);
  await page.getByLabel("이메일", { exact: true }).fill(account.email);
  await page.getByRole("button", { name: "이메일 중복 확인" }).click();
  await page.getByText("사용 가능한 이메일이에요.", { exact: true }).waitFor();
  assert.ok(network.some((item) => item.host === apiBase.host && item.path.endsWith("/members/email/[REDACTED]") && item.status === 200), "Frontend should query the intended member API from the browser");
  record("회원 API 공개 조회 및 브라우저 CORS 연결");

  if (full) {
    await page.goto(`${baseURL}/signup`);
    await page.getByLabel("이메일", { exact: true }).fill(account.email);
    await page.getByRole("button", { name: "이메일 중복 확인" }).click();
    await page.getByText("사용 가능한 이메일이에요.", { exact: true }).waitFor();
    await page.getByLabel("닉네임", { exact: true }).fill(account.nickname);
    await page.getByRole("button", { name: "닉네임 중복 확인" }).click();
    await page.getByText("사용 가능한 닉네임이에요.", { exact: true }).waitFor();
    await page.getByLabel("비밀번호", { exact: true }).fill(account.password);
    await page.getByLabel("비밀번호 확인", { exact: true }).fill(account.password);
    const signupResponse = page.waitForResponse((response) => response.request().method() === "POST" && new URL(response.url()).pathname === `${apiBase.pathname.replace(/\/+$/, "")}/members`);
    await page.getByRole("button", { name: "가입하기", exact: true }).click();
    const signup = await signupResponse;
    assert.equal(signup.status(), 201);
    createdMemberId = (await signup.json()).result.memberId;
    cleanup.accountRetained = true;
    await page.getByRole("link", { name: "로그인하러 가기" }).waitFor();
    record("격리된 시험 계정 회원가입·이메일 및 닉네임 중복 확인");
    await page.goto(`${baseURL}/login?${new URLSearchParams({ redirect: "/mypage/edit" })}`);
    await page.getByLabel("이메일", { exact: true }).fill(account.email);
    await page.getByLabel("비밀번호", { exact: true }).fill(account.password);
    await page.getByRole("button", { name: "로그인", exact: true }).click();
    await page.waitForURL(`${baseURL}/mypage/edit`);
    await page.getByLabel("닉네임", { exact: true }).waitFor();
    assert.equal(await page.getByLabel("닉네임", { exact: true }).inputValue(), account.nickname);
    record("로그인 및 원래 보호 경로 복귀");
    const updatedNickname = `배포확인${runId.slice(0, 5)}`;
    await page.getByLabel("닉네임", { exact: true }).fill(updatedNickname);
    await page.getByRole("button", { name: "저장하기", exact: true }).click();
    await page.waitForURL(`${baseURL}/mypage`);
    await page.locator("dl").getByText(updatedNickname, { exact: true }).waitFor();
    await page.reload({ waitUntil: "networkidle" });
    await page.locator("dl").getByText(updatedNickname, { exact: true }).waitFor();
    record("닉네임 수정과 새로고침 후 로그인·수정값 유지");
    await page.goto(`${baseURL}${detailHref}`, { waitUntil: "networkidle" });
    const bookmark = page.locator("main button[aria-pressed]");
    await until(() => bookmark.isEnabled(), "Favorite status did not load");
    assert.equal(await bookmark.getAttribute("aria-pressed"), "false");
    await bookmark.click();
    await until(async () => (await bookmark.getAttribute("aria-pressed")) === "true", "Favorite create failed");
    assert.equal((await api(`/favorites/${movieId}`)).isFavorite, true);
    await page.getByLabel("5점", { exact: true }).check();
    await page.getByLabel("후기 (선택)", { exact: true }).fill("10주차 배포 기능 검증용 후기입니다.");
    await page.getByRole("button", { name: "평점 등록", exact: true }).click();
    await page.getByText("평점을 등록했어요.", { exact: true }).waitFor();
    await page.getByLabel("4점", { exact: true }).check();
    await page.getByRole("button", { name: "평점 수정", exact: true }).click();
    await page.getByText("평점을 수정했어요.", { exact: true }).waitFor();
    assert.equal((await api(`/members/${createdMemberId}/ratings`)).find((rating) => rating.movieId === movieId)?.score, 4);
    await capture("05-favorite-rating.png");
    record("실제 API로 찜·평점·후기 등록 및 평점 수정");
    await page.getByRole("link", { name: "마이페이지", exact: true }).click();
    await page.locator('section[aria-labelledby="favorites-heading"] article').first().waitFor();
    await capture("06-profile-favorites.png", [page.locator(".profile-details > div").first().locator("dd")]);
    record("마이페이지의 서버 찜 목록");
    await page.goto(`${baseURL}${detailHref}`, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "평점 삭제", exact: true }).click();
    await page.getByText("평점을 삭제했어요.", { exact: true }).waitFor();
    assert.equal((await api(`/members/${createdMemberId}/ratings`)).length, 0);
    await until(() => bookmark.isEnabled(), "Favorite button did not become ready");
    await bookmark.click();
    await until(async () => (await bookmark.getAttribute("aria-pressed")) === "false", "Favorite delete failed");
    assert.equal((await api("/favorites")).length, 0);
    record("평점 삭제·찜 해제");
    await page.getByRole("button", { name: "로그아웃", exact: true }).click();
    await page.waitForURL(`${baseURL}/login`);
    await page.goto(`${baseURL}/mypage`);
    await page.waitForURL(/\/login\?redirect=/);
    assert.equal(await page.evaluate(() => localStorage.getItem("umcine-access-token")), null);
    record("로그아웃·토큰 제거·보호 경로 재차단");
  }
  await page.goto(`${baseURL}/movies/abc`, { waitUntil: "networkidle" });
  await page.getByText("영화를 찾을 수 없어요.", { exact: true }).waitFor();
  await capture("07-invalid-movie.png");
  record("잘못된 영화 ID 오류 처리");
  assert.equal(pageErrors.length, 0, "No browser runtime/hydration errors");
  assert.equal(consoleErrors.length, 0, "No browser console errors");
  assert.equal(failedRequests.length, 0, "No failed requests");
  assert.ok(network.filter((item) => [apiBase.host, "api.themoviedb.org"].includes(item.host)).every((item) => item.status < 400), "Real API responses should succeed");
  record("브라우저 실행·콘솔·네트워크 오류 0건");
} catch (error) { failure = safeText(error.message); console.error(`FAIL ${failure}`); }
finally {
  // Remote test accounts remain: the public API has no member-deletion endpoint.
  // Never connect directly to a remote database or delete an existing account.
  if (createdMemberId && local) {
    try {
      process.loadEnvFile(resolve(root, "../study/.env"));
      const backendRequire = createRequire(resolve(root, "../study/package.json"));
      const { createConnection } = backendRequire("mysql2/promise");
      assert.ok(["localhost", "127.0.0.1", "::1"].includes(process.env.DB_HOST || "localhost"), "Cleanup allows only local DB");
      const connection = await createConnection({ host: process.env.DB_HOST || "localhost", port: Number(process.env.DB_PORT || 3306), user: process.env.DB_USER || "root", password: process.env.DB_PASSWORD || "", database: process.env.DB_NAME });
      try {
        await connection.beginTransaction();
        const [rows] = await connection.execute("SELECT member_id FROM member WHERE member_id = ? AND email = ? FOR UPDATE", [createdMemberId, account.email]);
        assert.equal(rows.length, 1, "Cleanup identity must match generated account");
        for (const table of ["favorite", "rating"]) {
          const [deleted] = await connection.execute(`DELETE FROM ${table} WHERE member_id = ?`, [createdMemberId]);
          cleanup[table === "favorite" ? "favorites" : "ratings"] = deleted.affectedRows;
        }
        const [deleted] = await connection.execute("DELETE FROM member WHERE member_id = ? AND email = ?", [createdMemberId, account.email]);
        assert.equal(deleted.affectedRows, 1);
        cleanup.members = 1;
        cleanup.accountRetained = false;
        await connection.commit();
      } catch (error) { await connection.rollback(); throw error; }
      finally { await connection.end(); }
    } catch (error) { failure ||= safeText(error.message); console.error(`Cleanup failed: ${safeText(error.message)}`); }
  }
  await browser?.close();
  const report = { executedAt: new Date().toISOString(), timezone: "Asia/Seoul", target, mode: full ? "full" : "read-only smoke", evidence: "Actual browser and TMDB/member HTTP requests; no fixtures", baseURL, apiURL, success: !failure, checks, screenshots, network, consoleErrors, pageErrors, failedRequests, cleanup, ...(createdMemberId ? { generatedMemberId: createdMemberId } : {}), ...(cleanup.accountRetained ? { cleanupNote: "Generated account remains because the public API has no member deletion endpoint. If a write check failed before UI cleanup, its test favorite/rating may also remain. No remote database access was attempted." } : {}), ...(failure ? { failure } : {}) };
  await writeFile(resolve(output, `browser-${target}.json`), `${JSON.stringify(report, null, 2)}\n`, "utf8");
}
if (failure) process.exitCode = 1;
