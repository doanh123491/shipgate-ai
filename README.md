# ShipGate AI — Context-Aware Release Readiness, Blast-Radius & Incident Guardrail for Jira, Confluence, Rovo & Atlassian MCP

> **Codegeist 2026 — *"Build with context. Ship with confidence"***  
> **Primary Track:** Apps for Software Teams  
> **Bonus Tracks:** Best Agents (`rovo:agent` + `action`) · Best App with Atlassian MCP (`rovo:mcp` + `SKILL.md`)

**ShipGate AI** prevents risky production deployments by automatically auditing Jira issues against live cross-issue blockers, subtask completion, acceptance criteria, rollback coverage, project P0/P1 bug pressure, and Confluence runbooks — natively inside Jira (`UI Kit`), inside Atlassian Rovo (`rovo:agent`), and over the **Atlassian MCP Server (`rovo:mcp`)**.

---

## Architecture

```mermaid
flowchart LR
    JiraIssue["Jira Issue (UI Kit Panel)"] -->|"invoke()"| Resolver["Forge Serverless Functions (nodejs22.x)"]
    JiraProject["Jira Project Page (Release Center)"] -->|"invoke()"| Resolver
    Rovo["Rovo Agent: ShipGate Release Guardian"] -->|"4 Forge Actions"| Resolver
    ExtAgent["External AI Coding Agent (MCP Client + SKILL.md)"] -->|"Atlassian MCP (rovo:mcp)"| Resolver
    Resolver -->|"Jira REST API v3 (asUser)"| JiraAPI["Issue Links · Subtasks · ADF · Comments · P0/P1 Bugs"]
    Resolver -->|"Confluence REST API (asUser)"| ConfAPI["Runbooks · Specs · Postmortems"]
    Resolver -->|"Forge KVS Storage"| KVS["Immutable Release Decision Audit Trail"]
    Resolver -->|"Deterministic 7-Guardrail Engine"| Verdict["Score (0-100) · Blast Radius · READY / CAUTION / HOLD"]
```

---

## Core Capabilities

1. **Jira Issue Panel (`jira:issuePanel`, native Forge UI Kit `@forge/react`):**
   - Evaluates **7 context-aware release guardrails** directly from live Jira & Confluence data (Open Blockers, Subtasks, Acceptance Criteria, Rollback / Feature-Flag Plan, Owner Assignment, Confluence Runbook Context, Project High-Priority Bug Pressure).
   - Classifies **Blast Radius** (`LOW` / `MEDIUM` / `HIGH` / `CRITICAL`) by detecting high-impact domain signals (`Auth/Security`, `DB Migrations`, `Billing/Payments`, `API Breaking Changes`, `Production Infra`).
   - 1-click **Post Readiness Brief** (formatted Atlassian Document Format comment), **Approve Release**, and **Hold Release** (persisted in **Forge KVS Storage**).
2. **Jira Release Command Center (`jira:projectPage`, native Forge UI Kit):**
   - Scans open issues across a Jira project via JQL, surfaces overall Release Gate status (`GREEN` / `CAUTION` / `BLOCKED`), and ranks tickets by lowest readiness score & highest blast radius.
3. **Rovo Agent (`rovo:agent` — *ShipGate Release Guardian*):**
   - Equipped with 4 grounded Forge `action` tools (`analyze-issue-readiness`, `scan-project-release-risk`, `search-confluence-runbooks`, `record-release-decision`) to answer release questions and enforce human-confirmed sign-off.
4. **Atlassian MCP Server (`rovo:mcp` — *ShipGate Release MCP*) + `SKILL.md`:**
   - Exposes all 4 tools via `rovo:mcp` (`tag: shipgate`) so external coding agents (Claude Code, Cursor, Rovo Dev) automatically run `analyze-issue-readiness` before opening a PR or deploying.

---

## Live Screenshots

### 1. Jira Issue Panel — `HOLD_RELEASE` (`21/100`) · Blast Radius `CRITICAL` · Rollback Checklist & ADF Brief
![ShipGate AI Hold Release Guardrail](docs/screenshots/01-hold-release.png)

### 2. Jira Issue Panel (`READY_TO_SHIP`) & Project Release Command Center
![ShipGate AI Ready To Ship and Project Center](docs/screenshots/02-ready-project.png)

### 3. Live Atlassian MCP (`rovo:mcp`) & Rovo Agent Tool Inspector
![ShipGate AI MCP Inspector](docs/screenshots/03-mcp-inspector.png)

---

## Local Verification & Atlassian Forge Deployment

```bash
git clone https://github.com/doanh123491/shipgate-ai.git
cd shipgate-ai
npm install
npm test          # 4/4 deterministic readiness engine unit tests
forge lint        # Validate Forge manifest.yml & scopes

# Authenticate & deploy to your free Atlassian Cloud Developer Site
forge login
forge register "ShipGate AI"
forge deploy -e production
forge install -e production
```

### Enable Shareable Installation Link (for Judges)
1. Open [Atlassian Developer Console](https://developer.atlassian.com/console/myapps/) → **ShipGate AI** → **Distribution**.
2. Set distribution to **Sharing**, enter vendor details, and copy the **Installation link** to install on any Jira + Confluence Cloud site.
