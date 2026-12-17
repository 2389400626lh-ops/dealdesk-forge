import Resolver from '@forge/resolver';
import api, { route } from '@forge/api';
import { kvs } from '@forge/kvs';
import { evaluateDealTicket, buildDealBriefAdf } from '../deal-engine';

const resolver = new Resolver();

async function fetchIssue(issueKey) {
  const res = await api.asApp().requestJira(
    route`/rest/api/3/issue/${issueKey}?fields=summary,description,labels,priority,status,issuetype,comment`,
    { headers: { Accept: 'application/json' } }
  );
  if (!res.ok) {
    throw new Error(`Jira API error ${res.status}: ${await res.text()}`);
  }
  return res.json();
}

resolver.define('analyzeCurrentDeal', async ({ context }) => {
  const issueKey = context?.extension?.issue?.key;
  if (!issueKey) throw new Error('Unable to resolve Jira issue key.');
  const issue = await fetchIssue(issueKey);
  const approvals = (await kvs.get(`deal-approvals:${issueKey}`)) || [];
  return { analysis: evaluateDealTicket(issue, approvals), approvals };
});

resolver.define('recordTeamDecision', async ({ payload, context }) => {
  const issueKey = context?.extension?.issue?.key;
  const team = String(payload?.team || 'Finance');
  const decision = String(payload?.decision || 'APPROVED').toUpperCase();
  const note = String(payload?.note || `${team} ${decision.toLowerCase()} via DealDesk Panel`);

  const key = `deal-approvals:${issueKey}`;
  const existing = (await kvs.get(key)) || [];
  const next = [
    {
      team,
      decision,
      note,
      source: 'jira-panel',
      decidedAt: new Date().toISOString()
    },
    ...existing
  ].slice(0, 20);
  await kvs.set(key, next);

  const issue = await fetchIssue(issueKey);
  return { analysis: evaluateDealTicket(issue, next), approvals: next };
});

resolver.define('postDealBriefComment', async ({ context }) => {
  const issueKey = context?.extension?.issue?.key;
  const issue = await fetchIssue(issueKey);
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
    throw new Error(`Failed to post comment (${res.status}): ${await res.text()}`);
  }
  const created = await res.json();
  return { commentId: created.id, analysis };
});

export const handler = resolver.getDefinitions();
