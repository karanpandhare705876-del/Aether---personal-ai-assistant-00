import "dotenv/config";
import express from "express";
import path from "node:path";
import { createServer as createViteServer } from "vite";
import { type Part } from "@google/genai";
import { getAiClient, getGeminiApiKey } from "./server/gemini.ts";
import {
  buildStructuredResearchReport,
  clearSearchHistory,
  compareAndRecommendOptions,
  getSearchHistoryState,
  performLiveWebSearch,
  setSearchHistoryEnabled,
  type WebSearchResult,
} from "./server/webSearch.ts";
import { buildFullGithubSourceZipBuffer } from "./server/githubExport.ts";
import { tryDeterministicLocalUtility } from "./server/localAssistant.ts";
import {
  formatFriendlyAiError,
  getOpenAiApiKey,
  getProviderHealth,
  runLiveSearchWithSynthesis,
} from "./server/aiProviders.ts";
import {
  clearPluginLogs,
  connectIntegration,
  disconnectIntegration,
  discoverProviderModels,
  fetchExchangeReadOnlySummary,
  getPluginLogs,
  getIntegrationRecord,
  type IntegrationPermissions,
  type IntegrationProviderId,
  listIntegrations,
  testIntegrationConnection,
  toggleIntegrationEnabled,
  updateIntegrationPermissions,
} from "./server/integrationsVault.ts";
import {
  getVoiceSystemStatus,
  loadPersistedVoiceSettings,
  normalizeServerVoiceId,
  savePersistedVoiceSettings,
  synthesizeVoiceSpeech,
  verifyVoiceOutput,
  type PersistedVoiceSettings,
  type VoiceEmotion,
  type VoiceIdentityId,
  type VoiceLanguage,
  type VoiceProviderId,
} from "./server/voiceEngine.ts";
import {
  discoverConnectedTools,
  INTELLIGENCE_SUBSYSTEMS,
  orchestrateIntelligenceTurn,
  runCollectiveCollaboration,
  runIsolatedExperiment,
  type UserProfileContextInput,
} from "./server/intelligenceCore.ts";
import {
  type AgentRole,
  advanceEvolutionCycle,
  approveAutonomousJob,
  cancelAutonomousJob,
  createAutonomousJob,
  createCustomAgent,
  createEventRule,
  deleteAutonomousJob,
  deleteCustomAgent,
  deleteEventRule,
  getEvolutionStatus,
  getTwinMetrics,
  listAutonomousJobs,
  listCustomAgents,
  listEventRules,
  listWorkflowHistories,
  proposeWorkflowImprovement,
  recordTwinInteraction,
  retryAutonomousJob,
  rollbackWorkflowVersion,
  startAutonomousScheduler,
} from "./server/autonomousWorker.ts";
import {
  evaluatePracticeExercise,
  exportTrainingDatasetJsonl,
  getUniversalLearningOverview,
  ingestKnowledgeEntry,
  registerDynamicDomainOrSkill,
  runIsolatedCodeSandbox,
  runTokenizerAndDatasetPrep,
  searchUniversalKnowledge,
} from "./server/universalLearning.ts";
import {
  analyzeMatchDataset,
  fetchPublicGamingStats,
  parseGamingTelemetryPayload,
} from "./server/gamingIntelligence.ts";
import {
  clearSecurityAuditLogs,
  getSecurityAuditLogs,
} from "./server/safetyGuardian.ts";
import {
  type AiChatProviderId,
  type ChatMessageInput,
  classifyRouterError,
  compareModelsAcrossProviders,
  executeRoutedChat,
  listAvailableAiModels,
  type ModelRouterPreference,
} from "./server/modelRouter.ts";
import {
  createSkill,
  deleteSkill,
  listSkills,
  rollbackSkillVersion,
  runBenchmarkSuite,
  type SkillLibraryItem,
  updateSkillWithVersion,
} from "./server/learningEngine.ts";
import {
  analyzeIdeProjectDiagnostics,
  commitIdeProject,
  createIdeFolder,
  createIdeProject,
  createIdeSnapshot,
  deleteIdeFile,
  deleteIdeProject,
  ensureDefaultIdeProject,
  exportIdeProjectZipBuffer,
  generateProjectReadme,
  getIdeGitDiff,
  getIdeGitStatus,
  type IdeRunMode,
  type IdeTemplateId,
  inspectAndroidCompanion,
  listIdeProjects,
  listIdeSnapshots,
  readIdeFile,
  rollbackIdeSnapshot,
  runIdeCommand,
  writeIdeFile,
} from "./server/ideWorkspace.ts";

const PORT = Number(process.env.PORT ?? 3000);
const IS_PROD = process.env.NODE_ENV === "production";

interface GroundingSource {
  title: string;
  uri: string;
}

function writeSse(
  res: express.Response,
  event: string,
  payload: Record<string, unknown>
): void {
  res.write(`event: ${event}\n`);
  res.write(`data: ${JSON.stringify(payload)}\n\n`);
}

async function createApp(): Promise<express.Express> {
  const app = express();
  app.use(express.json({ limit: "25mb" }));

  // Health & Provider Status
  app.get("/api/health", (_req, res) => {
    res.json({
      ok: true,
      geminiConfigured: Boolean(getGeminiApiKey()),
      runtime: "node",
      provider: getProviderHealth(),
      subsystems: INTELLIGENCE_SUBSYSTEMS,
    });
  });

  // Unified AERIS Voice System Status & Disk Persistence (MIKASA / HINATA / ITACHI)
  app.get("/api/voice/status", (_req, res) => {
    res.json({
      ok: true,
      ...getVoiceSystemStatus(),
    });
  });

  app.get("/api/voice/settings", (_req, res) => {
    res.json({
      ok: true,
      settings: loadPersistedVoiceSettings(),
    });
  });

  app.put("/api/voice/settings", (req, res) => {
    try {
      const incoming = (req.body?.settings ?? req.body) as Partial<PersistedVoiceSettings>;
      const saved = savePersistedVoiceSettings(incoming);
      res.json({
        ok: true,
        settings: saved,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to save voice settings.";
      res.status(400).json({ error: msg });
    }
  });

  // Live Web Search, Option Comparison & Toggleable History Endpoints
  app.post("/api/search", async (req, res) => {
    try {
      const { query } = req.body as { query?: string };
      if (!query || !query.trim()) {
        res.status(400).json({ error: "Search query is required." });
        return;
      }
      const data = await runLiveSearchWithSynthesis(query.trim());
      res.json(data);
    } catch (err) {
      const info = formatFriendlyAiError(err);
      res.status(info.status).json({ error: info.friendlyMessage });
    }
  });

  app.post("/api/search/compare", async (req, res) => {
    try {
      const { query, deepRead = false } = req.body as {
        query?: string;
        deepRead?: boolean;
      };
      if (!query || !query.trim()) {
        res.status(400).json({ error: "Comparison query is required." });
        return;
      }
      const report = await compareAndRecommendOptions(query.trim(), {
        deepRead: Boolean(deepRead),
      });
      res.json({ ok: true, report });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Comparison failed.";
      res.status(500).json({ error: msg });
    }
  });

  app.get("/api/search/history", (_req, res) => {
    res.json({ ok: true, ...getSearchHistoryState() });
  });

  app.put("/api/search/history/config", (req, res) => {
    const { enabled } = req.body as { enabled?: boolean };
    if (typeof enabled !== "boolean") {
      res.status(400).json({ error: "Boolean 'enabled' is required." });
      return;
    }
    res.json({ ok: true, ...setSearchHistoryEnabled(enabled) });
  });

  app.delete("/api/search/history", (_req, res) => {
    res.json({ ok: true, ...clearSearchHistory() });
  });

  // Unified AETHER Chat Endpoint (Intelligence Core + Model Router + Search + Memory + Cancellation)
  app.post("/api/chat", async (req, res) => {
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");

    const requestAbort = new AbortController();
    res.on("close", () => {
      if (!res.writableEnded) {
        requestAbort.abort();
      }
    });

    try {
      const {
        messages,
        deepThinking = false,
        webSearch = true,
        forceWebSearch = false,
        memoryContext = "",
        knowledgeContext = "",
        customBehavior = "",
        feedbackGuidance = "",
        userProfile,
        modelRouterPref,
        forceOffline = false,
        voiceIdentity = "aether",
        activeCompanion = "aether",
      } = req.body as {
        messages?: ChatMessageInput[];
        deepThinking?: boolean;
        webSearch?: boolean;
        forceWebSearch?: boolean;
        memoryContext?: string;
        knowledgeContext?: string;
        customBehavior?: string;
        feedbackGuidance?: string;
        userProfile?: UserProfileContextInput;
        modelRouterPref?: ModelRouterPreference;
        forceOffline?: boolean;
        voiceIdentity?: VoiceIdentityId;
        activeCompanion?: "aether" | "aeris";
      };

      const normalizedVoice = normalizeServerVoiceId(voiceIdentity);

      if (!Array.isArray(messages) || messages.length === 0) {
        writeSse(res, "error", { error: "Messages array is required." });
        res.end();
        return;
      }

      const lastUserEntry = [...messages].reverse().find((m) => m.role === "user");
      const lastUserMsg =
        typeof lastUserEntry?.content === "string"
          ? lastUserEntry.content
          : typeof (lastUserEntry as unknown as { text?: string })?.text === "string"
          ? (lastUserEntry as unknown as { text: string }).text
          : "";
      const hasAttachments = Boolean(lastUserEntry?.attachments?.length);
      const hasImages = Boolean(
        lastUserEntry?.attachments?.some((a) => a.mimeType?.startsWith("image/"))
      );

      const plan = await orchestrateIntelligenceTurn({
        prompt: lastUserMsg,
        deepThinking,
        webSearch,
        forceWebSearch,
        hasAttachments,
        hasImages,
        memoryContext,
        knowledgeContext,
        customBehavior,
        feedbackGuidance,
        userProfile,
        modelRouterPref,
        forceOffline,
        voiceIdentity: normalizedVoice,
        activeCompanion,
        signal: requestAbort.signal,
      });

      if (requestAbort.signal.aborted) {
        res.end();
        return;
      }

      if (plan.lockedModelError) {
        writeSse(res, "error", { error: plan.lockedModelError });
        res.end();
        return;
      }

      const liveResults: WebSearchResult[] = plan.webResults;
      const searchFailureMessage: string | null = plan.searchError ?? null;

      if (liveResults.length > 0) {
        const sources: GroundingSource[] = liveResults.map((r) => ({
          title: r.title,
          uri: r.url,
        }));
        writeSse(res, "grounding", {
          sources,
          conflictNotes: plan.conflictNotes,
        });
      } else if (searchFailureMessage) {
        writeSse(res, "search_error", {
          error: searchFailureMessage,
          query: lastUserMsg,
        });
      }

      const webContextBlock =
        liveResults.length > 0
          ? `[Live Internet Search Context for this query]\n${liveResults
              .map(
                (r, idx) =>
                  `[${idx + 1}] ${r.title} (${r.source})\nURL: ${r.url}\nSnippet: ${r.snippet}`
              )
              .join("\n\n")}`
          : "";

      const isLocked = modelRouterPref?.mode === "locked";
      let lastRouterError: ReturnType<typeof classifyRouterError> | null = null;
      let lastFailedProviderLabel = "";

      try {
        recordTwinInteraction({
          prompt: lastUserMsg,
          companion: activeCompanion === "aether" ? "aether" : "aeris",
          thinkingDepth: plan.reasoningMeta.thinkingDepth,
        });
      } catch {
        // Non-fatal twin telemetry failure
      }

      for (const candidate of plan.candidates) {
        if (requestAbort.signal.aborted) {
          res.end();
          return;
        }
        try {
          writeSse(res, "meta", {
            providerMode: `online-${candidate.provider}`,
            activeProvider: candidate.provider,
            activeProviderName: candidate.providerName,
            activeModel: candidate.model,
            detectedLanguage: plan.detectedLanguage,
            enginesUsed: plan.enginesActivated,
            reasoningMeta: plan.reasoningMeta,
          });

          await executeRoutedChat({
            provider: candidate.provider,
            model: candidate.model,
            systemInstruction: plan.systemInstruction,
            messages,
            webContext: webContextBlock,
            autoDeepThinking: plan.autoDeepThinking,
            signal: requestAbort.signal,
            onThought: (text) => writeSse(res, "thought", { text }),
            onChunk: (text) => writeSse(res, "chunk", { text }),
          });

          writeSse(res, "done", {});
          res.end();
          return;
        } catch (err) {
          if (requestAbort.signal.aborted) {
            res.end();
            return;
          }
          lastRouterError = classifyRouterError(err);
          lastFailedProviderLabel = `${candidate.providerName} (${candidate.model})`;
          if (isLocked) {
            writeSse(res, "error", {
              error: `${lastFailedProviderLabel} failed: ${lastRouterError.message}`,
              errorCode: lastRouterError.code,
            });
            res.end();
            return;
          }
        }
      }

      // Deterministic utility (math, unit conversion, date, JSON format, greeting) or fetched web results
      const localUtility = tryDeterministicLocalUtility(lastUserMsg, liveResults, {
        voiceIdentity: normalizedVoice,
        personalityMode: userProfile?.personalityMode,
      });
      if (localUtility && (localUtility.kind !== "greeting" || forceOffline || plan.candidates.length === 0)) {
        writeSse(res, "meta", {
          providerMode: liveResults.length > 0 ? "online-web-fallback" : "offline-builtin",
          activeProvider: "builtin",
          activeProviderName: liveResults.length > 0 ? "Web Search Fallback" : "Local Utility",
          activeModel: "aether-local",
          detectedLanguage: plan.detectedLanguage,
          enginesUsed: plan.enginesActivated,
          reasoningMeta: plan.reasoningMeta,
        });
        writeSse(res, "chunk", { text: localUtility.content });
        if (lastRouterError) {
          writeSse(res, "chunk", {
            text: `\n\n*Note: Online model (${lastFailedProviderLabel}) was unreachable: ${lastRouterError.message}*`,
          });
        }
        writeSse(res, "done", {});
        res.end();
        return;
      }

      if (plan.candidates.length === 0) {
        writeSse(res, "error", {
          error: forceOffline
            ? "Offline local mode is active, and this request requires a connected language model. Turn off Offline Only or connect an AI provider in Plugins & APIs."
            : "No online language model is configured yet. Connect an AI provider (Gemini, OpenAI, Anthropic, OpenRouter, Groq, or DeepSeek) in Plugins & APIs, or configure a server key.",
          errorCode: "NO_PROVIDER_CONFIGURED",
        });
        res.end();
        return;
      }

      writeSse(res, "error", {
        error: `${lastFailedProviderLabel || "Online language model"} could not complete this request: ${
          lastRouterError?.message || "Connection failed"
        }`,
        errorCode: lastRouterError?.code || "PROVIDER_ERROR",
      });
      res.end();
    } catch (err) {
      if (!requestAbort.signal.aborted) {
        const info = formatFriendlyAiError(err);
        writeSse(res, "error", { error: info.friendlyMessage, errorCode: "PROVIDER_ERROR" });
      }
      res.end();
    }
  });

  // Real Image Generation & Editing Endpoint
  app.post("/api/images/generate", async (req, res) => {
    try {
      const {
        prompt,
        aspectRatio = "1:1",
        sourceImageBase64,
        sourceMimeType,
      } = req.body as {
        prompt?: string;
        aspectRatio?: string;
        sourceImageBase64?: string;
        sourceMimeType?: string;
      };

      if (!prompt || !prompt.trim()) {
        res.status(400).json({ error: "Image prompt is required." });
        return;
      }

      const validAspects = ["1:1", "2:3", "3:2", "3:4", "4:3", "9:16", "16:9"];
      const safeAspect = validAspects.includes(aspectRatio) ? aspectRatio : "1:1";

      // 1. Try connected OpenAI image generation if user configured OpenAI in Integrations
      const openAiKey = getOpenAiApiKey();
      const openAiRec = getIntegrationRecord("openai");
      if (
        openAiKey &&
        openAiRec?.connected &&
        openAiRec.permissions.generateContent &&
        !sourceImageBase64
      ) {
        const sizeMap: Record<string, string> = {
          "1:1": "1024x1024",
          "16:9": "1792x1024",
          "9:16": "1024x1792",
        };
        const oaiResp = await fetch("https://api.openai.com/v1/images/generations", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${openAiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model: "dall-e-3",
            prompt: prompt.trim(),
            n: 1,
            size: sizeMap[safeAspect] ?? "1024x1024",
            response_format: "b64_json",
          }),
        });
        if (oaiResp.ok) {
          const oaiJson = (await oaiResp.json()) as {
            data?: Array<{ b64_json?: string; revised_prompt?: string }>;
          };
          const b64 = oaiJson.data?.[0]?.b64_json;
          if (b64) {
            res.json({
              dataUrl: `data:image/png;base64,${b64}`,
              mimeType: "image/png",
              aspectRatio: safeAspect,
              caption: oaiJson.data?.[0]?.revised_prompt || prompt.trim(),
            });
            return;
          }
        }
      }

      // 2. Try Gemini image model (gemini-3.1-flash-lite-image) when supported by active key
      if (!getGeminiApiKey()) {
        res.status(400).json({
          error:
            "Image generation requires a connected image model (a billing-enabled Gemini key or an OpenAI integration).",
        });
        return;
      }

      const ai = getAiClient();
      const parts: Part[] = [];
      if (sourceImageBase64 && sourceMimeType) {
        parts.push({
          inlineData: {
            data: sourceImageBase64,
            mimeType: sourceMimeType,
          },
        });
      }
      parts.push({ text: prompt.trim() });

      const response = await ai.models.generateContent({
        model: "gemini-3.1-flash-lite-image",
        contents: { parts },
        config: {
          imageConfig: {
            aspectRatio: safeAspect,
          },
        },
      });

      let imageDataUrl = "";
      let imageMime = "image/png";
      let caption = "";

      for (const part of response.candidates?.[0]?.content?.parts ?? []) {
        const p = part as {
          thought?: boolean;
          inlineData?: { data?: string; mimeType?: string };
          text?: string;
        };
        if (p.thought) continue;
        if (p.inlineData?.data) {
          imageMime = p.inlineData.mimeType ?? "image/png";
          imageDataUrl = `data:${imageMime};base64,${p.inlineData.data}`;
        } else if (p.text) {
          caption += p.text;
        }
      }

      if (!imageDataUrl) {
        res.status(502).json({
          error: "The image service responded without an image asset.",
        });
        return;
      }

      res.json({
        dataUrl: imageDataUrl,
        mimeType: imageMime,
        aspectRatio: safeAspect,
        caption: caption.trim() || prompt.trim(),
      });
    } catch (err) {
      const info = formatFriendlyAiError(err);
      res.status(info.status).json({
        error: info.isQuotaOrAuth
          ? "Image generation requires an active billing-enabled Gemini image key or a connected OpenAI integration in Plugins & Integrations."
          : info.friendlyMessage,
      });
    }
  });

  // Unified AETHER & AERIS Voice Text-to-Speech Endpoints
  app.post("/api/tts", async (req, res) => {
    try {
      const {
        text,
        voiceIdentity = "aeris",
        voiceName,
        provider = "auto",
        language = "auto",
        emotion = "adaptive",
        speed = 1,
        pitch,
        customElevenLabsVoiceId,
      } = req.body as {
        text?: string;
        voiceIdentity?: VoiceIdentityId | string;
        voiceName?: string;
        provider?: VoiceProviderId;
        language?: VoiceLanguage;
        emotion?: VoiceEmotion;
        speed?: number;
        pitch?: number;
        customElevenLabsVoiceId?: string;
      };

      if (!text || !text.trim()) {
        res.status(400).json({ error: "Text is required for speech playback." });
        return;
      }

      const resolvedIdentity: VoiceIdentityId = normalizeServerVoiceId(
        voiceName === "Charon"
          ? "aether"
          : voiceName === "Aoede"
          ? "hinata"
          : voiceIdentity
      );

      const result = await synthesizeVoiceSpeech({
        text,
        voiceIdentity: resolvedIdentity,
        provider,
        language,
        emotion,
        speed,
        pitch,
        customElevenLabsVoiceId,
      });

      res.json(result);
    } catch (err) {
      const status =
        typeof (err as { statusCode?: number }).statusCode === "number"
          ? (err as { statusCode: number }).statusCode
          : 500;
      const msg = err instanceof Error ? err.message : "TTS failed.";
      res.status(status).json({ error: msg });
    }
  });

  app.post("/api/tts/verify", async (req, res) => {
    try {
      const {
        voiceIdentity = "aeris",
        provider = "auto",
        language = "auto",
        customElevenLabsVoiceId,
      } = req.body as {
        voiceIdentity?: string;
        provider?: VoiceProviderId;
        language?: VoiceLanguage;
        customElevenLabsVoiceId?: string;
      };
      const verification = await verifyVoiceOutput({
        voiceIdentity,
        provider,
        language,
        customElevenLabsVoiceId,
      });
      res.json(verification);
    } catch (err) {
      res.status(500).json({
        ok: false,
        message: err instanceof Error ? err.message : "Voice verification failed.",
      });
    }
  });

  // Audio Transcription endpoint (Gemini primary + OpenAI Whisper fallback with Hindi/English/Hinglish detection)
  app.post("/api/transcribe", async (req, res) => {
    try {
      const { audioBase64, mimeType = "audio/webm", language = "auto" } = req.body as {
        audioBase64?: string;
        mimeType?: string;
        language?: "auto" | "en-IN" | "hi-IN" | "en-US";
      };
      if (!audioBase64) {
        res.status(400).json({ error: "Audio payload is required." });
        return;
      }

      if (getGeminiApiKey()) {
        const ai = getAiClient();
        const langInstruction =
          language === "hi-IN"
            ? "The speaker is speaking Hindi (possibly mixed with English technical words). Transcribe Hindi cleanly in Devanagari script and keep English technical words accurate."
            : language === "en-IN" || language === "en-US"
            ? "The speaker is speaking English. Transcribe accurately in English."
            : "Detect the spoken language automatically (English, Hindi in Devanagari, or natural Hinglish). Return only the exact transcribed speech with proper punctuation and no commentary.";
        const response = await ai.models.generateContent({
          model: "gemini-3.5-transcribe",
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType,
                  data: audioBase64,
                },
              },
              {
                text: `${langInstruction} Do not add labels, quotes, or explanations.`,
              },
            ],
          },
        });
        const text = (response.text ?? "").trim();
        const detectedLanguage = /[\u0900-\u097F]/.test(text) ? "hi-IN" : "en-IN";
        res.json({ text, detectedLanguage, provider: "gemini-3.5-transcribe" });
        return;
      }

      const openAiKey = getOpenAiApiKey();
      const openAiRec = getIntegrationRecord("openai");
      if (openAiKey && (openAiRec ? openAiRec.connected && openAiRec.permissions.generateContent : true)) {
        const buf = Buffer.from(audioBase64, "base64");
        const ext = mimeType.includes("mp4") ? "mp4" : mimeType.includes("wav") ? "wav" : "webm";
        const form = new FormData();
        form.append("file", new Blob([buf], { type: mimeType }), `recording.${ext}`);
        form.append("model", "whisper-1");
        if (language === "hi-IN") form.append("language", "hi");
        else if (language === "en-IN" || language === "en-US") form.append("language", "en");
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 30000);
        try {
          const resp = await fetch("https://api.openai.com/v1/audio/transcriptions", {
            method: "POST",
            headers: { Authorization: `Bearer ${openAiKey}` },
            body: form,
            signal: controller.signal,
          });
          if (!resp.ok) {
            throw new Error(`OpenAI Whisper HTTP ${resp.status}`);
          }
          const json = (await resp.json()) as { text?: string };
          const text = (json.text ?? "").trim();
          const detectedLanguage = /[\u0900-\u097F]/.test(text) ? "hi-IN" : "en-IN";
          res.json({ text, detectedLanguage, provider: "whisper-1" });
          return;
        } finally {
          clearTimeout(timer);
        }
      }

      res.status(400).json({
        error:
          "Audio transcription requires an active Gemini server key or connected OpenAI API integration, or use live browser speech recognition.",
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Transcription failed.";
      res.status(500).json({ error: msg });
    }
  });

  // Plugins & Integrations Secure Vault API
  app.get("/api/integrations", (_req, res) => {
    res.json({ integrations: listIntegrations() });
  });

  app.post("/api/integrations/connect", (req, res) => {
    try {
      const { id, apiKey, apiSecret, endpointUrl, modelName, permissions } =
        req.body as {
          id?: IntegrationProviderId;
          apiKey?: string;
          apiSecret?: string;
          endpointUrl?: string;
          modelName?: string;
          permissions?: Partial<IntegrationPermissions>;
        };
      if (!id) {
        res.status(400).json({ error: "Integration id is required." });
        return;
      }
      const item = connectIntegration({
        id,
        apiKey,
        apiSecret,
        endpointUrl,
        modelName,
        permissions,
      });
      res.json({ integration: item });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to connect integration.";
      res.status(400).json({ error: msg });
    }
  });

  app.post("/api/integrations/permissions", (req, res) => {
    try {
      const { id, permissions, modelName } = req.body as {
        id?: IntegrationProviderId;
        permissions?: Partial<IntegrationPermissions>;
        modelName?: string;
      };
      if (!id || !permissions) {
        res.status(400).json({ error: "Integration id and permissions are required." });
        return;
      }
      const item = updateIntegrationPermissions(id, permissions, modelName);
      res.json({ integration: item });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to update permissions.";
      res.status(400).json({ error: msg });
    }
  });

  app.post("/api/integrations/disconnect", (req, res) => {
    try {
      const { id } = req.body as { id?: IntegrationProviderId };
      if (!id) {
        res.status(400).json({ error: "Integration id is required." });
        return;
      }
      const item = disconnectIntegration(id);
      res.json({ integration: item });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to disconnect.";
      res.status(400).json({ error: msg });
    }
  });

  app.post("/api/integrations/test", async (req, res) => {
    try {
      const { id } = req.body as { id?: IntegrationProviderId };
      if (!id) {
        res.status(400).json({ error: "Integration id is required." });
        return;
      }
      const item = await testIntegrationConnection(id);
      res.json({
        ok: item.lastTestStatus === "ok",
        message: item.lastTestMessage,
        integration: item,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Connection test failed.";
      res.status(400).json({ error: msg });
    }
  });

  app.post("/api/integrations/toggle", (req, res) => {
    try {
      const { id, enabled } = req.body as {
        id?: IntegrationProviderId;
        enabled?: boolean;
      };
      if (!id || typeof enabled !== "boolean") {
        res.status(400).json({ error: "Integration id and enabled boolean are required." });
        return;
      }
      const item = toggleIntegrationEnabled(id, enabled);
      res.json({ integration: item });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Toggle failed.";
      res.status(400).json({ error: msg });
    }
  });

  app.post("/api/integrations/delete", (req, res) => {
    try {
      const { id } = req.body as { id?: IntegrationProviderId };
      if (!id) {
        res.status(400).json({ error: "Integration id is required." });
        return;
      }
      const item = disconnectIntegration(id);
      res.json({ integration: item });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Delete failed.";
      res.status(400).json({ error: msg });
    }
  });

  // Model Router & Live Model Discovery Endpoints
  app.get("/api/models/router", (_req, res) => {
    res.json({ models: listAvailableAiModels() });
  });

  app.get("/api/models/list/:id", async (req, res) => {
    try {
      const id = req.params.id as IntegrationProviderId;
      const result = await discoverProviderModels(id);
      res.json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to list models.";
      res.status(400).json({ error: msg, models: [], live: false });
    }
  });

  app.post("/api/models/compare", async (req, res) => {
    try {
      const { prompt, providers } = req.body as {
        prompt?: string;
        providers?: AiChatProviderId[];
      };
      if (!prompt || !prompt.trim()) {
        res.status(400).json({ error: "Prompt is required to compare models." });
        return;
      }
      const results = await compareModelsAcrossProviders({
        prompt: prompt.trim(),
        providers: Array.isArray(providers) ? providers : undefined,
      });
      res.json({ ok: true, results });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Model comparison failed.";
      res.status(500).json({ error: msg });
    }
  });

  // Plugin Audit Logs & Read-Only Exchange Data Endpoints
  app.get("/api/plugins/logs", (_req, res) => {
    res.json({ logs: getPluginLogs() });
  });

  app.delete("/api/plugins/logs", (_req, res) => {
    clearPluginLogs();
    res.json({ ok: true });
  });

  app.get("/api/plugins/exchange/:id/summary", async (req, res) => {
    try {
      const id = req.params.id;
      if (id !== "binance" && id !== "coinex") {
        res.status(400).json({ error: "Unsupported exchange." });
        return;
      }
      const symbol = String(req.query.symbol ?? "BTCUSDT");
      const summary = await fetchExchangeReadOnlySummary(id, symbol);
      res.json(summary);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Exchange read failed.";
      res.status(403).json({ error: msg });
    }
  });

  // Intelligence Overview, Collective Multi-Agent, Deep Research & Experimentation Lab
  app.get("/api/intelligence/overview", (_req, res) => {
    res.json({
      ok: true,
      subsystems: INTELLIGENCE_SUBSYSTEMS,
      tools: discoverConnectedTools(),
      twin: getTwinMetrics(),
      securityLogs: getSecurityAuditLogs().slice(0, 40),
      jobs: listAutonomousJobs(),
      workflowHistories: listWorkflowHistories(),
      provider: getProviderHealth(),
    });
  });

  app.post("/api/intelligence/collaborate", async (req, res) => {
    try {
      const { prompt, companion, webSearch = true, modelRouterPref } = req.body as {
        prompt?: string;
        companion?: "aether" | "aeris";
        webSearch?: boolean;
        modelRouterPref?: ModelRouterPreference;
      };
      if (!prompt || !prompt.trim()) {
        res.status(400).json({ error: "Prompt is required for collective collaboration." });
        return;
      }
      const result = await runCollectiveCollaboration({
        prompt: prompt.trim(),
        companion: companion === "aeris" ? "aeris" : "aether",
        webSearch: Boolean(webSearch),
        modelRouterPref,
      });
      res.json({ ok: true, result });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Collective collaboration failed.";
      res.status(500).json({ error: msg });
    }
  });

  app.post("/api/intelligence/research", async (req, res) => {
    try {
      const { query } = req.body as { query?: string };
      if (!query || !query.trim()) {
        res.status(400).json({ error: "Research query is required." });
        return;
      }
      const searchRes = await performLiveWebSearch(query.trim());
      const report = buildStructuredResearchReport(searchRes);
      res.json({ ok: true, report, cacheHit: searchRes.cacheHit });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Deep research failed.";
      res.status(500).json({ error: msg });
    }
  });

  app.post("/api/intelligence/experiment", async (req, res) => {
    try {
      const { prompt, variants, modelRouterPref } = req.body as {
        prompt?: string;
        variants?: Array<{ label: string; strategyPrompt: string }>;
        modelRouterPref?: ModelRouterPreference;
      };
      if (!prompt || !prompt.trim() || !Array.isArray(variants) || variants.length === 0) {
        res.status(400).json({ error: "Prompt and at least one strategy variant are required." });
        return;
      }
      const safeVariants = variants
        .slice(0, 3)
        .map((v, idx) => ({
          label: String(v?.label || `Variant ${idx + 1}`).slice(0, 48),
          strategyPrompt: String(v?.strategyPrompt || "Answer clearly.").slice(0, 600),
        }));
      const result = await runIsolatedExperiment({
        prompt: prompt.trim(),
        variants: safeVariants,
        modelRouterPref,
      });
      res.json({ ok: true, ...result });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Experiment run failed.";
      res.status(500).json({ error: msg });
    }
  });

  // Autonomous Worker & Scheduler Queue API + Dynamic Custom Agents + Event Rules
  app.get("/api/worker/jobs", (_req, res) => {
    res.json({
      jobs: listAutonomousJobs(),
      customAgents: listCustomAgents(),
      eventRules: listEventRules(),
    });
  });

  app.post("/api/worker/jobs", (req, res) => {
    try {
      const { goal, companion, agentRole, priority, dependsOnJobId, mode, intervalMinutes, runImmediately } = req.body as {
        goal?: string;
        companion?: "aether" | "aeris";
        agentRole?: AgentRole | string;
        priority?: "low" | "medium" | "high" | "critical";
        dependsOnJobId?: string;
        mode?: "goal" | "interval" | "research";
        intervalMinutes?: number;
        runImmediately?: boolean;
      };
      if (!goal || !goal.trim()) {
        res.status(400).json({ error: "Goal is required." });
        return;
      }
      const job = createAutonomousJob({
        goal: goal.trim(),
        companion: companion === "aether" ? "aether" : "aeris",
        agentRole,
        priority,
        dependsOnJobId,
        mode: mode === "interval" || mode === "research" ? mode : "goal",
        intervalMinutes: typeof intervalMinutes === "number" ? intervalMinutes : undefined,
        runImmediately: runImmediately !== false,
      });
      res.json({ ok: true, job });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to create job.";
      res.status(400).json({ error: msg });
    }
  });

  app.get("/api/worker/agents", (_req, res) => {
    res.json({ ok: true, agents: listCustomAgents() });
  });

  app.post("/api/worker/agents", (req, res) => {
    try {
      const { name, roleTitle, focusArea, systemDirective, priority } = req.body as {
        name?: string;
        roleTitle?: string;
        focusArea?: string;
        systemDirective?: string;
        priority?: "low" | "medium" | "high";
      };
      const agent = createCustomAgent({
        name: name || "",
        roleTitle: roleTitle || "",
        focusArea: focusArea || "",
        systemDirective: systemDirective || "",
        priority,
      });
      res.json({ ok: true, agent });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Failed to create agent." });
    }
  });

  app.delete("/api/worker/agents/:id", (req, res) => {
    deleteCustomAgent(req.params.id);
    res.json({ ok: true });
  });

  app.get("/api/worker/rules", (_req, res) => {
    res.json({ ok: true, rules: listEventRules() });
  });

  app.post("/api/worker/rules", (req, res) => {
    try {
      const { name, eventType, goalTemplate, agentRole } = req.body as {
        name?: string;
        eventType?: "job_completed" | "research_finished" | "security_alert" | "manual_trigger";
        goalTemplate?: string;
        agentRole?: string;
      };
      const rule = createEventRule({
        name: name || "",
        eventType: eventType || "manual_trigger",
        goalTemplate: goalTemplate || "",
        agentRole,
      });
      res.json({ ok: true, rule });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Failed to create event rule." });
    }
  });

  app.delete("/api/worker/rules/:id", (req, res) => {
    deleteEventRule(req.params.id);
    res.json({ ok: true });
  });

  // 24/7 Continuous Evolution Cycle API
  app.get("/api/evolution/status", (_req, res) => {
    res.json({ ok: true, evolution: getEvolutionStatus() });
  });

  app.post("/api/evolution/cycle", (_req, res) => {
    res.json({ ok: true, evolution: advanceEvolutionCycle() });
  });

  // Gaming Data Intelligence API (Authorized Public Stats + CSV/JSON Telemetry Analysis)
  app.post("/api/gaming/analyze", (req, res) => {
    try {
      const { datasetText, sourceLabel } = req.body as {
        datasetText?: string;
        sourceLabel?: string;
      };
      if (!datasetText || !datasetText.trim()) {
        res.status(400).json({ error: "Match telemetry JSON or CSV text is required." });
        return;
      }
      const parsed = parseGamingTelemetryPayload(datasetText);
      const report = analyzeMatchDataset(parsed, sourceLabel || "Uploaded Match Dataset");
      res.json({ ok: true, report });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Failed to analyze dataset." });
    }
  });

  app.post("/api/gaming/fetch-public", async (req, res) => {
    try {
      const { platform, handleOrId } = req.body as {
        platform?: "chess_com" | "opendota";
        handleOrId?: string;
      };
      if (platform !== "chess_com" && platform !== "opendota") {
        res.status(400).json({ error: "Platform must be 'chess_com' or 'opendota'." });
        return;
      }
      if (!handleOrId || !handleOrId.trim()) {
        res.status(400).json({ error: "Player handle or numeric Steam32 ID is required." });
        return;
      }
      const stats = await fetchPublicGamingStats({ platform, handleOrId });
      res.json({ ok: true, stats });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Public stats lookup failed." });
    }
  });

  app.post("/api/worker/jobs/:id/approve", async (req, res) => {
    try {
      const job = await approveAutonomousJob(req.params.id);
      res.json({ ok: true, job });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Approval failed.";
      res.status(404).json({ error: msg });
    }
  });

  app.post("/api/worker/jobs/:id/retry", (req, res) => {
    try {
      const job = retryAutonomousJob(req.params.id);
      res.json({ ok: true, job });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Retry failed.";
      res.status(404).json({ error: msg });
    }
  });

  app.post("/api/worker/jobs/:id/cancel", (req, res) => {
    try {
      const job = cancelAutonomousJob(req.params.id);
      res.json({ ok: true, job });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Cancel failed.";
      res.status(404).json({ error: msg });
    }
  });

  app.delete("/api/worker/jobs/:id", (req, res) => {
    deleteAutonomousJob(req.params.id);
    res.json({ ok: true });
  });

  // Self-Improving Workflow Engine & Safe Version Rollback
  app.get("/api/workflows/versions", (_req, res) => {
    res.json({ histories: listWorkflowHistories() });
  });

  app.post("/api/workflows/improve", async (req, res) => {
    try {
      const { workflowId, name, currentPrompt, feedbackContext } = req.body as {
        workflowId?: string;
        name?: string;
        currentPrompt?: string;
        feedbackContext?: string;
      };
      if (!workflowId || !currentPrompt) {
        res.status(400).json({ error: "workflowId and currentPrompt are required." });
        return;
      }
      const outcome = await proposeWorkflowImprovement({
        workflowId,
        name: name || "Workflow",
        currentPrompt,
        feedbackContext,
      });
      res.json({ ok: true, ...outcome });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Improvement analysis failed.";
      res.status(500).json({ error: msg });
    }
  });

  app.post("/api/workflows/rollback", (req, res) => {
    try {
      const { workflowId, version } = req.body as {
        workflowId?: string;
        version?: number;
      };
      if (!workflowId || typeof version !== "number") {
        res.status(400).json({ error: "workflowId and version are required." });
        return;
      }
      const history = rollbackWorkflowVersion(workflowId, version);
      res.json({ ok: true, history });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Rollback failed.";
      res.status(404).json({ error: msg });
    }
  });

  // Security Guardian Audit Logs
  app.get("/api/security/logs", (_req, res) => {
    res.json({ logs: getSecurityAuditLogs() });
  });

  app.delete("/api/security/logs", (_req, res) => {
    clearSecurityAuditLogs();
    res.json({ ok: true });
  });

  // Controlled Learning Engine: Skill Library & Benchmark Runner
  app.get("/api/learning/skills", (_req, res) => {
    res.json({ ok: true, skills: listSkills() });
  });

  app.post("/api/learning/skills", (req, res) => {
    try {
      const { name, category, description, content } = req.body as {
        name?: string;
        category?: SkillLibraryItem["category"];
        description?: string;
        content?: string;
      };
      const skill = createSkill({
        name: name || "",
        category: category || "prompt",
        description: description || "",
        content: content || "",
      });
      res.json({ ok: true, skill });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Failed to create skill." });
    }
  });

  app.put("/api/learning/skills/:id", (req, res) => {
    try {
      const { content, description, note } = req.body as {
        content?: string;
        description?: string;
        note?: string;
      };
      const skill = updateSkillWithVersion({
        id: req.params.id,
        content: content || "",
        description,
        note,
      });
      res.json({ ok: true, skill });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Failed to update skill." });
    }
  });

  app.post("/api/learning/skills/:id/rollback", (req, res) => {
    try {
      const { version } = req.body as { version?: number };
      if (typeof version !== "number") {
        res.status(400).json({ error: "Numeric version is required." });
        return;
      }
      const skill = rollbackSkillVersion(req.params.id, version);
      res.json({ ok: true, skill });
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : "Skill rollback failed." });
    }
  });

  app.delete("/api/learning/skills/:id", (req, res) => {
    deleteSkill(req.params.id);
    res.json({ ok: true });
  });

  app.post("/api/learning/benchmark", async (_req, res) => {
    try {
      const report = await runBenchmarkSuite();
      res.json({ ok: true, report });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : "Benchmark failed." });
    }
  });

  // Live System Health Diagnostics
  app.get("/api/system/health", (_req, res) => {
    const provider = getProviderHealth();
    const voice = getVoiceSystemStatus();
    const ideProjects = listIdeProjects();
    const mem = process.memoryUsage();
    res.json({
      ok: true,
      timestamp: Date.now(),
      uptimeSec: Math.round(process.uptime()),
      memoryRssMb: Math.round(mem.rss / (1024 * 1024)),
      heapUsedMb: Math.round(mem.heapUsed / (1024 * 1024)),
      providerOnline: provider.online,
      configuredProviders: provider.configuredProviders,
      voiceProvidersOnline: voice.providers.filter((p) => p.available).map((p) => p.provider),
      ideWorkspaceCount: ideProjects.length,
      skillsCount: listSkills().length,
      workerJobCount: listAutonomousJobs().length,
      securityEventCount: getSecurityAuditLogs().length,
    });
  });

  // MASTER IDE 1.0 Sandboxed Workspace API (Strictly Confined to .aether-projects/)
  app.get("/api/ide/projects", (_req, res) => {
    try {
      res.json({ ok: true, projects: listIdeProjects() });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : "Failed to list projects." });
    }
  });

  app.post("/api/ide/projects", (req, res) => {
    try {
      const { id, template } = req.body as { id?: string; template?: IdeTemplateId };
      const project = createIdeProject({ id: id || "", template });
      res.json({ ok: true, project });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Failed to create project." });
    }
  });

  app.delete("/api/ide/projects/:id", (req, res) => {
    try {
      deleteIdeProject(req.params.id);
      res.json({ ok: true });
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : "Failed to delete project." });
    }
  });

  app.get("/api/ide/projects/:id/files", (req, res) => {
    try {
      const filePath = String(req.query.path || "");
      const file = readIdeFile(req.params.id, filePath);
      res.json({ ok: true, file });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to read file.";
      res.status(msg.includes("not found") ? 404 : 400).json({ error: msg });
    }
  });

  app.put("/api/ide/projects/:id/files", (req, res) => {
    try {
      const { path: relPath, content, type } = req.body as {
        path?: string;
        content?: string;
        type?: "file" | "folder";
      };
      if (type === "folder") {
        createIdeFolder(req.params.id, relPath || "");
        res.json({ ok: true });
        return;
      }
      const node = writeIdeFile(req.params.id, relPath || "", content ?? "");
      res.json({ ok: true, file: node });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Failed to write file." });
    }
  });

  app.delete("/api/ide/projects/:id/files", (req, res) => {
    try {
      const filePath = String(req.query.path || "");
      deleteIdeFile(req.params.id, filePath);
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Failed to delete file." });
    }
  });

  app.get("/api/ide/projects/:id/snapshots", (req, res) => {
    try {
      res.json({ ok: true, snapshots: listIdeSnapshots(req.params.id) });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Failed to list snapshots." });
    }
  });

  app.post("/api/ide/projects/:id/snapshots", (req, res) => {
    try {
      const { label } = req.body as { label?: string };
      const snapshot = createIdeSnapshot(req.params.id, label);
      res.json({ ok: true, snapshot: { id: snapshot.id, label: snapshot.label, createdAt: snapshot.createdAt } });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Failed to create snapshot." });
    }
  });

  app.post("/api/ide/projects/:id/rollback", (req, res) => {
    try {
      const { snapshotId } = req.body as { snapshotId?: string };
      if (!snapshotId) {
        res.status(400).json({ error: "snapshotId is required." });
        return;
      }
      const project = rollbackIdeSnapshot(req.params.id, snapshotId);
      res.json({ ok: true, project });
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : "Rollback failed." });
    }
  });

  app.get("/api/ide/projects/:id/export.zip", async (req, res) => {
    try {
      const zipBuf = await exportIdeProjectZipBuffer(req.params.id);
      const safeName = req.params.id.replace(/[^a-zA-Z0-9_-]/g, "");
      res.setHeader("Content-Type", "application/zip");
      res.setHeader("Content-Disposition", `attachment; filename="${safeName}.zip"`);
      res.send(zipBuf);
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : "ZIP export failed." });
    }
  });

  app.post("/api/ide/projects/:id/docs", (req, res) => {
    try {
      const doc = generateProjectReadme(req.params.id);
      res.json({ ok: true, doc });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Doc generation failed." });
    }
  });

  app.get("/api/ide/projects/:id/git/status", async (req, res) => {
    try {
      const status = await getIdeGitStatus(req.params.id);
      res.json({ ok: true, status });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Git status failed." });
    }
  });

  app.get("/api/ide/projects/:id/git/diff", async (req, res) => {
    try {
      const diff = await getIdeGitDiff(req.params.id);
      res.json({ ok: true, diff });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Git diff failed." });
    }
  });

  app.post("/api/ide/projects/:id/git/commit", async (req, res) => {
    try {
      const { message } = req.body as { message?: string };
      const outcome = await commitIdeProject(req.params.id, message || "");
      res.json({ ok: true, ...outcome });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Git commit failed." });
    }
  });

  app.post("/api/ide/projects/:id/run", async (req, res) => {
    try {
      const { mode, entryFile } = req.body as { mode?: IdeRunMode; entryFile?: string };
      const allowedModes: IdeRunMode[] = ["node", "tsx", "python", "diagnostics", "test"];
      if (!mode || !allowedModes.includes(mode)) {
        res.status(400).json({ error: "Unsupported sandbox execution mode." });
        return;
      }
      const result = await runIdeCommand(req.params.id, { mode, entryFile });
      res.json({ ok: true, result });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Sandbox execution failed." });
    }
  });

  app.get("/api/ide/projects/:id/analyze", (req, res) => {
    try {
      const analysis = analyzeIdeProjectDiagnostics(req.params.id);
      res.json({ ok: true, analysis });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Workspace analysis failed." });
    }
  });

  app.get("/api/ide/android-companion", async (_req, res) => {
    try {
      const report = await inspectAndroidCompanion();
      res.json({ ok: true, ...report });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : "Inspection failed." });
    }
  });

  // Universal Learning, Knowledge DB, Tokenizer, Sandbox & Practice Evaluator
  app.get("/api/learning/universal/overview", (_req, res) => {
    res.json({ ok: true, ...getUniversalLearningOverview() });
  });

  app.get("/api/learning/universal/knowledge/search", (req, res) => {
    const q = String(req.query.q || "").trim();
    const limit = Math.min(20, Math.max(1, Number(req.query.limit) || 6));
    res.json({ ok: true, query: q, hits: searchUniversalKnowledge(q, limit) });
  });

  app.post("/api/learning/universal/knowledge", (req, res) => {
    try {
      const body = req.body as {
        title?: string;
        domain?: string;
        sourceKind?: "book" | "paper" | "documentation" | "course" | "dataset" | "web" | "code" | "experiment";
        level?: "basic" | "intermediate" | "advanced";
        content?: string;
        citation?: string;
        sourceUrl?: string;
        tags?: string[];
        verified?: boolean;
      };
      const outcome = ingestKnowledgeEntry({
        title: body.title || "",
        domain: body.domain || "General Knowledge",
        sourceKind: body.sourceKind,
        level: body.level,
        content: body.content || "",
        citation: body.citation,
        sourceUrl: body.sourceUrl,
        tags: Array.isArray(body.tags) ? body.tags : undefined,
        verified: Boolean(body.verified),
      });
      res.json({ ok: true, ...outcome });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Failed to store knowledge entry." });
    }
  });

  app.post("/api/learning/universal/domains", (req, res) => {
    try {
      const body = req.body as {
        category?: string;
        name?: string;
        skills?: string[];
        targetLevel?: "basic" | "intermediate" | "advanced";
        disclaimer?: string;
      };
      const domain = registerDynamicDomainOrSkill({
        category: body.category,
        name: body.name || "",
        skills: Array.isArray(body.skills) ? body.skills : [],
        targetLevel: body.targetLevel,
        disclaimer: body.disclaimer,
      });
      res.json({ ok: true, domain });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Failed to register domain." });
    }
  });

  app.post("/api/learning/universal/tokenize", (req, res) => {
    try {
      const { customText } = req.body as { customText?: string };
      const report = runTokenizerAndDatasetPrep(customText);
      res.json({ ok: true, report });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : "Tokenization failed." });
    }
  });

  app.post("/api/learning/universal/sandbox", (req, res) => {
    try {
      const { code } = req.body as { code?: string };
      if (!code || typeof code !== "string") {
        res.status(400).json({ error: "JavaScript code string is required." });
        return;
      }
      const result = runIsolatedCodeSandbox(code);
      res.json({ ok: true, result });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Sandbox execution failed." });
    }
  });

  app.get("/api/learning/universal/dataset.jsonl", (req, res) => {
    const modeParam = String(req.query.mode || "all").toLowerCase();
    const mode =
      modeParam === "sft" || modeParam === "reasoning" ? modeParam : "all";
    const jsonl = exportTrainingDatasetJsonl(mode);
    res.setHeader("Content-Type", "application/x-ndjson; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="aether-universal-${mode}.jsonl"`
    );
    res.send(jsonl);
  });

  app.get("/api/system/export-github.zip", async (_req, res) => {
    try {
      const { buffer } = await buildFullGithubSourceZipBuffer();
      res.setHeader("Content-Type", "application/zip");
      res.setHeader(
        "Content-Disposition",
        'attachment; filename="aether-github-source.zip"'
      );
      res.send(buffer);
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error ? err.message : "Failed to package GitHub source ZIP.",
      });
    }
  });

  app.get("/api/learning/universal/dataset.jsonl", (req, res) => {
    const modeParam = String(req.query.mode || "all").toLowerCase();
    const mode =
      modeParam === "sft" || modeParam === "reasoning" ? modeParam : "all";
    const jsonl = exportTrainingDatasetJsonl(mode);
    res.setHeader("Content-Type", "application/x-ndjson; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="aether-universal-${mode}.jsonl"`
    );
    res.send(jsonl);
  });

  app.get("/api/system/export-github.zip", async (_req, res) => {
    try {
      const { buffer } = await buildFullGithubSourceZipBuffer();
      res.setHeader("Content-Type", "application/zip");
      res.setHeader(
        "Content-Disposition",
        'attachment; filename="aether-github-source.zip"'
      );
      res.send(buffer);
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error ? err.message : "Failed to package GitHub source ZIP.",
      });
    }
  });

  app.post("/api/learning/universal/evaluate", (req, res) => {
    try {
      const body = req.body as {
        domain?: string;
        exerciseType?: "algorithm_sandbox" | "math_verification" | "knowledge_recall";
        submission?: string;
      };
      const exerciseType =
        body.exerciseType === "algorithm_sandbox" ||
        body.exerciseType === "math_verification" ||
        body.exerciseType === "knowledge_recall"
          ? body.exerciseType
          : "knowledge_recall";
      const evaluation = evaluatePracticeExercise({
        domain: body.domain || "Technology & Computing",
        exerciseType,
        submission: body.submission || "",
      });
      res.json({ ok: true, evaluation });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Practice evaluation failed." });
    }
  });

  ensureDefaultIdeProject();
  startAutonomousScheduler();

  if (IS_PROD) {
    const distDir = path.resolve(process.cwd(), "dist");
    app.use(express.static(distDir));
    app.get("/{*splat}", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  }

  return app;
}

createApp().then((app) => {
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`AETHER server running on http://0.0.0.0:${PORT}`);
  });
});
