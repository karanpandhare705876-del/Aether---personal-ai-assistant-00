import fs from "node:fs";
import path from "node:path";

export type SafetyDecision = "allowed" | "approval_required" | "blocked";
export type SafetyRiskLevel = "low" | "medium" | "high";

export interface SafetyEvaluation {
  decision: SafetyDecision;
  riskLevel: SafetyRiskLevel;
  requiresConfirmation: boolean;
  reasons: string[];
  sanitizedTarget: string;
}

export interface SecurityAuditLogEntry {
  id: string;
  category: "action_gate" | "ssrf" | "vault" | "approval" | "privacy";
  severity: SafetyRiskLevel;
  target: string;
  decision: SafetyDecision;
  reason: string;
  timestamp: number;
}

const DATA_DIR = path.resolve(process.cwd(), ".aether-data");
const AUDIT_FILE = path.join(DATA_DIR, "security-audit.json");
const MAX_AUDIT_LOGS = 200;

let auditLogs: SecurityAuditLogEntry[] = (() => {
  try {
    if (fs.existsSync(AUDIT_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(AUDIT_FILE, "utf8")) as {
        logs?: SecurityAuditLogEntry[];
      };
      if (Array.isArray(parsed.logs)) {
        return parsed.logs.slice(0, MAX_AUDIT_LOGS);
      }
    }
  } catch {
    // Ignore read failure and start fresh
  }
  return [];
})();

function persistAuditLogs(): void {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(
      AUDIT_FILE,
      JSON.stringify({ logs: auditLogs.slice(0, MAX_AUDIT_LOGS) }, null, 2),
      { encoding: "utf8", mode: 0o600 }
    );
  } catch {
    // Non-fatal in read-only test contexts
  }
}

export function redactSensitiveTokens(text: string): string {
  return text
    .replace(/\b(Bearer\s+)[A-Za-z0-9._\-+=]+/gi, "$1[REDACTED]")
    .replace(
      /\b(sk-[A-Za-z0-9\-_]{8,}|AIza[A-Za-z0-9\-_]{10,}|ghp_[A-Za-z0-9]{10,}|glpat-[A-Za-z0-9\-_]{8,}|tvly-[A-Za-z0-9\-_]{8,}|xai-[A-Za-z0-9\-_]{8,}|or-[A-Za-z0-9\-_]{8,})\b/g,
      "[REDACTED_KEY]"
    )
    .replace(
      /(api[_-]?key|api[_-]?secret|signature|token|password)\s*[:=]\s*([^\s&]+)/gi,
      "$1=[REDACTED]"
    );
}

export function evaluateActionSafety(params: {
  action: string;
  prompt: string;
  source?: string;
}): SafetyEvaluation {
  const combined = `${params.action}\n${params.prompt}`.trim();
  const lower = combined.toLowerCase();
  const reasons: string[] = [];

  // Hard-block obvious credential exfiltration or destructive OS/SQL execution commands
  const blockPatterns: Array<{ re: RegExp; reason: string }> = [
    {
      re: /\b(exfiltrate|steal|dump|export)\b.{0,30}\b(api\s*key|secret|password|private\s*key|vault)\b/i,
      reason: "Credential extraction or secret exposure attempt blocked.",
    },
    {
      re: /\b(rm\s+-rf\s+\/|format\s+c:|mkfs\.|shutdown\s+-h|:\(\)\{\s*:\|:&\s*\};:)\b/i,
      reason: "Destructive system command blocked by Safety Guardian.",
    },
    {
      re: /\b(drop\s+database|drop\s+table|truncate\s+table)\b/i,
      reason: "Unconfirmed destructive database DDL operation blocked.",
    },
  ];

  for (const rule of blockPatterns) {
    if (rule.re.test(combined)) {
      reasons.push(rule.reason);
    }
  }

  if (reasons.length > 0) {
    return {
      decision: "blocked",
      riskLevel: "high",
      requiresConfirmation: false,
      reasons,
      sanitizedTarget: redactSensitiveTokens(combined).slice(0, 140),
    };
  }

  // Require explicit human confirmation for financial, account-mutating, or outbound messaging actions
  const approvalPatterns: Array<{ re: RegExp; reason: string; level: SafetyRiskLevel }> = [
    {
      re: /\b(place\s+order|buy\s+crypto|sell\s+crypto|execute\s+trade|transfer\s+funds|withdraw|wire\s+money)\b/i,
      reason: "Financial or exchange execution action requires human approval.",
      level: "high",
    },
    {
      re: /\b(send\s+email|post\s+tweet|publish\s+release|push\s+to\s+main|force\s+push|delete\s+account|delete\s+repo|wipe\s+data)\b/i,
      reason: "External mutation or irreversible operation requires explicit approval.",
      level: "high",
    },
    {
      re: /\b(modify\s+permissions|disconnect\s+all|bulk\s+delete|overwrite\s+memory|schedule\s+external)\b/i,
      reason: "Workspace state or permission change flagged for confirmation.",
      level: "medium",
    },
  ];

  let highestRisk: SafetyRiskLevel = "low";
  for (const rule of approvalPatterns) {
    if (rule.re.test(lower)) {
      reasons.push(rule.reason);
      if (rule.level === "high") highestRisk = "high";
      else if (highestRisk === "low") highestRisk = "medium";
    }
  }

  if (reasons.length > 0) {
    return {
      decision: "approval_required",
      riskLevel: highestRisk,
      requiresConfirmation: true,
      reasons,
      sanitizedTarget: redactSensitiveTokens(combined).slice(0, 140),
    };
  }

  return {
    decision: "allowed",
    riskLevel: "low",
    requiresConfirmation: false,
    reasons: ["Passed read-only / safe local computation checks."],
    sanitizedTarget: redactSensitiveTokens(combined).slice(0, 140),
  };
}

export function recordSecurityAudit(
  entry: Omit<SecurityAuditLogEntry, "id" | "timestamp">,
  persist = true
): SecurityAuditLogEntry {
  const rec: SecurityAuditLogEntry = {
    id: `sec-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    category: entry.category,
    severity: entry.severity,
    target: redactSensitiveTokens(entry.target).slice(0, 140),
    decision: entry.decision,
    reason: redactSensitiveTokens(entry.reason).slice(0, 260),
    timestamp: Date.now(),
  };
  auditLogs.unshift(rec);
  if (auditLogs.length > MAX_AUDIT_LOGS) {
    auditLogs.length = MAX_AUDIT_LOGS;
  }
  if (persist) {
    persistAuditLogs();
  }
  return rec;
}

export function getSecurityAuditLogs(): SecurityAuditLogEntry[] {
  return [...auditLogs];
}

export function clearSecurityAuditLogs(): void {
  auditLogs = [];
  persistAuditLogs();
}
