'use strict';

const Resolver = require('@forge/resolver').default;
const api = require('@forge/api').default;
const { route } = require('@forge/api');
const { kvs } = require('@forge/kvs');
const {
  evaluateIssueReadiness,
  summarizeProjectReleaseRisk,
  buildReadinessAdfComment
} = require('./engine/readinessEngine');

const resolver = new Resolver();

const ISSUE_FIELDS =
  'summary,description,status,priority,assignee,labels,components,issuelinks,subtasks,comment,project';

async function fetchJiraIssue(issueKey) {
  const res = await api
    .asUser()
    .requestJira(route`/rest/api/3/issue/${issueKey}?fields=${ISSUE_FIELDS}`);
  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`Jira issue lookup failed (${res.status}): ${txt.slice(0, 180)}`);
  }
  return res.json();
}

async function countOpenHighPriBugs(projectKey) {
  if (!projectKey) return 0;
  try {
    const jql = `project = "${projectKey}" AND issuetype = Bug AND priority in (Highest, High) AND statusCategory != Done`;
    const res = await api
      .asUser()
      .requestJira(route`/rest/api/3/search/jql?jql=${jql}&maxResults=10&fields=summary`);
    if (!res.ok) return 0;
    const data = await res.json();
    return Array.isArray(data.issues) ? data.issues.length : 0;
  } catch {
    return 0;
  }
}

async function searchConfluenceRunbooks(queryText) {
  const clean = String(queryText || '')
    .replace(/[^a-zA-Z0-9\s-]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter((w) => w.length >= 3)
    .slice(0, 4)
    .join(' ');
  if (!clean) return [];

  try {
    const cql = `type = page AND text ~ "${clean}"`;
    const res = await api
      .asUser()
      .requestConfluence(route`/wiki/rest/api/content/search?cql=${cql}&limit=5`);
    if (!res.ok) return [];
    const data = await res.json();
    return (data.results || []).map((p) => ({
      id: p.id,
      title: p.title,
      spaceKey: p.space?.key || '',
      url: p._links?.webui ? `/wiki${p._links.webui}` : ''
    }));
  } catch {
    return [];
  }
}

async function loadDecisionHistory(issueKey) {
  try {
    const saved = await kvs.get(`decision:${issueKey}`);
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
}

async function saveDecisionRecord(issueKey, record) {
  const prev = await loadDecisionHistory(issueKey);
  const next = [record, ...prev].slice(0, 10);
  await kvs.set(`decision:${issueKey}`, next);
  return next;
}

async function postJiraComment(issueKey, adfBody) {
  const res = await api.asUser().requestJira(route`/rest/api/3/issue/${issueKey}/comment`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ body: adfBody })
  });
  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`Failed to post Jira comment (${res.status}): ${txt.slice(0, 180)}`);
  }
  return res.json();
}

async function runFullIssueAnalysis(issueKey) {
  const issue = await fetchJiraIssue(issueKey);
  const projectKey = issue?.fields?.project?.key || '';
  const summaryQuery = `${issue?.fields?.summary || ''} runbook rollback`;

  const [openHighPriBugs, confluenceDocs, recentDecisions] = await Promise.all([
    countOpenHighPriBugs(projectKey),
    searchConfluenceRunbooks(summaryQuery),
    loadDecisionHistory(issueKey)
  ]);

  return evaluateIssueReadiness({
    issue,
    confluenceDocs,
    openHighPriBugs,
    recentDecisions
  });
}

// ============================================================================
// Forge UI Kit Resolvers (Jira Issue Panel & Jira Project Page)
// ============================================================================

resolver.define('getIssueReadiness', async ({ context }) => {
  const issueKey = context?.extension?.issue?.key;
  if (!issueKey) throw new Error('Missing Jira issue context');
  return runFullIssueAnalysis(issueKey);
});

resolver.define('postReadinessComment', async ({ context, payload }) => {
  const issueKey = context?.extension?.issue?.key;
  if (!issueKey) throw new Error('Missing Jira issue context');
  const report = await runFullIssueAnalysis(issueKey);
  const adf = buildReadinessAdfComment(report, payload?.note || '');
  const created = await postJiraComment(issueKey, adf);
  return { ok: true, commentId: created.id, verdict: report.verdict, score: report.readinessScore };
});

resolver.define('recordDecision', async ({ context, payload }) => {
  const issueKey = context?.extension?.issue?.key;
  if (!issueKey) throw new Error('Missing Jira issue context');
  const decision = payload?.decision === 'APPROVE' ? 'APPROVED_FOR_RELEASE' : 'HOLD_RELEASE';
  const note = String(payload?.note || '').slice(0, 280);
  const report = await runFullIssueAnalysis(issueKey);

  const entry = {
    decision,
    note: note || `Recorded via ShipGate panel (${report.readinessScore}/100)`,
    scoreAtDecision: report.readinessScore,
    blastRadius: report.blastRadius,
    actorAccountId: context?.accountId || 'unknown',
    timestamp: new Date().toISOString()
  };

  const history = await saveDecisionRecord(issueKey, entry);
  if (payload?.postComment) {
    const adf = buildReadinessAdfComment(report, `${decision}: ${entry.note}`);
    await postJiraComment(issueKey, adf);
  }
  return { ok: true, entry, history };
});

resolver.define('scanProjectReleaseRisk', async ({ context }) => {
  const projectKey = context?.extension?.project?.key;
  if (!projectKey) throw new Error('Missing Jira project context');

  const jql = `project = "${projectKey}" AND statusCategory != Done ORDER BY priority DESC, updated DESC`;
  const [issuesRes, openHighPriBugs] = await Promise.all([
    api
      .asUser()
      .requestJira(route`/rest/api/3/search/jql?jql=${jql}&maxResults=25&fields=${ISSUE_FIELDS}`),
    countOpenHighPriBugs(projectKey)
  ]);

  if (!issuesRes.ok) {
    const txt = await issuesRes.text();
    throw new Error(`Project JQL scan failed (${issuesRes.status}): ${txt.slice(0, 180)}`);
  }

  const data = await issuesRes.json();
  return summarizeProjectReleaseRisk(projectKey, data.issues || [], openHighPriBugs);
});

exports.handler = resolver.getDefinitions();

// ============================================================================
// Rovo Agent & Atlassian MCP (`rovo:mcp`) Action Handlers
// ============================================================================

exports.analyzeIssueReadinessAction = async (payload) => {
  const issueKey = String(payload?.issueKey || '').trim().toUpperCase();
  if (!issueKey) return { error: 'issueKey is required (e.g. ENG-123)' };
  return runFullIssueAnalysis(issueKey);
};

exports.scanProjectRiskAction = async (payload) => {
  const projectKey = String(payload?.projectKey || '').trim().toUpperCase();
  if (!projectKey) return { error: 'projectKey is required (e.g. ENG)' };

  const jql = `project = "${projectKey}" AND statusCategory != Done ORDER BY priority DESC, updated DESC`;
  const [issuesRes, openHighPriBugs] = await Promise.all([
    api
      .asUser()
      .requestJira(route`/rest/api/3/search/jql?jql=${jql}&maxResults=20&fields=${ISSUE_FIELDS}`),
    countOpenHighPriBugs(projectKey)
  ]);
  if (!issuesRes.ok) {
    return { error: `Jira JQL query failed with HTTP ${issuesRes.status}` };
  }
  const data = await issuesRes.json();
  return summarizeProjectReleaseRisk(projectKey, data.issues || [], openHighPriBugs);
};

exports.searchConfluenceRunbooksAction = async (payload) => {
  const query = String(payload?.query || '').trim();
  if (!query) return { error: 'query is required (e.g. auth migration rollback)' };
  const docs = await searchConfluenceRunbooks(query);
  return { query, count: docs.length, docs };
};

exports.recordReleaseDecisionAction = async (payload) => {
  const issueKey = String(payload?.issueKey || '').trim().toUpperCase();
  const decision = String(payload?.decision || 'HOLD').toUpperCase().includes('APPROVE')
    ? 'APPROVED_FOR_RELEASE'
    : 'HOLD_RELEASE';
  const note = String(payload?.note || 'Recorded via Rovo Agent / MCP').slice(0, 280);
  if (!issueKey) return { error: 'issueKey is required (e.g. ENG-123)' };

  const report = await runFullIssueAnalysis(issueKey);
  const entry = {
    decision,
    note,
    scoreAtDecision: report.readinessScore,
    blastRadius: report.blastRadius,
    actorAccountId: 'rovo-agent-or-mcp',
    timestamp: new Date().toISOString()
  };

  await saveDecisionRecord(issueKey, entry);
  const adf = buildReadinessAdfComment(report, `${decision}: ${note}`);
  const comment = await postJiraComment(issueKey, adf);
  return { ok: true, issueKey, decision, score: report.readinessScore, commentId: comment.id };
};
