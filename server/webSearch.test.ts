import test from "node:test";
import assert from "node:assert/strict";
import JSZip from "jszip";
import {
  classifySearchIntent,
  clearSearchHistory,
  getSearchHistoryState,
  isPrivateOrBlockedIp,
  recordSearchHistory,
  setSearchHistoryEnabled,
  validatePublicHttpUrl,
} from "./webSearch.ts";
import { buildFullGithubSourceZipBuffer } from "./githubExport.ts";

test("SSRF URL guard blocks localhost, loopback, metadata, private CIDRs, and non-HTTP schemes", async () => {
  const blockedTargets = [
    "http://127.0.0.1:3000/api/health",
    "http://localhost:3000",
    "http://169.254.169.254/latest/meta-data/",
    "http://10.0.0.5/admin",
    "http://172.16.4.2/secret",
    "http://192.168.1.10/",
    "http://[::1]:8080/",
    "file:///etc/passwd",
  ];

  for (const target of blockedTargets) {
    const check = await validatePublicHttpUrl(target);
    assert.equal(check.allowed, false, `Expected blocked URL: ${target}`);
  }

  assert.equal(isPrivateOrBlockedIp("127.0.0.1"), true);
  assert.equal(isPrivateOrBlockedIp("169.254.169.254"), true);
  assert.equal(isPrivateOrBlockedIp("8.8.8.8"), false);
});

test("Intent classifier categorizes research papers, repos, software, AI tools, and products", () => {
  assert.equal(classifySearchIntent("attention mechanism arxiv paper study"), "paper");
  assert.equal(classifySearchIntent("best typescript github library npm package"), "code_repo");
  assert.equal(classifySearchIntent("best open source ai agent model"), "ai_tool");
  assert.equal(classifySearchIntent("compare vs code vs zed editor software"), "software");
  assert.equal(classifySearchIntent("best budget laptop review"), "product");
});

test("Search history supports recording, toggling off, and clearing cleanly", () => {
  const original = getSearchHistoryState();
  try {
    setSearchHistoryEnabled(true);
    clearSearchHistory();
    recordSearchHistory("typescript 5.8 release notes", "news", 4);
    assert.equal(getSearchHistoryState().items.length, 1);

    setSearchHistoryEnabled(false);
    recordSearchHistory("should not record when disabled", "general", 2);
    assert.equal(getSearchHistoryState().items.length, 1);

    clearSearchHistory();
    assert.equal(getSearchHistoryState().items.length, 0);
  } finally {
    clearSearchHistory();
    setSearchHistoryEnabled(original.enabled);
  }
});

test("Full GitHub source ZIP packages clean project source and excludes secrets/runtime data", async () => {
  const { buffer, files } = await buildFullGithubSourceZipBuffer();
  assert.ok(buffer.byteLength > 10_000);
  assert.ok(files.includes("package.json"));
  assert.ok(files.includes("server.ts"));
  assert.ok(files.includes("GITHUB_EXPORT_README.md"));
  assert.ok(files.some((f) => f === "src/App.tsx"));

  const zip = await JSZip.loadAsync(buffer);
  const zipPaths = Object.keys(zip.files);
  assert.ok(zipPaths.includes("package.json"));
  assert.ok(!zipPaths.includes(".env"));
  assert.ok(!zipPaths.some((p) => p.startsWith(".aether-data/")));
  assert.ok(!zipPaths.some((p) => p.startsWith(".aether-vault/")));
  assert.ok(!zipPaths.some((p) => p.startsWith("node_modules/")));
});
