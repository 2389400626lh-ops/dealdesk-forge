import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseCommercialTerms,
  evaluateDealTicket,
  buildDealBriefAdf
} from '../src/deal-engine.js';

test('parseCommercialTerms extracts ACV, discount %, and Net-X terms accurately', () => {
  const t1 = parseCommercialTerms('Enterprise renewal $145,000 ACV with 28% discount and Net-90 terms.');
  assert.equal(t1.acvUsd, 145000);
  assert.equal(t1.discountPct, 28);
  assert.equal(t1.netDays, 90);

  const t2 = parseCommercialTerms('Mid-market deal $60k, discount of 15%, standard Net 30.');
  assert.equal(t2.acvUsd, 60000);
  assert.equal(t2.discountPct, 15);
  assert.equal(t2.netDays, 30);
});

test('evaluateDealTicket escalates high-ACV deal with legal/infosec redlines and updates upon approvals', () => {
  const issue = {
    key: 'DEAL-88',
    fields: {
      summary: 'Acme Corp $180,000 Enterprise Deal — 25% discount + Custom DPA',
      description: 'Customer requests Net-60 payment terms, EU data residency DPA, and unlimited liability waiver.',
      labels: ['enterprise'],
      status: { name: 'In Review' },
      comment: { comments: [] }
    }
  };

  const initial = evaluateDealTicket(issue, []);
  assert.equal(initial.dealStatus, 'ESCALATION REQUIRED');
  assert.ok(initial.redlines.length >= 4);
  const teams = initial.approvalMatrix.map((a) => a.team);
  assert.ok(teams.includes('Sales VP'));
  assert.ok(teams.includes('Finance'));
  assert.ok(teams.includes('Legal'));
  assert.ok(teams.includes('InfoSec'));

  const approvedAll = teams.map((team) => ({
    team,
    decision: 'APPROVED',
    note: 'Signed off',
    decidedAt: '2026-12-17T00:00:00Z'
  }));
  const cleared = evaluateDealTicket(issue, approvedAll);
  assert.equal(cleared.dealStatus, 'READY TO SIGN');
  assert.equal(cleared.pendingCount, 0);
});

test('buildDealBriefAdf produces valid Jira ADF v1 summary document', () => {
  const analysis = evaluateDealTicket({
    key: 'DEAL-9',
    fields: {
      summary: 'Startup $25k annual plan with Net-60',
      description: 'Requests 22% discount.',
      comment: { comments: [] }
    }
  });
  const adf = buildDealBriefAdf(analysis);
  assert.equal(adf.type, 'doc');
  assert.equal(adf.version, 1);
  assert.match(adf.content[0].content[0].text, /DealDesk Summary/);
});
