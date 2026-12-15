import React, { useEffect, useRef, useState } from "react";
import {
  Mic,
  MicOff,
  MessageSquare,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import { AetherActivityState, CoreVisualMode } from "../types/aether";
import {
  AerisSpatialState,
  AppVoiceCommandType,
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
import { AerisHologram3D } from "./AerisHologram3D";

interface AetherCoreStageProps {
  mode?: CoreVisualMode;
  onModeChange?: (mode: CoreVisualMode) => void;
  onOpenChatbot?: () => void;
  activity: AetherActivityState;
  speechAmplitude?: number;
  aerisState: AerisSpatialState;
  onUpdateAerisState: React.Dispatch<React.SetStateAction<AerisSpatialState>>;
  onAppVoiceCommand?: (command: AppVoiceCommandType, rawText: string) => void;
  muted?: boolean;
  onToggleMute?: () => void;
}

export const AetherCoreStage: React.FC<AetherCoreStageProps> = ({
  mode = "core",
  onModeChange,
  onOpenChatbot,
  activity,
  speechAmplitude = 0,
  aerisState,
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

  // Press-and-hold Stage Settings Panel state
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [micActive, setMicActive] = useState(false);
  const [micAmp, setMicAmp] = useState(0);
  const [micStatusNote, setMicStatusNote] = useState<string | null>(null);

  const micStreamRef = useRef<MediaStream | null>(null);
  const micAudioCtxRef = useRef<AudioContext | null>(null);
  const micRafRef = useRef<number>(0);

  const holdStateRef = useRef<{
    timer: number | null;
    startX: number;
    startY: number;
    pointerDown: boolean;
    longPressTriggered: boolean;
    travel: number;
  }>({
    timer: null,
    startX: 0,
    startY: 0,
    pointerDown: false,
    longPressTriggered: false,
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

  const stopStageMicrophone = () => {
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
  };

  useEffect(() => {
    return () => {
      stopStageMicrophone();
      if (holdStateRef.current.timer !== null) {
        window.clearTimeout(holdStateRef.current.timer);
      }
    };
  }, []);

  const handleToggleMicrophone = async () => {
    setMicStatusNote(null);
    if (micActive) {
      stopStageMicrophone();
      setMicStatusNote("Microphone turned OFF.");
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      setMicStatusNote("Microphone capture is unavailable in this browser.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const liveTrack = stream.getAudioTracks().find((t) => t.readyState === "live");
      if (!liveTrack) {
        for (const t of stream.getTracks()) t.stop();
        setMicStatusNote("No active microphone input detected.");
        return;
      }

      liveTrack.onended = () => {
        stopStageMicrophone();
        setMicStatusNote("Microphone disconnected.");
      };

      micStreamRef.current = stream;
      setMicActive(true);
      setMicStatusNote("Microphone is ON and listening.");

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
    } catch (err) {
      stopStageMicrophone();
      const msg =
        err instanceof Error && err.name === "NotAllowedError"
          ? "Microphone permission was denied in browser settings."
          : "Could not access device microphone.";
      setMicStatusNote(msg);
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

  const clearHoldTimer = () => {
    if (holdStateRef.current.timer !== null) {
      window.clearTimeout(holdStateRef.current.timer);
      holdStateRef.current.timer = null;
    }
  };

  const handleStagePointerDownCapture = (e: React.PointerEvent<HTMLDivElement>) => {
    // Ignore button presses in top/bottom overlay bars
    const targetEl = e.target as HTMLElement | null;
    if (targetEl?.closest("button, input, label")) return;

    clearHoldTimer();
    const hs = holdStateRef.current;
    hs.pointerDown = true;
    hs.longPressTriggered = false;
    hs.startX = e.clientX;
    hs.startY = e.clientY;
    hs.travel = 0;

    hs.timer = window.setTimeout(() => {
      if (hs.pointerDown && hs.travel < 10) {
        hs.longPressTriggered = true;
        setSettingsOpen(true);
      }
    }, 450);
  };

  const handleStagePointerMoveCapture = (e: React.PointerEvent<HTMLDivElement>) => {
    const hs = holdStateRef.current;
    if (!hs.pointerDown) return;
    hs.travel = Math.hypot(e.clientX - hs.startX, e.clientY - hs.startY);
    if (hs.travel >= 10) {
      clearHoldTimer();
    }
  };

  const handleStagePointerUpCapture = (e: React.PointerEvent<HTMLDivElement>) => {
    const targetEl = e.target as HTMLElement | null;
    const hs = holdStateRef.current;
    const wasTapOnCoreStage =
      hs.pointerDown &&
      !hs.longPressTriggered &&
      hs.travel < 8 &&
      !targetEl?.closest("button, input, label");

    clearHoldTimer();
    hs.pointerDown = false;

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
          clearHoldTimer();
          holdStateRef.current.pointerDown = false;
        }}
        onContextMenu={(e) => e.preventDefault()}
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
                <span>Mic ON</span>
              </span>
            )}
          </div>
        )}
      </div>

      {/* Press-and-Hold Settings Panel */}
      {settingsOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 p-3 sm:p-4"
          onClick={() => setSettingsOpen(false)}
        >
          <div
            data-testid="core-hold-settings-panel"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-sky-500/35 bg-[#070c1a] p-5 space-y-4 shadow-[0_0_50px_rgba(56,189,248,0.2)] aether-fade-in"
          >
            <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
              <h2 className="font-display text-base font-semibold text-white">
                Settings
              </h2>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                aria-label="Close settings"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-neutral-800 bg-black text-neutral-300 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Microphone ON / OFF Toggle */}
            <div className="rounded-xl border border-neutral-800 bg-[#040711] p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-3">
                <div className="text-xs font-semibold text-white">Microphone</div>

                <button
                  type="button"
                  onClick={() => void handleToggleMicrophone()}
                  data-testid="stage-mic-toggle-btn"
                  aria-pressed={micActive}
                  aria-label={micActive ? "Microphone status ON, tap to turn OFF" : "Microphone status OFF, tap to turn ON"}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold cursor-pointer transition-colors ${
                    micActive
                      ? "border-emerald-400 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30"
                      : "border-neutral-700 bg-neutral-900 text-neutral-200 hover:border-sky-400 hover:text-white"
                  }`}
                >
                  {micActive ? (
                    <>
                      <Mic className="h-4 w-4 text-emerald-300" />
                      <span>ON</span>
                    </>
                  ) : (
                    <>
                      <MicOff className="h-4 w-4 text-neutral-400" />
                      <span>OFF</span>
                    </>
                  )}
                </button>
              </div>
              {micStatusNote && !micActive && micStatusNote !== "Microphone turned OFF." && (
                <p className="text-[11px] text-rose-300">{micStatusNote}</p>
              )}
            </div>

            {/* Upload or Change Hologram */}
            <div className="rounded-xl border border-neutral-800 bg-[#040711] p-3.5 space-y-2.5">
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

            {/* Blue Switch to Chatbot Action */}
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

            <button
              type="button"
              onClick={() => {
                handleIdentitySwitch();
                setSettingsOpen(false);
              }}
              className="w-full rounded-xl bg-white px-4 py-2.5 text-xs font-semibold text-black hover:bg-neutral-200 cursor-pointer transition-colors"
            >
              Switch to {isHologram ? "AETHER Core" : "AERIS Hologram"}
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
