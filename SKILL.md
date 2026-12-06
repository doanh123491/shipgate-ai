---
name: shipgate-ai-release-guardrail
description: Pre-release safety guardrail for external AI coding agents (Claude Code, Cursor, Rovo Dev, Antigravity) connecting to ShipGate AI via Atlassian MCP (`rovo:mcp`).
---

# ShipGate AI — Pre-Ship Release Guardrail Skill

Use this skill whenever an engineering team or autonomous coding agent prepares to merge a pull request, cut a release tag, or deploy a Jira-tracked change to production.

## Available Atlassian MCP Tools (`shipgate` tag)

1. **`analyze-issue-readiness(issueKey)`**
   - Reads the live Jira issue (`issuelinks`, `subtasks`, ADF `description`, `comments`, `priority`, `assignee`), checks open P0/P1 project bugs, and searches Confluence for relevant runbooks.
   - Returns deterministic `readinessScore` (`0–100`), `blastRadius` (`LOW` | `MEDIUM` | `HIGH` | `CRITICAL`), `verdict` (`READY_TO_SHIP` | `SHIP_WITH_CAUTION` | `HOLD_RELEASE`), and a tailored pre-ship checklist.

2. **`scan-project-release-risk(projectKey)`**
   - Scans up to 20 open issues in a Jira project ordered by priority and returns the highest-risk tickets blocking the release train.

3. **`search-confluence-runbooks(query)`**
   - Finds matching Confluence runbooks, migration playbooks, or past postmortems before production cutover.

4. **`record-release-decision(issueKey, decision, note)`**
   - Only call after explicit human approval. Writes an `APPROVED_FOR_RELEASE` or `HOLD_RELEASE` record to Atlassian Forge Storage and posts a structured ADF audit brief to the Jira issue.

## Recommended Agent Workflow
1. Extract the Jira issue key from the branch name or PR title (e.g., `ENG-402`).
2. Call `analyze-issue-readiness` with that `issueKey`.
3. If `verdict == "HOLD_RELEASE"`, halt deployment immediately, surface every failing guardrail and open blocker to the developer, and call `search-confluence-runbooks` if rollback documentation is missing.
4. Once all blockers are cleared and the engineer confirms, call `record-release-decision` to leave an immutable audit trail on the Jira issue.
