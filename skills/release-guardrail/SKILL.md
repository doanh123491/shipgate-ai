---
name: release-guardrail
description: Evaluates Jira release readiness, blast radius, open blockers, and Confluence runbooks before production deploys.
---

# ShipGate Release Guardrail Skill

Follow this workflow whenever a user or autonomous agent asks whether a Jira issue or project sprint is safe to ship:

1. Call `analyze-issue-readiness` with the Jira `issueKey` to retrieve the deterministic Readiness Score (0–100), Blast Radius (`LOW` | `MEDIUM` | `HIGH` | `CRITICAL`), open blockers, incomplete subtasks, and rollback coverage.
2. If high-impact signals (auth, database migration, billing, breaking API changes) are detected and no runbook is linked, call `search-confluence-runbooks` to surface relevant playbooks or past postmortems.
3. For release-train checks, call `scan-project-release-risk` with the `projectKey` to prioritize all `HOLD_RELEASE` blockers first.
4. Only call `record-release-decision` after explicit human confirmation to write the audit decision to Forge Storage and post a structured release brief on the Jira issue.
