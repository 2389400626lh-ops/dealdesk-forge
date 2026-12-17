import React, { useEffect, useState, useCallback } from 'react';
import ForgeReconciler, {
  Stack,
  Inline,
  Heading,
  Text,
  Lozenge,
  Button,
  SectionMessage,
  Spinner,
  Strong
} from '@forge/react';
import { invoke } from '@forge/bridge';

function statusAppearance(status) {
  if (status === 'READY TO SIGN' || status === 'FAST-TRACK' || status === 'APPROVED') return 'success';
  if (status === 'ESCALATION REQUIRED' || status === 'REJECTED') return 'removed';
  return 'moved';
}

function severityAppearance(sev) {
  if (sev === 'HIGH') return 'removed';
  if (sev === 'MEDIUM') return 'moved';
  return 'inprogress';
}

const App = () => {
  const [analysis, setAnalysis] = useState(null);
  const [approvals, setApprovals] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const [error, setError] = useState(null);

  const loadDeal = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await invoke('analyzeCurrentDeal');
      setAnalysis(res.analysis);
      setApprovals(res.approvals || []);
    } catch (err) {
      setError(String(err?.message || err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDeal();
  }, [loadDeal]);

  const handleDecision = async (team, decision) => {
    setBusy(true);
    setNotice(null);
    setError(null);
    try {
      const res = await invoke('recordTeamDecision', { team, decision });
      setAnalysis(res.analysis);
      setApprovals(res.approvals || []);
      setNotice(`Recorded ${team}: ${decision} in Forge Storage. Deal status is now ${res.analysis.dealStatus}.`);
    } catch (err) {
      setError(String(err?.message || err));
    } finally {
      setBusy(false);
    }
  };

  const handlePostBrief = async () => {
    setBusy(true);
    setNotice(null);
    setError(null);
    try {
      const res = await invoke('postDealBriefComment');
      setNotice(`DealDesk approval brief posted to Jira issue (Comment #${res.commentId}).`);
    } catch (err) {
      setError(String(err?.message || err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Stack space="space.200">
      <Inline spread="space-between" alignBlock="center">
        <Stack space="space.050">
          <Heading as="h3">DealDesk Context Copilot</Heading>
          <Text>Automated Sales, Finance &amp; Legal approval routing · Atlassian MCP enabled</Text>
        </Stack>
        {analysis && (
          <Inline space="space.100" alignBlock="center">
            <Lozenge appearance={statusAppearance(analysis.dealStatus)} isBold>
              {analysis.dealStatus}
            </Lozenge>
            <Lozenge appearance="inprogress">Velocity: {analysis.velocityScore}/100</Lozenge>
          </Inline>
        )}
      </Inline>

      <Inline space="space.100" alignBlock="center">
        <Button appearance="primary" isDisabled={loading || busy} onClick={handlePostBrief}>
          Post Deal Brief Comment
        </Button>
        <Button appearance="subtle" isDisabled={loading || busy} onClick={loadDeal}>
          Re-Analyze Ticket
        </Button>
      </Inline>

      {notice && (
        <SectionMessage appearance="confirmation" title="DealDesk Updated">
          <Text>{notice}</Text>
        </SectionMessage>
      )}

      {error && (
        <SectionMessage appearance="error" title="Analysis Error">
          <Text>{error}</Text>
        </SectionMessage>
      )}

      {loading ? (
        <Inline space="space.100" alignBlock="center">
          <Spinner size="medium" />
          <Text>Parsing commercial terms, redlines, and approvals...</Text>
        </Inline>
      ) : analysis ? (
        <Stack space="space.200">
          <Inline space="space.150" alignBlock="center">
            <Lozenge appearance="new">
              ACV: {analysis.terms.acvUsd !== null ? `$${analysis.terms.acvUsd.toLocaleString('en-US')}` : 'Not stated'}
            </Lozenge>
            <Lozenge appearance="moved">
              Discount: {analysis.terms.discountPct !== null ? `${analysis.terms.discountPct}%` : 'Standard'}
            </Lozenge>
            <Lozenge appearance="default">Terms: Net-{analysis.terms.netDays}</Lozenge>
          </Inline>

          <Stack space="space.100">
            <Heading as="h4">Cross-Functional Approval Routing ({analysis.approvalMatrix.length} Teams)</Heading>
            {analysis.approvalMatrix.map((row) => (
              <Inline key={row.team} spread="space-between" alignBlock="center">
                <Inline space="space.100" alignBlock="center">
                  <Lozenge appearance={statusAppearance(row.status)}>{row.status}</Lozenge>
                  <Text>
                    <Strong>{row.team}</Strong> — {row.note}
                  </Text>
                </Inline>
                <Inline space="space.075">
                  <Button
                    appearance="subtle"
                    isDisabled={busy || row.status === 'APPROVED'}
                    onClick={() => handleDecision(row.team, 'APPROVED')}
                  >
                    Approve
                  </Button>
                </Inline>
              </Inline>
            ))}
          </Stack>

          <Stack space="space.100">
            <Heading as="h4">Detected Commercial &amp; Legal Redlines ({analysis.redlines.length})</Heading>
            {analysis.redlines.length === 0 ? (
              <SectionMessage appearance="information" title="Standard Terms">
                <Text>No non-standard legal or discount redlines detected in {analysis.issueKey}.</Text>
              </SectionMessage>
            ) : (
              analysis.redlines.map((r) => (
                <SectionMessage
                  key={r.id}
                  appearance={r.severity === 'HIGH' ? 'error' : 'warning'}
                  title={`${r.title} · Owner: ${r.team}`}
                >
                  <Stack space="space.050">
                    <Inline space="space.100">
                      <Lozenge appearance={severityAppearance(r.severity)}>{r.severity} REDLINE</Lozenge>
                    </Inline>
                    <Text>{r.guidance}</Text>
                  </Stack>
                </SectionMessage>
              ))
            )}
          </Stack>

          <Stack space="space.075">
            <Heading as="h4">Forge Storage Approval Audit Log ({approvals.length})</Heading>
            {approvals.length === 0 ? (
              <Text>No approvals recorded yet. Click "Approve" above or invoke record-approval-decision via Atlassian MCP.</Text>
            ) : (
              approvals.slice(0, 5).map((rec, i) => (
                <Inline key={`${rec.decidedAt}-${i}`} space="space.100" alignBlock="center">
                  <Lozenge appearance={statusAppearance(rec.decision)}>{rec.decision}</Lozenge>
                  <Text>
                    {rec.team} · via {rec.source} ({rec.decidedAt.slice(0, 19).replace('T', ' ')} UTC)
                  </Text>
                </Inline>
              ))
            )}
          </Stack>
        </Stack>
      ) : null}
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
