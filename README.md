# ShipGate AI — Context-Aware Release Readiness, Blast-Radius & Incident Guardrail for Jira, Confluence, Rovo & Atlassian MCP

> **Codegeist 2026 — *"Build with context. Ship with confidence"***  
> **Primary Track:** Apps for Software Teams  
> **Bonus Tracks:** Best Agents (`rovo:agent` + `rovo:skill` + `action`) · Best App with Atlassian MCP (`rovo:mcp` + `SKILL.md`)  
> **Live Judge Sandbox:** https://shipgate-ai.onrender.com/  
> **Demo Video:** https://youtu.be/uelyguv_Jmo  
> **1-Click Install on Jira & Confluence Cloud (Runs on Atlassian · Production v2.0.0):** [Install ShipGate AI](https://developer.atlassian.com/console/install/f6f8877e-3ff0-4247-a974-3165f16c5357?signature=AYABeCMFuQhACq2x0XskIAaLu0wAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBJQO5921UMbFih8R36wPKbAAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDGKZY1Ud5ruy2QAXkQIBEIA7kCqci9GgUUosiHyHljyunBecaK4mzFfYaizAAupFhK1fQ4W6gD7Dznt1ySwTEh%2FyvkFBOtGlCRKyvcAAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgHjZhyMj%2BGyw%2Fo6H0e7Pcb2AAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQM%2BjtxG1byz%2FCN6K3TAgEQgDvKTsSt230zBIMDozjJXGl2bK2nDHma0cNLcL%2Bbko3Ypb1p8rVxpCEY14EoOFwLqnLsgsAv8Up6ptUW8gAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAYeNBpkkHiEncIHq3LTjtKsAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAzw1GL5w1bAPvYSsQ8CARCAO3x0LsA4TDNeFGs%2B62Oc2Gidx9ARXEm40t5f4lem%2FDiDwKWByCrTZZZlWGil2abaoNDgpwCxadl3y%2B9cAgAAAAAMAAAQAAAAAAAAAAAAAAAAAMFp%2FJeUZx%2FRi7TQblJjTBr%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADL0HRxTB2DHVaSTcsntp%2Fmp8jhlfYRUHbw26%2FZBQNpuxw0bM4utpb9TuAaUJtsGLhshSqutwlsge5Tj5jUUJfCl%2F44%3D&product=jira&product=confluence)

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

### 1. Live Inside Jira Cloud — `ShipGate AI Release Guardrail` (`HOLD_RELEASE` · `23/100` · `CRITICAL`)
![ShipGate AI Live Jira Issue Panel](docs/screenshots/04-jira-live-panel.png)

### 2. Live Inside Jira Cloud — Forge KVS Audit Trail & Posted Jira ADF Comment (`Comment #10000`)
![ShipGate AI Live Jira KVS and ADF Comment](docs/screenshots/05-jira-live-kvs-comment.png)

### 3. Live Inside Jira Cloud — `ShipGate Release Center` Project Command Center (`ENG`)
![ShipGate AI Live Jira Release Center](docs/screenshots/06-jira-live-release-center.png)

### 4. Interactive Sandbox — `HOLD_RELEASE`, `READY_TO_SHIP` & Live MCP (`rovo:mcp`) Inspector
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
