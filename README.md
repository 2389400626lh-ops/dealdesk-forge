# DealDesk Context Copilot for Jira & Atlassian MCP

> **Codegeist 2026** · *Apps for Business Teams* · **Best app with Atlassian MCP** (`rovo:mcp` + `skill.md`) · **Runs on Atlassian**

**Open-Source MCP Skill:** [`skill.md`](./skill.md)

## 1. The Problem for Business Teams
Sales, Finance, Legal, and Procurement teams manage enterprise quote approvals, non-standard discounts, extended payment terms (`Net-60` / `Net-90`), and legal redlines inside Jira. Because commercial terms and departmental sign-offs are buried across free-form ticket descriptions and comment threads, deals stall in review queues and teams lose visibility into who still needs to approve.

## 2. What DealDesk Context Copilot Does
Built **100% natively on Atlassian Forge** (**Runs on Atlassian** eligible, zero external egress, zero personal data stored externally):

1. **Automated Commercial & Legal Term Parser (`jira:issuePanel`)**:
   - Extracts **ACV (`$`)**, **Discount (`%`)**, **Payment Terms (`Net-X`)**, and **5 High-Impact Redlines** (Uncapped Liability, Custom DPA / Data Residency, Deep Discount >20%, Extended Net-60/90 Terms, Termination for Convenience) directly from live Jira issues.
2. **Dynamic Cross-Functional Approval Matrix + Forge Storage (`@forge/kvs`)**:
   - Automatically routes approvals to **Sales VP**, **Finance**, **Legal**, and **InfoSec**, lets reviewers record 1-click sign-offs persisted in Forge Storage, and transitions the deal live from `ESCALATION REQUIRED` → `NEEDS APPROVALS` → `READY TO SIGN`.
3. **1-Click Jira ADF Executive Brief (`write:jira-work`)**:
   - Posts a formatted DealDesk commercial summary & approval checklist directly onto the Jira ticket.
4. **Atlassian MCP Server (`rovo:mcp`) + Open-Source `skill.md`**:
   - Exposes 4 reusable business-workflow tools (`analyze-deal-ticket`, `record-approval-decision`, `post-deal-brief`, `list-deal-approvals`) via Atlassian MCP so external RevOps and AI agents can triage deals and log approvals cleanly.

## 3. Run Unit Tests
```bash
node --test "tests/*.test.mjs"
```

## License
MIT © 2026 Hao Li
