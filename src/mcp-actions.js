/**
 * DealDesk Atlassian MCP Server (`rovo:mcp`) Action Handlers
 * 暴露 4 个商业协同与跨部门审批工具给 Atlassian MCP 与外部 AI Agent。
 */

import api, { route } from '@forge/api';
import { kvs } from '@forge/kvs';
import { evaluateDealTicket, buildDealBriefAdf } from './deal-engine';

async function fetchJiraIssue(issueKey) {
  const res = await api.asApp().requestJira(
    route`/rest/api/3/issue/${issueKey}?fields=summary,description,labels,priority,status,issuetype,comment`,
    { headers: { Accept: 'application/json' } }
  );
  if (!res.ok) {
    throw new Error(`Jira API ${res.status} for ${issueKey}: ${await res.text()}`);
  }
  return res.json();
}

export async function analyzeDealTicketAction(payload) {
  const issueKey = String(payload?.issueKey || '').trim().toUpperCase();
  if (!issueKey) return { error: 'issueKey is required (e.g., PLAT-1).' };

  const issue = await fetchJiraIssue(issueKey);
  const approvals = (await kvs.get(`deal-approvals:${issueKey}`)) || [];
  return evaluateDealTicket(issue, approvals);
}

export async function recordApprovalDecisionAction(payload) {
  const issueKey = String(payload?.issueKey || '').trim().toUpperCase();
  const team = String(payload?.team || '').trim();
  const decision = String(payload?.decision || 'APPROVED').trim().toUpperCase();
  const note = String(payload?.note || 'Recorded via Atlassian MCP tool').trim();

  if (!issueKey || !team) {
    return { error: 'issueKey and team (Finance, Legal, Sales VP, InfoSec, Sales Ops) are required.' };
  }

  const key = `deal-approvals:${issueKey}`;
  const existing = (await kvs.get(key)) || [];
  const next = [
    {
      team,
      decision: decision === 'REJECTED' ? 'REJECTED' : 'APPROVED',
      note,
      source: 'atlassian-mcp',
      decidedAt: new Date().toISOString()
    },
    ...existing
  ].slice(0, 20);
  await kvs.set(key, next);

  const issue = await fetchJiraIssue(issueKey);
  return evaluateDealTicket(issue, next);
}

export async function postDealBriefAction(payload) {
  const issueKey = String(payload?.issueKey || '').trim().toUpperCase();
  if (!issueKey) return { error: 'issueKey is required.' };

  const issue = await fetchJiraIssue(issueKey);
  const approvals = (await kvs.get(`deal-approvals:${issueKey}`)) || [];
  const analysis = evaluateDealTicket(issue, approvals);
  const adfBody = buildDealBriefAdf(analysis);

  const res = await api.asApp().requestJira(
    route`/rest/api/3/issue/${issueKey}/comment`,
    {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ body: adfBody })
    }
  );
  if (!res.ok) {
    throw new Error(`Failed to post DealDesk brief (${res.status}): ${await res.text()}`);
  }
  const created = await res.json();
  return {
    posted: true,
    commentId: created.id,
    issueKey,
    dealStatus: analysis.dealStatus,
    velocityScore: analysis.velocityScore
  };
}

export async function listDealApprovalsAction(payload) {
  const issueKey = String(payload?.issueKey || '').trim().toUpperCase();
  if (!issueKey) return { error: 'issueKey is required.' };
  const approvals = (await kvs.get(`deal-approvals:${issueKey}`)) || [];
  return { issueKey, count: approvals.length, approvals };
}
