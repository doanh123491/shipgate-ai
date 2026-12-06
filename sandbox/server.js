'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const {
  evaluateIssueReadiness,
  summarizeProjectReleaseRisk,
  buildReadinessAdfComment
} = require('../src/engine/readinessEngine');

const PORT = Number(process.env.PORT) || 3096;
const PUBLIC_DIR = path.join(__dirname, 'public');

// Realistic Jira + Confluence demo dataset for instant judge evaluation
const SAMPLE_ISSUES = [
  {
    key: 'ENG-402',
    fields: {
      summary: 'Run production database schema migration for OAuth JWT session rotation',
      description: {
        type: 'doc',
        version: 1,
        content: [
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: 'Alter table user_sessions to add rotating jwt_token_hash and backfill existing records before auth API cutover.'
              }
            ]
          }
        ]
      },
      priority: { name: 'Highest' },
      status: { name: 'In Review', statusCategory: { key: 'indeterminate' } },
      assignee: null,
      labels: ['auth', 'migration', 'q4-release'],
      components: [{ name: 'Identity-API' }],
      issuelinks: [
        {
          type: { inward: 'is blocked by', outward: 'blocks' },
          inwardIssue: {
            key: 'ENG-399',
            fields: {
              summary: 'Fix JWT refresh token race condition under high concurrency',
              status: { name: 'In Progress', statusCategory: { key: 'indeterminate' } }
            }
          }
        }
      ],
      subtasks: [
        {
          key: 'ENG-403',
          fields: {
            summary: 'Run zero-downtime staging backfill dry-run',
            status: { name: 'To Do', statusCategory: { key: 'new' } }
          }
        },
        {
          key: 'ENG-404',
          fields: {
            summary: 'Update token validation unit tests',
            status: { name: 'Done', statusCategory: { key: 'done' } }
          }
        }
      ],
      comment: { comments: [] }
    }
  },
  {
    key: 'ENG-418',
    fields: {
      summary: 'Update Stripe billing webhook retry backoff with feature flag',
      description:
        'Acceptance Criteria: Given a 5xx webhook timeout, retries back off exponentially up to 5 attempts. Rollback plan: disable feature flag billing_webhook_backoff_v2 immediately if error rate > 1%.',
      priority: { name: 'High' },
      status: { name: 'Ready for Release', statusCategory: { key: 'indeterminate' } },
      assignee: { displayName: 'Doanh Nguyen' },
      labels: ['billing', 'webhooks'],
      components: [{ name: 'Billing-Core' }],
      issuelinks: [],
      subtasks: [
        {
          key: 'ENG-419',
          fields: { summary: 'Staging Stripe replay test', status: { name: 'Done', statusCategory: { key: 'done' } } }
        }
      ],
      comment: { comments: [] }
    }
  },
  {
    key: 'ENG-510',
    fields: {
      summary: 'Add CSV export for sprint velocity reports with feature flag',
      description:
        'Acceptance Criteria: Given a user clicks Export CSV, downloaded rows match Jira sprint table. Rollback plan: toggle feature flag export_csv_v2 off. Runbook: https://team.atlassian.net/wiki/spaces/ENG/pages/1042',
      priority: { name: 'Medium' },
      status: { name: 'In Review', statusCategory: { key: 'indeterminate' } },
      assignee: { displayName: 'Doanh Nguyen' },
      labels: ['reporting', 'ui'],
      components: [{ name: 'Analytics' }],
      issuelinks: [],
      subtasks: [
        {
          key: 'ENG-511',
          fields: { summary: 'Add export integration tests', status: { name: 'Done', statusCategory: { key: 'done' } } }
        }
      ],
      comment: { comments: [] }
    }
  }
];

const SAMPLE_RUNBOOKS = [
  { id: '1042', spaceKey: 'ENG', title: 'Feature Flag Rollback & Canary Cutover Runbook', tags: ['rollback', 'feature', 'export', 'csv', 'billing'] },
  { id: '1088', spaceKey: 'SEC', title: 'Zero-Downtime PostgreSQL Schema Migration Playbook', tags: ['migration', 'schema', 'database', 'auth', 'jwt'] },
  { id: '1105', spaceKey: 'OPS', title: 'Stripe Billing Webhook Incident Postmortem (2026-Q3)', tags: ['billing', 'stripe', 'webhook', 'payment'] }
];

const DECISIONS = new Map();

function sendJson(res, status, obj) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*'
  });
  res.end(JSON.stringify(obj));
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (c) => { raw += c; if (raw.length > 1e6) reject(new Error('Too large')); });
    req.on('end', () => {
      try { resolve(raw.trim() ? JSON.parse(raw) : {}); } catch { reject(new Error('Invalid JSON')); }
    });
  });
}

function matchRunbooks(query) {
  const words = String(query || '').toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 3);
  return SAMPLE_RUNBOOKS.filter((doc) =>
    words.some((w) => doc.title.toLowerCase().includes(w) || doc.tags.includes(w))
  );
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const p = url.pathname;

  if (p === '/api/health') {
    return sendJson(res, 200, { ok: true, service: 'shipgate-ai-sandbox', forgeModules: ['jira:issuePanel', 'jira:projectPage', 'rovo:agent', 'rovo:mcp'] });
  }

  if (p === '/api/issues' && req.method === 'GET') {
    return sendJson(res, 200, { issues: SAMPLE_ISSUES.map((i) => ({ key: i.key, summary: i.fields.summary, priority: i.fields.priority.name, status: i.fields.status.name })) });
  }

  if (p === '/api/audit' && req.method === 'POST') {
    try {
      const body = await readJson(req);
      const issue = body.customIssue || SAMPLE_ISSUES.find((i) => i.key === body.issueKey) || SAMPLE_ISSUES[0];
      const docs = body.includeRunbooks === false ? [] : matchRunbooks(issue.fields.summary);
      const report = evaluateIssueReadiness({
        issue,
        confluenceDocs: docs,
        openHighPriBugs: Number(body.openHighPriBugs ?? 1),
        recentDecisions: DECISIONS.get(issue.key) || []
      });
      return sendJson(res, 200, { ok: true, report, adfComment: buildReadinessAdfComment(report, body.note || '') });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (p === '/api/project-scan' && req.method === 'GET') {
    const summary = summarizeProjectReleaseRisk('ENG', SAMPLE_ISSUES, 1);
    return sendJson(res, 200, { ok: true, summary });
  }

  if (p === '/api/decision' && req.method === 'POST') {
    try {
      const body = await readJson(req);
      const key = String(body.issueKey || 'ENG-402').toUpperCase();
      const issue = SAMPLE_ISSUES.find((i) => i.key === key) || SAMPLE_ISSUES[0];
      const report = evaluateIssueReadiness({ issue, openHighPriBugs: 1 });
      const entry = {
        decision: body.decision === 'APPROVE' ? 'APPROVED_FOR_RELEASE' : 'HOLD_RELEASE',
        note: String(body.note || 'Recorded from ShipGate Sandbox').slice(0, 240),
        scoreAtDecision: report.readinessScore,
        blastRadius: report.blastRadius,
        timestamp: new Date().toISOString()
      };
      const prev = DECISIONS.get(key) || [];
      DECISIONS.set(key, [entry, ...prev].slice(0, 8));
      return sendJson(res, 200, { ok: true, entry, history: DECISIONS.get(key) });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (p === '/mcp' && req.method === 'POST') {
    try {
      const rpc = await readJson(req);
      const { id = 1, method, params = {} } = rpc;
      if (method === 'tools/list') {
        return sendJson(res, 200, {
          jsonrpc: '2.0',
          id,
          result: {
            tools: [
              { name: 'shipgate:analyze-issue-readiness', description: 'Evaluate Jira issue readiness (0-100), blast radius, blockers & Confluence runbooks.' },
              { name: 'shipgate:scan-project-release-risk', description: 'Scan open project issues and rank release blockers.' },
              { name: 'shipgate:search-confluence-runbooks', description: 'Search Confluence pages for runbooks, specs & postmortems.' },
              { name: 'shipgate:record-release-decision', description: 'Persist APPROVE/HOLD decision to Forge KVS and post ADF comment.' }
            ]
          }
        });
      }
      if (method === 'tools/call') {
        const name = params.name || '';
        const args = params.arguments || {};
        let out;
        if (name.includes('scan-project')) {
          out = summarizeProjectReleaseRisk(args.projectKey || 'ENG', SAMPLE_ISSUES, 1);
        } else if (name.includes('search-confluence')) {
          out = { query: args.query || 'rollback', docs: matchRunbooks(args.query || 'rollback') };
        } else {
          const issue = SAMPLE_ISSUES.find((i) => i.key === (args.issueKey || 'ENG-402')) || SAMPLE_ISSUES[0];
          out = evaluateIssueReadiness({ issue, confluenceDocs: matchRunbooks(issue.fields.summary), openHighPriBugs: 1 });
        }
        return sendJson(res, 200, { jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: JSON.stringify(out, null, 2) }] } });
      }
      return sendJson(res, 200, { jsonrpc: '2.0', id, result: { serverInfo: { name: 'shipgate-mcp-server', tag: 'shipgate', version: '1.0.0' } } });
    } catch (err) {
      return sendJson(res, 400, { jsonrpc: '2.0', error: { code: -32700, message: err.message } });
    }
  }

  const file = p === '/' ? path.join(PUBLIC_DIR, 'index.html') : path.join(PUBLIC_DIR, p);
  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(404); return res.end('Not Found'); }
    const ct = file.endsWith('.html') ? 'text/html; charset=utf-8' : 'text/plain';
    res.writeHead(200, { 'Content-Type': ct });
    res.end(buf);
  });
});

if (require.main === module) {
  server.listen(PORT, () => console.log(`ShipGate AI Sandbox listening on http://localhost:${PORT}`));
}
module.exports = { server };
