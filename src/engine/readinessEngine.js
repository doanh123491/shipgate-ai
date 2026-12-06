'use strict';

/**
 * ShipGate AI — Deterministic Context-Aware Release Readiness & Blast-Radius Engine.
 * Works identically inside Atlassian Forge nodejs22.x serverless functions and Node unit tests.
 */

const HIGH_RISK_PATTERNS = [
  { key: 'AUTH_SECURITY', label: 'Authentication / Permissions / Security', regex: /\b(auth|oauth|jwt|token|permission|rbac|acl|csrf|xss|sql|secret|encryption|kms|login|session)\b/i, weight: 18 },
  { key: 'DATA_MIGRATION', label: 'Database Schema / Data Migration', regex: /\b(migration|schema|alter table|drop column|backfill|database|postgres|mysql|mongo|index|ddl)\b/i, weight: 20 },
  { key: 'BILLING_PAYMENTS', label: 'Billing / Payments / Financial Ledger', regex: /\b(payment|billing|stripe|invoice|checkout|refund|ledger|payout|pricing|subscription)\b/i, weight: 20 },
  { key: 'API_BREAKING', label: 'Public API / Breaking Contract Change', regex: /\b(breaking change|deprecat|webhook|graphql|rest api|endpoint|contract|versioning|sdk)\b/i, weight: 15 },
  { key: 'INFRA_PROD', label: 'Production Infra / Deploy / Config', regex: /\b(terraform|kubernetes|k8s|docker|helm|nginx|dns|cdn|load balancer|prod|production|env var)\b/i, weight: 14 }
];

const AC_REGEX = /(acceptance criteria|given\s+.+\s+when\s+.+\s+then|expected behavior|verification steps|test plan|definition of done|qa checklist|\[\s*[xX ]\s*\])/i;
const ROLLBACK_REGEX = /(rollback|revert|feature flag|kill switch|canary|blue[- ]green|fallback|backout plan|undo migration)/i;

/**
 * Recursively flatten Atlassian Document Format (ADF) or plain string into searchable text.
 */
function extractAdfText(node) {
  if (!node) return '';
  if (typeof node === 'string') return node;
  if (Array.isArray(node)) return node.map(extractAdfText).filter(Boolean).join(' ');
  const parts = [];
  if (typeof node.text === 'string') parts.push(node.text);
  if (node.attrs && typeof node.attrs.url === 'string') parts.push(node.attrs.url);
  if (Array.isArray(node.content)) parts.push(extractAdfText(node.content));
  return parts.join(' ').replace(/\s+/g, ' ').trim();
}

function isDoneStatus(statusObj) {
  const catKey = statusObj?.statusCategory?.key?.toLowerCase();
  const name = (statusObj?.name || '').toLowerCase();
  return catKey === 'done' || name === 'done' || name === 'closed' || name === 'resolved';
}

function isHighPriority(priorityName) {
  const p = (priorityName || '').toLowerCase();
  return p === 'highest' || p === 'high' || p === 'critical' || p === 'blocker' || p === 'p0' || p === 'p1';
}

/**
 * Evaluate a single Jira issue + optional Confluence runbooks & project P0/P1 bug pressure.
 */
function evaluateIssueReadiness({
  issue,
  confluenceDocs = [],
  openHighPriBugs = 0,
  recentDecisions = []
}) {
  const key = issue?.key || 'UNKNOWN';
  const fields = issue?.fields || {};
  const summary = fields.summary || '(Untitled issue)';
  const descriptionText = extractAdfText(fields.description);
  const commentsText = (fields.comment?.comments || [])
    .map((c) => extractAdfText(c.body))
    .filter((txt) => !/^ShipGate AI Release Audit/i.test(txt.trim()))
    .join('\n');
  const combinedText = `${summary}\n${descriptionText}\n${commentsText}`;

  const priority = fields.priority?.name || 'Medium';
  const status = fields.status?.name || 'Unknown';
  const assignee = fields.assignee?.displayName || null;
  const labels = Array.isArray(fields.labels) ? fields.labels : [];
  const components = (fields.components || []).map((c) => c.name).filter(Boolean);

  // 1. Open Linked Blockers
  const openBlockers = [];
  for (const link of fields.issuelinks || []) {
    const inwardDesc = (link.type?.inward || '').toLowerCase();
    const outwardDesc = (link.type?.outward || '').toLowerCase();
    if (link.inwardIssue && (inwardDesc.includes('block') || inwardDesc.includes('depend'))) {
      if (!isDoneStatus(link.inwardIssue.fields?.status)) {
        openBlockers.push({
          key: link.inwardIssue.key,
          summary: link.inwardIssue.fields?.summary || '',
          status: link.inwardIssue.fields?.status?.name || 'Open',
          relation: link.type?.inward || 'is blocked by'
        });
      }
    }
    if (link.outwardIssue && outwardDesc.includes('depends on')) {
      if (!isDoneStatus(link.outwardIssue.fields?.status)) {
        openBlockers.push({
          key: link.outwardIssue.key,
          summary: link.outwardIssue.fields?.summary || '',
          status: link.outwardIssue.fields?.status?.name || 'Open',
          relation: link.type?.outward || 'depends on'
        });
      }
    }
  }

  // 2. Subtasks Completion
  const subtasks = Array.isArray(fields.subtasks) ? fields.subtasks : [];
  const openSubtasks = subtasks.filter((st) => !isDoneStatus(st.fields?.status));

  // 3. Acceptance Criteria & Verification
  const hasAcceptanceCriteria = AC_REGEX.test(combinedText);

  // 4. Rollback / Feature Flag Plan
  const hasRollbackPlan = ROLLBACK_REGEX.test(combinedText);

  // 5. Blast-Radius Risk Signals
  const riskSignals = HIGH_RISK_PATTERNS.filter((p) => p.regex.test(combinedText)).map((p) => ({
    key: p.key,
    label: p.label,
    weight: p.weight
  }));

  // 6. Confluence Runbook / Spec Context
  const hasConfluenceLinkInText = /\/wiki\/spaces\/|confluence/i.test(combinedText);
  const runbookCount = (Array.isArray(confluenceDocs) ? confluenceDocs.length : 0) + (hasConfluenceLinkInText ? 1 : 0);

  // 7. Score & Guardrail Checks
  let score = 100;
  const checks = [];

  if (openBlockers.length > 0) {
    const penalty = Math.min(45, openBlockers.length * 25);
    score -= penalty;
    checks.push({
      id: 'OPEN_BLOCKERS',
      title: 'Linked Blockers Resolved',
      passed: false,
      severity: 'CRITICAL',
      detail: `${openBlockers.length} unresolved blocker(s): ${openBlockers.map((b) => `${b.key} (${b.status})`).join(', ')}.`
    });
  } else {
    checks.push({
      id: 'OPEN_BLOCKERS',
      title: 'Linked Blockers Resolved',
      passed: true,
      severity: 'OK',
      detail: 'No unresolved blocking issue links detected.'
    });
  }

  if (openSubtasks.length > 0) {
    const penalty = Math.min(25, openSubtasks.length * 10);
    score -= penalty;
    checks.push({
      id: 'SUBTASKS_COMPLETE',
      title: 'Subtasks Complete',
      passed: false,
      severity: 'HIGH',
      detail: `${openSubtasks.length} of ${subtasks.length} subtask(s) still open (${openSubtasks.map((s) => s.key).join(', ')}).`
    });
  } else {
    checks.push({
      id: 'SUBTASKS_COMPLETE',
      title: 'Subtasks Complete',
      passed: true,
      severity: 'OK',
      detail: subtasks.length > 0 ? `All ${subtasks.length} subtask(s) are Done.` : 'No incomplete subtasks.'
    });
  }

  if (!hasAcceptanceCriteria) {
    score -= 14;
    checks.push({
      id: 'ACCEPTANCE_CRITERIA',
      title: 'Acceptance Criteria & Test Plan',
      passed: false,
      severity: 'MEDIUM',
      detail: 'No explicit Acceptance Criteria, verification steps, or test plan found in description/comments.'
    });
  } else {
    checks.push({
      id: 'ACCEPTANCE_CRITERIA',
      title: 'Acceptance Criteria & Test Plan',
      passed: true,
      severity: 'OK',
      detail: 'Acceptance criteria / verification plan detected in issue context.'
    });
  }

  const requiresRollback = riskSignals.length > 0 || isHighPriority(priority);
  if (requiresRollback && !hasRollbackPlan) {
    score -= 18;
    checks.push({
      id: 'ROLLBACK_PLAN',
      title: 'Rollback / Feature-Flag Guardrail',
      passed: false,
      severity: 'HIGH',
      detail: `High-impact scope (${riskSignals.map((r) => r.label).join(', ') || priority + ' priority'}) lacks a documented rollback, revert, or feature-flag plan.`
    });
  } else {
    checks.push({
      id: 'ROLLBACK_PLAN',
      title: 'Rollback / Feature-Flag Guardrail',
      passed: true,
      severity: 'OK',
      detail: hasRollbackPlan
        ? 'Rollback / feature-flag mitigation strategy is documented.'
        : 'Standard low-risk change; rollback plan optional.'
    });
  }

  if (!assignee) {
    score -= 8;
    checks.push({
      id: 'OWNER_ASSIGNED',
      title: 'Release Owner Assigned',
      passed: false,
      severity: 'LOW',
      detail: 'Issue has no assignee accountable for deployment & post-release monitoring.'
    });
  } else {
    checks.push({
      id: 'OWNER_ASSIGNED',
      title: 'Release Owner Assigned',
      passed: true,
      severity: 'OK',
      detail: `Assigned to ${assignee}.`
    });
  }

  if (riskSignals.length > 0 && runbookCount === 0) {
    score -= 8;
    checks.push({
      id: 'CONFLUENCE_CONTEXT',
      title: 'Confluence Runbook / Spec Linked',
      passed: false,
      severity: 'MEDIUM',
      detail: 'No matching Confluence runbook or architecture spec found for this sensitive change.'
    });
  } else {
    checks.push({
      id: 'CONFLUENCE_CONTEXT',
      title: 'Confluence Runbook / Spec Linked',
      passed: true,
      severity: 'OK',
      detail: runbookCount > 0 ? `${runbookCount} Confluence context reference(s) linked or matched.` : 'Standard scope; runbook optional.'
    });
  }

  if (openHighPriBugs > 0) {
    const bugPen = Math.min(12, openHighPriBugs * 4);
    score -= bugPen;
    checks.push({
      id: 'PROJECT_BUG_PRESSURE',
      title: 'Project High-Priority Bug Pressure',
      passed: false,
      severity: 'MEDIUM',
      detail: `${openHighPriBugs} unresolved High/Highest priority bug(s) currently open in this project.`
    });
  } else {
    checks.push({
      id: 'PROJECT_BUG_PRESSURE',
      title: 'Project High-Priority Bug Pressure',
      passed: true,
      severity: 'OK',
      detail: 'Zero unresolved P0/P1 bugs currently threatening release stability.'
    });
  }

  score = Math.max(0, Math.min(100, score));

  // Blast-Radius Classification
  const riskScore =
    riskSignals.reduce((sum, r) => sum + r.weight, 0) +
    openBlockers.length * 25 +
    (isHighPriority(priority) ? 15 : 0);

  const blastRadius =
    riskScore >= 45 ? 'CRITICAL' : riskScore >= 25 ? 'HIGH' : riskScore >= 12 ? 'MEDIUM' : 'LOW';

  // Deterministic Verdict
  let verdict = 'READY_TO_SHIP';
  if (openBlockers.length > 0 || score < 55) {
    verdict = 'HOLD_RELEASE';
  } else if (score < 82 || (requiresRollback && !hasRollbackPlan)) {
    verdict = 'SHIP_WITH_CAUTION';
  }

  const checklist = buildTailoredChecklist({
    key,
    openBlockers,
    openSubtasks,
    hasAcceptanceCriteria,
    hasRollbackPlan,
    riskSignals,
    runbookCount
  });

  return {
    issueKey: key,
    summary,
    status,
    priority,
    assignee: assignee || 'Unassigned',
    labels,
    components,
    readinessScore: score,
    blastRadius,
    verdict,
    openBlockers,
    openSubtasks: openSubtasks.map((s) => ({ key: s.key, summary: s.fields?.summary || '', status: s.fields?.status?.name || 'Open' })),
    riskSignals,
    confluenceDocs,
    checks,
    checklist,
    recentDecisions,
    evaluatedAt: new Date().toISOString()
  };
}

function buildTailoredChecklist({
  key,
  openBlockers,
  openSubtasks,
  hasAcceptanceCriteria,
  hasRollbackPlan,
  riskSignals,
  runbookCount
}) {
  const items = [];
  if (openBlockers.length > 0) {
    items.push(`Resolve or unlink open blocker(s): ${openBlockers.map((b) => b.key).join(', ')}.`);
  }
  if (openSubtasks.length > 0) {
    items.push(`Complete remaining subtask(s): ${openSubtasks.map((s) => s.key).join(', ')}.`);
  }
  if (!hasAcceptanceCriteria) {
    items.push(`Document explicit Acceptance Criteria and QA verification steps on ${key}.`);
  }
  if (!hasRollbackPlan) {
    items.push('Add a rollback / feature-flag toggle procedure and identify the on-call owner.');
  }
  for (const sig of riskSignals) {
    if (sig.key === 'DATA_MIGRATION') {
      items.push('Verify expand-and-contract backward compatibility so previous app version survives DB rollback.');
    } else if (sig.key === 'AUTH_SECURITY') {
      items.push('Complete security peer review on auth/permission paths and test unauthorized boundary cases.');
    } else if (sig.key === 'BILLING_PAYMENTS') {
      items.push('Validate idempotency keys, decimal rounding, and dry-run ledger reconciliation in staging.');
    } else if (sig.key === 'API_BREAKING') {
      items.push('Confirm API backward compatibility or notify downstream consumers before cutover.');
    }
  }
  if (riskSignals.length > 0 && runbookCount === 0) {
    items.push('Link the relevant Confluence runbook or incident response playbook.');
  }
  if (items.length === 0) {
    items.push('All automated ShipGate guardrails passed — monitor error rate & latency for 15 min post-deploy.');
  }
  return items;
}

/**
 * Scan multiple Jira issues in a project and rank release risk.
 */
function summarizeProjectReleaseRisk(projectKey, issues = [], openHighPriBugs = 0) {
  const reports = issues.map((issue) => evaluateIssueReadiness({ issue, openHighPriBugs }));
  reports.sort((a, b) => a.readinessScore - b.readinessScore);

  const counts = {
    READY_TO_SHIP: reports.filter((r) => r.verdict === 'READY_TO_SHIP').length,
    SHIP_WITH_CAUTION: reports.filter((r) => r.verdict === 'SHIP_WITH_CAUTION').length,
    HOLD_RELEASE: reports.filter((r) => r.verdict === 'HOLD_RELEASE').length
  };

  const avgScore =
    reports.length > 0
      ? Math.round(reports.reduce((acc, r) => acc + r.readinessScore, 0) / reports.length)
      : 100;

  return {
    projectKey,
    totalScanned: reports.length,
    openHighPriBugs,
    averageReadinessScore: avgScore,
    releaseStatus:
      counts.HOLD_RELEASE > 0 ? 'BLOCKED' : counts.SHIP_WITH_CAUTION > 0 ? 'CAUTION' : 'GREEN',
    counts,
    topRiskIssues: reports.slice(0, 12),
    scannedAt: new Date().toISOString()
  };
}

/**
 * Build a clean Atlassian Document Format (ADF) comment for Jira REST API v3.
 */
function buildReadinessAdfComment(report, note = '') {
  const failedChecks = report.checks.filter((c) => !c.passed);
  const bulletItems = (report.checklist || []).map((line) => ({
    type: 'listItem',
    content: [{ type: 'paragraph', content: [{ type: 'text', text: line }] }]
  }));

  const content = [
    {
      type: 'heading',
      attrs: { level: 3 },
      content: [
        {
          type: 'text',
          text: `ShipGate AI Release Audit — ${report.verdict} (${report.readinessScore}/100 · Blast Radius: ${report.blastRadius})`
        }
      ]
    },
    {
      type: 'paragraph',
      content: [
        {
          type: 'text',
          text: `Issue ${report.issueKey} (${report.priority} · ${report.status}) evaluated with ${report.checks.length - failedChecks.length}/${report.checks.length} guardrails passing.`
        }
      ]
    }
  ];

  if (note) {
    content.push({
      type: 'paragraph',
      content: [
        { type: 'text', text: 'Decision Note: ', marks: [{ type: 'strong' }] },
        { type: 'text', text: note }
      ]
    });
  }

  content.push(
    {
      type: 'paragraph',
      content: [{ type: 'text', text: 'Pre-Ship Action Checklist:', marks: [{ type: 'strong' }] }]
    },
    { type: 'bulletList', content: bulletItems }
  );

  return { type: 'doc', version: 1, content };
}

module.exports = {
  extractAdfText,
  evaluateIssueReadiness,
  summarizeProjectReleaseRisk,
  buildReadinessAdfComment
};
