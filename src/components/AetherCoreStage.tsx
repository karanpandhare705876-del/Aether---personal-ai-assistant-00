import React, { useEffect, useRef, useState } from "react";
import {
  Boxes,
  Code2,
  Database,
  Mic,
  MicOff,
  MessageSquare,
  Search,
  Sliders,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import {
  AetherActivityState,
  ChatbotWorkspaceTab,
  CoreVisualMode,
  VoiceSettingsState,
} from "../types/aether";
import {
  AerisCommandType,
  AerisSpatialState,
  AppVoiceCommandType,
  classifyVoiceCommand,
} from "../utils/aerisVoiceCommands";
import {
  HologramIdentityTarget,
  StoredAerisModel,
  StoredCoreVisual,
  loadCustomCoreVisual,
  loadCustomHologramModel,
  saveCustomHologramModel,
} from "../utils/assetStorage";
import { performanceManager } from "../utils/performanceManager";
import { voiceAudioController } from "../utils/voicePlayer";
import { getActiveVoiceProfile } from "../utils/voiceProfiles";
import { AerisHologram3D } from "./AerisHologram3D";

interface AetherCoreStageProps {
  mode?: CoreVisualMode;
  onModeChange?: (mode: CoreVisualMode) => void;
  onOpenChatbot?: () => void;
  onOpenWorkspaceTab?: (tab: ChatbotWorkspaceTab) => void;
  onOpenVoiceSettings?: () => void;
  settingsOpen?: boolean;
  onSettingsOpenChange?: (open: boolean) => void;
  activity: AetherActivityState;
  onActivityChange?: (state: AetherActivityState) => void;
  speechAmplitude?: number;
  onSpeechAmplitude?: (amp: number) => void;
  aerisState: AerisSpatialState;
  onUpdateAerisState: React.Dispatch<React.SetStateAction<AerisSpatialState>>;
  onAerisVoiceCommand?: (cmd: AerisCommandType) => void;
  onAppVoiceCommand?: (command: AppVoiceCommandType, rawText: string) => void;
  voiceSettings?: VoiceSettingsState;
  onUpdateVoiceSettings?: (next: VoiceSettingsState) => void;
  onQuickAsk?: (prompt: string) => Promise<string | null>;
  muted?: boolean;
  onToggleMute?: () => void;
}

interface StageSpeechRec {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: { resultIndex?: number; results: ArrayLike<{ isFinal?: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export const AetherCoreStage: React.FC<AetherCoreStageProps> = ({
  mode = "core",
  onModeChange,
  onOpenChatbot,
  onOpenWorkspaceTab,
  onOpenVoiceSettings,
  settingsOpen: controlledSettingsOpen,
  onSettingsOpenChange,
  activity,
  onActivityChange,
  speechAmplitude = 0,
  onSpeechAmplitude,
  aerisState,
  onAerisVoiceCommand,
  onAppVoiceCommand,
  voiceSettings,
  onUpdateVoiceSettings,
  onQuickAsk,
}) => {
  const fallbackCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const hologramFileRef = useRef<HTMLInputElement | null>(null);
  const uploadTargetRef = useRef<HologramIdentityTarget>("aeris");

  const [webglError, setWebglError] = useState(false);
  const [coreImgFailed, setCoreImgFailed] = useState(false);

  const [customAerisModel, setCustomAerisModel] = useState<StoredAerisModel | null>(null);
  const [customAetherModel, setCustomAetherModel] = useState<StoredAerisModel | null>(null);
  const [customCoreVisual, setCustomCoreVisual] = useState<StoredCoreVisual | null>(null);

  const [modelStatus, setModelStatus] = useState<{
    loadedType: "procedural" | "vrm" | "glb" | "image";
    modelName: string;
    error?: string;
  }>({
    loadedType: "procedural",
    modelName: mode === "hologram" ? "AERIS" : "AETHER",
  });

  // Settings Panel state (opened via TopBar Settings icon)
  const [internalSettingsOpen, setInternalSettingsOpen] = useState(false);
  const settingsOpen = controlledSettingsOpen ?? internalSettingsOpen;
  const setSettingsOpen = (open: boolean) => {
    if (!open) setSettingsQuery("");
    setInternalSettingsOpen(open);
    onSettingsOpenChange?.(open);
  };
  const [settingsQuery, setSettingsQuery] = useState("");

  // Character Mic ON/OFF state — controls Core & Hologram voice & live mic listening
  const [micActive, setMicActive] = useState(false);
  const [micAmp, setMicAmp] = useState(0);

  const micStreamRef = useRef<MediaStream | null>(null);
  const micAudioCtxRef = useRef<AudioContext | null>(null);
  const micRafRef = useRef<number>(0);
  const speechRecRef = useRef<StageSpeechRec | null>(null);
  const micActiveRef = useRef(false);
  const quickAskInFlightRef = useRef(false);
  const lastSpokenTextRef = useRef("");
  micActiveRef.current = micActive;

  const pointerTapRef = useRef<{
    startX: number;
    startY: number;
    pointerDown: boolean;
    travel: number;
  }>({
    startX: 0,
    startY: 0,
    pointerDown: false,
    travel: 0,
  });

  const isHologram = mode === "hologram";
  const activeCustomModel = isHologram ? customAerisModel : customAetherModel;
  const combinedAmplitude = Math.max(speechAmplitude, micAmp);
  const effectiveActivity: AetherActivityState =
    micActive && activity === "idle" ? "listening" : activity;

  // Load persisted custom holograms (AERIS & AETHER) and custom Core visual from IndexedDB
  useEffect(() => {
    let mounted = true;
    void Promise.all([
      loadCustomHologramModel("aeris"),
      loadCustomHologramModel("aether"),
      loadCustomCoreVisual(),
    ]).then(([aerisMod, aetherMod, coreVis]) => {
      if (!mounted) return;
      if (aerisMod) setCustomAerisModel(aerisMod);
      if (aetherMod) setCustomAetherModel(aetherMod);
      if (coreVis) setCustomCoreVisual(coreVis);
    });
    return () => {
      mounted = false;
    };
  }, []);

  const stopStageMicrophone = (muteVoice = true) => {
    if (speechRecRef.current) {
      const rec = speechRecRef.current;
      speechRecRef.current = null;
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      try {
        rec.stop();
      } catch {
        // Ignore stop race
      }
    }
    if (micRafRef.current) {
      cancelAnimationFrame(micRafRef.current);
      micRafRef.current = 0;
    }
    if (micStreamRef.current) {
      for (const track of micStreamRef.current.getTracks()) {
        track.stop();
      }
      micStreamRef.current = null;
    }
    if (micAudioCtxRef.current) {
      void micAudioCtxRef.current.close().catch(() => {});
      micAudioCtxRef.current = null;
    }
    setMicAmp(0);
    setMicActive(false);

    if (muteVoice) {
      voiceAudioController.stop();
      onSpeechAmplitude?.(0);
      onActivityChange?.("idle");
      if (voiceSettings && onUpdateVoiceSettings && !voiceSettings.muted) {
        onUpdateVoiceSettings({ ...voiceSettings, muted: true });
      }
    }
  };

  useEffect(() => {
    return () => {
      stopStageMicrophone(false);
    };
  }, []);

  const startStageSpeechListener = () => {
    const win = window as unknown as {
      SpeechRecognition?: new () => StageSpeechRec;
      webkitSpeechRecognition?: new () => StageSpeechRec;
    };
    const Rec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Rec || speechRecRef.current) return;

    try {
      const rec = new Rec();
      rec.continuous = true;
      rec.interimResults = true;
      const activeProf = voiceSettings
        ? voiceSettings.profiles[voiceSettings.activeVoice]
        : undefined;
      rec.lang = activeProf?.language === "auto" || !activeProf?.language ? "en-IN" : activeProf.language;

      rec.onresult = (ev) => {
        if (!micActiveRef.current) return;
        const lastIdx = ev.results.length - 1;
        const item = ev.results[lastIdx];
        const spoken = item?.[0]?.transcript?.trim() ?? "";
        if (!spoken) return;

        // Real-time voice barge-in interruption: stop AI playback immediately if user speaks over AI
        if (voiceAudioController.isPlaying()) {
          const lowerSpoken = spoken.toLowerCase();
          const lastSpoken = lastSpokenTextRef.current.toLowerCase();
          const wordCount = spoken.split(/\s+/).length;
          const looksLikeEcho = lastSpoken.length > 0 && lastSpoken.includes(lowerSpoken);
          if (!looksLikeEcho && (wordCount >= 2 || /^(stop|wait|ruko|hey|pause)$/i.test(lowerSpoken))) {
            voiceAudioController.stop(false);
            onSpeechAmplitude?.(0);
            onActivityChange?.("listening");
          }
          if (!item?.isFinal || looksLikeEcho) return;
        }

        if (!item?.isFinal) return;

        const classified = classifyVoiceCommand(spoken);
        if (classified && spoken.split(/\s+/).length <= 6) {
          if (classified.kind === "spatial") {
            onAerisVoiceCommand?.(classified.command);
            return;
          }
          if (classified.kind === "app") {
            onAppVoiceCommand?.(classified.command, spoken);
            return;
          }
        }

        if (onQuickAsk && voiceSettings && !quickAskInFlightRef.current) {
          quickAskInFlightRef.current = true;
          voiceAudioController.stop(false);
          onActivityChange?.("thinking");
          void onQuickAsk(spoken)
            .then(async (answer) => {
              if (!answer || !micActiveRef.current) {
                onActivityChange?.(micActiveRef.current ? "listening" : "idle");
                return;
              }
              lastSpokenTextRef.current = answer;
              const profile = getActiveVoiceProfile(voiceSettings);
              onActivityChange?.("speaking");
              await voiceAudioController.play({
                text: answer,
                profile,
                provider: voiceSettings.provider,
                muted: false,
                onAmplitude: (amp) => onSpeechAmplitude?.(amp),
                onDone: () => {
                  onSpeechAmplitude?.(0);
                  onActivityChange?.(micActiveRef.current ? "listening" : "idle");
                },
              });
            })
            .finally(() => {
              quickAskInFlightRef.current = false;
            });
        }
      };

      rec.onerror = () => {
        speechRecRef.current = null;
      };

      rec.onend = () => {
        speechRecRef.current = null;
        if (micActiveRef.current) {
          setTimeout(() => {
            if (micActiveRef.current) startStageSpeechListener();
          }, 350);
        }
      };

      speechRecRef.current = rec;
      rec.start();
    } catch {
      speechRecRef.current = null;
    }
  };

  const handleToggleMicrophone = async () => {
    if (micActive) {
      stopStageMicrophone(true);
      return;
    }

    // Turn Character Mic ON and unmute Hologram & Core voice immediately
    setMicActive(true);
    if (voiceSettings && onUpdateVoiceSettings) {
      const activeVoice = getActiveVoiceProfile(voiceSettings).id;
      const updated: VoiceSettingsState = {
        ...voiceSettings,
        muted: false,
        activeVoice,
      };
      onUpdateVoiceSettings(updated);
      voiceAudioController.updateGain(updated.profiles[activeVoice].volume, false);
    }

    startStageSpeechListener();

    if (!navigator.mediaDevices?.getUserMedia) {
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!micActiveRef.current) {
        for (const t of stream.getTracks()) t.stop();
        return;
      }
      const liveTrack = stream.getAudioTracks().find((t) => t.readyState === "live");
      if (!liveTrack) {
        for (const t of stream.getTracks()) t.stop();
        return;
      }

      liveTrack.onended = () => {
        stopStageMicrophone(true);
      };

      micStreamRef.current = stream;

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        micAudioCtxRef.current = ctx;
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 128;
        source.connect(analyser);
        const data = new Uint8Array(analyser.frequencyBinCount);

        const sampleMic = () => {
          if (!micStreamRef.current) return;
          analyser.getByteTimeDomainData(data);
          let sumSq = 0;
          for (let i = 0; i < data.length; i++) {
            const norm = (data[i] - 128) / 128;
            sumSq += norm * norm;
          }
          const rms = Math.sqrt(sumSq / data.length);
          setMicAmp(Math.min(1, rms * 4.5));
          micRafRef.current = requestAnimationFrame(sampleMic);
        };
        micRafRef.current = requestAnimationFrame(sampleMic);
      }
    } catch {
      // Keep voice unmuted even if browser mic capture is unavailable/denied
    }
  };

  // Fallback 2D Core canvas ONLY if WebGL context cannot be created
  useEffect(() => {
    if (!webglError) return;
    const canvas = fallbackCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let animId = 0;
    let time = 0;
    const qualityProfile = performanceManager.getQualityProfile();
    const particles = Array.from({ length: qualityProfile.particleCount }, (_, idx) => ({
      angle: (idx / qualityProfile.particleCount) * Math.PI * 2,
      radius: 86 + (idx % 6) * 14,
      speed: (0.0045 + (idx % 4) * 0.0018) * (idx % 2 === 0 ? 1 : -1),
      size: 1.0 + (idx % 3) * 0.65,
      alpha: 0.36 + (idx % 4) * 0.14,
      isWhite: idx % 4 === 0,
    }));

    const render = () => {
      const rect = canvas.getBoundingClientRect();
      const width = Math.max(280, rect.width);
      const height = Math.max(240, rect.height);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      time += 0.018;
      const baseR = Math.min(width, height) * 0.31;
      const cx = width / 2;
      const cy = height / 2;

      for (let arc = 0; arc < 4; arc++) {
        const start = time * (1 + arc * 0.25) * (arc % 2 === 0 ? 1 : -1);
        ctx.beginPath();
        ctx.arc(cx, cy, baseR + 6 + arc * 8, start, start + Math.PI * 0.75);
        ctx.strokeStyle = arc === 0 ? "rgba(255,255,255,0.88)" : "rgba(56,189,248,0.78)";
        ctx.lineWidth = arc === 0 ? 2 : 1.25;
        ctx.stroke();
      }
      for (const p of particles) {
        p.angle += p.speed;
        const r = (p.radius / 145) * baseR;
        ctx.beginPath();
        ctx.arc(cx + Math.cos(p.angle) * r, cy + Math.sin(p.angle) * r, p.size, 0, Math.PI * 2);
        ctx.fillStyle = p.isWhite ? "rgba(240,249,255,0.75)" : `rgba(56,189,248,${p.alpha})`;
        ctx.fill();
      }
      animId = requestAnimationFrame(render);
    };
    animId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(animId);
  }, [webglError]);

  const handleIdentitySwitch = () => {
    setModelStatus((prev) => (prev.error ? { ...prev, error: undefined } : prev));
    onModeChange?.(isHologram ? "core" : "hologram");
  };

  const handleStagePointerDownCapture = (e: React.PointerEvent<HTMLDivElement>) => {
    const targetEl = e.target as HTMLElement | null;
    if (targetEl?.closest("button, input, label")) return;

    const pt = pointerTapRef.current;
    pt.pointerDown = true;
    pt.startX = e.clientX;
    pt.startY = e.clientY;
    pt.travel = 0;
  };

  const handleStagePointerMoveCapture = (e: React.PointerEvent<HTMLDivElement>) => {
    const pt = pointerTapRef.current;
    if (!pt.pointerDown) return;
    pt.travel = Math.hypot(e.clientX - pt.startX, e.clientY - pt.startY);
  };

  const handleStagePointerUpCapture = (e: React.PointerEvent<HTMLDivElement>) => {
    const targetEl = e.target as HTMLElement | null;
    const pt = pointerTapRef.current;
    const wasTapOnCoreStage =
      pt.pointerDown &&
      pt.travel < 8 &&
      !targetEl?.closest("button, input, label");

    pt.pointerDown = false;

    // Preserve tap-to-open AERIS on first screen when tapping the AETHER Core
    if (wasTapOnCoreStage && !isHologram) {
      onModeChange?.("hologram");
    }
  };

  const triggerHologramUpload = (target: HologramIdentityTarget) => {
    uploadTargetRef.current = target;
    hologramFileRef.current?.click();
  };

  const handleHologramFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    const target = uploadTargetRef.current;
    const lower = file.name.toLowerCase();
    const isModel3d =
      lower.endsWith(".vrm") || lower.endsWith(".glb") || lower.endsWith(".gltf");
    const isImage =
      file.type.startsWith("image/") || /\.(png|jpe?g|webp)$/i.test(lower);

    if (!isModel3d && !isImage) {
      setModelStatus((prev) => ({
        ...prev,
        error: "Upload a .vrm, .glb, or image (.png/.jpg/.webp) hologram file.",
      }));
      return;
    }

    if (file.size > 65 * 1024 * 1024) {
      setModelStatus((prev) => ({
        ...prev,
        error: "Hologram file exceeds 65 MB limit.",
      }));
      return;
    }

    try {
      let stored: StoredAerisModel;
      if (isModel3d) {
        const buffer = await file.arrayBuffer();
        stored = {
          name: file.name,
          format: lower.endsWith(".vrm") ? "vrm" : "glb",
          buffer,
          updatedAt: Date.now(),
        };
      } else {
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result ?? ""));
          reader.onerror = () => reject(new Error("Could not read image file."));
          reader.readAsDataURL(file);
        });
        stored = {
          name: file.name,
          format: "image",
          dataUrl,
          updatedAt: Date.now(),
        };
      }

      await saveCustomHologramModel(stored, target);
      if (target === "aeris") {
        setCustomAerisModel(stored);
        onModeChange?.("hologram");
      } else {
        setCustomAetherModel(stored);
        onModeChange?.("core");
      }
      setModelStatus({
        loadedType: stored.format,
        modelName: stored.name,
      });
    } catch (err) {
      setModelStatus((prev) => ({
        ...prev,
        error:
          err instanceof Error
            ? `Failed to load hologram: ${err.message}`
            : "Failed to load hologram.",
      }));
    }
  };

  return (
    <section
      id="core-stage"
      className="relative flex-1 w-full min-h-0 overflow-hidden"
    >
      <input
        ref={hologramFileRef}
        type="file"
        accept=".vrm,.glb,.gltf,image/*"
        onChange={handleHologramFileSelect}
        className="hidden"
      />

      {/* Full-Screen Unified Interactive AETHER Core <-> AERIS 3D Hologram Stage */}
      <div
        data-testid="aether-orb-stage"
        data-mode={mode}
        data-identity={isHologram ? "AERIS" : "AETHER"}
        data-activity={effectiveActivity}
        onPointerDownCapture={handleStagePointerDownCapture}
        onPointerMoveCapture={handleStagePointerMoveCapture}
        onPointerUpCapture={handleStagePointerUpCapture}
        onPointerCancelCapture={() => {
          pointerTapRef.current.pointerDown = false;
        }}
        className="relative flex h-full w-full items-center justify-center overflow-hidden select-none bg-[radial-gradient(circle_at_50%_48%,rgba(56,189,248,0.14)_0%,#02040a_58%,#000000_100%)]"
      >
        {/* Soft ambient Core visual backdrop */}
        {!isHologram && !customCoreVisual && !coreImgFailed && (
          <div
            className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-30 transition-opacity duration-300"
            style={{
              transform: `scale(${1 + combinedAmplitude * 0.08})`,
            }}
          >
            <div
              className="relative aspect-square h-56 w-56 sm:h-72 sm:w-72 overflow-hidden rounded-full"
              style={{
                maskImage: "radial-gradient(circle, rgba(0,0,0,1) 48%, rgba(0,0,0,0) 76%)",
                WebkitMaskImage: "radial-gradient(circle, rgba(0,0,0,1) 48%, rgba(0,0,0,0) 76%)",
              }}
            >
              <img
                src="/assets/aistudio/Screenshot_20261213-151329_71e9b18c.jpg"
                alt=""
                referrerPolicy="no-referrer"
                onError={() => setCoreImgFailed(true)}
                className="h-full w-full object-cover object-center mix-blend-screen"
              />
            </div>
          </div>
        )}

        {/* Real 3D WebGL Hologram + Core Stage */}
        {!webglError ? (
          <div className="relative z-20 h-full w-full">
            <AerisHologram3D
              variant={isHologram ? "aeris" : "aether"}
              activity={effectiveActivity}
              speechAmplitude={combinedAmplitude}
              aerisState={aerisState}
              autoOrbit={true}
              resetSignal={0}
              customModel={activeCustomModel}
              customCoreVisual={customCoreVisual}
              onModelStatusChange={(st) => {
                setModelStatus(st);
                if (st.error?.includes("WebGL renderer unavailable")) {
                  setWebglError(true);
                }
              }}
            />
          </div>
        ) : (
          <canvas
            ref={fallbackCanvasRef}
            className="relative z-20 h-full w-full pointer-events-none"
          />
        )}

        {(modelStatus.error || micActive) && (
          <div className="pointer-events-none absolute inset-x-0 bottom-3 z-30 flex flex-col items-center gap-1.5 px-4 text-center">
            {modelStatus.error && (
              <div className="pointer-events-auto rounded-lg border border-rose-500/40 bg-rose-950/85 px-3 py-1 text-[11px] text-rose-200">
                {modelStatus.error}
              </div>
            )}
            {micActive && (
              <span
                data-testid="stage-mic-live-badge"
                className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/35 bg-emerald-950/60 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                <span>Character Mic ON</span>
              </span>
            )}
          </div>
        )}
      </div>

      {/* Stage Settings Panel (opened via TopBar Settings icon) */}
      {settingsOpen && (() => {
        const q = settingsQuery.trim().toLowerCase();
        const showHologramCard =
          !q ||
          "upload or change hologram".includes(q) ||
          "aeris hologram".includes(q) ||
          "aether hologram".includes(q);
        const systemItems = [
          {
            key: "voice",
            label: "Voice & Character",
            icon: Sliders,
            onClick: () => {
              setSettingsOpen(false);
              onOpenVoiceSettings?.();
            },
          },
          {
            key: "datacenter",
            label: "Data & Profile",
            icon: Database,
            onClick: () => {
              setSettingsOpen(false);
              onOpenWorkspaceTab?.("datacenter");
            },
          },
          {
            key: "hub",
            label: "Workspace Hub",
            icon: Boxes,
            onClick: () => {
              setSettingsOpen(false);
              onOpenWorkspaceTab?.("hub");
            },
          },
          {
            key: "intelligence",
            label: "Intelligence Lab",
            icon: Sparkles,
            onClick: () => {
              setSettingsOpen(false);
              onOpenWorkspaceTab?.("intelligence");
            },
          },
          {
            key: "ide",
            label: "MASTER IDE",
            icon: Code2,
            spanTwo: true,
            onClick: () => {
              setSettingsOpen(false);
              onOpenWorkspaceTab?.("ide");
            },
          },
        ].filter(
          (item) =>
            !q ||
            item.label.toLowerCase().includes(q) ||
            "system & workspace".includes(q)
        );
        const showCharMic = !q || "character mic".includes(q) || "microphone".includes(q);
        const showChatbot = !q || "switch to chatbot".includes(q) || "chat".includes(q);
        const switchModeLabel = `Switch to ${isHologram ? "AETHER Core" : "AERIS Hologram"}`;
        const showSwitchMode = !q || switchModeLabel.toLowerCase().includes(q);
        const noMatches =
          !showHologramCard &&
          systemItems.length === 0 &&
          !showCharMic &&
          !showChatbot &&
          !showSwitchMode;

        return (
          <div
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 p-3 sm:p-4"
            onClick={() => setSettingsOpen(false)}
          >
            <div
              data-testid="core-hold-settings-panel"
              onClick={(e) => e.stopPropagation()}
              className="flex w-full max-w-md max-h-[min(86dvh,calc(100dvh-1.5rem))] flex-col overflow-hidden rounded-2xl border border-purple-500/40 bg-[#090714] shadow-[0_0_50px_rgba(168,85,247,0.22)] aether-fade-in"
            >
              {/* Fixed Top Header: "Settings" + Search Bar directly below it */}
              <div className="shrink-0 space-y-2.5 border-b border-purple-500/25 p-4 sm:px-5 sm:pt-4 sm:pb-3.5">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-base font-semibold text-white">
                    Settings
                  </h2>
                  <button
                    type="button"
                    onClick={() => setSettingsOpen(false)}
                    aria-label="Close settings"
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-purple-500/30 bg-black text-neutral-300 hover:text-white cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="flex items-center gap-2 rounded-xl border border-neutral-800 bg-black px-3 py-2 focus-within:border-purple-400/60 transition-colors">
                  <Search className="h-3.5 w-3.5 text-neutral-500 shrink-0" />
                  <input
                    type="text"
                    value={settingsQuery}
                    onChange={(e) => setSettingsQuery(e.target.value)}
                    placeholder="Search..."
                    aria-label="Search..."
                    className="w-full bg-transparent text-xs text-white placeholder:text-neutral-500 focus:outline-none"
                  />
                </div>
              </div>

              <div
                style={{ WebkitOverflowScrolling: "touch" }}
                className="min-h-0 flex-1 overflow-y-auto overscroll-contain touch-pan-y scroll-smooth p-4 sm:p-5 pt-3 pb-[calc(1.25rem+env(safe-area-inset-bottom))] space-y-3"
              >
                {noMatches && (
                  <div className="rounded-xl border border-neutral-800 bg-black/60 p-4 text-center text-xs text-neutral-400">
                    No matching settings.
                  </div>
                )}

                {/* Upload or Change Hologram */}
                {showHologramCard && (
                  <div className="rounded-xl border border-neutral-800 bg-[#05060f] p-3 space-y-2">
                    <div className="text-xs font-semibold text-white">
                      Upload or Change Hologram
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => triggerHologramUpload("aeris")}
                        data-testid="upload-aeris-hologram-btn"
                        className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-sky-500/40 bg-sky-500/10 px-3 py-2 text-xs font-medium text-sky-200 hover:bg-sky-500/20 cursor-pointer"
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        <span>AERIS Hologram</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => triggerHologramUpload("aether")}
                        data-testid="upload-aether-hologram-btn"
                        className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-neutral-700 bg-neutral-900 px-3 py-2 text-xs font-medium text-neutral-200 hover:border-sky-400 cursor-pointer"
                      >
                        <Upload className="h-3.5 w-3.5" />
                        <span>AETHER Hologram</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* Purple-Referenced Relevant Settings & System Options */}
                {systemItems.length > 0 && (
                  <div className="rounded-xl border border-purple-500/30 bg-purple-950/15 p-3 space-y-2">
                    <div className="text-xs font-semibold text-purple-200">
                      System &amp; Workspace
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {systemItems.map((item) => {
                        const Icon = item.icon;
                        return (
                          <button
                            key={item.key}
                            type="button"
                            onClick={item.onClick}
                            className={`${
                              item.spanTwo ? "col-span-2 justify-center" : ""
                            } inline-flex items-center gap-2 rounded-xl border border-purple-500/25 bg-black/70 px-2.5 py-2 text-xs font-medium text-neutral-200 hover:border-purple-400 hover:text-white cursor-pointer`}
                          >
                            <Icon className="h-3.5 w-3.5 text-purple-300 shrink-0" />
                            <span className="truncate">{item.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Compact Character Mic Toggle — directly above Switch to Chatbot */}
                {showCharMic && (
                  <button
                    type="button"
                    onClick={() => void handleToggleMicrophone()}
                    data-testid="stage-mic-toggle-btn"
                    aria-pressed={micActive}
                    aria-label={
                      micActive
                        ? "Character Mic ON, tap to turn OFF"
                        : "Character Mic OFF, tap to turn ON"
                    }
                    className={`w-full inline-flex items-center justify-between gap-2 rounded-xl border px-4 py-2.5 text-xs font-semibold cursor-pointer transition-colors ${
                      micActive
                        ? "border-emerald-400/70 bg-emerald-600/25 text-emerald-100 hover:bg-emerald-600/35 shadow-[0_0_18px_rgba(16,185,129,0.2)]"
                        : "border-neutral-700 bg-[#0d1222] text-neutral-200 hover:border-sky-400 hover:text-white"
                    }`}
                  >
                    <span className="inline-flex items-center gap-2">
                      {micActive ? (
                        <Mic className="h-4 w-4 text-emerald-300" />
                      ) : (
                        <MicOff className="h-4 w-4 text-neutral-400" />
                      )}
                      <span>Character Mic</span>
                    </span>
                    <span
                      className={`rounded-md px-2 py-0.5 text-[11px] font-bold tracking-wide ${
                        micActive
                          ? "bg-emerald-500/30 text-emerald-200"
                          : "bg-neutral-800 text-neutral-400"
                      }`}
                    >
                      {micActive ? "ON" : "OFF"}
                    </span>
                  </button>
                )}

                {/* Blue Switch to Chatbot Action */}
                {showChatbot && (
                  <button
                    type="button"
                    onClick={() => {
                      setSettingsOpen(false);
                      onOpenChatbot?.();
                    }}
                    data-testid="settings-switch-chatbot-btn"
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-sky-400/60 bg-sky-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-sky-500 cursor-pointer transition-colors shadow-[0_0_20px_rgba(56,189,248,0.22)]"
                  >
                    <MessageSquare className="h-4 w-4" />
                    <span>Switch to Chatbot</span>
                  </button>
                )}

                {showSwitchMode && (
                  <button
                    type="button"
                    onClick={() => {
                      handleIdentitySwitch();
                      setSettingsOpen(false);
                    }}
                    className="w-full rounded-xl bg-white px-4 py-2.5 text-xs font-semibold text-black hover:bg-neutral-200 cursor-pointer transition-colors"
                  >
                    {switchModeLabel}
                  </button>
                )}
              </div>
            </div>
          </div>
        );
      })()}
    </section>
  );
};
