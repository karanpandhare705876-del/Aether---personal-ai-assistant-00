import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Plus,
  Camera,
  Image as ImageIcon,
  FileUp,
  Brain,
  Mic,
  MicOff,
  Send,
  Square,
  Check,
  Volume2,
  VolumeX,
  X,
  ChevronDown,
  Trash2,
  FileText,
  Loader2,
  MessageSquarePlus,
  Search,
  Pencil,
  RotateCw,
  PanelLeft,
  ShieldCheck,
  Sparkles,
  FolderKanban,
  Library,
  Plug,
  MessageSquare,
  Wand2,
  Pause,
  Play,
  Monitor,
  Boxes,
  Sliders,
  Cpu,
  Database,
  Music,
  Video,
  RefreshCw,
  Code2,
} from "lucide-react";
import {
  AetherActivityState,
  AetherMemoryPreferences,
  AetherNotificationItem,
  AetherWorkflow,
  AiChatProviderId,
  AssistantCompanionId,
  ChatAttachment,
  ChatConversation,
  ChatFeedbackEntry,
  ChatMessage,
  ChatProject,
  ChatbotWorkspaceTab,
  GeneratedImageArtifact,
  LibraryItem,
  ModelRouterPreference,
  PersonalityMode,
  RoutedModelCandidate,
  TaskManagerItem,
  UserProfileState,
  VoiceIdentityId,
  VoiceSettingsState,
} from "../types/aether";
import { AetherSafeBackupPayload } from "../architecture/aetherCapabilities";
import { getActiveVoiceProfile } from "../utils/voiceProfiles";
import { VoicePlaybackStatus, voiceAudioController } from "../utils/voicePlayer";
import {
  AerisCommandType,
  AppVoiceCommandType,
  classifyVoiceCommand,
} from "../utils/aerisVoiceCommands";
import { CameraCaptureModal } from "./CameraCaptureModal";
import { ShareMessageModal } from "./ShareMessageModal";
import { MemorySettingsModal } from "./MemorySettingsModal";
import { PermissionConsentModal, PermissionKind } from "./PermissionConsentModal";
import { AetherLogo } from "./AetherLogo";
import { ChatMessageRow } from "./ChatMessageRow";

const ImagesStudio = lazy(() =>
  import("./ImagesStudio").then((m) => ({ default: m.ImagesStudio }))
);
const LibraryView = lazy(() =>
  import("./LibraryView").then((m) => ({ default: m.LibraryView }))
);
const ProjectsView = lazy(() =>
  import("./ProjectsView").then((m) => ({ default: m.ProjectsView }))
);
const ModelsRouterView = lazy(() =>
  import("./ModelsRouterView").then((m) => ({ default: m.ModelsRouterView }))
);
const IntegrationsView = lazy(() =>
  import("./IntegrationsView").then((m) => ({ default: m.IntegrationsView }))
);
const DataControlCenterView = lazy(() =>
  import("./DataControlCenterView").then((m) => ({
    default: m.DataControlCenterView,
  }))
);
const WorkspaceHubView = lazy(() =>
  import("./WorkspaceHubView").then((m) => ({ default: m.WorkspaceHubView }))
);
const IntelligenceLabView = lazy(() =>
  import("./IntelligenceLabView").then((m) => ({ default: m.IntelligenceLabView }))
);
const MasterIdeView = lazy(() =>
  import("./MasterIdeView").then((m) => ({ default: m.MasterIdeView }))
);

interface MainChatbotProps {
  workspaceTab?: ChatbotWorkspaceTab;
  onWorkspaceTabChange?: (tab: ChatbotWorkspaceTab) => void;
  sidebarOpen?: boolean;
  onSetSidebarOpen?: (open: boolean) => void;
  conversations: ChatConversation[];
  activeConversationId: string;
  memoryPrefs: AetherMemoryPreferences;
  userProfile: UserProfileState;
  feedbackEntries: ChatFeedbackEntry[];
  modelRouterPref: ModelRouterPreference;
  libraryItems: LibraryItem[];
  chatProjects: ChatProject[];
  activeCompanion: AssistantCompanionId;
  activeChatProjectId: string | null;
  isStreaming: boolean;
  voiceSettings: VoiceSettingsState;
  workflows: AetherWorkflow[];
  notifications: AetherNotificationItem[];
  tasks: TaskManagerItem[];
  onChangeCompanion: (companion: AssistantCompanionId) => void;
  onUpdateVoiceSettings: (next: VoiceSettingsState) => void;
  onUpdateUserProfile: (next: UserProfileState) => void;
  onUpdateModelRouterPref: (next: ModelRouterPreference) => void;
  onRateMessage: (
    msgId: string,
    rating: "like" | "dislike",
    reason?: string,
    details?: string
  ) => void;
  onReportMessage: (msgId: string, reason: string) => void;
  onDeleteFeedbackEntry: (id: string) => void;
  onClearFeedback: () => void;
  onOpenVoiceSettings: () => void;
  onSpeechAmplitude: (amp: number) => void;
  onAerisVoiceCommand?: (cmd: AerisCommandType) => void;
  onAppVoiceCommand?: (cmd: AppVoiceCommandType, rawText?: string) => void;
  onUpdateMemoryPrefs: (prefs: AetherMemoryPreferences) => void;
  onSelectConversation: (id: string) => void;
  onNewConversation: (projectId?: string) => void;
  onRenameConversation: (id: string, title: string) => void;
  onDeleteConversation: (id: string) => void;
  onClearAllConversations: () => void;
  onSendMessage: (
    text: string,
    attachments: ChatAttachment[],
    options: { deepThinking: boolean; webSearch: boolean }
  ) => Promise<void> | void;
  onGenerateInlineImage: (prompt: string) => Promise<void>;
  onRegenerateResponse: (
    assistantMsgId: string,
    options: { deepThinking: boolean; webSearch: boolean; forceWebSearch?: boolean }
  ) => void;
  onEditAndResendMessage: (
    userMsgId: string,
    newText: string,
    options: { deepThinking: boolean; webSearch: boolean }
  ) => void;
  onStopStreaming: () => void;
  onActivityChange: (state: AetherActivityState) => void;
  onSaveLibraryItem: (item: LibraryItem) => void;
  onDeleteLibraryItem: (id: string) => void;
  onSaveGeneratedImage: (artifact: GeneratedImageArtifact) => void;
  onSelectChatProject: (id: string | null) => void;
  onCreateChatProject: (name: string, description: string, instructions: string) => void;
  onUpdateChatProject: (id: string, updater: (p: ChatProject) => ChatProject) => void;
  onDeleteChatProject: (id: string) => void;
  onIntegrationsChanged: () => void;
  onAddWorkflow: (wf: AetherWorkflow) => void;
  onToggleWorkflow: (id: string) => void;
  onDeleteWorkflow: (id: string) => void;
  onRunWorkflow: (wf: AetherWorkflow) => Promise<void>;
  onMarkNotificationsRead: () => void;
  onAddTask: (task: TaskManagerItem) => void;
  onToggleTaskStatus: (id: string) => void;
  onDeleteTask: (id: string) => void;
  onClearTasks: () => void;
  onRestoreBackup: (payload: AetherSafeBackupPayload) => void;
}

interface SpeechRecognitionResultItem {
  isFinal?: boolean;
  0: { transcript: string };
}

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: { resultIndex?: number; results: ArrayLike<SpeechRecognitionResultItem> }) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

const TabLoader = () => (
  <div className="flex flex-1 items-center justify-center bg-black text-xs text-neutral-400">
    <Loader2 className="mr-2 h-4 w-4 animate-spin text-white" />
    <span>Loading module...</span>
  </div>
);

export const MainChatbot: React.FC<MainChatbotProps> = ({
  workspaceTab: controlledWorkspaceTab,
  onWorkspaceTabChange,
  sidebarOpen: controlledSidebarOpen,
  onSetSidebarOpen,
  conversations,
  activeConversationId,
  memoryPrefs,
  userProfile,
  feedbackEntries,
  modelRouterPref,
  libraryItems,
  chatProjects,
  activeCompanion,
  activeChatProjectId,
  isStreaming,
  voiceSettings,
  workflows,
  notifications,
  tasks,
  onChangeCompanion,
  onUpdateVoiceSettings,
  onUpdateUserProfile,
  onUpdateModelRouterPref,
  onRateMessage,
  onReportMessage,
  onDeleteFeedbackEntry,
  onClearFeedback,
  onOpenVoiceSettings,
  onSpeechAmplitude,
  onAerisVoiceCommand,
  onAppVoiceCommand,
  onUpdateMemoryPrefs,
  onSelectConversation,
  onNewConversation,
  onRenameConversation,
  onDeleteConversation,
  onClearAllConversations,
  onSendMessage,
  onGenerateInlineImage,
  onRegenerateResponse,
  onEditAndResendMessage,
  onStopStreaming,
  onActivityChange,
  onSaveLibraryItem,
  onDeleteLibraryItem,
  onSaveGeneratedImage,
  onSelectChatProject,
  onCreateChatProject,
  onUpdateChatProject,
  onDeleteChatProject,
  onIntegrationsChanged,
  onAddWorkflow,
  onToggleWorkflow,
  onDeleteWorkflow,
  onRunWorkflow,
  onMarkNotificationsRead,
  onAddTask,
  onToggleTaskStatus,
  onDeleteTask,
  onClearTasks,
  onRestoreBackup,
}) => {
  const activeConversation = useMemo(
    () =>
      conversations.find((c) => c.id === activeConversationId) ??
      conversations[0],
    [conversations, activeConversationId]
  );
  const messages = activeConversation?.messages ?? [];
  const [visibleWindowCount, setVisibleWindowCount] = useState(40);
  useEffect(() => {
    setVisibleWindowCount(40);
  }, [activeConversationId]);
  const hiddenMessageCount = Math.max(0, messages.length - visibleWindowCount);
  const visibleMessages = useMemo(
    () => (hiddenMessageCount > 0 ? messages.slice(hiddenMessageCount) : messages),
    [messages, hiddenMessageCount]
  );

  const activeProject = useMemo(
    () =>
      chatProjects.find((p) => p.id === activeConversation?.projectId) ?? null,
    [chatProjects, activeConversation?.projectId]
  );

  const [internalWorkspaceTab, setInternalWorkspaceTab] = useState<ChatbotWorkspaceTab>("chat");
  const workspaceTab = controlledWorkspaceTab ?? internalWorkspaceTab;
  const setWorkspaceTab = useCallback(
    (next: ChatbotWorkspaceTab) => {
      if (onWorkspaceTabChange) {
        onWorkspaceTabChange(next);
      } else {
        setInternalWorkspaceTab(next);
      }
    },
    [onWorkspaceTabChange]
  );
  const [internalSidebarOpen, setInternalSidebarOpen] = useState(false);
  const sidebarOpen = controlledSidebarOpen ?? internalSidebarOpen;
  const setSidebarOpen = useCallback(
    (next: boolean | ((prev: boolean) => boolean)) => {
      if (onSetSidebarOpen) {
        if (typeof next === "function") {
          onSetSidebarOpen(next(controlledSidebarOpen ?? false));
        } else {
          onSetSidebarOpen(next);
        }
      } else {
        setInternalSidebarOpen(next);
      }
    },
    [controlledSidebarOpen, onSetSidebarOpen]
  );
  const [historyQuery, setHistoryQuery] = useState("");
  const [renamingConvId, setRenamingConvId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState("");
  const [confirmDeleteConvId, setConfirmDeleteConvId] = useState<string | null>(null);
  const [memoryOpen, setMemoryOpen] = useState(false);

  const [routedModels, setRoutedModels] = useState<RoutedModelCandidate[]>([]);
  const [input, setInput] = useState("");
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [plusOpen, setPlusOpen] = useState(false);
  const [deepThinking, setDeepThinking] = useState(false);

  const [cameraOpen, setCameraOpen] = useState(false);
  const [permissionModal, setPermissionModal] = useState<{
    open: boolean;
    kind: PermissionKind;
    deniedHelp?: boolean;
    onAllowed: () => void;
  } | null>(null);
  const grantedPermsRef = useRef<Record<PermissionKind, boolean>>({
    camera: false,
    microphone: false,
    screen: false,
    files: false,
  });
  const failedFilesRef = useRef<Record<string, File>>({});

  const [shareTarget, setShareTarget] = useState<{
    text: string;
    roleLabel: string;
  } | null>(null);

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copiedCodeKey, setCopiedCodeKey] = useState<string | null>(null);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [loadingTtsId, setLoadingTtsId] = useState<string | null>(null);
  const [playbackStatus, setPlaybackStatus] = useState<VoicePlaybackStatus>("idle");
  const [speechProgress, setSpeechProgress] = useState<{
    msgId: string;
    ratio: number;
    spokenSnippet: string;
  } | null>(null);
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [showScrollBottom, setShowScrollBottom] = useState(false);
  const [viewportHeight, setViewportHeight] = useState<number | null>(null);

  // Dislike picker target message ID
  const [dislikeTargetId, setDislikeTargetId] = useState<string | null>(null);

  // Concurrent-Safe Voice Capture & Conversational Loop
  const [recording, setRecording] = useState(false);
  const [micPaused, setMicPaused] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState("");
  const [voiceConversationMode, setVoiceConversationMode] = useState(false);
  const [voiceBanner, setVoiceBanner] = useState<string | null>(null);

  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const plusMenuRef = useRef<HTMLDivElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const isNearBottomRef = useRef(true);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const isStartingMicRef = useRef(false);
  const finalizedIndexRef = useRef(0);
  const voiceLoopRef = useRef(false);
  const lastSpokenAssistantIdRef = useRef<string | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);

  voiceLoopRef.current = voiceConversationMode;

  const requestExplicitPermission = (
    kind: PermissionKind,
    onAllowed: () => void,
    forcePrompt = false
  ) => {
    if (!forcePrompt && grantedPermsRef.current[kind]) {
      onAllowed();
      return;
    }
    setPermissionModal({
      open: true,
      kind,
      deniedHelp: false,
      onAllowed: () => {
        grantedPermsRef.current[kind] = true;
        setPermissionModal(null);
        onAllowed();
      },
    });
  };

  const refreshRoutedModels = async () => {
    try {
      const resp = await fetch("/api/models/router");
      if (resp.ok) {
        const d = (await resp.json()) as { models?: RoutedModelCandidate[] };
        setRoutedModels(d.models ?? []);
      }
    } catch {
      // Ignore network hiccup
    }
  };

  useEffect(() => {
    void refreshRoutedModels();
  }, [workspaceTab]);

  // Adapt container height cleanly when mobile virtual keyboards open/close
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const syncViewport = () => {
      const topBarHeight = 56;
      if (vv.height < window.innerHeight - 80) {
        setViewportHeight(Math.max(260, vv.height - topBarHeight));
      } else {
        setViewportHeight(null);
      }
    };
    vv.addEventListener("resize", syncViewport);
    vv.addEventListener("scroll", syncViewport);
    return () => {
      vv.removeEventListener("resize", syncViewport);
      vv.removeEventListener("scroll", syncViewport);
    };
  }, []);

  // Auto-resize composer height cleanly up to 140px
  useEffect(() => {
    const el = composerRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(140, Math.max(44, el.scrollHeight))}px`;
  }, [input]);

  // Always anchor to bottom when switching conversation/adding message
  useEffect(() => {
    if (scrollRef.current && workspaceTab === "chat") {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
      isNearBottomRef.current = true;
      setShowScrollBottom(false);
    }
  }, [messages.length, activeConversationId, workspaceTab]);

  // Follow streaming output smoothly only while user remains near bottom
  const lastMsgContentLen = messages[messages.length - 1]?.content?.length ?? 0;
  useEffect(() => {
    if (
      isStreaming &&
      isNearBottomRef.current &&
      scrollRef.current &&
      workspaceTab === "chat"
    ) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [isStreaming, lastMsgContentLen, workspaceTab]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (
        plusMenuRef.current &&
        !plusMenuRef.current.contains(e.target as Node)
      ) {
        setPlusOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  const micCancelledRef = useRef(false);

  const stopVoicePlayback = useCallback(() => {
    voiceAudioController.stop(false);
    setSpeakingId(null);
    setLoadingTtsId(null);
    setPlaybackStatus("idle");
    setSpeechProgress(null);
    onSpeechAmplitude(0);
    if (!isStreaming && !recording) {
      onActivityChange("idle");
    }
  }, [isStreaming, recording, onSpeechAmplitude, onActivityChange]);

  const stopActiveMicEngine = (cancelDiscard = false) => {
    micCancelledRef.current = cancelDiscard;
    isStartingMicRef.current = false;
    if (recognitionRef.current) {
      const rec = recognitionRef.current;
      recognitionRef.current = null;
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      try {
        rec.stop();
      } catch {
        // Ignore stop race
      }
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // Ignore stop race
      }
    }
    mediaRecorderRef.current = null;
    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) track.stop();
      mediaStreamRef.current = null;
    }
    setRecording(false);
    setMicPaused(false);
    setInterimTranscript("");
    setVoiceBanner(null);
  };

  useEffect(() => {
    return () => {
      voiceLoopRef.current = false;
      stopActiveMicEngine(true);
      stopVoicePlayback();
    };
  }, []);

  // Automatically speak completed AI replies (skipping empty & error messages) when Voice Mode or Auto-Speak is active
  useEffect(() => {
    if ((!voiceConversationMode && !voiceSettings.autoSpeakReplies) || isStreaming) {
      return;
    }
    const last = messages[messages.length - 1];
    if (
      last &&
      last.role === "assistant" &&
      !last.isStreaming &&
      !last.error &&
      last.content.trim() &&
      lastSpokenAssistantIdRef.current !== last.id
    ) {
      lastSpokenAssistantIdRef.current = last.id;
      void playSpeechForMessage(last, () => {
        if (voiceLoopRef.current) {
          startSingleVoiceTurn(true);
        }
      });
    }
  }, [voiceConversationMode, voiceSettings.autoSpeakReplies, isStreaming, messages]);

  const filteredConversations = useMemo(() => {
    const q = historyQuery.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.messages.some((m) => m.content.toLowerCase().includes(q))
    );
  }, [conversations, historyQuery]);

  const generatedGallery = useMemo<GeneratedImageArtifact[]>(
    () =>
      libraryItems
        .filter((i) => i.source === "generated-image" && i.dataUrl)
        .map((i) => ({
          id: i.id,
          prompt: i.prompt || i.name,
          dataUrl: i.dataUrl!,
          mimeType: i.mimeType,
          aspectRatio: "1:1",
          createdAt: i.createdAt,
        })),
    [libraryItems]
  );

  const handleCopy = useCallback(async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      // Ignore clipboard failure
    }
  }, []);

  const handleCopyCode = useCallback(async (key: string, code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCodeKey(key);
      setTimeout(() => setCopiedCodeKey((prev) => (prev === key ? null : prev)), 1500);
    } catch {
      // Ignore clipboard failure
    }
  }, []);

  const playSpeechForMessage = async (
    msg: ChatMessage,
    onDoneCallback?: () => void
  ) => {
    stopVoicePlayback();
    if (msg.error) {
      onDoneCallback?.();
      return;
    }
    const speakText = msg.content.trim();
    if (!speakText) {
      onDoneCallback?.();
      return;
    }

    const cleanedPreview = speakText
      .replace(/```[\s\S]*?```/g, " [code block] ")
      .replace(/`([^`]+)`/g, "$1")
      .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
      .replace(/[*_#>~]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();

    const profile = getActiveVoiceProfile(voiceSettings, msg.voiceIdentity);
    setLoadingTtsId(msg.id);
    setSpeechProgress({ msgId: msg.id, ratio: 0, spokenSnippet: "" });
    onActivityChange("speaking");

    await voiceAudioController.play({
      text: speakText,
      profile,
      provider: voiceSettings.provider,
      muted: voiceSettings.muted,
      onStatusChange: (status) => {
        setPlaybackStatus(status);
        if (status === "playing") {
          setLoadingTtsId(null);
          setSpeakingId(msg.id);
        } else if (status === "paused") {
          setLoadingTtsId(null);
          setSpeakingId(msg.id);
        } else if (status === "idle") {
          setLoadingTtsId(null);
          setSpeakingId(null);
          setSpeechProgress(null);
        }
      },
      onProgress: ({ ratio, spokenCharIndex }) => {
        const end = Math.min(cleanedPreview.length, spokenCharIndex + 40);
        const start = Math.max(0, end - 80);
        const snippet = cleanedPreview.slice(start, Math.max(start, spokenCharIndex)).trim();
        setSpeechProgress({
          msgId: msg.id,
          ratio,
          spokenSnippet: snippet,
        });
      },
      onAmplitude: onSpeechAmplitude,
      onError: (errMsg) => {
        setVoiceBanner(errMsg);
        setTimeout(() => setVoiceBanner(null), 3200);
      },
      onDone: () => {
        setSpeakingId(null);
        setLoadingTtsId(null);
        setPlaybackStatus("idle");
        setSpeechProgress(null);
        onSpeechAmplitude(0);
        if (!isStreaming) onActivityChange("idle");
        onDoneCallback?.();
      },
    });
  };

  const playbackIdsRef = useRef({ speakingId, loadingTtsId });
  playbackIdsRef.current = { speakingId, loadingTtsId };
  const playSpeechRef = useRef(playSpeechForMessage);
  playSpeechRef.current = playSpeechForMessage;

  const handleToggleVoicePlayback = useCallback(
    async (msg: ChatMessage) => {
      const { speakingId: sId, loadingTtsId: lId } = playbackIdsRef.current;
      if (sId === msg.id || lId === msg.id) {
        stopVoicePlayback();
        return;
      }
      await playSpeechRef.current(msg);
    },
    [stopVoicePlayback]
  );

  const handleCaptureScreen = async () => {
    try {
      if (!navigator.mediaDevices?.getDisplayMedia) {
        setVoiceBanner("Screen capture is not supported in this browser.");
        setTimeout(() => setVoiceBanner(null), 2800);
        return;
      }
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true });
      const video = document.createElement("video");
      video.srcObject = stream;
      await video.play();

      const canvas = document.createElement("canvas");
      canvas.width = Math.min(1600, video.videoWidth || 1280);
      canvas.height = Math.round(
        (canvas.width / Math.max(1, video.videoWidth || 1280)) *
          (video.videoHeight || 720)
      );
      const ctx = canvas.getContext("2d");
      ctx?.drawImage(video, 0, 0, canvas.width, canvas.height);
      for (const track of stream.getTracks()) track.stop();

      const dataUrl = canvas.toDataURL("image/png");
      const attId = `scr-${Date.now()}`;
      setAttachments((prev) => [
        ...prev,
        {
          id: attId,
          name: `screen-${new Date().toLocaleTimeString()}.png`,
          mimeType: "image/png",
          kind: "image",
          previewUrl: dataUrl,
          dataBase64: dataUrl.split(",")[1] ?? "",
          sizeBytes: Math.round((dataUrl.length * 3) / 4),
        },
      ]);
      onSaveLibraryItem({
        id: `lib-${attId}`,
        name: `Screen Capture (${new Date().toLocaleTimeString()})`,
        kind: "image",
        mimeType: "image/png",
        sizeBytes: Math.round((dataUrl.length * 3) / 4),
        dataUrl,
        source: "screen",
        createdAt: Date.now(),
      });
      setWorkspaceTab("chat");
    } catch (err) {
      const name = err instanceof Error ? err.name : "";
      if (name === "NotAllowedError" || name === "PermissionDeniedError") {
        setPermissionModal({
          open: true,
          kind: "screen",
          deniedHelp: true,
          onAllowed: () => {
            setPermissionModal(null);
            void handleCaptureScreen();
          },
        });
      }
    }
  };

  const handleShare = useCallback(async (msg: ChatMessage) => {
    const roleLabel = msg.role === "user" ? "User" : "AERIS";
    if (navigator.share) {
      try {
        await navigator.share({
          title: `AERIS – ${roleLabel}`,
          text: msg.content,
        });
        return;
      } catch {
        // Fallback to modal
      }
    }
    setShareTarget({ text: msg.content, roleLabel });
  }, []);

  const handleStartEdit = useCallback((msgId: string) => {
    setEditingMsgId(msgId);
  }, []);

  const handleCancelEdit = useCallback(() => {
    setEditingMsgId(null);
  }, []);

  const handleSaveEdit = useCallback(
    (
      msgId: string,
      nextText: string,
      options: { deepThinking: boolean; webSearch: boolean }
    ) => {
      setEditingMsgId(null);
      onEditAndResendMessage(msgId, nextText, options);
    },
    [onEditAndResendMessage]
  );

  const handleToggleDislikePicker = useCallback((msgId: string) => {
    setDislikeTargetId((prev) => (prev === msgId ? null : msgId));
  }, []);

  const handleCloseDislikePicker = useCallback(() => {
    setDislikeTargetId(null);
  }, []);

  const handleOpenIntegrations = useCallback(() => {
    setWorkspaceTab("integrations");
  }, []);

  const MAX_ATTACHMENT_BYTES = 20 * 1024 * 1024; // 20 MB

  const detectAttachmentCategory = (
    file: File
  ): { kind: ChatAttachment["kind"]; mode: "base64" | "text"; valid: boolean; reason?: string } => {
    const lower = file.name.toLowerCase();
    const mime = (file.type || "").toLowerCase();

    if (file.size > MAX_ATTACHMENT_BYTES) {
      return {
        kind: "file",
        mode: "base64",
        valid: false,
        reason: `Exceeds 20 MB limit (${(file.size / (1024 * 1024)).toFixed(1)} MB)`,
      };
    }

    if (
      mime.startsWith("image/") ||
      /\.(png|jpe?g|webp|gif|bmp|svg)$/.test(lower)
    ) {
      return { kind: "image", mode: "base64", valid: true };
    }
    if (
      mime.startsWith("audio/") ||
      /\.(mp3|wav|m4a|ogg|aac|flac|opus)$/.test(lower)
    ) {
      return { kind: "audio", mode: "base64", valid: true };
    }
    if (
      mime.startsWith("video/") ||
      /\.(mp4|webm|mov|mkv|avi|m4v)$/.test(lower)
    ) {
      return { kind: "video", mode: "base64", valid: true };
    }
    if (mime === "application/pdf" || lower.endsWith(".pdf")) {
      return { kind: "file", mode: "base64", valid: true };
    }
    if (
      mime.startsWith("text/") ||
      mime === "application/json" ||
      mime === "application/xml" ||
      /\.(txt|md|csv|json|xml|yaml|yml|log|html?|css|js|ts|tsx|jsx|py|sql|sh)$/.test(lower)
    ) {
      return { kind: "file", mode: "text", valid: true };
    }

    return {
      kind: "file",
      mode: "text",
      valid: false,
      reason: "Unsupported format. Supported: Images, Audio, Video, PDF, and Text/Docs.",
    };
  };

  const readSingleAttachmentFile = async (file: File, existingId?: string) => {
    const id = existingId || `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const info = detectAttachmentCategory(file);

    if (!info.valid) {
      failedFilesRef.current[id] = file;
      const errEntry: ChatAttachment = {
        id,
        name: file.name,
        mimeType: file.type || "application/octet-stream",
        kind: info.kind,
        sizeBytes: file.size,
        uploadStatus: "error",
        uploadProgress: 0,
        uploadError: info.reason || "Invalid file",
      };
      setAttachments((prev) =>
        existingId ? prev.map((a) => (a.id === id ? errEntry : a)) : [...prev, errEntry]
      );
      return;
    }

    const pendingEntry: ChatAttachment = {
      id,
      name: file.name,
      mimeType: file.type || (info.kind === "file" && file.name.endsWith(".pdf") ? "application/pdf" : "text/plain"),
      kind: info.kind,
      sizeBytes: file.size,
      uploadStatus: "reading",
      uploadProgress: 8,
    };

    setAttachments((prev) =>
      existingId ? prev.map((a) => (a.id === id ? pendingEntry : a)) : [...prev, pendingEntry]
    );

    try {
      if (info.mode === "base64") {
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onprogress = (ev) => {
            if (ev.lengthComputable && ev.total > 0) {
              const pct = Math.min(95, Math.round((ev.loaded / ev.total) * 100));
              setAttachments((prev) =>
                prev.map((a) => (a.id === id ? { ...a, uploadProgress: pct } : a))
              );
            }
          };
          reader.onload = () => resolve(String(reader.result ?? ""));
          reader.onerror = () => reject(new Error("Could not read media file."));
          reader.readAsDataURL(file);
        });

        const base64 = dataUrl.split(",")[1] ?? "";
        const readyEntry: ChatAttachment = {
          id,
          name: file.name,
          mimeType: file.type || (info.kind === "image" ? "image/png" : info.kind === "audio" ? "audio/mpeg" : info.kind === "video" ? "video/mp4" : "application/pdf"),
          kind: info.kind,
          previewUrl: dataUrl,
          dataBase64: base64,
          sizeBytes: file.size,
          uploadStatus: "ready",
          uploadProgress: 100,
        };
        delete failedFilesRef.current[id];
        setAttachments((prev) => prev.map((a) => (a.id === id ? readyEntry : a)));

        if (info.kind === "image" || readyEntry.mimeType === "application/pdf") {
          onSaveLibraryItem({
            id: `lib-${id}`,
            name: file.name,
            kind: info.kind === "image" ? "image" : "document",
            mimeType: readyEntry.mimeType,
            sizeBytes: file.size,
            dataUrl,
            source: "upload",
            createdAt: Date.now(),
          });
        }
      } else {
        const textContent = await file.text();
        const readyEntry: ChatAttachment = {
          id,
          name: file.name,
          mimeType: file.type || "text/plain",
          kind: "file",
          textContent,
          sizeBytes: file.size,
          uploadStatus: "ready",
          uploadProgress: 100,
        };
        delete failedFilesRef.current[id];
        setAttachments((prev) => prev.map((a) => (a.id === id ? readyEntry : a)));
        onSaveLibraryItem({
          id: `lib-${id}`,
          name: file.name,
          kind: "document",
          mimeType: readyEntry.mimeType,
          sizeBytes: file.size,
          textContent: textContent.slice(0, 120000),
          source: "upload",
          createdAt: Date.now(),
        });
      }
    } catch (err) {
      failedFilesRef.current[id] = file;
      const errMsg = err instanceof Error ? err.message : "File read failed.";
      setAttachments((prev) =>
        prev.map((a) =>
          a.id === id
            ? {
                ...a,
                uploadStatus: "error",
                uploadProgress: 0,
                uploadError: errMsg,
              }
            : a
        )
      );
    }
  };

  const handlePhotoFiles = async (fileList: FileList | null) => {
    if (!fileList) return;
    for (const file of Array.from(fileList)) {
      if (!file.type.startsWith("image/") && !/\.(png|jpe?g|webp|gif)$/i.test(file.name)) {
        continue;
      }
      await readSingleAttachmentFile(file);
    }
  };

  const handleGenericFiles = async (fileList: FileList | null) => {
    if (!fileList) return;
    for (const file of Array.from(fileList)) {
      await readSingleAttachmentFile(file);
    }
  };

  const handleRetryAttachment = (attId: string) => {
    const file = failedFilesRef.current[attId];
    if (!file) return;
    void readSingleAttachmentFile(file, attId);
  };

  const dispatchMessage = async (textToSend: string, atts: ChatAttachment[]) => {
    const trimmed = textToSend.trim();
    if ((!trimmed && atts.length === 0) || isStreaming) return;

    const classified = atts.length === 0 ? classifyVoiceCommand(trimmed) : null;
    if (classified && trimmed.split(/\s+/).length <= 6) {
      if (classified.kind === "spatial" && onAerisVoiceCommand) {
        onAerisVoiceCommand(classified.command);
        setVoiceBanner(`AERIS: Executed "${classified.command.replace(/_/g, " ")}"`);
        setTimeout(() => setVoiceBanner(null), 2400);
        return;
      }
      if (classified.kind === "app" && onAppVoiceCommand) {
        onAppVoiceCommand(classified.command, trimmed);
        setVoiceBanner(`Executed "${classified.command.replace(/_/g, " ")}"`);
        setTimeout(() => setVoiceBanner(null), 2400);
        return;
      }
    }

    if (trimmed.toLowerCase().startsWith("/image ") && atts.length === 0) {
      const prompt = trimmed.slice(7).trim();
      if (prompt) {
        await onGenerateInlineImage(prompt);
        return;
      }
    }

    await onSendMessage(
      trimmed || "Analyze the attached content.",
      atts,
      { deepThinking, webSearch: true }
    );
  };

  const startMediaRecorderFallback = (autoSubmitTranscript: boolean) => {
    micCancelledRef.current = false;
    navigator.mediaDevices
      ?.getUserMedia({ audio: true })
      .then((stream) => {
        mediaStreamRef.current = stream;
        const recorder = new MediaRecorder(stream);
        const chunks: BlobPart[] = [];
        recorder.ondataavailable = (ev) => {
          if (ev.data.size > 0) chunks.push(ev.data);
        };
        recorder.onstop = async () => {
          for (const t of stream.getTracks()) t.stop();
          mediaStreamRef.current = null;
          if (micCancelledRef.current) {
            micCancelledRef.current = false;
            setRecording(false);
            setMicPaused(false);
            setVoiceBanner(null);
            if (!isStreaming) onActivityChange("idle");
            return;
          }
          const blob = new Blob(chunks, {
            type: recorder.mimeType || "audio/webm",
          });
          setVoiceBanner("Transcribing audio (English / Hindi auto-detect)...");
          try {
            const dataUrl = await new Promise<string>((resolve) => {
              const reader = new FileReader();
              reader.onload = () => resolve(String(reader.result ?? ""));
              reader.readAsDataURL(blob);
            });
            const profLang = voiceSettings.profiles[voiceSettings.activeVoice].language;
            const resp = await fetch("/api/transcribe", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                audioBase64: dataUrl.split(",")[1] ?? "",
                mimeType: blob.type || "audio/webm",
                language: profLang,
              }),
            });
            if (resp.ok) {
              const data = (await resp.json()) as { text?: string };
              const spoken = data.text?.trim() ?? "";
              if (spoken) {
                const classified = classifyVoiceCommand(spoken);
                if (classified && spoken.split(/\s+/).length <= 6) {
                  if (classified.kind === "spatial" && onAerisVoiceCommand) {
                    onAerisVoiceCommand(classified.command);
                  } else if (classified.kind === "app" && onAppVoiceCommand) {
                    onAppVoiceCommand(classified.command, spoken);
                  } else if (autoSubmitTranscript) {
                    await dispatchMessage(spoken, []);
                  } else {
                    setInput((prev) =>
                      prev ? `${prev.replace(/\s+$/, "")} ${spoken}` : spoken
                    );
                  }
                } else if (autoSubmitTranscript) {
                  await dispatchMessage(spoken, []);
                } else {
                  setInput((prev) =>
                    prev ? `${prev.replace(/\s+$/, "")} ${spoken}` : spoken
                  );
                }
              }
            } else {
              const errData = (await resp.json().catch(() => ({}))) as { error?: string };
              setVoiceBanner(errData.error || "Transcription unavailable — type your message instead.");
              setTimeout(() => setVoiceBanner(null), 3200);
              return;
            }
          } finally {
            setRecording(false);
            setMicPaused(false);
            if (!isStreaming) onActivityChange("idle");
          }
          setVoiceBanner(null);
        };
        mediaRecorderRef.current = recorder;
        recorder.start();
        setRecording(true);
        setMicPaused(false);
        setVoiceBanner("Recording voice — tap Stop to transcribe or Cancel to discard");
        onActivityChange("listening");
      })
      .catch(() => {
        setVoiceConversationMode(false);
        setRecording(false);
        setPermissionModal({
          open: true,
          kind: "microphone",
          deniedHelp: true,
          onAllowed: () => {
            setPermissionModal(null);
            startSingleVoiceTurn(autoSubmitTranscript);
          },
        });
      })
      .finally(() => {
        isStartingMicRef.current = false;
      });
  };

  // Concurrent-typing-safe SpeechRecognition: NEVER overwrites user-typed text!
  const startSingleVoiceTurn = (autoSubmitTranscript: boolean) => {
    if (isStartingMicRef.current) return;
    isStartingMicRef.current = true;
    stopVoicePlayback();
    stopActiveMicEngine();
    micCancelledRef.current = false;

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (SpeechRec) {
      try {
        const rec = new SpeechRec();
        rec.continuous = !autoSubmitTranscript;
        rec.interimResults = true;
        const profLang = voiceSettings.profiles[voiceSettings.activeVoice].language;
        rec.lang = profLang === "auto" ? "en-IN" : profLang;
        finalizedIndexRef.current = 0;
        let autoTurnTranscript = "";

        rec.onresult = (event) => {
          let newFinal = "";
          let interim = "";

          for (let i = finalizedIndexRef.current; i < event.results.length; i++) {
            const resItem = event.results[i];
            const piece = resItem?.[0]?.transcript ?? "";
            if (resItem?.isFinal) {
              newFinal += piece + " ";
              finalizedIndexRef.current = i + 1;
            } else {
              interim += piece;
            }
          }

          const cleanFinal = newFinal.trim();
          const cleanInterim = interim.trim();

          if (autoSubmitTranscript) {
            if (cleanFinal) {
              autoTurnTranscript = `${autoTurnTranscript} ${cleanFinal}`.trim();
            }
            setInterimTranscript(cleanInterim || autoTurnTranscript);
          } else {
            // Functional state append preserves any concurrent manual edits in <textarea>!
            if (cleanFinal) {
              const classified = classifyVoiceCommand(cleanFinal);
              if (classified && cleanFinal.split(/\s+/).length <= 6) {
                if (classified.kind === "spatial" && onAerisVoiceCommand) {
                  onAerisVoiceCommand(classified.command);
                  setVoiceBanner(`AERIS: ${classified.command.replace(/_/g, " ")}`);
                } else if (classified.kind === "app" && onAppVoiceCommand) {
                  onAppVoiceCommand(classified.command, cleanFinal);
                  setVoiceBanner(`Command: ${classified.command.replace(/_/g, " ")}`);
                } else {
                  setInput((prev) =>
                    prev ? `${prev.replace(/\s+$/, "")} ${cleanFinal}` : cleanFinal
                  );
                }
              } else {
                setInput((prev) =>
                  prev ? `${prev.replace(/\s+$/, "")} ${cleanFinal}` : cleanFinal
                );
              }
            }
            setInterimTranscript(cleanInterim);
          }
        };

        rec.onerror = (ev) => {
          const errCode = ev.error || "";
          if (errCode === "not-allowed" || errCode === "service-not-allowed") {
            stopActiveMicEngine();
            startMediaRecorderFallback(autoSubmitTranscript);
            return;
          }
          setRecording(false);
          setInterimTranscript("");
          setVoiceBanner(null);
          if (!isStreaming) onActivityChange("idle");
        };

        rec.onend = () => {
          const wasCancelled = micCancelledRef.current;
          micCancelledRef.current = false;
          recognitionRef.current = null;
          setRecording(false);
          setMicPaused(false);
          setInterimTranscript("");
          setVoiceBanner(null);
          if (!isStreaming) onActivityChange("idle");
          if (!wasCancelled && autoSubmitTranscript && autoTurnTranscript.trim()) {
            void dispatchMessage(autoTurnTranscript.trim(), []);
          }
        };

        recognitionRef.current = rec;
        rec.start();
        setRecording(true);
        setMicPaused(false);
        setVoiceBanner(
          autoSubmitTranscript
            ? "Voice mode active — speak naturally"
            : "Dictating — you can also type while speaking"
        );
        onActivityChange("listening");
        isStartingMicRef.current = false;
        return;
      } catch {
        // Fallback below
      }
    }

    startMediaRecorderFallback(autoSubmitTranscript);
  };

  const toggleMicrophone = () => {
    if (recording || micPaused) {
      stopActiveMicEngine();
      if (!isStreaming) onActivityChange("idle");
      return;
    }
    requestExplicitPermission("microphone", () =>
      startSingleVoiceTurn(voiceConversationMode)
    );
  };

  const pauseOrResumeMic = () => {
    if (micPaused) {
      setMicPaused(false);
      startSingleVoiceTurn(voiceConversationMode);
    } else {
      stopActiveMicEngine();
      setMicPaused(true);
      setVoiceBanner("Dictation paused — tap Resume to continue");
    }
  };

  const toggleVoiceConversation = () => {
    if (voiceConversationMode) {
      setVoiceConversationMode(false);
      stopActiveMicEngine();
      stopVoicePlayback();
    } else {
      requestExplicitPermission("microphone", () => {
        setWorkspaceTab("chat");
        setVoiceConversationMode(true);
        startSingleVoiceTurn(true);
      });
    }
  };

  const submitMessage = () => {
    const trimmed = input.trim();
    const stillReading = attachments.some((a) => a.uploadStatus === "reading");
    const readyAttachments = attachments.filter(
      (a) => a.uploadStatus !== "error" && a.uploadStatus !== "reading"
    );
    if (stillReading || (!trimmed && readyAttachments.length === 0) || isStreaming) {
      return;
    }
    setInput("");
    setInterimTranscript("");
    setAttachments([]);
    setPlusOpen(false);
    void dispatchMessage(trimmed, readyAttachments);
  };

  const connectedModelsList = useMemo(
    () => routedModels.filter((m) => m.connected && m.enabled),
    [routedModels]
  );

  return (
    <div
      style={viewportHeight ? { height: `${viewportHeight}px` } : undefined}
      className="relative flex h-[calc(100dvh-56px)] w-full overflow-hidden bg-black text-neutral-100"
    >
      {sidebarOpen && (
        <div
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
          className="fixed inset-0 z-30 bg-black/70 md:hidden"
        />
      )}

      {/* Clean Monochrome Sidebar */}
      <aside
        className={`${
          sidebarOpen
            ? "fixed inset-y-0 left-0 z-40 flex w-72 pt-[56px] md:static md:pt-0"
            : "hidden md:flex md:w-72"
        } flex-col border-r border-neutral-800 bg-[#09090b] shrink-0`}
      >
        <div className="flex items-center justify-between gap-2 border-b border-neutral-800 p-3">
          <button
            type="button"
            onClick={() => {
              setWorkspaceTab("chat");
              onNewConversation(activeChatProjectId ?? undefined);
              setSidebarOpen(false);
            }}
            className="flex flex-1 min-h-[42px] items-center justify-center gap-2 rounded-xl bg-white px-3 py-2 text-xs font-semibold text-black hover:bg-neutral-200 transition-colors cursor-pointer"
          >
            <MessageSquarePlus className="h-4 w-4" />
            <span>New Chat</span>
          </button>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close sidebar"
            className="md:hidden min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl text-neutral-400 hover:bg-neutral-900 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Workspace Section Switcher */}
        <div className="border-b border-neutral-800 p-2 space-y-0.5">
          {(
            [
              { id: "chat", label: "Chat", icon: MessageSquare },
              { id: "ide", label: "MASTER IDE", icon: Code2 },
              { id: "intelligence", label: "Intelligence Lab", icon: Sparkles },
              { id: "images", label: "Images", icon: Wand2 },
              {
                id: "library",
                label: `Library${libraryItems.length ? ` (${libraryItems.length})` : ""}`,
                icon: Library,
              },
              {
                id: "projects",
                label: `Projects${chatProjects.length ? ` (${chatProjects.length})` : ""}`,
                icon: FolderKanban,
              },
              { id: "models", label: "AI Models & Router", icon: Cpu },
              { id: "integrations", label: "Plugins & APIs", icon: Plug },
              { id: "datacenter", label: "Data & Profile", icon: Database },
              { id: "hub", label: "Workspace Hub", icon: Boxes },
            ] as const
          ).map((navItem) => {
            const Icon = navItem.icon;
            const active = workspaceTab === navItem.id;
            return (
              <button
                key={navItem.id}
                type="button"
                onClick={() => {
                  setWorkspaceTab(navItem.id);
                  setSidebarOpen(false);
                }}
                className={`flex w-full min-h-[40px] items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
                  active
                    ? "bg-neutral-800 text-white"
                    : "text-neutral-400 hover:bg-neutral-900 hover:text-white"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{navItem.label}</span>
              </button>
            );
          })}
        </div>

        {/* Search Chats */}
        <div className="border-b border-neutral-800 p-2.5">
          <div className="flex items-center gap-2 rounded-xl border border-neutral-800 bg-black px-2.5 py-2">
            <Search className="h-3.5 w-3.5 text-neutral-500 shrink-0" />
            <input
              type="text"
              value={historyQuery}
              onChange={(e) => setHistoryQuery(e.target.value)}
              placeholder="Search chats..."
              aria-label="Search chats"
              className="w-full bg-transparent text-xs text-white placeholder:text-neutral-500 focus:outline-none"
            />
          </div>
        </div>

        {/* Conversation History */}
        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {filteredConversations.length === 0 ? (
            <p className="p-3 text-xs text-neutral-500">No matching chats.</p>
          ) : (
            filteredConversations.map((conv) => {
              const isActive =
                conv.id === activeConversation?.id && workspaceTab === "chat";
              return (
                <div
                  key={conv.id}
                  className={`group flex items-center justify-between gap-1 rounded-xl px-2.5 py-2 text-xs transition-colors ${
                    isActive
                      ? "bg-neutral-800/90 text-white border border-neutral-700"
                      : "text-neutral-400 hover:bg-neutral-900 hover:text-white border border-transparent"
                  }`}
                >
                  {renamingConvId === conv.id ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (renameText.trim()) {
                          onRenameConversation(conv.id, renameText.trim());
                        }
                        setRenamingConvId(null);
                      }}
                      className="flex-1"
                    >
                      <input
                        autoFocus
                        value={renameText}
                        onChange={(e) => setRenameText(e.target.value)}
                        onBlur={() => setRenamingConvId(null)}
                        className="w-full rounded border border-neutral-600 bg-black px-1.5 py-1 text-xs text-white focus:outline-none"
                      />
                    </form>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        onSelectConversation(conv.id);
                        setWorkspaceTab("chat");
                        setSidebarOpen(false);
                      }}
                      className="min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <div className="truncate font-medium">{conv.title}</div>
                    </button>
                  )}

                  <div className="flex items-center gap-0.5 shrink-0 opacity-100 md:opacity-0 md:group-hover:opacity-100 md:focus-within:opacity-100 transition-opacity">
                    {confirmDeleteConvId === conv.id ? (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteConversation(conv.id);
                            setConfirmDeleteConvId(null);
                          }}
                          aria-label={`Confirm delete ${conv.title}`}
                          title="Confirm delete"
                          className="rounded p-1.5 text-rose-400 hover:bg-rose-500/20 cursor-pointer"
                        >
                          <Check className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteConvId(null)}
                          aria-label="Cancel delete"
                          title="Cancel"
                          className="rounded p-1.5 text-neutral-400 hover:bg-neutral-800 hover:text-white cursor-pointer"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmDeleteConvId(null);
                            setRenamingConvId(conv.id);
                            setRenameText(conv.title);
                          }}
                          aria-label={`Rename ${conv.title}`}
                          className="rounded p-1.5 text-neutral-400 hover:bg-neutral-800 hover:text-white cursor-pointer"
                        >
                          <Pencil className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteConvId(conv.id)}
                          aria-label={`Delete ${conv.title}`}
                          className="rounded p-1.5 text-neutral-400 hover:bg-neutral-800 hover:text-rose-400 cursor-pointer"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Sidebar AI Controls (Character, Personality, Voice, Model) + Quick Memory */}
        <div className="border-t border-neutral-800 p-2.5 space-y-2">
          <div className="grid grid-cols-2 gap-1.5">
            <select
              aria-label="Select Character & Voice Profile"
              value={voiceSettings.activeVoice}
              onChange={(e) => {
                const nextVoice = e.target.value as VoiceIdentityId;
                onChangeCompanion(
                  nextVoice === "aether" || nextVoice === "itachi" ? "aether" : "aeris"
                );
                onUpdateVoiceSettings({
                  ...voiceSettings,
                  activeVoice: nextVoice,
                });
              }}
              className="min-h-[34px] rounded-xl border border-neutral-800 bg-black px-2 py-1 text-[11px] font-medium text-neutral-200 focus:border-neutral-600 focus:outline-none cursor-pointer"
            >
              <option value="aether">AETHER (ATLAS)</option>
              <option value="aeris">AERIS (AIRA)</option>
              <option value="mikasa">Mikasa Ackerman</option>
              <option value="hinata">Hinata Hyuga</option>
              <option value="itachi">Itachi Uchiha</option>
            </select>

            <select
              aria-label="Select Personality Mode"
              value={userProfile.personalityMode ?? "companion"}
              onChange={(e) =>
                onUpdateUserProfile({
                  ...userProfile,
                  personalityMode: e.target.value as PersonalityMode,
                })
              }
              className="min-h-[34px] rounded-xl border border-neutral-800 bg-black px-2 py-1 text-[11px] font-medium text-neutral-200 focus:border-neutral-600 focus:outline-none cursor-pointer"
            >
              <option value="companion">Companion</option>
              <option value="professional">Professional</option>
              <option value="mentor">Mentor</option>
              <option value="technical">Technical</option>
              <option value="creative">Creative</option>
              <option value="calm">Calm</option>
            </select>
          </div>

          <select
            aria-label="Select AI Model Routing Mode"
            value={
              modelRouterPref.mode === "locked" && modelRouterPref.provider
                ? `${modelRouterPref.provider}::${modelRouterPref.model ?? ""}`
                : "auto"
            }
            onChange={(e) => {
              const val = e.target.value;
              if (val === "auto") {
                onUpdateModelRouterPref({
                  mode: "auto",
                  speedBias: modelRouterPref.speedBias ?? "balanced",
                });
              } else {
                const [prov, mod] = val.split("::");
                onUpdateModelRouterPref({
                  mode: "locked",
                  provider: prov as AiChatProviderId,
                  model: mod,
                  speedBias: modelRouterPref.speedBias ?? "balanced",
                });
              }
            }}
            className="w-full min-h-[34px] rounded-xl border border-neutral-800 bg-black px-2.5 py-1 text-[11px] font-medium text-neutral-200 focus:border-neutral-600 focus:outline-none cursor-pointer"
          >
            <option value="auto">
              {connectedModelsList.length > 0
                ? `Model: Auto (${connectedModelsList.length} connected)`
                : "Model: Auto (No Key Connected)"}
            </option>
            {connectedModelsList.map((m) => (
              <option
                key={`${m.provider}-${m.model}`}
                value={`${m.provider}::${m.model}`}
              >
                {m.providerName}: {m.model}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1.5">
            <select
              aria-label="Voice Conversation Mode"
              value={
                voiceConversationMode
                  ? "hands_free"
                  : voiceSettings.autoSpeakReplies
                  ? "auto_speak"
                  : "text"
              }
              onChange={(e) => {
                const modeVal = e.target.value;
                if (modeVal === "hands_free") {
                  if (!voiceConversationMode) toggleVoiceConversation();
                } else if (modeVal === "auto_speak") {
                  if (voiceConversationMode) {
                    setVoiceConversationMode(false);
                    stopActiveMicEngine(true);
                  }
                  if (!voiceSettings.autoSpeakReplies) {
                    onUpdateVoiceSettings({ ...voiceSettings, autoSpeakReplies: true });
                  }
                } else {
                  if (voiceConversationMode) {
                    setVoiceConversationMode(false);
                    stopActiveMicEngine(true);
                    stopVoicePlayback();
                  }
                  if (voiceSettings.autoSpeakReplies) {
                    onUpdateVoiceSettings({ ...voiceSettings, autoSpeakReplies: false });
                  }
                }
              }}
              className={`flex-1 min-h-[34px] rounded-xl border px-2 py-1 text-[11px] font-medium focus:outline-none cursor-pointer ${
                voiceConversationMode
                  ? "border-sky-400 bg-sky-500/20 text-sky-200"
                  : voiceSettings.autoSpeakReplies
                  ? "border-white bg-white text-black"
                  : "border-neutral-800 bg-black text-neutral-300"
              }`}
            >
              <option value="text">Text + Tap Voice</option>
              <option value="auto_speak">Auto-Speak Replies</option>
              <option value="hands_free">Hands-Free Loop</option>
            </select>

            <button
              type="button"
              onClick={() => {
                const nextMuted = !voiceSettings.muted;
                onUpdateVoiceSettings({ ...voiceSettings, muted: nextMuted });
                voiceAudioController.updateGain(
                  voiceSettings.profiles[voiceSettings.activeVoice].volume,
                  nextMuted
                );
              }}
              title={voiceSettings.muted ? "Unmute audio" : "Mute audio"}
              aria-label={voiceSettings.muted ? "Unmute audio" : "Mute audio"}
              className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-xl border border-neutral-800 bg-black text-neutral-300 hover:text-white cursor-pointer"
            >
              {voiceSettings.muted ? (
                <VolumeX className="h-3.5 w-3.5 text-rose-400" />
              ) : (
                <Volume2 className="h-3.5 w-3.5" />
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                setSidebarOpen(false);
                onOpenVoiceSettings();
              }}
              title="Voice & Character Studio"
              aria-label="Open Voice & Character Studio"
              className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-xl border border-neutral-800 bg-black text-neutral-300 hover:text-white cursor-pointer"
            >
              <Sliders className="h-3.5 w-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setMemoryOpen(true)}
            className="flex w-full min-h-[36px] items-center justify-between rounded-xl px-2.5 py-1.5 text-xs font-medium text-neutral-300 hover:bg-neutral-900 hover:text-white transition-colors cursor-pointer"
          >
            <span className="inline-flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-neutral-300" />
              <span>Memory Quick View</span>
            </span>
            {memoryPrefs.notes.length > 0 && (
              <span className="text-[11px] text-neutral-500 tabular-nums">
                {memoryPrefs.notes.length}
              </span>
            )}
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex flex-1 flex-col min-w-0 overflow-hidden bg-black">
        {/* Module Header (shown only for workspace tools outside full-screen chat) */}
        {workspaceTab !== "chat" && (
          <div className="flex items-center justify-between gap-2 border-b border-neutral-800 bg-[#09090b] px-3 sm:px-5 py-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                aria-label="Open sidebar"
                className="md:hidden shrink-0 min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl border border-neutral-800 bg-black text-neutral-200 hover:text-white cursor-pointer"
              >
                <PanelLeft className="h-4 w-4" />
              </button>
              <h1 className="font-display text-sm sm:text-base font-semibold text-white truncate">
                {workspaceTab === "ide"
                  ? "MASTER IDE 1.0"
                  : workspaceTab === "intelligence"
                  ? "Intelligence Lab"
                  : workspaceTab === "images"
                  ? "Images"
                  : workspaceTab === "library"
                  ? "Library"
                  : workspaceTab === "projects"
                  ? "Projects"
                  : workspaceTab === "models"
                  ? "AI Models & Router"
                  : workspaceTab === "datacenter"
                  ? "Data & Profile"
                  : workspaceTab === "hub"
                  ? "Workspace Hub"
                  : "Plugins & APIs"}
              </h1>
            </div>
            <button
              type="button"
              onClick={() => setWorkspaceTab("chat")}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-neutral-700 bg-black px-3 py-1.5 text-xs font-medium text-neutral-200 hover:border-neutral-500 hover:text-white cursor-pointer shrink-0"
            >
              <MessageSquare className="h-3.5 w-3.5" />
              <span>Chat</span>
            </button>
          </div>
        )}

        {/* Lazy-Loaded Specialized Modules */}
        {workspaceTab === "images" && (
          <Suspense fallback={<TabLoader />}>
            <ImagesStudio
              gallery={generatedGallery}
              onImageCreated={onSaveGeneratedImage}
              onOpenIntegrations={() => setWorkspaceTab("integrations")}
            />
          </Suspense>
        )}

        {workspaceTab === "library" && (
          <Suspense fallback={<TabLoader />}>
            <LibraryView
              items={libraryItems}
              chatProjects={chatProjects}
              conversations={conversations}
              memoryPrefs={memoryPrefs}
              onSaveItem={onSaveLibraryItem}
              onDeleteItem={onDeleteLibraryItem}
              onAttachToChat={(item) => {
                setAttachments((prev) => [
                  ...prev,
                  {
                    id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                    name: item.name,
                    mimeType: item.mimeType,
                    kind: item.kind === "image" ? "image" : "file",
                    previewUrl: item.kind === "image" ? item.dataUrl : undefined,
                    dataBase64: item.dataUrl?.split(",")[1],
                    textContent: item.textContent,
                    sizeBytes: item.sizeBytes,
                  },
                ]);
                setWorkspaceTab("chat");
              }}
            />
          </Suspense>
        )}

        {workspaceTab === "projects" && (
          <Suspense fallback={<TabLoader />}>
            <ProjectsView
              projects={chatProjects}
              conversations={conversations}
              activeProjectId={activeChatProjectId}
              onSelectProject={onSelectChatProject}
              onCreateProject={onCreateChatProject}
              onUpdateProject={onUpdateChatProject}
              onDeleteProject={onDeleteChatProject}
              onStartChatInProject={(projectId) => {
                onSelectChatProject(projectId);
                onNewConversation(projectId);
                setWorkspaceTab("chat");
              }}
              onOpenConversation={(convId) => {
                onSelectConversation(convId);
                setWorkspaceTab("chat");
              }}
            />
          </Suspense>
        )}

        {workspaceTab === "models" && (
          <Suspense fallback={<TabLoader />}>
            <ModelsRouterView
              routerPref={modelRouterPref}
              onUpdateRouterPref={onUpdateModelRouterPref}
              onStatusChanged={() => {
                void refreshRoutedModels();
                onIntegrationsChanged();
              }}
            />
          </Suspense>
        )}

        {workspaceTab === "integrations" && (
          <Suspense fallback={<TabLoader />}>
            <IntegrationsView
              onStatusChanged={() => {
                void refreshRoutedModels();
                onIntegrationsChanged();
              }}
            />
          </Suspense>
        )}

        {workspaceTab === "datacenter" && (
          <Suspense fallback={<TabLoader />}>
            <DataControlCenterView
              userProfile={userProfile}
              onUpdateUserProfile={onUpdateUserProfile}
              conversations={conversations}
              onDeleteConversation={onDeleteConversation}
              onClearAllConversations={onClearAllConversations}
              memoryPrefs={memoryPrefs}
              onUpdateMemoryPrefs={onUpdateMemoryPrefs}
              feedbackEntries={feedbackEntries}
              onDeleteFeedbackEntry={onDeleteFeedbackEntry}
              onClearFeedback={onClearFeedback}
              libraryItems={libraryItems}
              onDeleteLibraryItem={onDeleteLibraryItem}
              chatProjects={chatProjects}
              voiceSettings={voiceSettings}
              tasks={tasks}
              onClearTasks={onClearTasks}
              onRestoreBackup={onRestoreBackup}
            />
          </Suspense>
        )}

        {workspaceTab === "intelligence" && (
          <Suspense fallback={<TabLoader />}>
            <IntelligenceLabView
              activeCompanion={activeCompanion}
              workflows={workflows}
              memoryPrefs={memoryPrefs}
              onSendPromptToChat={(promptText) => {
                setWorkspaceTab("chat");
                setInput(promptText);
              }}
              onOpenIntegrations={() => setWorkspaceTab("integrations")}
            />
          </Suspense>
        )}

        {workspaceTab === "hub" && (
          <Suspense fallback={<TabLoader />}>
            <WorkspaceHubView
              libraryItems={libraryItems}
              chatProjects={chatProjects}
              conversations={conversations}
              memoryPrefs={memoryPrefs}
              voiceSettings={voiceSettings}
              workflows={workflows}
              notifications={notifications}
              tasks={tasks}
              feedbackEntries={feedbackEntries}
              onAddTask={onAddTask}
              onToggleTaskStatus={onToggleTaskStatus}
              onDeleteTask={onDeleteTask}
              onCaptureScreenToChat={async () =>
                requestExplicitPermission("screen", () => {
                  void handleCaptureScreen();
                })
              }
              onSendKnowledgeToChat={(promptText) => {
                setWorkspaceTab("chat");
                setInput(promptText);
              }}
              onAddWorkflow={onAddWorkflow}
              onToggleWorkflow={onToggleWorkflow}
              onDeleteWorkflow={onDeleteWorkflow}
              onRunWorkflow={onRunWorkflow}
              onMarkNotificationsRead={onMarkNotificationsRead}
              onRestoreBackup={onRestoreBackup}
              onOpenVoiceSettings={onOpenVoiceSettings}
              onOpenIntegrations={() => setWorkspaceTab("integrations")}
              onOpenIntelligenceLab={() => setWorkspaceTab("intelligence")}
              onOpenMasterIde={() => setWorkspaceTab("ide")}
            />
          </Suspense>
        )}

        {workspaceTab === "ide" && (
          <Suspense fallback={<TabLoader />}>
            <MasterIdeView
              onAskCodingAgent={(promptText) => {
                setWorkspaceTab("chat");
                setInput(promptText);
              }}
            />
          </Suspense>
        )}

        {/* Monochrome Black & White Chat View */}
        {workspaceTab === "chat" && (
          <>
            <div className="relative flex-1 overflow-hidden">
              <div
                ref={scrollRef}
                onScroll={(e) => {
                  const el = e.currentTarget;
                  const distFromBottom =
                    el.scrollHeight - el.scrollTop - el.clientHeight;
                  isNearBottomRef.current = distFromBottom < 180;
                  setShowScrollBottom(distFromBottom > 140);
                }}
                className="h-full overflow-y-auto px-3.5 py-5 sm:px-8 space-y-6 bg-black"
              >
                {messages.length === 0 ? (
                  <div className="flex h-full flex-col items-center justify-center text-center max-w-lg mx-auto px-4">
                    <AetherLogo className="mb-4 h-11 w-11" animated />
                    <h2 className="font-display text-2xl sm:text-3xl font-semibold text-white tracking-tight">
                      {voiceSettings.activeVoice === "mikasa"
                        ? "Mikasa Ackerman · AERIS"
                        : voiceSettings.activeVoice === "hinata"
                        ? "Hinata Hyuga · AERIS"
                        : voiceSettings.activeVoice === "itachi"
                        ? "Itachi Uchiha · AERIS"
                        : "Hey, I'm AERIS."}
                    </h2>
                    <p className="mt-2 text-xs text-neutral-400 leading-relaxed">
                      {connectedModelsList.length > 0
                        ? "Unified intelligence ready — talk naturally in English, Hindi, or Hinglish, or attach images, documents, audio, and video."
                        : "Connect an AI model in Plugins & APIs for full conversational intelligence, voice, and multimodal reasoning."}
                    </p>
                    {connectedModelsList.length === 0 && (
                      <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                        <button
                          type="button"
                          onClick={() => setWorkspaceTab("integrations")}
                          className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-neutral-700 bg-neutral-950 px-4 py-2 text-xs font-medium text-white hover:border-neutral-500 cursor-pointer"
                        >
                          <Plug className="h-3.5 w-3.5" />
                          <span>Connect AI Model Provider</span>
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="mx-auto max-w-3xl space-y-6">
                    {hiddenMessageCount > 0 && (
                      <div className="flex justify-center">
                        <button
                          type="button"
                          onClick={() =>
                            setVisibleWindowCount((prev) => prev + 40)
                          }
                          className="rounded-xl border border-neutral-800 bg-[#0d0d0f] px-3.5 py-1.5 text-xs font-medium text-neutral-300 hover:border-neutral-600 hover:text-white cursor-pointer font-mono tabular-nums"
                        >
                          Show earlier messages ({hiddenMessageCount} remaining)
                        </button>
                      </div>
                    )}
                    {visibleMessages.map((msg) => (
                      <ChatMessageRow
                        key={msg.id}
                        msg={msg}
                        activeCompanion={activeCompanion}
                        isConversationStreaming={isStreaming}
                        deepThinking={deepThinking}
                        isSpeakingThis={speakingId === msg.id}
                        isLoadingTtsThis={loadingTtsId === msg.id}
                        playbackStatus={speakingId === msg.id ? playbackStatus : "idle"}
                        speechProgress={
                          speechProgress?.msgId === msg.id ? speechProgress : null
                        }
                        isCopied={copiedId === msg.id}
                        isEditing={editingMsgId === msg.id}
                        dislikeOpen={dislikeTargetId === msg.id}
                        copiedCodeKey={
                          copiedCodeKey && copiedCodeKey.startsWith(`${msg.id}-`)
                            ? copiedCodeKey
                            : null
                        }
                        onCopy={handleCopy}
                        onCopyCode={handleCopyCode}
                        onToggleVoicePlayback={handleToggleVoicePlayback}
                        onStopVoicePlayback={stopVoicePlayback}
                        onShare={handleShare}
                        onRateMessage={onRateMessage}
                        onReportMessage={onReportMessage}
                        onRegenerateResponse={onRegenerateResponse}
                        onStartEdit={handleStartEdit}
                        onCancelEdit={handleCancelEdit}
                        onSaveEdit={handleSaveEdit}
                        onToggleDislikePicker={handleToggleDislikePicker}
                        onCloseDislikePicker={handleCloseDislikePicker}
                        onOpenIntegrations={handleOpenIntegrations}
                      />
                    ))}
                  </div>
                )}
              </div>

              {showScrollBottom && (
                <button
                  type="button"
                  onClick={() => {
                    if (scrollRef.current) {
                      scrollRef.current.scrollTo({
                        top: scrollRef.current.scrollHeight,
                        behavior: "smooth",
                      });
                    }
                  }}
                  aria-label="Scroll to latest message"
                  className="absolute bottom-4 right-5 z-20 flex h-10 w-10 items-center justify-center rounded-full border border-neutral-700 bg-black text-white shadow-xl hover:border-neutral-500 cursor-pointer"
                >
                  <ChevronDown className="h-4 w-4" />
                </button>
              )}
            </div>

            {/* Monochrome Mobile Composer Dock */}
            <div className="shrink-0 bg-black px-3 pt-1.5 pb-[calc(0.55rem+env(safe-area-inset-bottom))] sm:px-8">
              <div className="mx-auto max-w-3xl space-y-2">
                {speakingId && (
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-sky-500/30 bg-sky-950/20 px-3 py-1.5 text-xs text-sky-200">
                    <span className="truncate font-medium">
                      {playbackStatus === "paused" ? "Voice paused" : "Voice playback active"}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          playbackStatus === "paused"
                            ? voiceAudioController.resume()
                            : voiceAudioController.pause()
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-sky-500/40 bg-black px-2 py-1 text-[11px] text-white cursor-pointer"
                      >
                        {playbackStatus === "paused" ? (
                          <>
                            <Play className="h-3 w-3" />
                            <span>Resume</span>
                          </>
                        ) : (
                          <>
                            <Pause className="h-3 w-3" />
                            <span>Pause</span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={stopVoicePlayback}
                        className="inline-flex items-center gap-1 rounded-lg border border-neutral-700 bg-black px-2 py-1 text-[11px] text-neutral-200 hover:text-white cursor-pointer"
                      >
                        <Square className="h-3 w-3 fill-current" />
                        <span>Stop</span>
                      </button>
                    </div>
                  </div>
                )}
                {attachments.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {attachments.map((att) => (
                      <div
                        key={att.id}
                        className={`relative flex items-center gap-2 rounded-xl border px-2.5 py-1.5 text-xs ${
                          att.uploadStatus === "error"
                            ? "border-rose-500/50 bg-rose-950/20 text-rose-200"
                            : "border-neutral-800 bg-black text-neutral-200"
                        }`}
                      >
                        {att.kind === "image" && att.previewUrl ? (
                          <img
                            src={att.previewUrl}
                            alt={att.name}
                            className="h-8 w-8 rounded object-cover"
                          />
                        ) : att.kind === "audio" ? (
                          <Music className="h-4 w-4 text-sky-400 shrink-0" />
                        ) : att.kind === "video" ? (
                          <Video className="h-4 w-4 text-sky-400 shrink-0" />
                        ) : (
                          <FileText className="h-4 w-4 text-neutral-400 shrink-0" />
                        )}
                        <div className="min-w-0 max-w-[160px] space-y-0.5">
                          <div className="truncate">{att.name}</div>
                          {att.uploadStatus === "reading" && (
                            <div className="h-1 w-24 overflow-hidden rounded-full bg-neutral-800">
                              <div
                                className="h-full bg-sky-400 transition-all duration-150"
                                style={{ width: `${Math.max(10, att.uploadProgress ?? 10)}%` }}
                              />
                            </div>
                          )}
                          {att.uploadStatus === "error" && att.uploadError && (
                            <div className="truncate text-[10px] text-rose-300">
                              {att.uploadError}
                            </div>
                          )}
                        </div>
                        {att.uploadStatus === "error" && failedFilesRef.current[att.id] && (
                          <button
                            type="button"
                            onClick={() => handleRetryAttachment(att.id)}
                            title="Retry file"
                            className="rounded p-0.5 text-amber-300 hover:text-white cursor-pointer"
                          >
                            <RefreshCw className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            delete failedFilesRef.current[att.id];
                            setAttachments((prev) =>
                              prev.filter((a) => a.id !== att.id)
                            );
                          }}
                          aria-label={`Remove ${att.name}`}
                          className="text-neutral-400 hover:text-rose-400 cursor-pointer"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {/* Live Interim Voice Bar (Separate from <textarea> so typing never gets overwritten!) */}
                {(voiceBanner || recording || micPaused || interimTranscript) && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-neutral-700 bg-[#141416] px-3 py-2 text-xs text-neutral-100">
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <span
                        className={`h-2 w-2 rounded-full shrink-0 ${
                          recording
                            ? "bg-white animate-pulse"
                            : "bg-neutral-500"
                        }`}
                      />
                      <span className="truncate">
                        {interimTranscript
                          ? `Hearing: "${interimTranscript}"`
                          : voiceBanner || "Microphone active"}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {(recording || micPaused) && (
                        <button
                          type="button"
                          onClick={pauseOrResumeMic}
                          className="rounded-lg border border-neutral-700 bg-black px-2.5 py-1 text-[11px] text-neutral-200 hover:text-white cursor-pointer"
                        >
                          {micPaused ? "Resume" : "Pause"}
                        </button>
                      )}
                      {(recording || micPaused) && (
                        <button
                          type="button"
                          onClick={() => {
                            stopActiveMicEngine(true);
                            if (!isStreaming) onActivityChange("idle");
                          }}
                          className="rounded-lg border border-neutral-700 bg-black px-2.5 py-1 text-[11px] text-rose-300 hover:text-rose-200 cursor-pointer"
                        >
                          Cancel
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          stopActiveMicEngine(false);
                          if (!isStreaming) onActivityChange("idle");
                        }}
                        className="rounded-lg bg-white px-2.5 py-1 text-[11px] font-semibold text-black hover:bg-neutral-200 cursor-pointer"
                      >
                        Stop
                      </button>
                    </div>
                  </div>
                )}

                <div className="relative flex items-center gap-2 rounded-2xl border border-neutral-800 bg-[#141416] px-2 py-1.5 focus-within:border-neutral-600 transition-colors">
                  {/* Plus (+) Menu */}
                  <div ref={plusMenuRef} className="relative shrink-0">
                    <button
                      type="button"
                      onClick={() => setPlusOpen((v) => !v)}
                      aria-label="Open attachments and tools menu"
                      aria-expanded={plusOpen}
                      className="flex h-10 w-10 items-center justify-center rounded-xl border border-neutral-800 bg-black text-neutral-200 hover:border-neutral-600 hover:text-white transition-colors cursor-pointer"
                    >
                      <Plus className="h-[18px] w-[18px]" />
                    </button>

                    {plusOpen && (
                      <div className="absolute bottom-12 left-0 z-30 w-56 rounded-2xl border border-neutral-700 bg-[#0d0d0f] p-1.5 shadow-2xl">
                        <button
                          type="button"
                          onClick={() => {
                            setPlusOpen(false);
                            requestExplicitPermission("camera", () =>
                              setCameraOpen(true)
                            );
                          }}
                          className="flex w-full min-h-[40px] items-center gap-2.5 rounded-xl px-3 py-2 text-xs text-neutral-200 hover:bg-neutral-800 cursor-pointer"
                        >
                          <Camera className="h-4 w-4 text-neutral-300" />
                          <span>Camera</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setPlusOpen(false);
                            requestExplicitPermission("files", () =>
                              photoInputRef.current?.click()
                            );
                          }}
                          className="flex w-full min-h-[40px] items-center gap-2.5 rounded-xl px-3 py-2 text-xs text-neutral-200 hover:bg-neutral-800 cursor-pointer"
                        >
                          <ImageIcon className="h-4 w-4 text-neutral-300" />
                          <span>Photo Gallery</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setPlusOpen(false);
                            requestExplicitPermission("files", () =>
                              fileInputRef.current?.click()
                            );
                          }}
                          className="flex w-full min-h-[40px] items-center gap-2.5 rounded-xl px-3 py-2 text-xs text-neutral-200 hover:bg-neutral-800 cursor-pointer"
                        >
                          <FileUp className="h-4 w-4 text-neutral-300" />
                          <span>File / Media Upload</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setPlusOpen(false);
                            requestExplicitPermission("screen", () => {
                              void handleCaptureScreen();
                            });
                          }}
                          className="flex w-full min-h-[40px] items-center gap-2.5 rounded-xl px-3 py-2 text-xs text-neutral-200 hover:bg-neutral-800 cursor-pointer"
                        >
                          <Monitor className="h-4 w-4 text-neutral-300" />
                          <span>Screen Capture</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setPlusOpen(false);
                            setInput((prev) =>
                              prev.startsWith("/image ") ? prev : `/image ${prev}`
                            );
                            composerRef.current?.focus();
                          }}
                          className="flex w-full min-h-[40px] items-center gap-2.5 rounded-xl px-3 py-2 text-xs text-neutral-200 hover:bg-neutral-800 cursor-pointer"
                        >
                          <Sparkles className="h-4 w-4 text-neutral-300" />
                          <span>Generate Image</span>
                        </button>

                        <div className="my-1 border-t border-neutral-800" />

                        <button
                          type="button"
                          onClick={() => setDeepThinking((v) => !v)}
                          className="flex w-full min-h-[40px] items-center justify-between rounded-xl px-3 py-2 text-xs text-neutral-200 hover:bg-neutral-800 cursor-pointer"
                        >
                          <span className="flex items-center gap-2.5">
                            <Brain className="h-4 w-4 text-neutral-300" />
                            <span>Deep Thinking</span>
                          </span>
                          <span
                            className={`text-[11px] font-semibold ${
                              deepThinking
                                ? "text-emerald-400"
                                : "text-neutral-500"
                            }`}
                          >
                            {deepThinking ? "ON" : "OFF"}
                          </span>
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Message Input — normal readable ChatGPT-style bar */}
                  <textarea
                    ref={composerRef}
                    rows={1}
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        submitMessage();
                      }
                    }}
                    placeholder="Ask anything"
                    aria-label="Ask anything"
                    className="max-h-36 min-h-[40px] flex-1 resize-none bg-transparent px-1 py-2 text-[15px] leading-6 text-white placeholder:text-neutral-400 focus:outline-none"
                  />

                  {/* Microphone Inside Input Box */}
                  <button
                    type="button"
                    onClick={toggleMicrophone}
                    aria-label={recording ? "Stop voice input" : "Microphone input"}
                    title={recording ? "Stop listening" : "Voice input"}
                    className={`flex h-10 w-10 items-center justify-center rounded-xl transition-colors shrink-0 cursor-pointer ${
                      recording
                        ? "bg-white text-black animate-pulse"
                        : "text-neutral-300 hover:bg-neutral-800 hover:text-white"
                    }`}
                  >
                    {recording ? (
                      <MicOff className="h-[18px] w-[18px]" />
                    ) : (
                      <Mic className="h-[18px] w-[18px]" />
                    )}
                  </button>

                  {/* Send or Stop Button */}
                  {isStreaming ? (
                    <button
                      type="button"
                      onClick={onStopStreaming}
                      aria-label="Stop response"
                      className="flex h-10 w-10 items-center justify-center rounded-xl bg-white text-black hover:bg-neutral-200 transition-colors shrink-0 cursor-pointer"
                    >
                      <Square className="h-4 w-4 fill-current" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={submitMessage}
                      disabled={
                        attachments.some((a) => a.uploadStatus === "reading") ||
                        (!input.trim() &&
                          !attachments.some((a) => a.uploadStatus !== "error"))
                      }
                      aria-label="Send message"
                      className="flex h-10 w-10 items-center justify-center rounded-xl bg-white text-black hover:bg-neutral-200 disabled:opacity-35 disabled:cursor-not-allowed transition-colors shrink-0 cursor-pointer"
                    >
                      <Send className="h-[18px] w-[18px]" />
                    </button>
                  )}
                </div>
              </div>

              <input
                ref={photoInputRef}
                type="file"
                accept="image/*"
                multiple
                onChange={(e) => {
                  void handlePhotoFiles(e.target.files);
                  e.target.value = "";
                }}
                className="hidden"
              />
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*,audio/*,video/*,.pdf,.txt,.md,.csv,.json,.xml,.yaml,.yml,.log,.html,.css,.js,.ts,.tsx,.jsx,.py"
                multiple
                onChange={(e) => {
                  void handleGenericFiles(e.target.files);
                  e.target.value = "";
                }}
                className="hidden"
              />
            </div>
          </>
        )}
      </div>

      <PermissionConsentModal
        open={Boolean(permissionModal?.open)}
        kind={permissionModal?.kind ?? "files"}
        deniedHelp={permissionModal?.deniedHelp}
        onAllow={() => permissionModal?.onAllowed()}
        onDeny={() => setPermissionModal(null)}
      />

      <CameraCaptureModal
        open={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onCapture={(fileData) => {
          const attId = `cam-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
          const att: ChatAttachment = {
            id: attId,
            kind: "image",
            name: fileData.name,
            mimeType: fileData.mimeType,
            dataBase64: fileData.dataBase64,
            previewUrl: fileData.previewUrl,
            sizeBytes: fileData.sizeBytes,
            uploadStatus: "ready",
            uploadProgress: 100,
          };
          setAttachments((prev) => [...prev, att]);
          if (fileData.previewUrl) {
            onSaveLibraryItem({
              id: `lib-${attId}`,
              name: fileData.name,
              kind: "image",
              mimeType: fileData.mimeType,
              sizeBytes: fileData.sizeBytes,
              dataUrl: fileData.previewUrl,
              source: "camera",
              createdAt: Date.now(),
            });
          }
        }}
      />

      <ShareMessageModal
        onClose={() => setShareTarget(null)}
        text={shareTarget?.text ?? null}
        roleLabel={shareTarget?.roleLabel}
      />

      <MemorySettingsModal
        open={memoryOpen}
        onClose={() => setMemoryOpen(false)}
        memoryPrefs={memoryPrefs}
        onUpdateMemoryPrefs={onUpdateMemoryPrefs}
      />
    </div>
  );
};
