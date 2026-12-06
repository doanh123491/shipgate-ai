'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  extractAdfText,
  evaluateIssueReadiness,
  summarizeProjectReleaseRisk,
  buildReadinessAdfComment
} = require('../src/engine/readinessEngine');

test('extractAdfText flattens nested Atlassian Document Format trees cleanly', () => {
  const adf = {
    type: 'doc',
    version: 1,
    content: [
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'Acceptance Criteria: ' },
          { type: 'text', text: 'feature flag rollback tested' }
        ]
      }
    ]
  };
  assert.equal(extractAdfText(adf), 'Acceptance Criteria: feature flag rollback tested');
});

test('evaluateIssueReadiness blocks release when open blockers and missing rollback on DB migration exist', () => {
  const riskyIssue = {
    key: 'ENG-402',
    fields: {
      summary: 'Run production database schema migration for auth tokens',
      description: {
        type: 'doc',
        version: 1,
        content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Alter table users to add jwt hash.' }] }]
      },
      priority: { name: 'High' },
      status: { name: 'In Progress', statusCategory: { key: 'indeterminate' } },
      assignee: null,
      issuelinks: [
        {
          type: { inward: 'is blocked by', outward: 'blocks' },
          inwardIssue: {
            key: 'ENG-399',
            fields: {
              summary: 'Fix auth token expiry race',
              status: { name: 'In Review', statusCategory: { key: 'indeterminate' } }
            }
          }
        }
      ],
      subtasks: [
        { key: 'ENG-403', fields: { summary: 'Load test migration', status: { name: 'To Do', statusCategory: { key: 'new' } } } }
      ]
    }
  };

  const report = evaluateIssueReadiness({ issue: riskyIssue, openHighPriBugs: 2 });
  assert.equal(report.verdict, 'HOLD_RELEASE');
  assert.equal(report.blastRadius, 'CRITICAL');
  assert.ok(report.readinessScore < 55);
  assert.equal(report.openBlockers.length, 1);
  assert.ok(report.riskSignals.some((r) => r.key === 'DATA_MIGRATION'));
  assert.ok(report.riskSignals.some((r) => r.key === 'AUTH_SECURITY'));
});

test('evaluateIssueReadiness approves well-documented low-risk release', () => {
  const cleanIssue = {
    key: 'ENG-510',
    fields: {
      summary: 'Add CSV export button to billing reports with feature flag',
      description:
        'Acceptance Criteria: Given a user clicks Export, CSV downloads cleanly. Rollback plan: disable feature flag export_csv_v2. Runbook: https://team.atlassian.net/wiki/spaces/ENG/pages/123',
      priority: { name: 'Medium' },
      status: { name: 'In Review', statusCategory: { key: 'indeterminate' } },
      assignee: { displayName: 'Doanh Nguyen' },
      issuelinks: [],
      subtasks: [
        { key: 'ENG-511', fields: { summary: 'Unit tests', status: { name: 'Done', statusCategory: { key: 'done' } } } }
      ]
    }
  };

  const report = evaluateIssueReadiness({
    issue: cleanIssue,
    confluenceDocs: [{ id: '123', title: 'Billing Export Runbook' }],
    openHighPriBugs: 0
  });
  assert.equal(report.verdict, 'READY_TO_SHIP');
  assert.equal(report.readinessScore, 100);
});

test('summarizeProjectReleaseRisk ranks highest-risk issues first and builds valid ADF comment', () => {
  const summary = summarizeProjectReleaseRisk(
    'ENG',
    [
      {
        key: 'ENG-1',
        fields: {
          summary: 'Minor copy tweak',
          description: 'Acceptance Criteria: updated text',
          priority: { name: 'Low' },
          status: { name: 'In Review' },
          assignee: { displayName: 'Alice' }
        }
      },
      {
        key: 'ENG-2',
        fields: {
          summary: 'Payment ledger schema migration',
          description: 'Update prod billing DB',
          priority: { name: 'Highest' },
          status: { name: 'In Progress' },
          issuelinks: [
            {
              type: { inward: 'is blocked by' },
              inwardIssue: { key: 'ENG-9', fields: { status: { name: 'Open' } } }
            }
          ]
        }
      }
    ],
    1
  );

  assert.equal(summary.releaseStatus, 'BLOCKED');
  assert.equal(summary.topRiskIssues[0].issueKey, 'ENG-2');
  const adf = buildReadinessAdfComment(summary.topRiskIssues[0], 'Holding until ENG-9 merges');
  assert.equal(adf.type, 'doc');
  assert.equal(adf.version, 1);
  assert.ok(adf.content.length >= 4);
});
