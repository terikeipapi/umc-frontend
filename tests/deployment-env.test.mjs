import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { validateDeploymentEnv } from "../scripts/check-deployment-env.mjs";

const script = fileURLToPath(new URL("../scripts/check-deployment-env.mjs", import.meta.url));
const validEnvironment = {
  NEXT_PUBLIC_TMDB_ACCESS_TOKEN: "offline-test-token",
  NEXT_PUBLIC_API_BASE_URL: "https://api.umcine.com/v1/",
};

test("deployment accepts token or API key with a public HTTPS API path", () => {
  assert.deepEqual(validateDeploymentEnv(validEnvironment), { valid: true, errors: [] });
  assert.equal(validateDeploymentEnv({
    NEXT_PUBLIC_TMDB_API_KEY: "offline-test-key",
    NEXT_PUBLIC_API_BASE_URL: " https://api.umcine.com:8443/member-api/ ",
  }).valid, true);
  for (const host of ["8.8.8.8", "[2001:4860:4860::8888]", "[::ffff:8.8.8.8]"]) {
    assert.equal(validateDeploymentEnv({ ...validEnvironment, NEXT_PUBLIC_API_BASE_URL: `https://${host}/api` }).valid, true);
  }
});

test("deployment reports missing credentials and member API without returning values", () => {
  const result = validateDeploymentEnv({ NEXT_PUBLIC_TMDB_ACCESS_TOKEN: "  " });
  assert.equal(result.valid, false);
  assert.equal(result.errors.length, 2);
  assert.match(result.errors[0], /NEXT_PUBLIC_TMDB_ACCESS_TOKEN/);
  assert.match(result.errors[1], /NEXT_PUBLIC_API_BASE_URL/);
});

test("deployment rejects insecure, malformed, local, private, and metadata-bearing API URLs", () => {
  const invalidUrls = [
    "not-a-url", "https:api.umcine.com", "https:/api.umcine.com", "https://api.umc\nine.com",
    "https://api.umcine.com\\api", "http://api.umcine.com", "ftp://api.umcine.com", "https://localhost",
    "https://localhost.", "https://api.localhost", "https://api.localhost.",
    "https://api.local", "https://api.local.", "https://intranet", "https://bad_name.umcine.com",
    "https://127.0.0.1", "https://127.12.0.4", "https://127.1", "https://2130706433",
    "https://0.0.0.0", "https://10.20.30.40", "https://172.16.0.1", "https://172.31.255.255",
    "https://192.168.1.1", "https://169.254.169.254", "https://100.64.0.1", "https://224.0.0.1",
    "https://[::]", "https://[::1]", "https://[fc00::1]", "https://[fd12::1]", "https://[fe80::1]",
    "https://[fec0::1]", "https://[ff02::1]", "https://[::ffff:127.0.0.1]",
    "https://[::ffff:192.168.1.1]", "https://[2001:db8::1]",
    "https://user:password@api.umcine.com", "https://@api.umcine.com", "https://api.umcine.com?secret=value",
    "https://api.umcine.com#fragment", "https://api.umcine.com?", "https://api.umcine.com#",
  ];
  for (const value of invalidUrls) {
    const result = validateDeploymentEnv({ ...validEnvironment, NEXT_PUBLIC_API_BASE_URL: value });
    assert.equal(result.valid, false, `should reject ${value}`);
    assert.equal(result.errors.length, 1);
    assert.ok(!JSON.stringify(result).includes("offline-test-token"));
    assert.ok(!JSON.stringify(result).includes(value));
  }
});

function runCli(directory, environment = {}, args = []) {
  // Deliberately do not inherit deployment variables or credentials from the host.
  const env = {
    SystemRoot: process.env.SystemRoot,
    PATH: process.env.PATH,
    TEMP: process.env.TEMP,
    ...environment,
  };
  return spawnSync(process.execPath, [script, ...args], { cwd: directory, env, encoding: "utf8" });
}

function withTemporaryDirectory(callback) {
  const directory = mkdtempSync(join(tmpdir(), "umcine-deployment-env-"));
  try {
    callback(directory);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

test("local build skips checks and does not load .env files", () => {
  withTemporaryDirectory((directory) => {
    writeFileSync(join(directory, ".env.local"), "VERCEL=1\n");
    const result = runCli(directory);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /생략/);
  });
});

test("Vercel build uses supplied variables without reading local files", () => {
  withTemporaryDirectory((directory) => {
    writeFileSync(join(directory, ".env.local"), "NEXT_PUBLIC_TMDB_ACCESS_TOKEN=offline-file-token\nNEXT_PUBLIC_API_BASE_URL=https://api.umcine.com\n");
    const result = runCli(directory, { VERCEL: "1" });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /NEXT_PUBLIC_TMDB_ACCESS_TOKEN/);
    assert.match(result.stderr, /NEXT_PUBLIC_API_BASE_URL/);
    assert.ok(!result.stderr.includes("offline-file-token"));
  });
});

test("explicit deployment check loads .env.local before .env and prints no values", () => {
  withTemporaryDirectory((directory) => {
    writeFileSync(join(directory, ".env.local"), "NEXT_PUBLIC_TMDB_ACCESS_TOKEN=offline-local-token\nNEXT_PUBLIC_API_BASE_URL=https://api.umcine.com/v1/\n");
    writeFileSync(join(directory, ".env"), "NEXT_PUBLIC_API_BASE_URL=http://localhost:3000\n");
    const result = runCli(directory, {}, ["--deployment"]);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /검사 통과/);
    assert.ok(!result.stdout.includes("offline-local-token"));
    assert.ok(!result.stdout.includes("api.umcine.com"));
  });
});

test("explicit deployment check preserves shell precedence and sanitizes failures", () => {
  withTemporaryDirectory((directory) => {
    writeFileSync(join(directory, ".env.local"), "NEXT_PUBLIC_TMDB_ACCESS_TOKEN=offline-local-token\nNEXT_PUBLIC_API_BASE_URL=https://api.umcine.com\n");
    const result = runCli(directory, { NEXT_PUBLIC_API_BASE_URL: "http://localhost:3000/private-secret" }, ["--deployment"]);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /NEXT_PUBLIC_API_BASE_URL/);
    assert.match(result.stderr, /다시 빌드/);
    assert.ok(!result.stderr.includes("offline-local-token"));
    assert.ok(!result.stderr.includes("private-secret"));
    assert.ok(!result.stderr.includes("http://localhost:3000"));
  });
});
