import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  BarChart3,
  BookOpen,
  Bot,
  CheckCircle2,
  Cpu,
  ExternalLink,
  FlaskConical,
  Gauge,
  Globe,
  Layers,
  Loader2,
  Play,
  Plug,
  RefreshCw,
  RotateCcw,
  Server,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  XCircle,
} from "lucide-react";
import {
  AetherMemoryPreferences,
  AetherWorkflow,
  AgentPerspective,
  AgentRole,
  AssistantCompanionId,
  AutonomousJob,
  DataSummaryReport,
  FeatureCompletionStatus,
  PerformanceSnapshot,
  SecurityAuditLogEntry,
  SkillLibraryItem,
} from "../types/aether";
import {
  AETHER_5_PILLARS,
  AETHER_10_STEP_CYCLE,
  AETHER_DEVICE_NODES,
  AETHER_FUTURE_ARCHITECTURES,
  analyzeDatasetContent,
  buildHonestSubsystemTracker,
} from "../architecture/aetherCapabilities";
import { performanceManager, QualityPreset } from "../utils/performanceManager";

interface DiscoveredToolItem {
  id: string;
  name: string;
  category: string;
  connected: boolean;
  enabled: boolean;
  permissions: {
    readData: boolean;
    generateContent: boolean;
    executeActions: boolean;
  };
  note: string;
}

interface TwinMetricsState {
  totalInteractions: number;
  preferredCompanion: "aether" | "aeris";
  companionTurns: { aether: number; aeris: number };
  topFocusDomains: Array<{ domain: string; count: number }>;
  depthDistribution: { minimal: number; balanced: number; deep: number };
  lastUpdatedAt: number;
}

interface WorkflowHistoryView {
  workflowId: string;
  name: string;
  currentVersion: number;
  versions: Array<{
    version: number;
    prompt: string;
    note: string;
    createdAt: number;
  }>;
}

interface CollectiveResponseView {
  prompt: string;
  companion: "aether" | "aeris";
  perspectives: AgentPerspective[];
  disagreements: string[];
  finalSynthesis: string;
  overallConfidence: number;
  usedOnlineModel: boolean;
  sources: Array<{
    title: string;
    url: string;
    snippet: string;
    source: string;
    reliabilityScore?: number;
    reliabilityTier?: string;
  }>;
  createdAt: number;
}

interface ResearchReportView {
  query: string;
  fetchedAt: number;
  totalSources: number;
  averageReliability: number;
  verifiedFindings: Array<{
    claim: string;
    sourceTitle: string;
    url: string;
    reliabilityScore: number;
  }>;
  conflicts: string[];
  knowledgeGaps: string[];
  sources: Array<{
    title: string;
    url: string;
    snippet: string;
    source: string;
    reliabilityScore?: number;
    reliabilityTier?: string;
  }>;
  errors: string[];
}

interface ExperimentResultItem {
  label: string;
  strategyPrompt: string;
  output: string;
  latencyMs: number;
  providerUsed: string;
  usedOnlineModel: boolean;
}

interface IntelligenceLabViewProps {
  activeCompanion: AssistantCompanionId;
  workflows: AetherWorkflow[];
  memoryPrefs: AetherMemoryPreferences;
  onSendPromptToChat: (prompt: string) => void;
  onOpenIntegrations: () => void;
}

type LabSubTab = "worker" | "research" | "experiments" | "performance";

interface SystemHealthView {
  ok: boolean;
  timestamp: number;
  uptimeSec: number;
  memoryRssMb: number;
  heapUsedMb: number;
  providerOnline: boolean;
  configuredProviders: string[];
  voiceProvidersOnline: string[];
  ideWorkspaceCount: number;
  skillsCount: number;
  workerJobCount: number;
  securityEventCount: number;
}

interface BenchmarkReportView {
  ranAt: number;
  totalCases: number;
  passedCases: number;
  overallScore: number;
  onlineModelTested: boolean;
  results: Array<{
    id: string;
    name: string;
    passed: boolean;
    score: number;
    latencyMs: number;
    detail: string;
  }>;
}

const AGENT_ROLES: AgentRole[] = [
  "Research",
  "Coding",
  "Browser",
  "File",
  "Data Analysis",
  "Project Management",
  "Testing",
  "Knowledge",
];

const DEFAULT_SAMPLE_DATASET = `month,tokens,latencyMs,successRate
Jan,14200,410,96
Feb,18500,390,98
Mar,23100,355,99
Apr,27900,320,99`;

function getStatusBadgeClass(status: FeatureCompletionStatus): string {
  switch (status) {
    case "FULLY VERIFIED":
      return "border-emerald-500/40 bg-emerald-950/40 text-emerald-300";
    case "TESTED":
      return "border-cyan-500/40 bg-cyan-950/40 text-cyan-300";
    case "IMPLEMENTED":
      return "border-sky-500/40 bg-sky-950/40 text-sky-300";
    case "ARCHITECTURE READY":
      return "border-amber-500/40 bg-amber-950/40 text-amber-300";
    case "BLOCKED BY EXTERNAL REQUIREMENT":
      return "border-rose-500/40 bg-rose-950/40 text-rose-300";
    default:
      return "border-neutral-700 bg-neutral-900 text-neutral-300";
  }
}

export const IntelligenceLabView: React.FC<IntelligenceLabViewProps> = ({
  activeCompanion,
  workflows,
  memoryPrefs,
  onSendPromptToChat,
  onOpenIntegrations,
}) => {
  const [subTab, setSubTab] = useState<LabSubTab>("worker");
  const [loadingOverview, setLoadingOverview] = useState(true);
  const [notice, setNotice] = useState<{ type: "ok" | "error"; text: string } | null>(null);

  // Overview state
  const [jobs, setJobs] = useState<AutonomousJob[]>([]);
  const [tools, setTools] = useState<DiscoveredToolItem[]>([]);
  const [twin, setTwin] = useState<TwinMetricsState | null>(null);
  const [securityLogs, setSecurityLogs] = useState<SecurityAuditLogEntry[]>([]);
  const [workflowHistories, setWorkflowHistories] = useState<WorkflowHistoryView[]>([]);
  const [providerOnline, setProviderOnline] = useState(false);
  const [expandedLogs, setExpandedLogs] = useState<Record<string, boolean>>({});
  const [systemHealth, setSystemHealth] = useState<SystemHealthView | null>(null);

  // Autonomous Worker Form
  const [goalInput, setGoalInput] = useState("");
  const [jobMode, setJobMode] = useState<"goal" | "research" | "interval">("goal");
  const [agentRole, setAgentRole] = useState<AgentRole>("Research");
  const [intervalMinutes, setIntervalMinutes] = useState(15);
  const [creatingJob, setCreatingJob] = useState(false);

  // Controlled Learning Engine (Skill Library + Benchmarks)
  const [skills, setSkills] = useState<SkillLibraryItem[]>([]);
  const [skillName, setSkillName] = useState("");
  const [skillCategory, setSkillCategory] = useState<"prompt" | "code" | "workflow">("prompt");
  const [skillDescription, setSkillDescription] = useState("");
  const [skillContent, setSkillContent] = useState("");
  const [savingSkill, setSavingSkill] = useState(false);
  const [editingSkillId, setEditingSkillId] = useState<string | null>(null);
  const [editingSkillContent, setEditingSkillContent] = useState("");
  const [editingSkillNote, setEditingSkillNote] = useState("");
  const [benchmarkReport, setBenchmarkReport] = useState<BenchmarkReportView | null>(null);
  const [runningBenchmark, setRunningBenchmark] = useState(false);

  // Collective & Research Lab + Dataset Analyzer
  const [collabPrompt, setCollabPrompt] = useState("");
  const [collabWebSearch, setCollabWebSearch] = useState(true);
  const [runningCollab, setRunningCollab] = useState(false);
  const [collabResult, setCollabResult] = useState<CollectiveResponseView | null>(null);

  const [researchQuery, setResearchQuery] = useState("");
  const [runningResearch, setRunningResearch] = useState(false);
  const [researchReport, setResearchReport] = useState<ResearchReportView | null>(null);

  const [datasetInput, setDatasetInput] = useState(DEFAULT_SAMPLE_DATASET);
  const [datasetFilename, setDatasetFilename] = useState("metrics.csv");
  const [datasetReport, setDatasetReport] = useState<DataSummaryReport | null>(() =>
    analyzeDatasetContent(DEFAULT_SAMPLE_DATASET, "metrics.csv")
  );

  // Experimentation Lab & Self-Improving Workflows
  const [expPrompt, setExpPrompt] = useState("");
  const [expVariantA, setExpVariantA] = useState(
    "Analyze directly with concise technical bullet points and explicit assumptions."
  );
  const [expVariantB, setExpVariantB] = useState(
    "Decompose deeply into multiple strategic options, risks, and verification steps."
  );
  const [runningExperiment, setRunningExperiment] = useState(false);
  const [experimentResults, setExperimentResults] = useState<ExperimentResultItem[]>([]);
  const [improvingWfId, setImprovingWfId] = useState<string | null>(null);

  // Live Performance Snapshot
  const [perfSnap, setPerfSnap] = useState<PerformanceSnapshot>(() =>
    performanceManager.getSnapshot()
  );

  useEffect(() => {
    return performanceManager.subscribe(setPerfSnap);
  }, []);

  const refreshOverview = useCallback(async () => {
    try {
      const [overviewRes, skillsRes, healthRes] = await Promise.allSettled([
        fetch("/api/intelligence/overview"),
        fetch("/api/learning/skills"),
        fetch("/api/system/health"),
      ]);

      if (overviewRes.status === "fulfilled") {
        if (!overviewRes.value.ok) throw new Error(`Status ${overviewRes.value.status}`);
        const data = (await overviewRes.value.json()) as {
          jobs?: AutonomousJob[];
          tools?: DiscoveredToolItem[];
          twin?: TwinMetricsState;
          securityLogs?: SecurityAuditLogEntry[];
          workflowHistories?: WorkflowHistoryView[];
          provider?: { online?: boolean };
        };
        setJobs(data.jobs ?? []);
        setTools(data.tools ?? []);
        setTwin(data.twin ?? null);
        setSecurityLogs(data.securityLogs ?? []);
        setWorkflowHistories(data.workflowHistories ?? []);
        setProviderOnline(Boolean(data.provider?.online));
      } else {
        throw overviewRes.reason;
      }

      if (skillsRes.status === "fulfilled" && skillsRes.value.ok) {
        const sData = (await skillsRes.value.json()) as { skills?: SkillLibraryItem[] };
        if (Array.isArray(sData.skills)) setSkills(sData.skills);
      }

      if (healthRes.status === "fulfilled" && healthRes.value.ok) {
        const hData = (await healthRes.value.json()) as SystemHealthView;
        if (hData.ok) setSystemHealth(hData);
      }
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to load Intelligence overview.",
      });
    } finally {
      setLoadingOverview(false);
    }
  }, []);

  useEffect(() => {
    void refreshOverview();
  }, [refreshOverview]);

  // Poll lightly while autonomous jobs are active or queued
  useEffect(() => {
    const hasActiveJob = jobs.some(
      (j) => j.status === "queued" || j.status === "running"
    );
    if (!hasActiveJob) return;
    const timer = window.setInterval(() => {
      void refreshOverview();
    }, 3500);
    return () => window.clearInterval(timer);
  }, [jobs, refreshOverview]);

  const subsystemTracker = useMemo(
    () =>
      buildHonestSubsystemTracker({
        hasOnlineModel: providerOnline,
        connectedIntegrationsCount: tools.filter((t) => t.connected).length,
        jobsCount: jobs.length,
        memoryCount:
          (memoryPrefs.entries?.length ?? 0) + memoryPrefs.notes.length,
        skillsCount: skills.length,
        ideProjectsCount: systemHealth?.ideWorkspaceCount,
      }),
    [
      providerOnline,
      tools,
      memoryPrefs.entries,
      memoryPrefs.notes.length,
      jobs.length,
      skills.length,
      systemHealth?.ideWorkspaceCount,
    ]
  );

  const connectedToolsCount = tools.filter((t) => t.connected).length;
  const awaitingApprovalCount = jobs.filter(
    (j) => j.status === "awaiting_approval"
  ).length;

  const handleCreateJob = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = goalInput.trim();
    if (!trimmed) return;
    setCreatingJob(true);
    setNotice(null);
    try {
      const resp = await fetch("/api/worker/jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          goal: trimmed,
          companion: activeCompanion,
          agentRole,
          mode: jobMode,
          intervalMinutes: jobMode === "interval" ? intervalMinutes : undefined,
          runImmediately: true,
        }),
      });
      const data = (await resp.json()) as { job?: AutonomousJob; error?: string };
      if (!resp.ok || !data.job) {
        throw new Error(data.error || "Failed to queue autonomous job.");
      }
      setGoalInput("");
      setNotice({
        type: "ok",
        text:
          data.job.status === "awaiting_approval"
            ? "Safety Guardian flagged this goal for explicit human approval before execution."
            : `Autonomous ${agentRole} job queued for unified AERIS.`,
      });
      await refreshOverview();
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Could not queue job.",
      });
    } finally {
      setCreatingJob(false);
    }
  };

  const handleCreateSkill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!skillName.trim() || !skillContent.trim()) return;
    setSavingSkill(true);
    setNotice(null);
    try {
      const resp = await fetch("/api/learning/skills", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: skillName.trim(),
          category: skillCategory,
          description: skillDescription.trim(),
          content: skillContent.trim(),
        }),
      });
      const data = (await resp.json()) as { skill?: SkillLibraryItem; error?: string };
      if (!resp.ok || !data.skill) {
        throw new Error(data.error || "Failed to save skill.");
      }
      setSkillName("");
      setSkillDescription("");
      setSkillContent("");
      setNotice({ type: "ok", text: `Saved skill "${data.skill.name}" v1.` });
      await refreshOverview();
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to save skill.",
      });
    } finally {
      setSavingSkill(false);
    }
  };

  const handleUpdateSkill = async (skillId: string) => {
    if (!editingSkillContent.trim()) return;
    setNotice(null);
    try {
      const resp = await fetch(`/api/learning/skills/${encodeURIComponent(skillId)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          content: editingSkillContent.trim(),
          note: editingSkillNote.trim() || undefined,
        }),
      });
      const data = (await resp.json()) as { skill?: SkillLibraryItem; error?: string };
      if (!resp.ok || !data.skill) throw new Error(data.error || "Skill update failed.");
      setEditingSkillId(null);
      setEditingSkillContent("");
      setEditingSkillNote("");
      setNotice({ type: "ok", text: `Updated "${data.skill.name}" to v${data.skill.version}.` });
      await refreshOverview();
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Could not update skill.",
      });
    }
  };

  const handleRollbackSkill = async (skillId: string, version: number) => {
    setNotice(null);
    try {
      const resp = await fetch(`/api/learning/skills/${encodeURIComponent(skillId)}/rollback`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ version }),
      });
      const data = (await resp.json()) as { skill?: SkillLibraryItem; error?: string };
      if (!resp.ok || !data.skill) throw new Error(data.error || "Skill rollback failed.");
      setNotice({ type: "ok", text: `Rolled back "${data.skill.name}" to v${version}.` });
      await refreshOverview();
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Skill rollback failed.",
      });
    }
  };

  const handleDeleteSkill = async (skillId: string) => {
    try {
      const resp = await fetch(`/api/learning/skills/${encodeURIComponent(skillId)}`, {
        method: "DELETE",
      });
      if (!resp.ok) throw new Error("Failed to delete skill.");
      await refreshOverview();
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Skill deletion failed.",
      });
    }
  };

  const handleRunBenchmark = async () => {
    setRunningBenchmark(true);
    setNotice(null);
    try {
      const resp = await fetch("/api/learning/benchmark", { method: "POST" });
      const data = (await resp.json()) as { report?: BenchmarkReportView; error?: string };
      if (!resp.ok || !data.report) throw new Error(data.error || "Benchmark failed.");
      setBenchmarkReport(data.report);
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Benchmark run failed.",
      });
    } finally {
      setRunningBenchmark(false);
    }
  };

  const handleAnalyzeDataset = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const report = analyzeDatasetContent(datasetInput, datasetFilename);
    setDatasetReport(report);
  };

  const handleDatasetFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setDatasetFilename(file.name);
    setDatasetInput(text);
    setDatasetReport(analyzeDatasetContent(text, file.name));
    e.target.value = "";
  };

  const handleJobAction = async (
    jobId: string,
    action: "approve" | "retry" | "cancel" | "delete"
  ) => {
    setNotice(null);
    try {
      const url =
        action === "delete"
          ? `/api/worker/jobs/${encodeURIComponent(jobId)}`
          : `/api/worker/jobs/${encodeURIComponent(jobId)}/${action}`;
      const resp = await fetch(url, {
        method: action === "delete" ? "DELETE" : "POST",
      });
      if (!resp.ok) {
        const errBody = (await resp.json().catch(() => ({}))) as { error?: string };
        throw new Error(errBody.error || `Failed to ${action} job.`);
      }
      await refreshOverview();
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Job update failed.",
      });
    }
  };

  const handleRunCollaboration = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!collabPrompt.trim()) return;
    setRunningCollab(true);
    setNotice(null);
    try {
      const resp = await fetch("/api/intelligence/collaborate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: collabPrompt.trim(),
          companion: activeCompanion,
          webSearch: collabWebSearch,
        }),
      });
      const data = (await resp.json()) as {
        result?: CollectiveResponseView;
        error?: string;
      };
      if (!resp.ok || !data.result) {
        throw new Error(data.error || "Multi-agent run failed.");
      }
      setCollabResult(data.result);
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Collaboration request failed.",
      });
    } finally {
      setRunningCollab(false);
    }
  };

  const handleRunResearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!researchQuery.trim()) return;
    setRunningResearch(true);
    setNotice(null);
    try {
      const resp = await fetch("/api/intelligence/research", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: researchQuery.trim() }),
      });
      const data = (await resp.json()) as {
        report?: ResearchReportView;
        error?: string;
      };
      if (!resp.ok || !data.report) {
        throw new Error(data.error || "Deep research failed.");
      }
      setResearchReport(data.report);
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Research query failed.",
      });
    } finally {
      setRunningResearch(false);
    }
  };

  const handleRunExperiment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!expPrompt.trim()) return;
    setRunningExperiment(true);
    setNotice(null);
    try {
      const resp = await fetch("/api/intelligence/experiment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: expPrompt.trim(),
          variants: [
            { label: "Variant A (Direct)", strategyPrompt: expVariantA },
            { label: "Variant B (Strategic)", strategyPrompt: expVariantB },
          ],
        }),
      });
      const data = (await resp.json()) as {
        results?: ExperimentResultItem[];
        error?: string;
      };
      if (!resp.ok || !data.results) {
        throw new Error(data.error || "Experiment failed.");
      }
      setExperimentResults(data.results);
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Experiment run failed.",
      });
    } finally {
      setRunningExperiment(false);
    }
  };

  const handleImproveWorkflow = async (wf: {
    id: string;
    name: string;
    prompt: string;
  }) => {
    setImprovingWfId(wf.id);
    setNotice(null);
    try {
      const resp = await fetch("/api/workflows/improve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workflowId: wf.id,
          name: wf.name,
          currentPrompt: wf.prompt,
        }),
      });
      const data = (await resp.json()) as {
        history?: WorkflowHistoryView;
        rationale?: string;
        error?: string;
      };
      if (!resp.ok || !data.history) {
        throw new Error(data.error || "Workflow improvement failed.");
      }
      setNotice({
        type: "ok",
        text: `Saved workflow revision v${data.history.currentVersion}: ${data.rationale}`,
      });
      await refreshOverview();
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Could not improve workflow.",
      });
    } finally {
      setImprovingWfId(null);
    }
  };

  const handleRollbackWorkflow = async (workflowId: string, version: number) => {
    setNotice(null);
    try {
      const resp = await fetch("/api/workflows/rollback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workflowId, version }),
      });
      if (!resp.ok) throw new Error("Rollback failed.");
      setNotice({
        type: "ok",
        text: `Rolled back workflow to version v${version}.`,
      });
      await refreshOverview();
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Workflow rollback failed.",
      });
    }
  };

  const handleClearSecurityLogs = async () => {
    try {
      await fetch("/api/security/logs", { method: "DELETE" });
      await refreshOverview();
    } catch {
      // Ignore network hiccup
    }
  };

  return (
    <div className="flex flex-1 flex-col overflow-y-auto bg-black p-4 sm:p-8 text-neutral-100">
      <div className="mx-auto w-full max-w-5xl space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-xl font-semibold text-white">
              AETHER Unified Intelligence Lab
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-neutral-400">
              Unified AETHER CORE &amp; AERIS 8-role autonomous worker, skill library, multi-agent reasoning, dataset analytics, live system health, and subsystem tracker.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void refreshOverview()}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-neutral-800 bg-[#0d0d0f] px-3 py-1.5 text-xs font-medium text-neutral-200 hover:border-neutral-600 hover:text-white cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={onOpenIntegrations}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-neutral-800 bg-[#0d0d0f] px-3 py-1.5 text-xs font-medium text-neutral-200 hover:border-neutral-600 hover:text-white cursor-pointer"
            >
              <Plug className="h-3.5 w-3.5" />
              <span>Plugins &amp; APIs</span>
            </button>
          </div>
        </div>

        {/* Clean Summary Strip (Tabular Numbers, Single-Level Borders) */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-3.5">
            <div className="text-[11px] text-neutral-400">Autonomous Jobs</div>
            <div className="mt-1 text-lg font-semibold text-white font-mono tabular-nums">
              {jobs.length}
            </div>
            <div className="mt-0.5 text-[11px] font-mono text-neutral-500 tabular-nums">
              {awaitingApprovalCount} awaiting approval
            </div>
          </div>

          <div className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-3.5">
            <div className="text-[11px] text-neutral-400">Connected Tools</div>
            <div className="mt-1 text-lg font-semibold text-white font-mono tabular-nums">
              {connectedToolsCount} / {tools.length || 0}
            </div>
            <div className="mt-0.5 text-[11px] text-neutral-500">
              Runtime discovery
            </div>
          </div>

          <div className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-3.5">
            <div className="text-[11px] text-neutral-400">Cognitive Twin</div>
            <div className="mt-1 text-lg font-semibold text-white font-mono tabular-nums">
              {twin?.totalInteractions ?? 0}
            </div>
            <div className="mt-0.5 text-[11px] font-mono text-neutral-500">
              AERIS ·{" "}
              {twin
                ? twin.depthDistribution.deep >= twin.depthDistribution.balanced
                  ? "deep"
                  : "balanced"
                : "balanced"}
            </div>
          </div>

          <div className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-3.5">
            <div className="text-[11px] text-neutral-400">Render Speed</div>
            <div className="mt-1 text-lg font-semibold text-white font-mono tabular-nums">
              {perfSnap.currentFps} FPS
            </div>
            <div className="mt-0.5 text-[11px] font-mono text-neutral-500 tabular-nums">
              TTFT {perfSnap.avgTtftMs !== null ? `${perfSnap.avgTtftMs}ms` : "—"}
            </div>
          </div>
        </div>

        {/* Sub-Navigation */}
        <div className="flex flex-wrap gap-2 border-b border-neutral-800 pb-3">
          {(
            [
              { id: "worker", label: "Autonomous Worker", icon: Bot },
              { id: "research", label: "Research & Multi-Agent", icon: Globe },
              { id: "experiments", label: "Experiments, Twin & Audit", icon: FlaskConical },
              { id: "performance", label: "Performance & Tracker", icon: Gauge },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = subTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSubTab(tab.id)}
                className={`inline-flex min-h-[38px] items-center gap-2 rounded-xl border px-3.5 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
                  active
                    ? "border-white bg-white text-black font-semibold"
                    : "border-neutral-800 bg-[#0d0d0f] text-neutral-300 hover:border-neutral-600 hover:text-white"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {notice && (
          <div
            className={`flex items-center gap-2 rounded-xl border px-4 py-2.5 text-xs ${
              notice.type === "ok"
                ? "border-neutral-700 bg-[#141416] text-white"
                : "border-rose-500/40 bg-rose-950/30 text-rose-200"
            }`}
          >
            {notice.type === "ok" ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
            ) : (
              <AlertTriangle className="h-4 w-4 text-rose-400 shrink-0" />
            )}
            <span>{notice.text}</span>
          </div>
        )}

        {/* TAB 1: Autonomous Worker & Safety Gate */}
        {subTab === "worker" && (
          <div className="space-y-5">
            <section className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-5 space-y-4">
              <div>
                <h2 className="text-sm font-semibold text-white">
                  Queue Autonomous Goal or Scheduled Run
                </h2>
                <p className="mt-1 text-xs text-neutral-400">
                  Goals are decomposed into verifiable steps and checked by Safety Guardian. Sensitive external or destructive actions pause in Awaiting Approval until you confirm.
                </p>
              </div>

              <form onSubmit={handleCreateJob} className="space-y-3">
                <input
                  type="text"
                  value={goalInput}
                  onChange={(e) => setGoalInput(e.target.value)}
                  placeholder="Enter a goal (e.g., Audit weekly TypeScript security checklist, or Delete old cache)..."
                  className="w-full min-h-[42px] rounded-xl border border-neutral-800 bg-black px-3.5 py-2 text-xs text-white placeholder:text-neutral-500 focus:border-neutral-600 focus:outline-none"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Job execution mode"
                    value={jobMode}
                    onChange={(e) =>
                      setJobMode(e.target.value as "goal" | "research" | "interval")
                    }
                    className="min-h-[38px] rounded-xl border border-neutral-800 bg-black px-3 py-1.5 text-xs text-neutral-200 focus:outline-none"
                  >
                    <option value="goal">Goal Pipeline</option>
                    <option value="research">Research + Verify</option>
                    <option value="interval">Scheduled Interval</option>
                  </select>

                  <select
                    aria-label="Specialist agent role"
                    value={agentRole}
                    onChange={(e) => setAgentRole(e.target.value as AgentRole)}
                    className="min-h-[38px] rounded-xl border border-neutral-800 bg-black px-3 py-1.5 text-xs text-neutral-200 focus:outline-none"
                  >
                    {AGENT_ROLES.map((role) => (
                      <option key={role} value={role}>
                        {role} Agent
                      </option>
                    ))}
                  </select>

                  {jobMode === "interval" && (
                    <input
                      type="number"
                      min={1}
                      max={1440}
                      value={intervalMinutes}
                      onChange={(e) =>
                        setIntervalMinutes(Math.max(1, Number(e.target.value) || 15))
                      }
                      aria-label="Interval in minutes"
                      className="w-24 min-h-[38px] rounded-xl border border-neutral-800 bg-black px-3 py-1.5 text-xs text-white font-mono tabular-nums"
                    />
                  )}

                  <button
                    type="submit"
                    disabled={creatingJob || !goalInput.trim()}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-white px-4 py-1.5 text-xs font-semibold text-black hover:bg-neutral-200 disabled:opacity-40 cursor-pointer"
                  >
                    {creatingJob ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Play className="h-3.5 w-3.5" />
                    )}
                    <span>Run Autonomous Job</span>
                  </button>
                </div>
              </form>
            </section>

            <section className="space-y-3">
              {loadingOverview ? (
                <div className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-6 text-xs text-neutral-400 flex items-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Loading worker queue...</span>
                </div>
              ) : jobs.length === 0 ? (
                <div className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-6 text-xs text-neutral-500">
                  No autonomous background jobs yet. Create a goal above to inspect step decomposition and safety gating.
                </div>
              ) : (
                jobs.map((job) => (
                  <div
                    key={job.id}
                    className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="text-sm font-medium text-white break-words">
                          {job.goal}
                        </div>
                        <div className="text-[11px] font-mono text-neutral-400 tabular-nums">
                          {job.status.replace("_", " ").toUpperCase()} ·{" "}
                          {job.agentRole ? `${job.agentRole} Agent` : "General"} ·{" "}
                          {job.mode} · risk {job.riskLevel} · retries {job.retries}/{job.maxRetries}
                          {job.intervalMinutes
                            ? ` · every ${job.intervalMinutes}m`
                            : ""}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {job.status === "awaiting_approval" && (
                          <button
                            type="button"
                            onClick={() => void handleJobAction(job.id, "approve")}
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-white px-3 py-1 text-xs font-semibold text-black hover:bg-neutral-200 cursor-pointer"
                          >
                            <ShieldCheck className="h-3.5 w-3.5" />
                            <span>Approve</span>
                          </button>
                        )}
                        {(job.status === "failed" || job.status === "cancelled") && (
                          <button
                            type="button"
                            onClick={() => void handleJobAction(job.id, "retry")}
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-neutral-700 bg-black px-2.5 py-1 text-xs text-white hover:border-neutral-500 cursor-pointer"
                          >
                            <RefreshCw className="h-3 w-3" />
                            <span>Retry</span>
                          </button>
                        )}
                        {(job.status === "queued" ||
                          job.status === "running" ||
                          job.status === "awaiting_approval") && (
                          <button
                            type="button"
                            onClick={() => void handleJobAction(job.id, "cancel")}
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-neutral-700 bg-black px-2.5 py-1 text-xs text-neutral-300 hover:text-white cursor-pointer"
                          >
                            <XCircle className="h-3 w-3" />
                            <span>Cancel</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void handleJobAction(job.id, "delete")}
                          aria-label="Delete autonomous job"
                          className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg border border-neutral-800 bg-black text-neutral-400 hover:text-rose-400 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {job.approvalNote && (
                      <div className="rounded-xl border border-amber-500/40 bg-amber-950/20 px-3 py-2 text-xs text-amber-200">
                        Safety Guardian: {job.approvalNote}
                      </div>
                    )}

                    {/* Step breakdown */}
                    <div className="space-y-1.5 border-t border-neutral-800 pt-2.5">
                      {job.steps.map((step, idx) => (
                        <div key={step.id} className="text-xs space-y-0.5">
                          <div className="flex items-center justify-between gap-2 text-neutral-200">
                            <span className="font-mono text-[11px]">
                              {idx + 1}. {step.title}
                            </span>
                            <span className="font-mono text-[10px] text-neutral-400 uppercase tabular-nums">
                              {step.status.replace("_", " ")}
                            </span>
                          </div>
                          {step.output && (
                            <p className="text-[11px] text-neutral-400 whitespace-pre-wrap pl-4">
                              {step.output}
                            </p>
                          )}
                          {step.error && (
                            <p className="text-[11px] text-rose-300 pl-4">{step.error}</p>
                          )}
                        </div>
                      ))}
                    </div>

                    <div className="flex items-center justify-between pt-1">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedLogs((prev) => ({
                            ...prev,
                            [job.id]: !prev[job.id],
                          }))
                        }
                        className="text-[11px] text-neutral-400 hover:text-white cursor-pointer font-mono"
                      >
                        {expandedLogs[job.id] ? "Hide Logs" : `View Logs (${job.logs.length})`}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onSendPromptToChat(
                            `Review autonomous worker goal "${job.goal}" and help execute next steps.`
                          )
                        }
                        className="text-[11px] text-neutral-300 hover:text-white cursor-pointer"
                      >
                        Send to Chat →
                      </button>
                    </div>

                    {expandedLogs[job.id] && (
                      <pre className="rounded-xl border border-neutral-800 bg-black p-2.5 text-[10px] font-mono text-neutral-400 overflow-x-auto whitespace-pre-wrap">
                        {job.logs.join("\n")}
                      </pre>
                    )}
                  </div>
                ))
              )}
            </section>

            {/* Controlled Learning Engine: Skill Library & Benchmark Runner */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <section className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-5 space-y-4">
                <div>
                  <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                    <BookOpen className="h-4 w-4" />
                    <span>Controlled Learning Skill Library ({skills.length})</span>
                  </h2>
                  <p className="mt-1 text-xs text-neutral-400">
                    Reusable prompt, coding, and workflow playbooks with immutable version snapshots and instant rollback.
                  </p>
                </div>

                <form onSubmit={handleCreateSkill} className="space-y-2.5">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      type="text"
                      value={skillName}
                      onChange={(e) => setSkillName(e.target.value)}
                      placeholder="Skill name..."
                      className="sm:col-span-2 min-h-[36px] rounded-xl border border-neutral-800 bg-black px-3 py-1.5 text-xs text-white placeholder:text-neutral-500 focus:border-neutral-600 focus:outline-none"
                    />
                    <select
                      aria-label="Skill category"
                      value={skillCategory}
                      onChange={(e) =>
                        setSkillCategory(e.target.value as "prompt" | "code" | "workflow")
                      }
                      className="min-h-[36px] rounded-xl border border-neutral-800 bg-black px-2.5 py-1.5 text-xs text-neutral-200 focus:outline-none"
                    >
                      <option value="prompt">Prompt</option>
                      <option value="code">Code</option>
                      <option value="workflow">Workflow</option>
                    </select>
                  </div>
                  <input
                    type="text"
                    value={skillDescription}
                    onChange={(e) => setSkillDescription(e.target.value)}
                    placeholder="Short description..."
                    className="w-full min-h-[36px] rounded-xl border border-neutral-800 bg-black px-3 py-1.5 text-xs text-white placeholder:text-neutral-500 focus:border-neutral-600 focus:outline-none"
                  />
                  <textarea
                    rows={2}
                    value={skillContent}
                    onChange={(e) => setSkillContent(e.target.value)}
                    placeholder="Skill instructions or reusable pattern..."
                    className="w-full rounded-xl border border-neutral-800 bg-black p-2.5 text-xs text-white placeholder:text-neutral-500 focus:border-neutral-600 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={savingSkill || !skillName.trim() || !skillContent.trim()}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-white px-3.5 py-1.5 text-xs font-semibold text-black hover:bg-neutral-200 disabled:opacity-40 cursor-pointer"
                  >
                    {savingSkill ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                    <span>Add Skill</span>
                  </button>
                </form>

                <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                  {skills.map((skill) => {
                    const prevVer =
                      skill.version > 1
                        ? skill.history.filter((h) => h.version < skill.version).slice(-1)[0]?.version ?? null
                        : null;
                    const isEditing = editingSkillId === skill.id;
                    return (
                      <div
                        key={skill.id}
                        className="rounded-xl border border-neutral-800 bg-black p-3 space-y-2"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <div className="text-xs font-semibold text-white">
                              {skill.name}
                            </div>
                            <div className="text-[10px] font-mono text-neutral-400">
                              {skill.category.toUpperCase()} · v{skill.version} ({skill.history.length} saved)
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                if (isEditing) {
                                  setEditingSkillId(null);
                                } else {
                                  setEditingSkillId(skill.id);
                                  setEditingSkillContent(skill.content);
                                  setEditingSkillNote("");
                                }
                              }}
                              className="rounded-lg border border-neutral-700 px-2 py-1 text-[10px] text-neutral-200 hover:border-neutral-500 cursor-pointer"
                            >
                              {isEditing ? "Cancel" : "New Version"}
                            </button>
                            {prevVer !== null && (
                              <button
                                type="button"
                                onClick={() => void handleRollbackSkill(skill.id, prevVer)}
                                className="inline-flex items-center gap-1 rounded-lg border border-neutral-700 px-2 py-1 text-[10px] text-neutral-200 hover:border-neutral-500 cursor-pointer"
                              >
                                <RotateCcw className="h-2.5 w-2.5" />
                                <span>v{prevVer}</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => void handleDeleteSkill(skill.id)}
                              aria-label={`Delete skill ${skill.name}`}
                              className="rounded-lg border border-neutral-800 px-2 py-1 text-[10px] text-neutral-400 hover:text-rose-400 cursor-pointer"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </div>

                        <p className="text-[11px] text-neutral-400">{skill.description}</p>

                        {isEditing ? (
                          <div className="space-y-2 pt-1">
                            <textarea
                              rows={3}
                              value={editingSkillContent}
                              onChange={(e) => setEditingSkillContent(e.target.value)}
                              className="w-full rounded-lg border border-neutral-700 bg-[#0d0d0f] p-2 text-xs text-white focus:outline-none"
                            />
                            <div className="flex gap-2">
                              <input
                                type="text"
                                value={editingSkillNote}
                                onChange={(e) => setEditingSkillNote(e.target.value)}
                                placeholder="Change note..."
                                className="flex-1 rounded-lg border border-neutral-700 bg-[#0d0d0f] px-2.5 py-1 text-xs text-white focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => void handleUpdateSkill(skill.id)}
                                className="rounded-lg bg-white px-3 py-1 text-xs font-semibold text-black hover:bg-neutral-200 cursor-pointer"
                              >
                                Save v{skill.version + 1}
                              </button>
                            </div>
                          </div>
                        ) : (
                          <pre className="rounded-lg border border-neutral-800/80 bg-[#0a0a0c] p-2 text-[11px] text-neutral-300 whitespace-pre-wrap font-sans">
                            {skill.content}
                          </pre>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>

              <section className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4" />
                      <span>Learning &amp; Safety Benchmark Suite</span>
                    </h2>
                    <p className="mt-1 text-xs text-neutral-400">
                      Verifies reasoning depth routing, Safety Guardian gates, skill persistence integrity, and live connected model accuracy without simulated weight training.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={runningBenchmark}
                    onClick={() => void handleRunBenchmark()}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-white px-3.5 py-1.5 text-xs font-semibold text-black hover:bg-neutral-200 disabled:opacity-40 cursor-pointer"
                  >
                    {runningBenchmark ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Play className="h-3.5 w-3.5" />
                    )}
                    <span>Run Benchmark Suite</span>
                  </button>
                </div>

                {!benchmarkReport ? (
                  <div className="rounded-xl border border-neutral-800 bg-black p-4 text-xs text-neutral-400">
                    Click &ldquo;Run Benchmark Suite&rdquo; to verify deterministic cognitive checks and test any active online/Ollama model.
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between rounded-xl border border-neutral-800 bg-black px-3.5 py-2.5 text-xs font-mono tabular-nums">
                      <span className="text-white font-semibold">
                        SCORE: {benchmarkReport.overallScore}% ({benchmarkReport.passedCases}/{benchmarkReport.totalCases} passed)
                      </span>
                      <span className="text-neutral-400">
                        {benchmarkReport.onlineModelTested ? "LIVE MODEL VERIFIED" : "OFFLINE CHECKS ONLY"}
                      </span>
                    </div>

                    <div className="space-y-2">
                      {benchmarkReport.results.map((item) => (
                        <div
                          key={item.id}
                          className="rounded-xl border border-neutral-800 bg-black p-3 space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-medium text-white">{item.name}</span>
                            <span
                              className={`font-mono text-[10px] ${
                                item.passed ? "text-emerald-400" : "text-rose-400"
                              }`}
                            >
                              {item.passed ? "PASS" : "FAIL"} · {item.score}% · {item.latencyMs}ms
                            </span>
                          </div>
                          <p className="text-[11px] text-neutral-400">{item.detail}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </section>
            </div>
          </div>
        )}

        {/* TAB 2: Collective Multi-Agent & Structured Deep Research */}
        {subTab === "research" && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Multi-Agent Specialist Collaboration */}
            <section className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-5 space-y-4">
              <div>
                <h2 className="text-sm font-semibold text-white">
                  Collective Specialist Intelligence
                </h2>
                <p className="mt-1 text-xs text-neutral-400">
                  Evaluates your question across Research, Reasoning, Planning, and Verification perspectives and surfaces disagreements before synthesizing.
                </p>
              </div>

              <form onSubmit={handleRunCollaboration} className="space-y-3">
                <textarea
                  rows={3}
                  value={collabPrompt}
                  onChange={(e) => setCollabPrompt(e.target.value)}
                  placeholder="Ask a complex question or architecture trade-off..."
                  className="w-full rounded-xl border border-neutral-800 bg-black p-3 text-xs text-white placeholder:text-neutral-500 focus:border-neutral-600 focus:outline-none"
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-2 text-xs text-neutral-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={collabWebSearch}
                      onChange={(e) => setCollabWebSearch(e.target.checked)}
                      className="h-4 w-4 accent-white"
                    />
                    <span>Include live web grounding</span>
                  </label>
                  <button
                    type="submit"
                    disabled={runningCollab || !collabPrompt.trim()}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-white px-4 py-1.5 text-xs font-semibold text-black hover:bg-neutral-200 disabled:opacity-40 cursor-pointer"
                  >
                    {runningCollab ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5" />
                    )}
                    <span>Run 4-Agent Analysis</span>
                  </button>
                </div>
              </form>

              {collabResult && (
                <div className="space-y-3 border-t border-neutral-800 pt-3">
                  <div className="flex items-center justify-between text-xs font-mono text-neutral-400 tabular-nums">
                    <span>
                      CONFIDENCE {collabResult.overallConfidence}% ·{" "}
                      {collabResult.usedOnlineModel ? "ONLINE LLM" : "LOCAL SYNTHESIS"}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        onSendPromptToChat(
                          `Continue discussion on:\n${collabResult.finalSynthesis}`
                        )
                      }
                      className="text-neutral-200 hover:text-white cursor-pointer font-sans"
                    >
                      Open in Chat →
                    </button>
                  </div>

                  <p className="text-xs text-neutral-200 leading-relaxed whitespace-pre-wrap">
                    {collabResult.finalSynthesis}
                  </p>

                  {collabResult.disagreements.length > 0 && (
                    <div className="rounded-xl border border-neutral-700 bg-black p-3 text-xs text-amber-200 space-y-1">
                      <div className="font-medium">Surfaced Caveats & Disagreements</div>
                      {collabResult.disagreements.map((d, idx) => (
                        <p key={idx} className="text-[11px] text-neutral-300">
                          • {d}
                        </p>
                      ))}
                    </div>
                  )}

                  <div className="space-y-2">
                    {collabResult.perspectives.map((p) => (
                      <div
                        key={p.agent}
                        className="rounded-xl border border-neutral-800 bg-black p-3 space-y-1"
                      >
                        <div className="flex items-center justify-between text-xs font-medium text-white">
                          <span>{p.agent} Specialist</span>
                          <span className="font-mono text-[11px] text-neutral-400 tabular-nums">
                            {p.confidence}% · {p.providerUsed}
                          </span>
                        </div>
                        <p className="text-xs text-neutral-300">{p.summary}</p>
                        {p.keyPoints.length > 0 && (
                          <ul className="text-[11px] text-neutral-400 space-y-0.5 pt-1">
                            {p.keyPoints.map((kp, i) => (
                              <li key={i}>• {kp}</li>
                            ))}
                          </ul>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>

            {/* Structured Reliability-Scored Deep Research */}
            <section className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-5 space-y-4">
              <div>
                <h2 className="text-sm font-semibold text-white">
                  Structured Research & Source Reliability
                </h2>
                <p className="mt-1 text-xs text-neutral-400">
                  Searches Wikipedia, DuckDuckGo, Hacker News, Stack Overflow, GitHub, and connected search providers, scoring domain authority (0–100) and detecting gaps or timeline conflicts.
                </p>
              </div>

              <form onSubmit={handleRunResearch} className="flex gap-2">
                <input
                  type="text"
                  value={researchQuery}
                  onChange={(e) => setResearchQuery(e.target.value)}
                  placeholder="Topic or technical claim to verify..."
                  className="flex-1 min-h-[40px] rounded-xl border border-neutral-800 bg-black px-3.5 py-2 text-xs text-white placeholder:text-neutral-500 focus:border-neutral-600 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={runningResearch || !researchQuery.trim()}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-white px-4 py-1.5 text-xs font-semibold text-black hover:bg-neutral-200 disabled:opacity-40 cursor-pointer"
                >
                  {runningResearch ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Globe className="h-3.5 w-3.5" />
                  )}
                  <span>Verify</span>
                </button>
              </form>

              {researchReport && (
                <div className="space-y-3 border-t border-neutral-800 pt-3">
                  <div className="text-xs font-mono text-neutral-300 tabular-nums">
                    {researchReport.totalSources} VERIFIED SOURCES · AVG RELIABILITY{" "}
                    {researchReport.averageReliability}/100
                  </div>

                  {researchReport.knowledgeGaps.length > 0 && (
                    <div className="rounded-xl border border-neutral-700 bg-black p-3 text-[11px] text-neutral-300 space-y-1">
                      <div className="font-medium text-white">Knowledge Gaps</div>
                      {researchReport.knowledgeGaps.map((gap, i) => (
                        <p key={i}>• {gap}</p>
                      ))}
                    </div>
                  )}

                  {researchReport.conflicts.length > 0 && (
                    <div className="rounded-xl border border-amber-500/40 bg-amber-950/20 p-3 text-[11px] text-amber-200 space-y-1">
                      <div className="font-medium">Conflict Notice</div>
                      {researchReport.conflicts.map((c, i) => (
                        <p key={i}>• {c}</p>
                      ))}
                    </div>
                  )}

                  <div className="space-y-2 max-h-96 overflow-y-auto">
                    {researchReport.sources.map((src) => (
                      <a
                        key={src.url}
                        href={src.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="block rounded-xl border border-neutral-800 bg-black p-3 hover:border-neutral-600 transition-colors space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2 text-xs font-medium text-white">
                          <span className="truncate">{src.title}</span>
                          <ExternalLink className="h-3 w-3 shrink-0 text-neutral-400" />
                        </div>
                        <div className="text-[10px] font-mono text-neutral-400 tabular-nums">
                          {src.source} · Reliability {src.reliabilityScore ?? 60}/100 (
                          {src.reliabilityTier ?? "standard"})
                        </div>
                        <p className="text-[11px] text-neutral-400 line-clamp-2">
                          {src.snippet}
                        </p>
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </section>

            {/* CSV / JSON Dataset Analyzer & SVG Distribution Chart */}
            <section className="lg:col-span-2 rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                    <BarChart3 className="h-4 w-4" />
                    <span>CSV &amp; JSON Dataset Analyzer + SVG Distribution Chart</span>
                  </h2>
                  <p className="mt-1 text-xs text-neutral-400">
                    Upload a CSV/JSON file or paste tabular data to compute real column statistics, null counts, and visual bar charts.
                  </p>
                </div>

                <label className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-neutral-700 bg-black px-3 py-1.5 text-xs text-neutral-200 hover:border-neutral-500 cursor-pointer">
                  <Upload className="h-3.5 w-3.5" />
                  <span>Upload CSV / JSON</span>
                  <input
                    type="file"
                    accept=".csv,.json,.txt"
                    onChange={(e) => void handleDatasetFileUpload(e)}
                    className="hidden"
                  />
                </label>
              </div>

              <form onSubmit={handleAnalyzeDataset} className="space-y-2.5">
                <textarea
                  rows={4}
                  value={datasetInput}
                  onChange={(e) => setDatasetInput(e.target.value)}
                  placeholder="Paste CSV or JSON array..."
                  className="w-full rounded-xl border border-neutral-800 bg-black p-3 font-mono text-xs text-neutral-200 placeholder:text-neutral-500 focus:border-neutral-600 focus:outline-none"
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-mono text-neutral-400">
                    Active source: {datasetFilename}
                  </span>
                  <button
                    type="submit"
                    disabled={!datasetInput.trim()}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-white px-4 py-1.5 text-xs font-semibold text-black hover:bg-neutral-200 disabled:opacity-40 cursor-pointer"
                  >
                    <BarChart3 className="h-3.5 w-3.5" />
                    <span>Analyze Dataset</span>
                  </button>
                </div>
              </form>

              {datasetReport && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 border-t border-neutral-800 pt-4">
                  <div className="space-y-3">
                    <div className="grid grid-cols-4 gap-2 font-mono text-xs tabular-nums">
                      <div className="rounded-xl border border-neutral-800 bg-black p-2.5">
                        <div className="text-[10px] text-neutral-500">FORMAT</div>
                        <div className="mt-0.5 text-white font-semibold uppercase">{datasetReport.format}</div>
                      </div>
                      <div className="rounded-xl border border-neutral-800 bg-black p-2.5">
                        <div className="text-[10px] text-neutral-500">ROWS</div>
                        <div className="mt-0.5 text-white font-semibold">{datasetReport.rows}</div>
                      </div>
                      <div className="rounded-xl border border-neutral-800 bg-black p-2.5">
                        <div className="text-[10px] text-neutral-500">COLS</div>
                        <div className="mt-0.5 text-white font-semibold">{datasetReport.columns.length}</div>
                      </div>
                      <div className="rounded-xl border border-neutral-800 bg-black p-2.5">
                        <div className="text-[10px] text-neutral-500">NULLS</div>
                        <div className="mt-0.5 text-white font-semibold">{datasetReport.nullCount}</div>
                      </div>
                    </div>

                    {datasetReport.numericColumns.length > 0 && (
                      <div className="rounded-xl border border-neutral-800 bg-black overflow-hidden">
                        <table className="w-full text-left text-[11px] font-mono tabular-nums">
                          <thead className="bg-neutral-950 text-neutral-400">
                            <tr>
                              <th className="px-3 py-2">Column</th>
                              <th className="px-3 py-2">Min</th>
                              <th className="px-3 py-2">Max</th>
                              <th className="px-3 py-2">Avg</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-neutral-900 text-neutral-200">
                            {datasetReport.numericColumns.map((col) => (
                              <tr key={col.name}>
                                <td className="px-3 py-1.5 font-sans text-white">{col.name}</td>
                                <td className="px-3 py-1.5">{col.min}</td>
                                <td className="px-3 py-1.5">{col.max}</td>
                                <td className="px-3 py-1.5 text-cyan-300">{col.avg}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>

                  {/* SVG Bar Chart */}
                  <div className="rounded-xl border border-neutral-800 bg-black p-3.5 space-y-2">
                    <div className="text-xs font-medium text-white">
                      {datasetReport.numericColumns[0]
                        ? `Metric Preview (${datasetReport.numericColumns[0].name} & Category Distribution)`
                        : "Category Distribution"}
                    </div>
                    {(() => {
                      const numColIdx = datasetReport.numericColumns[0]
                        ? datasetReport.columns.indexOf(datasetReport.numericColumns[0].name)
                        : -1;
                      const chartBars =
                        numColIdx >= 0 && datasetReport.previewRows.length > 0
                          ? datasetReport.previewRows.map((row, idx) => ({
                              label: (row[0] || `Row ${idx + 1}`).slice(0, 10),
                              value: Math.max(0, Number(row[numColIdx]) || 0),
                            }))
                          : (datasetReport.distribution ?? []).map((d) => ({
                              label: d.label.slice(0, 10),
                              value: d.count,
                            }));
                      const maxVal = Math.max(1, ...chartBars.map((b) => b.value));
                      if (chartBars.length === 0) {
                        return (
                          <div className="text-xs text-neutral-500 py-8 text-center">
                            No numeric or categorical distribution detected.
                          </div>
                        );
                      }
                      const barW = Math.floor(320 / Math.max(1, chartBars.length));
                      return (
                        <svg
                          viewBox="0 0 360 150"
                          className="w-full h-36"
                          role="img"
                          aria-label="Dataset distribution bar chart"
                        >
                          {chartBars.map((bar, i) => {
                            const h = Math.max(6, Math.round((bar.value / maxVal) * 95));
                            const x = 22 + i * barW;
                            const y = 112 - h;
                            return (
                              <g key={`${bar.label}-${i}`}>
                                <rect
                                  x={x}
                                  y={y}
                                  width={Math.max(14, barW - 12)}
                                  height={h}
                                  rx={4}
                                  fill="#38bdf8"
                                  fillOpacity={0.85}
                                />
                                <text
                                  x={x + Math.max(14, barW - 12) / 2}
                                  y={y - 4}
                                  textAnchor="middle"
                                  fill="#a3a3a3"
                                  fontSize="9"
                                >
                                  {bar.value}
                                </text>
                                <text
                                  x={x + Math.max(14, barW - 12) / 2}
                                  y={130}
                                  textAnchor="middle"
                                  fill="#d4d4d4"
                                  fontSize="9"
                                >
                                  {bar.label}
                                </text>
                              </g>
                            );
                          })}
                        </svg>
                      );
                    })()}
                  </div>
                </div>
              )}
            </section>
          </div>
        )}

        {/* TAB 3: Experimentation Lab, Self-Improving Workflows, Cognitive Twin & Security Audit */}
        {subTab === "experiments" && (
          <div className="space-y-5">
            {/* Isolated Side-by-Side Experimentation Sandbox */}
            <section className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-5 space-y-4">
              <div>
                <h2 className="text-sm font-semibold text-white">
                  Isolated Experimentation Lab
                </h2>
                <p className="mt-1 text-xs text-neutral-400">
                  Compare two reasoning strategies side by side without modifying conversation history or stored memories.
                </p>
              </div>

              <form onSubmit={handleRunExperiment} className="space-y-3">
                <input
                  type="text"
                  value={expPrompt}
                  onChange={(e) => setExpPrompt(e.target.value)}
                  placeholder="Test prompt to evaluate across both strategies..."
                  className="w-full min-h-[40px] rounded-xl border border-neutral-800 bg-black px-3.5 py-2 text-xs text-white placeholder:text-neutral-500 focus:border-neutral-600 focus:outline-none"
                />
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] text-neutral-400 mb-1">
                      Variant A Instruction
                    </label>
                    <textarea
                      rows={2}
                      value={expVariantA}
                      onChange={(e) => setExpVariantA(e.target.value)}
                      className="w-full rounded-xl border border-neutral-800 bg-black p-2.5 text-xs text-neutral-200 focus:border-neutral-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-neutral-400 mb-1">
                      Variant B Instruction
                    </label>
                    <textarea
                      rows={2}
                      value={expVariantB}
                      onChange={(e) => setExpVariantB(e.target.value)}
                      className="w-full rounded-xl border border-neutral-800 bg-black p-2.5 text-xs text-neutral-200 focus:border-neutral-600 focus:outline-none"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={runningExperiment || !expPrompt.trim()}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-white px-4 py-1.5 text-xs font-semibold text-black hover:bg-neutral-200 disabled:opacity-40 cursor-pointer"
                >
                  {runningExperiment ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <FlaskConical className="h-3.5 w-3.5" />
                  )}
                  <span>Run Side-by-Side Experiment</span>
                </button>
              </form>

              {experimentResults.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 border-t border-neutral-800 pt-3">
                  {experimentResults.map((res) => (
                    <div
                      key={res.label}
                      className="rounded-xl border border-neutral-800 bg-black p-3.5 space-y-2"
                    >
                      <div className="flex items-center justify-between text-xs font-semibold text-white">
                        <span>{res.label}</span>
                        <span className="font-mono text-[11px] text-neutral-400 tabular-nums">
                          {res.latencyMs}ms · {res.providerUsed}
                        </span>
                      </div>
                      <pre className="text-xs text-neutral-300 whitespace-pre-wrap font-sans leading-relaxed">
                        {res.output}
                      </pre>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {/* Self-Improving Workflows with Version History & Rollback */}
              <section className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-5 space-y-3">
                <div>
                  <h2 className="text-sm font-semibold text-white">
                    Self-Improving Workflows (Prompt Versions & Rollback)
                  </h2>
                  <p className="mt-1 text-xs text-neutral-400">
                    Generates higher-clarity workflow prompts with saved version snapshots so any change can be rolled back safely.
                  </p>
                </div>

                {workflows.length === 0 ? (
                  <p className="text-xs text-neutral-500">
                    No saved workflows found. Create one in Workspace Hub.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {workflows.map((wf) => {
                      const hist = workflowHistories.find((h) => h.workflowId === wf.id);
                      const prevVersion =
                        hist && hist.currentVersion > 1 ? hist.currentVersion - 1 : null;
                      return (
                        <div
                          key={wf.id}
                          className="rounded-xl border border-neutral-800 bg-black p-3 space-y-2"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <div className="text-xs font-medium text-white">
                                {wf.name}
                              </div>
                              <div className="text-[11px] font-mono text-neutral-400 tabular-nums">
                                {hist ? `Active v${hist.currentVersion} (${hist.versions.length} versions)` : "Baseline v1"}
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={improvingWfId === wf.id}
                                onClick={() => void handleImproveWorkflow(wf)}
                                className="inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-[11px] font-semibold text-black hover:bg-neutral-200 disabled:opacity-40 cursor-pointer"
                              >
                                {improvingWfId === wf.id ? (
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                ) : (
                                  <Sparkles className="h-3 w-3" />
                                )}
                                <span>Propose Improvement</span>
                              </button>
                              {prevVersion !== null && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleRollbackWorkflow(wf.id, prevVersion)
                                  }
                                  className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-neutral-700 px-2.5 py-1 text-[11px] text-neutral-200 hover:text-white cursor-pointer"
                                >
                                  <RotateCcw className="h-3 w-3" />
                                  <span>Rollback v{prevVersion}</span>
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Digital Cognitive Twin & Safety Audit Logs */}
              <section className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-5 space-y-4">
                <div>
                  <h2 className="text-sm font-semibold text-white">
                    Digital Cognitive Twin &amp; Safety Audit
                  </h2>
                  <p className="mt-1 text-xs text-neutral-400">
                    Observed interaction focus across the unified AERIS / AETHER CORE intelligence alongside Safety Guardian audit decisions.
                  </p>
                </div>

                {twin && (
                  <div className="rounded-xl border border-neutral-800 bg-black p-3 space-y-1.5 text-xs">
                    <div className="font-mono text-neutral-300 tabular-nums">
                      Interactions: {twin.totalInteractions} · Unified AERIS / AETHER CORE
                    </div>
                    <div className="text-[11px] text-neutral-400">
                      Observed focus:{" "}
                      {twin.topFocusDomains.length > 0
                        ? twin.topFocusDomains
                            .slice(0, 5)
                            .map((t) => `${t.domain} (${t.count})`)
                            .join(" · ")
                        : "Waiting for interactions"}
                    </div>
                  </div>
                )}

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-neutral-300 flex items-center gap-1.5">
                      <ShieldAlert className="h-3.5 w-3.5" />
                      <span>Safety Audit Logs ({securityLogs.length})</span>
                    </span>
                    {securityLogs.length > 0 && (
                      <button
                        type="button"
                        onClick={() => void handleClearSecurityLogs()}
                        className="text-[11px] text-neutral-400 hover:text-white cursor-pointer"
                      >
                        Clear Logs
                      </button>
                    )}
                  </div>
                  {securityLogs.length === 0 ? (
                    <p className="text-xs text-neutral-500">
                      No sensitive actions blocked or flagged yet.
                    </p>
                  ) : (
                    <div className="space-y-1.5 max-h-48 overflow-y-auto">
                      {securityLogs.slice(0, 12).map((log) => (
                        <div
                          key={log.id}
                          className="rounded-xl border border-neutral-800 bg-black p-2.5 text-[11px] space-y-0.5"
                        >
                          <div className="font-mono text-neutral-200 tabular-nums">
                            {log.decision.toUpperCase()} · {log.severity} · {log.category}
                          </div>
                          <div className="text-neutral-400 truncate">{log.reason}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </section>
            </div>

            {/* 5 Pillars & 10-Step Cognitive Cycle Reference */}
            <section className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-5 space-y-4">
              <div>
                <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                  <Layers className="h-4 w-4" />
                  <span>5 Core Pillars &amp; 10-Step Cognitive Cycle</span>
                </h2>
                <p className="mt-1 text-xs text-neutral-400">
                  Every unified AERIS response traverses the 10-step cycle backed by 20 modular intelligence engines across 5 architectural pillars.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                {AETHER_5_PILLARS.map((pillar) => (
                  <div
                    key={pillar.id}
                    className="rounded-xl border border-neutral-800 bg-black p-3 space-y-1.5"
                  >
                    <div className="text-xs font-semibold text-white">{pillar.title}</div>
                    <p className="text-[11px] text-neutral-400 leading-relaxed">{pillar.summary}</p>
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {AETHER_10_STEP_CYCLE.map((c, idx) => (
                  <div
                    key={c.step}
                    className="rounded-xl border border-neutral-800 bg-black px-3 py-2 space-y-0.5"
                  >
                    <div className="text-[10px] font-mono text-cyan-300">
                      {idx + 1}. {c.step}
                    </div>
                    <div className="text-[10px] text-neutral-400 leading-snug">
                      {c.description}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}

        {/* TAB 4: Adaptive Performance Engine, Tool Discovery & Honest Subsystem Tracker */}
        {subTab === "performance" && (
          <div className="space-y-5">
            {/* Live Performance Telemetry & Quality Controls */}
            <section className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                    <Activity className="h-4 w-4" />
                    <span>Adaptive Performance & Speed Engine</span>
                  </h2>
                  <p className="mt-1 text-xs text-neutral-400">
                    Measured browser render FPS, input latency, streaming TTFT, and automatic background canvas throttling.
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <label htmlFor="perf-quality-select" className="text-xs text-neutral-400">
                    Quality Mode
                  </label>
                  <select
                    id="perf-quality-select"
                    value={perfSnap.qualityPreset}
                    onChange={(e) =>
                      performanceManager.setQualityPreset(e.target.value as QualityPreset)
                    }
                    className="min-h-[36px] rounded-xl border border-neutral-800 bg-black px-3 py-1 text-xs text-white focus:outline-none"
                  >
                    <option value="auto">Auto (Adaptive)</option>
                    <option value="high">High Visual Detail</option>
                    <option value="balanced">Balanced</option>
                    <option value="battery">Battery / Low Spec</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono tabular-nums">
                <div className="rounded-xl border border-neutral-800 bg-black p-3">
                  <div className="text-[11px] font-sans text-neutral-400">Startup</div>
                  <div className="mt-1 text-sm font-semibold text-white">
                    {perfSnap.startupMs !== null ? `${perfSnap.startupMs} ms` : "—"}
                  </div>
                </div>
                <div className="rounded-xl border border-neutral-800 bg-black p-3">
                  <div className="text-[11px] font-sans text-neutral-400">Tab Switch</div>
                  <div className="mt-1 text-sm font-semibold text-white">
                    {perfSnap.lastNavigationMs !== null
                      ? `${perfSnap.lastNavigationMs} ms`
                      : "—"}
                  </div>
                </div>
                <div className="rounded-xl border border-neutral-800 bg-black p-3">
                  <div className="text-[11px] font-sans text-neutral-400">First Token (TTFT)</div>
                  <div className="mt-1 text-sm font-semibold text-white">
                    {perfSnap.lastTtftMs !== null
                      ? `${perfSnap.lastTtftMs} ms`
                      : perfSnap.avgTtftMs !== null
                      ? `${perfSnap.avgTtftMs} ms avg`
                      : "—"}
                  </div>
                </div>
                <div className="rounded-xl border border-neutral-800 bg-black p-3">
                  <div className="text-[11px] font-sans text-neutral-400">Live Frame Rate</div>
                  <div className="mt-1 text-sm font-semibold text-white">
                    {perfSnap.currentFps} FPS · {perfSnap.resolvedTier.toUpperCase()}
                  </div>
                </div>
                <div className="rounded-xl border border-neutral-800 bg-black p-3">
                  <div className="text-[11px] font-sans text-neutral-400">Submit Ack</div>
                  <div className="mt-1 text-sm font-semibold text-white">
                    {perfSnap.lastSubmitLatencyMs !== null
                      ? `${perfSnap.lastSubmitLatencyMs} ms`
                      : "—"}
                  </div>
                </div>
                <div className="rounded-xl border border-neutral-800 bg-black p-3">
                  <div className="text-[11px] font-sans text-neutral-400">Full Stream</div>
                  <div className="mt-1 text-sm font-semibold text-white">
                    {perfSnap.lastTotalStreamMs !== null
                      ? `${perfSnap.lastTotalStreamMs} ms`
                      : "—"}
                  </div>
                </div>
                <div className="rounded-xl border border-neutral-800 bg-black p-3">
                  <div className="text-[11px] font-sans text-neutral-400">JS Heap</div>
                  <div className="mt-1 text-sm font-semibold text-white">
                    {perfSnap.heapUsedMb !== null ? `${perfSnap.heapUsedMb} MB` : "N/A"}
                  </div>
                </div>
                <div className="rounded-xl border border-neutral-800 bg-black p-3">
                  <div className="text-[11px] font-sans text-neutral-400">3D Stage</div>
                  <div className="mt-1 text-sm font-semibold text-white">
                    {perfSnap.activeAnimationsPaused ? "Paused (Offscreen)" : "Active"}
                  </div>
                </div>
              </div>
            </section>

            {/* Runtime Tool Discovery */}
            <section className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                  <Cpu className="h-4 w-4" />
                  <span>Universal Tool & Plugin Discovery</span>
                </h2>
                <button
                  type="button"
                  onClick={onOpenIntegrations}
                  className="text-xs text-neutral-300 hover:text-white cursor-pointer"
                >
                  Configure Plugins →
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {tools.map((tool) => (
                  <div
                    key={tool.id}
                    className="rounded-xl border border-neutral-800 bg-black p-3 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs font-medium text-white">
                      <span>{tool.name}</span>
                      <span
                        className={`font-mono text-[10px] ${
                          tool.connected ? "text-emerald-400" : "text-neutral-500"
                        }`}
                      >
                        {tool.connected ? "CONNECTED" : "DISCONNECTED"}
                      </span>
                    </div>
                    <div className="text-[11px] text-neutral-400">
                      {tool.note}
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Live Server System Health */}
            <section className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                  <Server className="h-4 w-4" />
                  <span>Live Backend System Health</span>
                </h2>
                <span className="text-[11px] font-mono text-neutral-400">
                  {systemHealth ? `Uptime ${systemHealth.uptimeSec}s · ${systemHealth.providerOnline ? "MODEL ONLINE" : "LOCAL MODE"}` : "Loading telemetry..."}
                </span>
              </div>
              {systemHealth && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 font-mono text-xs tabular-nums">
                  <div className="rounded-xl border border-neutral-800 bg-black p-3">
                    <div className="text-[10px] font-sans text-neutral-400">Process RSS / Heap</div>
                    <div className="mt-1 text-white font-semibold">
                      {systemHealth.memoryRssMb} MB / {systemHealth.heapUsedMb} MB
                    </div>
                  </div>
                  <div className="rounded-xl border border-neutral-800 bg-black p-3">
                    <div className="text-[10px] font-sans text-neutral-400">IDE Workspaces</div>
                    <div className="mt-1 text-white font-semibold">
                      {systemHealth.ideWorkspaceCount} project(s)
                    </div>
                  </div>
                  <div className="rounded-xl border border-neutral-800 bg-black p-3">
                    <div className="text-[10px] font-sans text-neutral-400">Skills / Worker Jobs</div>
                    <div className="mt-1 text-white font-semibold">
                      {systemHealth.skillsCount} skills · {systemHealth.workerJobCount} jobs
                    </div>
                  </div>
                  <div className="rounded-xl border border-neutral-800 bg-black p-3">
                    <div className="text-[10px] font-sans text-neutral-400">Active AI / Voice</div>
                    <div className="mt-1 text-white font-semibold truncate">
                      {systemHealth.configuredProviders.length} AI · {systemHealth.voiceProvidersOnline.length} TTS
                    </div>
                  </div>
                </div>
              )}
            </section>

            {/* Devices Registry & Future Architecture Contracts */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <section className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-5 space-y-3">
                <h2 className="text-sm font-semibold text-white">
                  Multi-Device &amp; Platform Nodes
                </h2>
                <div className="space-y-2">
                  {AETHER_DEVICE_NODES.map((node) => (
                    <div
                      key={node.id}
                      className="rounded-xl border border-neutral-800 bg-black p-3 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs font-medium text-white">
                        <span>{node.name}</span>
                        <span className="font-mono text-[10px] text-cyan-300">
                          {node.platform} · {node.status}
                        </span>
                      </div>
                      <p className="text-[11px] text-neutral-400">{node.detail}</p>
                    </div>
                  ))}
                </div>
              </section>

              <section className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-5 space-y-3">
                <h2 className="text-sm font-semibold text-white">
                  Future Architecture Contracts
                </h2>
                <div className="space-y-2">
                  {AETHER_FUTURE_ARCHITECTURES.map((arch) => (
                    <div
                      key={arch.id}
                      className="rounded-xl border border-neutral-800 bg-black p-3 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs font-medium text-white">
                        <span>{arch.name}</span>
                        <span
                          className={`rounded-md border px-2 py-0.5 font-mono text-[10px] ${getStatusBadgeClass(
                            arch.status
                          )}`}
                        >
                          {arch.status}
                        </span>
                      </div>
                      <p className="text-[11px] text-neutral-400">{arch.contractSummary}</p>
                      {arch.externalRequirement && (
                        <p className="text-[10px] text-neutral-500">
                          Requirement: {arch.externalRequirement}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            </div>

            {/* Honest Subsystem Implementation Tracker */}
            <section className="rounded-2xl border border-neutral-800 bg-[#0d0d0f] p-5 space-y-3">
              <div>
                <h2 className="text-sm font-semibold text-white">
                  Honest Subsystem Implementation Tracker
                </h2>
                <p className="mt-1 text-xs text-neutral-400">
                  Transparent capability reporting separating verified live code paths from architecture contracts and features requiring external hardware or SDKs.
                </p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {subsystemTracker.map((sub) => (
                  <div
                    key={sub.id}
                    className="rounded-xl border border-neutral-800 bg-black p-3 space-y-1.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-medium text-white">
                      <span>{sub.name}</span>
                      <span
                        className={`rounded-md border px-2 py-0.5 font-mono text-[10px] ${getStatusBadgeClass(
                          sub.status
                        )}`}
                      >
                        {sub.status}
                      </span>
                    </div>
                    <div className="text-[11px] text-neutral-400">{sub.detail}</div>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}
      </div>
    </div>
  );
};
