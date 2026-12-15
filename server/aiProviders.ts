import { getAiClient, getGeminiApiKey } from "./gemini.ts";
import { getDecryptedSecret, getIntegrationRecord, listIntegrations } from "./integrationsVault.ts";
import { executeStructuredProviderTurn, resolveModelCandidates } from "./modelRouter.ts";
import { performLiveWebSearch, type WebSearchResult } from "./webSearch.ts";

export type ProviderMode =
  | "online-gemini"
  | "online-openai"
  | "online-claude"
  | "online-multi"
  | "online-opensource"
  | "online-web-fallback"
  | "offline-builtin";

export interface ProviderStatus {
  mode: ProviderMode;
  online: boolean;
  activeProvider: string;
  modelLabel: string;
  configuredProviders: {
    gemini: boolean;
    openai: boolean;
    anthropic: boolean;
    openrouter: boolean;
    groq: boolean;
    mistral: boolean;
    deepseek: boolean;
    ollama: boolean;
    opensource_llm: boolean;
  };
  capabilities: {
    chat: boolean;
    deepThinking: boolean;
    webSearch: boolean;
    vision: boolean;
    tts: boolean;
    imageGeneration: boolean;
  };
}

export function getOpenAiApiKey(): string | undefined {
  const vaultSecret = getDecryptedSecret("openai");
  if (vaultSecret?.apiKey) return vaultSecret.apiKey;
  const key = process.env.OPENAI_API_KEY?.trim();
  if (!key || key === "MY_OPENAI_API_KEY") return undefined;
  return key;
}

export function getProviderHealth(): ProviderStatus {
  const all = listIntegrations();
  const isReady = (id: string) => {
    const rec = all.find((x) => x.id === id);
    return Boolean(rec?.connected && rec?.enabled);
  };

  const configuredProviders = {
    gemini: isReady("gemini"),
    openai: isReady("openai"),
    anthropic: isReady("anthropic"),
    openrouter: isReady("openrouter"),
    groq: isReady("groq"),
    mistral: isReady("mistral"),
    deepseek: isReady("deepseek"),
    ollama: isReady("ollama"),
    opensource_llm: isReady("opensource_llm"),
  };

  const activeList = Object.entries(configuredProviders)
    .filter(([, v]) => v)
    .map(([k]) => k);

  if (activeList.length > 0) {
    const primary = activeList[0];
    const mode: ProviderMode =
      primary === "gemini"
        ? "online-gemini"
        : primary === "openai"
        ? "online-openai"
        : primary === "anthropic"
        ? "online-claude"
        : activeList.length > 1
        ? "online-multi"
        : "online-opensource";

    return {
      mode,
      online: true,
      activeProvider: primary,
      modelLabel: "AETHER",
      configuredProviders,
      capabilities: {
        chat: true,
        deepThinking:
          configuredProviders.gemini ||
          configuredProviders.anthropic ||
          configuredProviders.deepseek,
        webSearch: true,
        vision:
          configuredProviders.gemini ||
          configuredProviders.openai ||
          configuredProviders.anthropic,
        tts: true,
        imageGeneration: configuredProviders.gemini || configuredProviders.openai,
      },
    };
  }

  return {
    mode: "offline-builtin",
    online: false,
    activeProvider: "builtin",
    modelLabel: "AETHER",
    configuredProviders,
    capabilities: {
      chat: true,
      deepThinking: false,
      webSearch: true,
      vision: false,
      tts: false,
      imageGeneration: false,
    },
  };
}

export function formatFriendlyAiError(err: unknown): {
  status: number;
  friendlyMessage: string;
  isQuotaOrAuth: boolean;
} {
  const raw = err instanceof Error ? err.message : String(err);
  if (/429|RESOURCE_EXHAUSTED|rate limit|quota/i.test(raw)) {
    return {
      status: 429,
      friendlyMessage:
        "The connected AI service reached its usage limit for this request.",
      isQuotaOrAuth: true,
    };
  }
  if (/401|403|API_KEY_INVALID|PERMISSION_DENIED|invalid x-api-key|incorrect api key/i.test(raw)) {
    return {
      status: 403,
      friendlyMessage:
        "The configured API key is invalid or lacks permission for this service.",
      isQuotaOrAuth: true,
    };
  }
  return {
    status: 500,
    friendlyMessage: raw.length > 220 ? `${raw.slice(0, 220)}...` : raw,
    isQuotaOrAuth: false,
  };
}

export async function runLiveSearchWithSynthesis(query: string): Promise<{
  query: string;
  results: WebSearchResult[];
  conflictNotes: string[];
  cacheHit: boolean;
  summary: string;
  providerMode: ProviderMode;
  modelLabel: string;
  warning?: string;
}> {
  const live = await performLiveWebSearch(query);

  if (live.results.length === 0) {
    return {
      query: live.query,
      results: [],
      conflictNotes: [],
      cacheHit: live.cacheHit,
      summary: "",
      providerMode: getGeminiApiKey() ? "online-gemini" : "offline-builtin",
      modelLabel: "AETHER",
      warning:
        live.errors.length > 0
          ? `Live search providers could not be reached (${live.errors[0]}). Please retry.`
          : "No matching web results were found for this query.",
    };
  }

  const contextLines = live.results
    .map(
      (r, i) =>
        `[${i + 1}] ${r.title} (${r.source})\nURL: ${r.url}\nSnippet: ${r.snippet}`
    )
    .join("\n\n");

  const prompt = [
    `User Query: "${live.query}"`,
    "",
    "Retrieved Internet Results:",
    contextLines,
    live.conflictNotes.length > 0 ? `\nNotes: ${live.conflictNotes.join(" ")}` : "",
    "",
    "You are AETHER. Synthesize verified facts clearly using the retrieved internet results above, highlight source agreement or disagreements honestly, and include clickable Markdown links to real sources only.",
  ].join("\n");

  const routing = resolveModelCandidates({
    hasImages: false,
    needsDeepThinking: false,
    isCoding: false,
    forceOffline: false,
  });

  const geminiRec = getIntegrationRecord("gemini");
  if (getGeminiApiKey() && (geminiRec?.enabled ?? true)) {
    try {
      const ai = getAiClient();
      const resp = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: prompt,
      });

      if (resp.text && resp.text.trim()) {
        return {
          query: live.query,
          results: live.results,
          conflictNotes: live.conflictNotes,
          cacheHit: live.cacheHit,
          summary: resp.text.trim(),
          providerMode: "online-gemini",
          modelLabel: "AETHER",
        };
      }
    } catch {
      // Fall through to connected non-Gemini providers or raw snippet summary
    }
  }

  for (const cand of routing.candidates.filter((c) => c.provider !== "gemini")) {
    try {
      const summary = await executeStructuredProviderTurn({
        provider: cand.provider,
        model: cand.model,
        systemInstruction:
          "You synthesize verified live search results accurately. Only cite URLs explicitly provided in the retrieved results.",
        messages: [{ role: "user", content: prompt }],
      });
      if (summary) {
        return {
          query: live.query,
          results: live.results,
          conflictNotes: live.conflictNotes,
          cacheHit: live.cacheHit,
          summary,
          providerMode:
            cand.provider === "openai"
              ? "online-openai"
              : cand.provider === "anthropic"
              ? "online-claude"
              : "online-multi",
          modelLabel: "AETHER",
        };
      }
    } catch {
      // Try next provider
    }
  }

  return {
    query: live.query,
    results: live.results,
    conflictNotes: live.conflictNotes,
    cacheHit: live.cacheHit,
    summary: live.results
      .slice(0, 5)
      .map((r) => `- **[${r.title}](${r.url})**: ${r.snippet}`)
      .join("\n"),
    providerMode: "online-web-fallback",
    modelLabel: "AETHER",
  };
}
