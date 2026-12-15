import dns from "node:dns/promises";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { getDecryptedSecret, getIntegrationRecord } from "./integrationsVault.ts";

export interface WebSearchResult {
  title: string;
  url: string;
  snippet: string;
  source:
    | "Wikipedia"
    | "Hacker News"
    | "Stack Overflow"
    | "GitHub"
    | "arXiv"
    | "npm"
    | "PyPI"
    | "Tavily"
    | "Brave"
    | "Web";
  publishedAt?: string;
  excerpt?: string;
  reliabilityScore?: number;
  reliabilityTier?: "Primary / Reference" | "Technical / Verified" | "Community" | "General Web";
  reliabilityReason?: string;
}

export type SearchIntent =
  | "software"
  | "ai_tool"
  | "code_repo"
  | "paper"
  | "product"
  | "tutorial"
  | "news"
  | "general";

export interface LiveSearchResponse {
  query: string;
  intent: SearchIntent;
  results: WebSearchResult[];
  errors: string[];
  conflictNotes: string[];
  cacheHit: boolean;
  fetchedAt: number;
}

export interface ResearchReportSummary {
  query: string;
  intent: SearchIntent;
  fetchedAt: number;
  totalSources: number;
  averageReliability: number;
  verifiedFindings: Array<{ claim: string; sourceTitle: string; url: string; reliabilityScore: number }>;
  conflicts: string[];
  knowledgeGaps: string[];
  sources: WebSearchResult[];
  errors: string[];
}

export interface OptionComparisonItem {
  title: string;
  url: string;
  source: WebSearchResult["source"];
  summary: string;
  pricingCue: string;
  licenseOrOpenSource: string;
  reliabilityScore: number;
  publishedAt?: string;
  pros: string[];
  caveats: string[];
}

export interface OptionComparisonReport {
  query: string;
  intent: SearchIntent;
  fetchedAt: number;
  options: OptionComparisonItem[];
  recommendations: {
    bestOverall: OptionComparisonItem | null;
    bestFree: OptionComparisonItem | null;
    bestPerformance: OptionComparisonItem | null;
    bestValue: OptionComparisonItem | null;
    bestAlternative: OptionComparisonItem | null;
  };
  conflictNotes: string[];
  errors: string[];
  disclaimer: string;
}

export interface SearchHistoryEntry {
  id: string;
  query: string;
  intent: SearchIntent;
  resultCount: number;
  searchedAt: number;
}

interface PersistedSearchHistory {
  enabled: boolean;
  items: SearchHistoryEntry[];
}

interface CacheEntry {
  expiresAt: number;
  response: Omit<LiveSearchResponse, "cacheHit">;
}

const SEARCH_CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_CACHE_ENTRIES = 80;
const searchCache = new Map<string, CacheEntry>();

const DATA_DIR = path.resolve(process.cwd(), ".aether-data");
const SEARCH_HISTORY_FILE = path.join(DATA_DIR, "search-history.json");

function loadSearchHistoryState(): PersistedSearchHistory {
  try {
    if (fs.existsSync(SEARCH_HISTORY_FILE)) {
      const raw = JSON.parse(fs.readFileSync(SEARCH_HISTORY_FILE, "utf8")) as Partial<PersistedSearchHistory>;
      return {
        enabled: typeof raw.enabled === "boolean" ? raw.enabled : true,
        items: Array.isArray(raw.items) ? raw.items.slice(0, 100) : [],
      };
    }
  } catch {
    // Ignore corrupt search history
  }
  return { enabled: true, items: [] };
}

function saveSearchHistoryState(state: PersistedSearchHistory): void {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(SEARCH_HISTORY_FILE, JSON.stringify(state, null, 2), {
      encoding: "utf8",
      mode: 0o600,
    });
  } catch {
    // Ignore read-only environments
  }
}

let searchHistoryState: PersistedSearchHistory = loadSearchHistoryState();

export function getSearchHistoryState(): PersistedSearchHistory {
  return {
    enabled: searchHistoryState.enabled,
    items: [...searchHistoryState.items],
  };
}

export function setSearchHistoryEnabled(enabled: boolean): PersistedSearchHistory {
  searchHistoryState = {
    ...searchHistoryState,
    enabled: Boolean(enabled),
  };
  saveSearchHistoryState(searchHistoryState);
  return getSearchHistoryState();
}

export function clearSearchHistory(): PersistedSearchHistory {
  searchHistoryState = {
    ...searchHistoryState,
    items: [],
  };
  saveSearchHistoryState(searchHistoryState);
  return getSearchHistoryState();
}

export function recordSearchHistory(query: string, intent: SearchIntent, resultCount: number): void {
  if (!searchHistoryState.enabled) return;
  const trimmed = query.trim();
  if (!trimmed) return;
  const filtered = searchHistoryState.items.filter(
    (item) => item.query.toLowerCase() !== trimmed.toLowerCase()
  );
  filtered.unshift({
    id: `sh-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    query: trimmed,
    intent,
    resultCount,
    searchedAt: Date.now(),
  });
  searchHistoryState = {
    ...searchHistoryState,
    items: filtered.slice(0, 100),
  };
  saveSearchHistoryState(searchHistoryState);
}

export function classifySearchIntent(query: string): SearchIntent {
  const lower = query.toLowerCase();
  if (/\b(arxiv|paper|research|study|journal|theorem|benchmark|citation)\b/.test(lower)) {
    return "paper";
  }
  if (/\b(github|repo|library|package|npm|pip|pypi|sdk|framework|typescript|python|rust)\b/.test(lower)) {
    return "code_repo";
  }
  if (/\b(ai|llm|model|chatbot|copilot|agent|voice ai|image generator)\b/.test(lower)) {
    return "ai_tool";
  }
  if (/\b(buy|price|budget|laptop|phone|gpu|hardware|monitor|product|review)\b/.test(lower)) {
    return "product";
  }
  if (/\b(best|top|compare|vs|alternative|software|app|platform|tool|ide|editor)\b/.test(lower)) {
    return "software";
  }
  if (/\b(how to|tutorial|guide|learn|course|docs|example|setup)\b/.test(lower)) {
    return "tutorial";
  }
  if (/\b(latest|news|release|update|today|2025|2026)\b/.test(lower)) {
    return "news";
  }
  return "general";
}

function stripHtmlTags(raw: string): string {
  return raw
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}

function ipv4ToInt(ip: string): number {
  const parts = ip.split(".").map(Number);
  return ((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0;
}

export function isPrivateOrBlockedIp(ip: string): boolean {
  const trimmed = ip.trim().toLowerCase();
  if (!trimmed) return true;

  if (trimmed.startsWith("::ffff:")) {
    const mapped = trimmed.slice(7);
    if (net.isIPv4(mapped)) return isPrivateOrBlockedIp(mapped);
  }

  if (net.isIPv4(trimmed)) {
    const val = ipv4ToInt(trimmed);
    const inRange = (cidrBase: string, maskBits: number) => {
      const mask = maskBits === 0 ? 0 : (~0 << (32 - maskBits)) >>> 0;
      return (val & mask) === (ipv4ToInt(cidrBase) & mask);
    };
    return (
      inRange("0.0.0.0", 8) ||
      inRange("10.0.0.0", 8) ||
      inRange("100.64.0.0", 10) ||
      inRange("127.0.0.0", 8) ||
      inRange("169.254.0.0", 16) ||
      inRange("172.16.0.0", 12) ||
      inRange("192.0.0.0", 24) ||
      inRange("192.168.0.0", 16) ||
      inRange("224.0.0.0", 4) ||
      inRange("240.0.0.0", 4)
    );
  }

  if (net.isIPv6(trimmed)) {
    if (trimmed === "::" || trimmed === "::1") return true;
    if (trimmed.startsWith("fc") || trimmed.startsWith("fd")) return true; // Unique local
    if (trimmed.startsWith("fe8") || trimmed.startsWith("fe9") || trimmed.startsWith("fea") || trimmed.startsWith("feb")) {
      return true; // Link-local fe80::/10
    }
    return false;
  }

  return true;
}

export async function validatePublicHttpUrl(
  rawUrl: string
): Promise<{ allowed: boolean; normalizedUrl?: string; reason?: string }> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { allowed: false, reason: "Invalid URL format." };
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { allowed: false, reason: "Only http and https URLs are allowed." };
  }
  if (parsed.username || parsed.password) {
    return { allowed: false, reason: "URL credentials are not allowed." };
  }

  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host === "metadata.google.internal"
  ) {
    return { allowed: false, reason: "Local or internal hostnames are blocked." };
  }

  if (net.isIP(host)) {
    if (isPrivateOrBlockedIp(host)) {
      return { allowed: false, reason: "Private or loopback IP addresses are blocked." };
    }
    return { allowed: true, normalizedUrl: parsed.toString() };
  }

  try {
    const records = await dns.lookup(host, { all: true });
    if (!records || records.length === 0) {
      return { allowed: false, reason: "Hostname could not be resolved." };
    }
    for (const rec of records) {
      if (isPrivateOrBlockedIp(rec.address)) {
        return { allowed: false, reason: "Resolved host points to a restricted network address." };
      }
    }
    return { allowed: true, normalizedUrl: parsed.toString() };
  } catch {
    return { allowed: false, reason: "Hostname resolution failed." };
  }
}

export async function fetchSafeWebpageSummary(
  rawUrl: string,
  signal?: AbortSignal
): Promise<{ ok: boolean; title?: string; excerpt?: string; reason?: string }> {
  const check = await validatePublicHttpUrl(rawUrl);
  if (!check.allowed || !check.normalizedUrl) {
    return { ok: false, reason: check.reason || "Blocked URL." };
  }

  try {
    const resp = await fetchWithTimeout(
      check.normalizedUrl,
      {
        redirect: "error",
        headers: {
          Accept: "text/html, text/plain;q=0.9",
        },
      },
      2000,
      signal
    );
    if (!resp.ok) {
      return { ok: false, reason: `HTTP ${resp.status}` };
    }
    const ctype = (resp.headers.get("content-type") ?? "").toLowerCase();
    if (!ctype.includes("text/html") && !ctype.includes("text/plain")) {
      return { ok: false, reason: "Non-text content skipped." };
    }
    const rawText = (await resp.text()).slice(0, 60000);
    const titleMatch = rawText.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const title = titleMatch ? stripHtmlTags(titleMatch[1]).slice(0, 140) : undefined;
    const cleaned = stripHtmlTags(rawText).slice(0, 380);
    return { ok: true, title, excerpt: cleaned };
  } catch (err) {
    return {
      ok: false,
      reason: err instanceof Error ? err.message : "Could not read page summary.",
    };
  }
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = 4500,
  externalSignal?: AbortSignal
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onExternalAbort = () => controller.abort();
  externalSignal?.addEventListener("abort", onExternalAbort, { once: true });
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
      headers: {
        "User-Agent": "AETHER-Assistant/3.0",
        Accept: "application/json",
        ...(init.headers ?? {}),
      },
    });
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener("abort", onExternalAbort);
  }
}

async function searchWikipedia(query: string, signal?: AbortSignal): Promise<WebSearchResult[]> {
  const url = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
    query
  )}&srlimit=4&utf8=&format=json`;
  const resp = await fetchWithTimeout(url, {}, 4500, signal);
  if (!resp.ok) throw new Error(`Wikipedia HTTP ${resp.status}`);
  const data = (await resp.json()) as {
    query?: {
      search?: Array<{ title: string; snippet: string; pageid: number; timestamp?: string }>;
    };
  };
  return (data.query?.search ?? []).map((item) => ({
    title: `${item.title} — Wikipedia`,
    url: `https://en.wikipedia.org/wiki/${encodeURIComponent(
      item.title.replace(/\s+/g, "_")
    )}`,
    snippet: stripHtmlTags(item.snippet),
    source: "Wikipedia",
    publishedAt: item.timestamp ? item.timestamp.slice(0, 10) : undefined,
  }));
}

async function searchHackerNews(query: string, signal?: AbortSignal): Promise<WebSearchResult[]> {
  const url = `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(
    query
  )}&hitsPerPage=4&tags=story`;
  const resp = await fetchWithTimeout(url, {}, 4500, signal);
  if (!resp.ok) throw new Error(`Hacker News HTTP ${resp.status}`);
  const data = (await resp.json()) as {
    hits?: Array<{
      title?: string;
      url?: string;
      objectID: string;
      points?: number;
      num_comments?: number;
      created_at?: string;
    }>;
  };
  return (data.hits ?? [])
    .filter((h) => h.title)
    .map((h) => ({
      title: h.title!,
      url: h.url || `https://news.ycombinator.com/item?id=${h.objectID}`,
      snippet: `Community discussion · ${h.points ?? 0} points · ${
        h.num_comments ?? 0
      } comments`,
      source: "Hacker News",
      publishedAt: h.created_at ? h.created_at.slice(0, 10) : undefined,
    }));
}

async function searchStackOverflow(query: string, signal?: AbortSignal): Promise<WebSearchResult[]> {
  const url = `https://api.stackexchange.com/2.3/search/advanced?order=desc&sort=relevance&q=${encodeURIComponent(
    query
  )}&site=stackoverflow&pagesize=3`;
  const resp = await fetchWithTimeout(url, {}, 4500, signal);
  if (!resp.ok) throw new Error(`Stack Overflow HTTP ${resp.status}`);
  const data = (await resp.json()) as {
    items?: Array<{
      title?: string;
      link?: string;
      is_answered?: boolean;
      score?: number;
      tags?: string[];
      last_activity_date?: number;
    }>;
  };
  return (data.items ?? [])
    .filter((i) => i.title && i.link)
    .map((i) => ({
      title: stripHtmlTags(i.title!),
      url: i.link!,
      snippet: `${i.is_answered ? "Answered" : "Question"} · Score ${
        i.score ?? 0
      } · Tags: ${(i.tags ?? []).slice(0, 4).join(", ")}`,
      source: "Stack Overflow",
      publishedAt: i.last_activity_date
        ? new Date(i.last_activity_date * 1000).toISOString().slice(0, 10)
        : undefined,
    }));
}

async function searchGitHubRepos(query: string, signal?: AbortSignal): Promise<WebSearchResult[]> {
  const url = `https://api.github.com/search/repositories?q=${encodeURIComponent(
    query
  )}&sort=stars&per_page=4`;
  const resp = await fetchWithTimeout(url, {}, 4500, signal);
  if (!resp.ok) throw new Error(`GitHub HTTP ${resp.status}`);
  const data = (await resp.json()) as {
    items?: Array<{
      full_name?: string;
      html_url?: string;
      description?: string;
      stargazers_count?: number;
      language?: string;
      license?: { spdx_id?: string };
      updated_at?: string;
    }>;
  };
  return (data.items ?? [])
    .filter((r) => r.full_name && r.html_url)
    .map((r) => ({
      title: `${r.full_name} (GitHub)`,
      url: r.html_url!,
      snippet: `${r.description || "Open-source repository"} · ${
        r.language || "Code"
      } · ${(r.stargazers_count ?? 0).toLocaleString()} stars${
        r.license?.spdx_id ? ` · License: ${r.license.spdx_id}` : ""
      }`,
      source: "GitHub",
      publishedAt: r.updated_at ? r.updated_at.slice(0, 10) : undefined,
    }));
}

async function searchArxivPapers(query: string, signal?: AbortSignal): Promise<WebSearchResult[]> {
  const url = `https://export.arxiv.org/api/query?search_query=all:${encodeURIComponent(
    query
  )}&start=0&max_results=3`;
  const resp = await fetchWithTimeout(
    url,
    { headers: { Accept: "application/atom+xml" } },
    4500,
    signal
  );
  if (!resp.ok) throw new Error(`arXiv HTTP ${resp.status}`);
  const xml = await resp.text();
  const entries = xml.match(/<entry>[\s\S]*?<\/entry>/g) ?? [];
  const results: WebSearchResult[] = [];
  for (const entryXml of entries) {
    const title = stripHtmlTags(entryXml.match(/<title[^>]*>([\s\S]*?)<\/title>/)?.[1] ?? "");
    const link = (entryXml.match(/<id>([\s\S]*?)<\/id>/)?.[1] ?? "").trim();
    const summary = stripHtmlTags(
      entryXml.match(/<summary[^>]*>([\s\S]*?)<\/summary>/)?.[1] ?? ""
    ).slice(0, 240);
    const published = (entryXml.match(/<published>([\s\S]*?)<\/published>/)?.[1] ?? "").slice(0, 10);
    if (title && /^https?:\/\//i.test(link)) {
      results.push({
        title: `${title} (arXiv)`,
        url: link,
        snippet: summary || "Research preprint on arXiv.",
        source: "arXiv",
        publishedAt: published || undefined,
      });
    }
  }
  return results;
}

async function searchNpmRegistry(query: string, signal?: AbortSignal): Promise<WebSearchResult[]> {
  const url = `https://registry.npmjs.org/-/v1/search?text=${encodeURIComponent(query)}&size=3`;
  const resp = await fetchWithTimeout(url, {}, 4000, signal);
  if (!resp.ok) throw new Error(`npm Registry HTTP ${resp.status}`);
  const data = (await resp.json()) as {
    objects?: Array<{
      package?: {
        name?: string;
        version?: string;
        description?: string;
        date?: string;
        links?: { npm?: string; homepage?: string };
      };
    }>;
  };
  return (data.objects ?? [])
    .filter((o) => o.package?.name)
    .map((o) => {
      const p = o.package!;
      return {
        title: `${p.name} v${p.version ?? "latest"} (npm)`,
        url: p.links?.npm || `https://www.npmjs.com/package/${encodeURIComponent(p.name!)}`,
        snippet: `${p.description || "npm JavaScript/TypeScript package"} · Free open registry package`,
        source: "npm",
        publishedAt: p.date ? p.date.slice(0, 10) : undefined,
      };
    });
}

async function searchPyPiPackage(query: string, signal?: AbortSignal): Promise<WebSearchResult[]> {
  const token = query
    .toLowerCase()
    .replace(/\b(python|pip|package|library|install|compare|best)\b/g, " ")
    .trim()
    .split(/\s+/)[0];
  if (!token || !/^[a-z0-9][a-z0-9._-]{1,40}$/.test(token)) return [];

  const resp = await fetchWithTimeout(
    `https://pypi.org/pypi/${encodeURIComponent(token)}/json`,
    {},
    3500,
    signal
  );
  if (resp.status === 404) return [];
  if (!resp.ok) throw new Error(`PyPI HTTP ${resp.status}`);
  const data = (await resp.json()) as {
    info?: {
      name?: string;
      version?: string;
      summary?: string;
      license?: string;
      project_url?: string;
      package_url?: string;
    };
  };
  if (!data.info?.name) return [];
  return [
    {
      title: `${data.info.name} v${data.info.version ?? "latest"} (PyPI)`,
      url: data.info.package_url || `https://pypi.org/project/${encodeURIComponent(data.info.name)}/`,
      snippet: `${data.info.summary || "Python package on PyPI"}${
        data.info.license ? ` · License: ${data.info.license}` : ""
      }`,
      source: "PyPI",
    },
  ];
}

async function searchDuckDuckGo(query: string, signal?: AbortSignal): Promise<WebSearchResult[]> {
  const url = `https://api.duckduckgo.com/?q=${encodeURIComponent(
    query
  )}&format=json&no_html=1&skip_disambig=1`;
  const resp = await fetchWithTimeout(url, {}, 4500, signal);
  if (!resp.ok) throw new Error(`DuckDuckGo HTTP ${resp.status}`);
  const data = (await resp.json()) as {
    Heading?: string;
    AbstractText?: string;
    AbstractURL?: string;
    AbstractSource?: string;
    RelatedTopics?: Array<{
      Text?: string;
      FirstURL?: string;
    }>;
  };
  const out: WebSearchResult[] = [];
  if (data.AbstractURL && (data.AbstractText || data.Heading)) {
    out.push({
      title: data.Heading || data.AbstractSource || "Reference",
      url: data.AbstractURL,
      snippet: data.AbstractText || data.Heading || "",
      source: "Web",
    });
  }
  for (const topic of data.RelatedTopics ?? []) {
    if (topic.FirstURL && topic.Text && out.length < 4) {
      out.push({
        title: topic.Text.split(" - ")[0]?.slice(0, 80) || "Web Result",
        url: topic.FirstURL,
        snippet: topic.Text,
        source: "Web",
      });
    }
  }
  return out;
}

async function searchConnectedTavily(query: string, signal?: AbortSignal): Promise<WebSearchResult[]> {
  const rec = getIntegrationRecord("tavily_search");
  const secret = getDecryptedSecret("tavily_search");
  if (!rec?.enabled || !rec.permissions.readData || !secret?.apiKey) return [];
  const resp = await fetchWithTimeout(
    "https://api.tavily.com/search",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        api_key: secret.apiKey,
        query,
        max_results: 5,
      }),
    },
    5000,
    signal
  );
  if (!resp.ok) throw new Error(`Tavily HTTP ${resp.status}`);
  const data = (await resp.json()) as {
    results?: Array<{ title?: string; url?: string; content?: string; published_date?: string }>;
  };
  return (data.results ?? [])
    .filter((r) => r.title && r.url)
    .map((r) => ({
      title: r.title!,
      url: r.url!,
      snippet: (r.content ?? "").slice(0, 260),
      source: "Tavily",
      publishedAt: r.published_date ? r.published_date.slice(0, 10) : undefined,
    }));
}

async function searchConnectedBrave(query: string, signal?: AbortSignal): Promise<WebSearchResult[]> {
  const rec = getIntegrationRecord("brave_search");
  const secret = getDecryptedSecret("brave_search");
  if (!rec?.enabled || !rec.permissions.readData || !secret?.apiKey) return [];
  const resp = await fetchWithTimeout(
    `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=5`,
    { headers: { "X-Subscription-Token": secret.apiKey } },
    5000,
    signal
  );
  if (!resp.ok) throw new Error(`Brave Search HTTP ${resp.status}`);
  const data = (await resp.json()) as {
    web?: { results?: Array<{ title?: string; url?: string; description?: string; page_age?: string }> };
  };
  return (data.web?.results ?? [])
    .filter((r) => r.title && r.url)
    .map((r) => ({
      title: r.title!,
      url: r.url!,
      snippet: (r.description ?? "").slice(0, 260),
      source: "Brave",
      publishedAt: r.page_age ? r.page_age.slice(0, 10) : undefined,
    }));
}

export function scoreSourceReliability(
  url: string,
  source: WebSearchResult["source"]
): {
  score: number;
  tier: NonNullable<WebSearchResult["reliabilityTier"]>;
  reason: string;
} {
  let hostname = "";
  try {
    hostname = new URL(url).hostname.toLowerCase();
  } catch {
    hostname = "";
  }

  if (
    source === "arXiv" ||
    /\.(edu|gov|ac\.[a-z]{2})$/.test(hostname) ||
    /(arxiv\.org|nature\.com|ieee\.org|acm\.org|nih\.gov|w3\.org|rfc-editor\.org)/.test(hostname)
  ) {
    return {
      score: 94,
      tier: "Primary / Reference",
      reason: "Academic, standards, or official institutional domain",
    };
  }
  if (
    source === "Wikipedia" ||
    /(wikipedia\.org|developer\.mozilla\.org|nodejs\.org|typescriptlang\.org|react\.dev|docs\.python\.org)/.test(
      hostname
    )
  ) {
    return {
      score: 88,
      tier: "Primary / Reference",
      reason: "Official documentation or peer-reviewed reference source",
    };
  }
  if (
    source === "GitHub" ||
    source === "Stack Overflow" ||
    source === "npm" ||
    source === "PyPI" ||
    /(github\.com|stackoverflow\.com|npmjs\.com|pypi\.org)/.test(hostname)
  ) {
    return {
      score: 82,
      tier: "Technical / Verified",
      reason: "Engineering repository, package registry, or technical Q&A source",
    };
  }
  if (source === "Tavily" || source === "Brave") {
    return {
      score: 76,
      tier: "Technical / Verified",
      reason: "Indexed live web search engine snippet",
    };
  }
  if (source === "Hacker News") {
    return {
      score: 68,
      tier: "Community",
      reason: "Community discussion thread; cross-check linked primary sources",
    };
  }
  return {
    score: 62,
    tier: "General Web",
    reason: "General web source; verify claims directly at URL",
  };
}

export function detectSourceConflicts(results: WebSearchResult[]): string[] {
  const notes: string[] = [];
  const yearMentions = new Map<string, number>();
  let positiveSignals = 0;
  let negativeSignals = 0;

  for (const r of results) {
    const years = `${r.snippet} ${r.publishedAt ?? ""}`.match(/\b(201[89]|202[0-9])\b/g) ?? [];
    for (const y of years) {
      yearMentions.set(y, (yearMentions.get(y) ?? 0) + 1);
    }
    const lower = `${r.title} ${r.snippet}`.toLowerCase();
    if (/\b(deprecated|discontinued|failed|vulnerable|warning|broken|outdated)\b/.test(lower)) {
      negativeSignals++;
    }
    if (/\b(recommended|stable|official|verified|production|standard)\b/.test(lower)) {
      positiveSignals++;
    }
  }

  if (yearMentions.size >= 3) {
    notes.push(
      `Sources reference multiple timelines (${[...yearMentions.keys()].sort().join(", ")}); verify dates on cited links.`
    );
  }
  if (positiveSignals > 0 && negativeSignals > 0) {
    notes.push(
      "Sources contain mixed recommendations and deprecation/warning signals; check version compatibility before acting."
    );
  }
  return notes;
}

export function buildStructuredResearchReport(response: LiveSearchResponse): ResearchReportSummary {
  const scored = response.results
    .map((item) => {
      if (item.reliabilityScore !== undefined && item.reliabilityTier) {
        return item;
      }
      const rel = scoreSourceReliability(item.url, item.source);
      return {
        ...item,
        reliabilityScore: rel.score,
        reliabilityTier: rel.tier,
        reliabilityReason: rel.reason,
      };
    })
    .sort((a, b) => (b.reliabilityScore ?? 0) - (a.reliabilityScore ?? 0));

  const avg =
    scored.length > 0
      ? Math.round(
          scored.reduce((acc, s) => acc + (s.reliabilityScore ?? 60), 0) / scored.length
        )
      : 0;

  const gaps: string[] = [];
  if (scored.length === 0) {
    gaps.push("No external search results were returned; offline or provider-unreachable state.");
  } else {
    if (!scored.some((s) => (s.reliabilityScore ?? 0) >= 85)) {
      gaps.push("No primary/official documentation domain appeared in top results; verify against official docs.");
    }
    if (scored.length < 3) {
      gaps.push("Limited number of independent sources found for cross-verification.");
    }
  }

  return {
    query: response.query,
    intent: response.intent,
    fetchedAt: response.fetchedAt,
    totalSources: scored.length,
    averageReliability: avg,
    verifiedFindings: scored.slice(0, 6).map((s) => ({
      claim: s.snippet || s.title,
      sourceTitle: s.title,
      url: s.url,
      reliabilityScore: s.reliabilityScore ?? 60,
    })),
    conflicts: response.conflictNotes,
    knowledgeGaps: gaps,
    sources: scored,
    errors: response.errors,
  };
}

function extractOptionFromResult(res: WebSearchResult): OptionComparisonItem {
  const text = `${res.title} ${res.snippet} ${res.excerpt ?? ""}`.toLowerCase();
  const isOpenSource =
    res.source === "GitHub" ||
    res.source === "npm" ||
    res.source === "PyPI" ||
    /\b(open[- ]source|mit|apache|gpl|bsd|apache-2\.0)\b/.test(text);

  let pricingCue = "Not listed in retrieved sources";
  if (/\bfree\b|\bopen[- ]source\b|\bcommunity edition\b/.test(text) || res.source === "GitHub" || res.source === "npm" || res.source === "PyPI") {
    pricingCue = "Free / Open-source cue found in source";
  } else if (/\bfreemium\b|\bpaid\b|\bpricing\b|\bsubscription\b|\benterprise\b/.test(text)) {
    pricingCue = "Commercial / paid tier mentioned (check official site)";
  }

  const licenseMatch = `${res.snippet}`.match(/License:\s*([A-Za-z0-9._-]+)/i);
  const licenseOrOpenSource = licenseMatch
    ? licenseMatch[1]
    : isOpenSource
    ? "Open-source / Public package"
    : "Check source page";

  const pros: string[] = [
    `Retrieved from ${res.source} (${res.reliabilityTier ?? "Web"} · reliability ${res.reliabilityScore ?? 65}/100)`,
  ];
  if (/\bfast|lightweight|performance|low[- ]latency|efficient|rust|c\+\+\b/.test(text)) {
    pros.push("Performance or efficiency emphasized in source description");
  }
  if (/\bpopular|stars|official|verified|documented|answered\b/.test(text)) {
    pros.push("Community adoption or documentation signal present");
  }

  const caveats: string[] = [];
  if (/\bdeprecated|outdated|archived|beta|experimental\b/.test(text)) {
    caveats.push("Contains beta, experimental, or deprecation cue — verify latest release");
  } else {
    caveats.push("Verify exact pricing, system requirements, and version compatibility at link");
  }

  return {
    title: res.title,
    url: res.url,
    source: res.source,
    summary: res.excerpt ? `${res.snippet} — ${res.excerpt.slice(0, 160)}` : res.snippet,
    pricingCue,
    licenseOrOpenSource,
    reliabilityScore: res.reliabilityScore ?? 65,
    publishedAt: res.publishedAt,
    pros,
    caveats,
  };
}

export async function compareAndRecommendOptions(
  rawQuery: string,
  options?: { deepRead?: boolean; signal?: AbortSignal }
): Promise<OptionComparisonReport> {
  const live = await performLiveWebSearch(rawQuery, options?.signal);
  let results = [...live.results];

  if (options?.deepRead && results.length > 0) {
    const topTargets = results.slice(0, 3);
    const summaries = await Promise.all(
      topTargets.map((r) => fetchSafeWebpageSummary(r.url, options.signal))
    );
    results = results.map((r, idx) => {
      if (idx < summaries.length && summaries[idx].ok && summaries[idx].excerpt) {
        return { ...r, excerpt: summaries[idx].excerpt };
      }
      return r;
    });
  }

  const items = results.slice(0, 8).map(extractOptionFromResult);
  const bestOverall = items[0] ?? null;

  const bestFree =
    items.find((o) => /free|open-source/i.test(o.pricingCue)) ??
    items.find((o) => o.url !== bestOverall?.url) ??
    bestOverall;

  const bestPerformance =
    items.find((o) =>
      o.pros.some((p) => /performance/i.test(p)) ||
      /\b(fast|speed|lightweight|benchmark|rust|native)\b/i.test(o.summary)
    ) ??
    items[1] ??
    bestOverall;

  const bestValue =
    items.find(
      (o) =>
        o.url !== bestOverall?.url &&
        (/free|open-source|adoption/i.test(o.pricingCue) || o.reliabilityScore >= 80)
    ) ??
    items[1] ??
    bestOverall;

  const usedUrls = new Set(
    [bestOverall?.url, bestFree?.url, bestPerformance?.url, bestValue?.url].filter(Boolean)
  );
  const bestAlternative =
    items.find((o) => !usedUrls.has(o.url)) ??
    items.find((o) => o.url !== bestOverall?.url) ??
    null;

  return {
    query: live.query,
    intent: live.intent,
    fetchedAt: live.fetchedAt,
    options: items,
    recommendations: {
      bestOverall,
      bestFree,
      bestPerformance,
      bestValue,
      bestAlternative,
    },
    conflictNotes: live.conflictNotes,
    errors: live.errors,
    disclaimer:
      "Comparisons rely strictly on retrieved public sources without fabricating prices, specs, or ratings. Verify current pricing and terms on official sites.",
  };
}

export async function performLiveWebSearch(
  rawQuery: string,
  signal?: AbortSignal
): Promise<LiveSearchResponse> {
  const query = rawQuery.trim();
  const intent = classifySearchIntent(query);

  if (!query) {
    return {
      query: "",
      intent,
      results: [],
      errors: ["Search query cannot be empty."],
      conflictNotes: [],
      cacheHit: false,
      fetchedAt: Date.now(),
    };
  }

  const cacheKey = query.toLowerCase();
  const cached = searchCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    recordSearchHistory(query, intent, cached.response.results.length);
    return {
      ...cached.response,
      cacheHit: true,
    };
  }

  const providers: Array<Promise<WebSearchResult[]>> = [
    searchConnectedTavily(query, signal),
    searchConnectedBrave(query, signal),
    searchDuckDuckGo(query, signal),
    searchWikipedia(query, signal),
    searchHackerNews(query, signal),
    searchStackOverflow(query, signal),
    searchGitHubRepos(query, signal),
    searchNpmRegistry(query, signal),
  ];

  if (intent === "paper" || intent === "ai_tool" || intent === "general") {
    providers.push(searchArxivPapers(query, signal));
  }
  if (intent === "code_repo" || /\b(python|pip)\b/i.test(query)) {
    providers.push(searchPyPiPackage(query, signal));
  }

  const settled = await Promise.allSettled(providers);

  const combined: WebSearchResult[] = [];
  const errors: string[] = [];
  const seenUrls = new Set<string>();

  for (const outcome of settled) {
    if (outcome.status === "fulfilled") {
      for (const item of outcome.value) {
        if (!seenUrls.has(item.url) && /^https?:\/\//i.test(item.url)) {
          seenUrls.add(item.url);
          const rel = scoreSourceReliability(item.url, item.source);
          combined.push({
            ...item,
            reliabilityScore: rel.score,
            reliabilityTier: rel.tier,
            reliabilityReason: rel.reason,
          });
        }
      }
    } else {
      errors.push(
        outcome.reason instanceof Error
          ? outcome.reason.message
          : "Search provider unavailable"
      );
    }
  }

  const limited = combined
    .sort((a, b) => (b.reliabilityScore ?? 0) - (a.reliabilityScore ?? 0))
    .slice(0, 12);
  const conflictNotes = detectSourceConflicts(limited);
  const response: Omit<LiveSearchResponse, "cacheHit"> = {
    query,
    intent,
    results: limited,
    errors,
    conflictNotes,
    fetchedAt: Date.now(),
  };

  if (limited.length > 0) {
    if (searchCache.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = searchCache.keys().next().value;
      if (oldestKey) searchCache.delete(oldestKey);
    }
    searchCache.set(cacheKey, {
      expiresAt: Date.now() + SEARCH_CACHE_TTL_MS,
      response,
    });
  }

  recordSearchHistory(query, intent, limited.length);

  return {
    ...response,
    cacheHit: false,
  };
}
