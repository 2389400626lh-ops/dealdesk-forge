---
name: dealdesk-approval-mcp
description: Cross-functional Sales, Finance, Legal, and InfoSec deal desk routing and approval tracking for Jira via Atlassian Forge MCP (`rovo:mcp`).
---

# DealDesk Approval MCP Skill

Connect any MCP-compatible AI agent (Rovo Studio, Claude, Cursor, Antigravity, or internal RevOps bots) to **DealDesk Context Copilot** over the **Atlassian MCP Server** to triage commercial deals, surface contract redlines, and track multi-department approvals directly inside Jira.

## Exposed Atlassian MCP Tools (`rovo:mcp`)

1. **`analyze-deal-ticket`** (`GET`)
   - **Inputs**: `issueKey` (string, required — e.g., `PLAT-33511`)
   - **Behavior**: Reads the live Jira issue (`summary`, nested ADF `description`, `labels`, `comments`) and extracts ACV (`$`), discount percentage (`%`), payment terms (`Net-X`), legal/security redlines, and required approving departments (`Sales VP`, `Finance`, `Legal`, `InfoSec`, `Sales Ops`), merged with current Forge Storage approval records.

2. **`record-approval-decision`** (`CREATE`)
   - **Inputs**:
     - `issueKey` (string, required)
     - `team` (string, required — `Finance`, `Legal`, `Sales VP`, `InfoSec`, or `Sales Ops`)
     - `decision` (string, required — `APPROVED` or `REJECTED`)
     - `note` (string, optional — approval rationale)
   - **Behavior**: Persists an immutable timestamped approval decision in Forge Key-Value Storage (`@forge/kvs`) and immediately recalculates `dealStatus` (`ESCALATION REQUIRED` → `NEEDS APPROVALS` → `READY TO SIGN`).

3. **`post-deal-brief`** (`CREATE`)
   - **Inputs**: `issueKey` (string, required)
   - **Behavior**: Posts a structured Jira ADF v1 DealDesk commercial summary, redline list, and approval checklist comment directly onto the Jira ticket.

4. **`list-deal-approvals`** (`GET`)
   - **Inputs**: `issueKey` (string, required)
   - **Behavior**: Returns the full chronological Forge Storage approval audit trail for the deal ticket.

## Recommended Multi-Agent RevOps Workflow
1. **Triage**: Call `analyze-deal-ticket` whenever a new Enterprise Deal Desk ticket enters the queue.
2. **Summarize**: Present the parsed ACV, discount %, Net-X terms, high-severity redlines, and pending teams to the deal owner.
3. **Human-in-the-Loop Sign-off**: Only call `record-approval-decision` after an authorized Finance/Legal/InfoSec stakeholder confirms their decision.
4. **Sync to Jira**: Call `post-deal-brief` to publish a clean executive summary comment so Sales, Legal, and Finance share one source of truth.
