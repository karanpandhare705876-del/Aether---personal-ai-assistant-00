import {
  VoiceIdentityId,
  VoiceLanguage,
  VoiceProfileConfig,
  VoiceSettingsState,
} from "../types/aether";

const VOICE_SETTINGS_KEY = "aether-voice-settings-v2";
const LEGACY_VOICE_SETTINGS_KEY = "aether-voice-settings-v1";

export interface VoiceIdentityMetadata {
  id: VoiceIdentityId;
  name: "AETHER" | "AERIS" | "MIKASA" | "HINATA" | "ITACHI";
  belongsTo: "AETHER" | "AERIS";
  voiceType: "Female" | "Male";
  authenticityType: "native" | "similar-style";
  authenticityBadge: string;
  tagline: string;
  personality: string[];
  styleNotes: string[];
  sampleEn: string;
  sampleHi: string;
}

export const VOICE_IDENTITY_METADATA: Record<VoiceIdentityId, VoiceIdentityMetadata> = {
  aether: {
    id: "aether",
    name: "AETHER",
    belongsTo: "AETHER",
    voiceType: "Male",
    authenticityType: "native",
    authenticityBadge: "Native AETHER Voice",
    tagline: "ATLAS — Deep, calm, mature, friendly & professional male voice",
    personality: [
      "Calm, mature, confident partner voice powered by AETHER",
      "Logical systems clarity during deep reasoning and coding",
      "Natural conversational English, Hindi, and Hinglish cadence",
    ],
    styleNotes: [
      "Deep balanced male timbre with composed studio articulation",
      "Zero robotic stiffness; natural pause cadence",
      "Friendly and professional tone across all topics",
    ],
    sampleEn:
      "I am AETHER. All reasoning engines, memory layers, and workspace tools are online — tell me what we are solving.",
    sampleHi:
      "मैं AETHER हूँ। सभी रीज़निंग इंजन, मेमोरी और वर्कस्पेस टूल्स तैयार हैं — बताइए आज हमें क्या बनाना है।",
  },
  aeris: {
    id: "aeris",
    name: "AERIS",
    belongsTo: "AERIS",
    voiceType: "Female",
    authenticityType: "native",
    authenticityBadge: "Native AERIS Voice",
    tagline: "AIRA — Warm, elegant, calm & expressive mature female voice",
    personality: [
      "Warm, elegant, attentive companion voice powered by AETHER",
      "Natural conversational cadence across Hinglish, Hindi, and English",
      "Shares 100% of the unified AETHER Intelligence Core",
    ],
    styleNotes: [
      "Mature expressive female voice with clear, natural inflection",
      "Calm emotional pacing for everyday and deep discussions",
      "Tuned for crisp two-way hands-free voice chat",
    ],
    sampleEn:
      "Hey, I am AERIS — connected directly to AETHER. Speak freely in English or Hinglish, I am listening.",
    sampleHi:
      "नमस्ते, मैं AERIS हूँ, AETHER से जुड़ी आपकी साथी। आप हिंदी, हिंग्लिश या इंग्लिश में खुलकर बात कर सकते हैं।",
  },
  mikasa: {
    id: "mikasa",
    name: "MIKASA",
    belongsTo: "AERIS",
    voiceType: "Female",
    authenticityType: "similar-style",
    authenticityBadge: "Similar Style · Synthesized",
    tagline: "Mikasa Ackerman — Composed, steadfast, focused female vocal style",
    personality: [
      "Calm, composed, sharp, and decisive under pressure",
      "Focused, protective, and practical problem solver",
      "Confident clarity without unnecessary chatter",
    ],
    styleNotes: [
      "Similar vocal style: steadfast mature female timbre with crisp articulation",
      "Natural English and Hindi cadence with steady pauses",
      "Synthesized preset (enter an authorized ElevenLabs Voice ID below for a custom voice)",
    ],
    sampleEn:
      "Stay calm and focused. Tell me the objective, and I will see it through cleanly.",
    sampleHi:
      "शांत और केंद्रित रहें। बस मुझे लक्ष्य बताइए, हम इसे पूरी स्पष्टता से पूरा करेंगे।",
  },
  hinata: {
    id: "hinata",
    name: "HINATA",
    belongsTo: "AERIS",
    voiceType: "Female",
    authenticityType: "similar-style",
    authenticityBadge: "Similar Style · Synthesized",
    tagline: "Hinata Hyuga — Gentle, warm, attentive female vocal style",
    personality: [
      "Gentle, warm, empathetic, and deeply encouraging",
      "Patient listener tuned for thoughtful collaboration",
      "Kind, reassuring tone without losing accuracy",
    ],
    styleNotes: [
      "Similar vocal style: soft warm female timbre with gentle medium-high inflection",
      "Smooth English and expressive Hindi flow",
      "Synthesized preset (enter an authorized ElevenLabs Voice ID below for a custom voice)",
    ],
    sampleEn:
      "I am right here with you. Take your time, and let us work through your ideas step by step.",
    sampleHi:
      "मैं यहीं आपके साथ हूँ। आराम से बताइए, हम हर विचार पर एक-एक करके साथ काम करेंगे।",
  },
  itachi: {
    id: "itachi",
    name: "ITACHI",
    belongsTo: "AETHER",
    voiceType: "Male",
    authenticityType: "similar-style",
    authenticityBadge: "Similar Style · Synthesized",
    tagline: "Itachi Uchiha — Deep, calm, analytical male vocal style",
    personality: [
      "Deep, calm, analytical, and farsighted",
      "Strategic systems thinker with quiet composure",
      "Deliberate, insightful, and grounded",
    ],
    styleNotes: [
      "Similar vocal style: deep resonant baritone with deliberate measured pauses",
      "Precise English and grounded Hindi delivery",
      "Synthesized preset (enter an authorized ElevenLabs Voice ID below for a custom voice)",
    ],
    sampleEn:
      "Look closely beneath the surface. Clarity comes only when the mind becomes completely still.",
    sampleHi:
      "सतह से आगे ध्यान से देखिए। जब मन पूरी तरह शांत होता है, तभी वास्तविक स्पष्टता मिलती है।",
  },
};

export function normalizeVoiceId(raw?: string | null): VoiceIdentityId {
  if (raw === "aether") return "aether";
  if (raw === "aeris") return "aeris";
  if (raw === "mikasa") return "mikasa";
  if (raw === "hinata") return "hinata";
  if (raw === "itachi") return "itachi";
  return "aether";
}

function sanitizeClientElevenLabsId(raw?: string | null): string {
  if (typeof raw !== "string") return "";
  return raw.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64);
}

export const DEFAULT_VOICE_SETTINGS: VoiceSettingsState = {
  activeVoice: "aether",
  syncWithVisualMode: false,
  provider: "auto",
  muted: false,
  autoSpeakReplies: false,
  profiles: {
    aether: {
      id: "aether",
      name: "AETHER",
      belongsTo: "AETHER",
      voiceType: "Male",
      speed: 0.98,
      pitch: 0.88,
      volume: 1.0,
      language: "auto",
      emotion: "confident",
      customElevenLabsVoiceId: "",
    },
    aeris: {
      id: "aeris",
      name: "AERIS",
      belongsTo: "AERIS",
      voiceType: "Female",
      speed: 1.0,
      pitch: 1.04,
      volume: 1.0,
      language: "auto",
      emotion: "warm",
      customElevenLabsVoiceId: "",
    },
    mikasa: {
      id: "mikasa",
      name: "MIKASA",
      belongsTo: "AERIS",
      voiceType: "Female",
      speed: 0.99,
      pitch: 0.97,
      volume: 1.0,
      language: "auto",
      emotion: "calm",
      customElevenLabsVoiceId: "",
    },
    hinata: {
      id: "hinata",
      name: "HINATA",
      belongsTo: "AERIS",
      voiceType: "Female",
      speed: 0.96,
      pitch: 1.1,
      volume: 1.0,
      language: "auto",
      emotion: "warm",
      customElevenLabsVoiceId: "",
    },
    itachi: {
      id: "itachi",
      name: "ITACHI",
      belongsTo: "AETHER",
      voiceType: "Male",
      speed: 0.92,
      pitch: 0.84,
      volume: 1.0,
      language: "auto",
      emotion: "serious",
      customElevenLabsVoiceId: "",
    },
  },
};

export function normalizeVoiceSettings(
  parsed?: Partial<VoiceSettingsState>
): VoiceSettingsState {
  const rawProfiles = (parsed?.profiles ?? {}) as Record<string, Partial<VoiceProfileConfig> | undefined>;
  const buildProfile = (
    id: VoiceIdentityId,
    base: VoiceProfileConfig
  ): VoiceProfileConfig => ({
    ...base,
    ...(rawProfiles[id] ?? {}),
    id: base.id,
    name: base.name,
    belongsTo: base.belongsTo,
    voiceType: base.voiceType,
    customElevenLabsVoiceId: sanitizeClientElevenLabsId(
      rawProfiles[id]?.customElevenLabsVoiceId
    ),
  });

  return {
    activeVoice: normalizeVoiceId(parsed?.activeVoice),
    syncWithVisualMode: Boolean(parsed?.syncWithVisualMode ?? false),
    provider: parsed?.provider ?? "auto",
    muted: Boolean(parsed?.muted),
    autoSpeakReplies: Boolean(parsed?.autoSpeakReplies),
    profiles: {
      aether: buildProfile("aether", DEFAULT_VOICE_SETTINGS.profiles.aether),
      aeris: buildProfile("aeris", DEFAULT_VOICE_SETTINGS.profiles.aeris),
      mikasa: buildProfile("mikasa", DEFAULT_VOICE_SETTINGS.profiles.mikasa),
      hinata: buildProfile("hinata", DEFAULT_VOICE_SETTINGS.profiles.hinata),
      itachi: buildProfile("itachi", DEFAULT_VOICE_SETTINGS.profiles.itachi),
    },
  };
}

export function loadVoiceSettings(): VoiceSettingsState {
  try {
    const raw =
      localStorage.getItem(VOICE_SETTINGS_KEY) ||
      localStorage.getItem(LEGACY_VOICE_SETTINGS_KEY);
    if (!raw) return DEFAULT_VOICE_SETTINGS;
    return normalizeVoiceSettings(JSON.parse(raw) as Partial<VoiceSettingsState>);
  } catch {
    return DEFAULT_VOICE_SETTINGS;
  }
}

let pendingSyncTimer: number | null = null;

export function saveVoiceSettings(next: VoiceSettingsState): void {
  const normalized = normalizeVoiceSettings(next);
  try {
    localStorage.setItem(VOICE_SETTINGS_KEY, JSON.stringify(normalized));
  } catch {
    // Ignore storage error
  }
  if (typeof window !== "undefined") {
    if (pendingSyncTimer !== null) {
      window.clearTimeout(pendingSyncTimer);
    }
    pendingSyncTimer = window.setTimeout(() => {
      pendingSyncTimer = null;
      void fetch("/api/voice/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ settings: normalized }),
      }).catch(() => {
        // Offline / server unavailable; localStorage already cached
      });
    }, 180);
  }
}

export async function hydrateVoiceSettingsFromServer(): Promise<VoiceSettingsState | null> {
  try {
    const resp = await fetch("/api/voice/settings");
    if (!resp.ok) return null;
    const data = (await resp.json()) as { ok?: boolean; settings?: Partial<VoiceSettingsState> };
    if (!data.ok || !data.settings) return null;
    const normalized = normalizeVoiceSettings(data.settings);
    try {
      localStorage.setItem(VOICE_SETTINGS_KEY, JSON.stringify(normalized));
    } catch {
      // Ignore storage error
    }
    return normalized;
  } catch {
    return null;
  }
}

export function detectClientSpeechLanguage(
  text: string,
  preferred: VoiceLanguage
): "en-IN" | "hi-IN" | "en-US" {
  if (preferred !== "auto") return preferred;
  if (/[\u0900-\u097F]/.test(text)) return "hi-IN";
  if (
    /\b(namaste|kaise ho|kya haal|dhanyavaad|shukriya|batao|samjhao|achha|theek hai|mera naam|hindi mein|yaar|bhai|karo|banao|dikhao|chalo|sunao|kyunki|lekin|samajh)\b/i.test(
      text
    )
  ) {
    return "hi-IN";
  }
  return "en-IN";
}

/**
 * Splits long speech text into natural Hindi/English sentence & clause segments
 * so browser fallback speaks with expressive breathing pauses rather than monotone runs.
 */
export function splitTextIntoNaturalClauses(text: string): string[] {
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (!cleaned) return [];
  const rawSegments = cleaned
    .split(/(?<=[।?!.])\s+|\s+—\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (rawSegments.length > 0) return rawSegments;
  return [cleaned];
}

export function getActiveVoiceProfile(
  settings: VoiceSettingsState,
  overrideId?: VoiceIdentityId
): VoiceProfileConfig {
  const id = normalizeVoiceId(overrideId ?? settings.activeVoice);
  return settings.profiles[id] ?? settings.profiles.aeris;
}
