import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Badge,
  Box,
  Button,
  ButtonGroup,
  DynamicTable,
  Heading,
  Inline,
  Lozenge,
  ProgressBar,
  SectionMessage,
  Spinner,
  Stack,
  Text,
  xcss
} from '@forge/react';
import { invoke } from '@forge/bridge';

const cardStyle = xcss({
  backgroundColor: 'elevation.surface.sunken',
  padding: 'space.150',
  borderRadius: 'border.radius.200'
});

function verdictAppearance(verdict) {
  if (verdict === 'READY_TO_SHIP') return 'success';
  if (verdict === 'SHIP_WITH_CAUTION') return 'moved';
  return 'removed';
}

function blastAppearance(blast) {
  if (blast === 'CRITICAL') return 'removed';
  if (blast === 'HIGH') return 'moved';
  if (blast === 'MEDIUM') return 'inprogress';
  return 'success';
}

const App = () => {
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState(null);
  const [error, setError] = useState(null);

  const loadReadiness = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await invoke('getIssueReadiness');
      setReport(data);
    } catch (e) {
      setError(e?.message || 'Unable to evaluate issue readiness.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadReadiness();
  }, []);

  const handlePostComment = async () => {
    setBusy(true);
    setBanner(null);
    try {
      const res = await invoke('postReadinessComment', { note: 'Automated ShipGate AI release brief' });
      setBanner(`Posted ShipGate release brief to issue (Comment #${res.commentId}).`);
    } catch (e) {
      setError(e?.message || 'Failed to post comment.');
    } finally {
      setBusy(false);
    }
  };

  const handleDecision = async (decision) => {
    setBusy(true);
    setBanner(null);
    try {
      const res = await invoke('recordDecision', {
        decision,
        postComment: true,
        note: decision === 'APPROVE' ? 'Sign-off recorded in Jira panel' : 'Release held pending guardrail resolution'
      });
      setBanner(`Decision saved to Forge Storage & posted to Jira: ${res.entry.decision}.`);
      await loadReadiness();
    } catch (e) {
      setError(e?.message || 'Failed to save release decision.');
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <Inline alignBlock="center" space="space.100">
        <Spinner size="medium" />
        <Text>ShipGate AI is analyzing blockers, subtasks, rollback coverage &amp; Confluence runbooks...</Text>
      </Inline>
    );
  }

  if (error) {
    return (
      <SectionMessage appearance="error" title="ShipGate AI Error">
        <Text>{error}</Text>
      </SectionMessage>
    );
  }

  if (!report) return null;

  const checkRows = (report.checks || []).map((c) => ({
    key: c.id,
    cells: [
      { key: 'title', content: <Text>{c.title}</Text> },
      {
        key: 'status',
        content: (
          <Lozenge appearance={c.passed ? 'success' : c.severity === 'CRITICAL' ? 'removed' : 'moved'}>
            {c.passed ? 'PASS' : c.severity}
          </Lozenge>
        )
      },
      { key: 'detail', content: <Text>{c.detail}</Text> }
    ]
  }));

  return (
    <Stack space="space.200">
      <Box xcss={cardStyle}>
        <Stack space="space.100">
          <Inline spread="space-between" alignBlock="center">
            <Inline space="space.100" alignBlock="center">
              <Heading as="h3">ShipGate AI Release Guardrail</Heading>
              <Lozenge appearance={verdictAppearance(report.verdict)} isBold>
                {report.verdict}
              </Lozenge>
              <Lozenge appearance={blastAppearance(report.blastRadius)}>
                Blast Radius: {report.blastRadius}
              </Lozenge>
            </Inline>
            <Badge appearance={report.readinessScore >= 82 ? 'added' : 'important'}>
              {report.readinessScore} / 100
            </Badge>
          </Inline>
          <ProgressBar
            ariaLabel="Ship Readiness Score"
            value={Math.max(0, Math.min(1, report.readinessScore / 100))}
            appearance={report.readinessScore >= 82 ? 'success' : 'default'}
          />
          <Text>
            Owner: {report.assignee} · Priority: {report.priority} · Risk Signals:{' '}
            {report.riskSignals.length > 0 ? report.riskSignals.map((r) => r.label).join(', ') : 'Standard'}
          </Text>
        </Stack>
      </Box>

      {banner && (
        <SectionMessage appearance="confirmation" title="Action Recorded">
          <Text>{banner}</Text>
        </SectionMessage>
      )}

      <ButtonGroup>
        <Button appearance="primary" isDisabled={busy} onClick={handlePostComment}>
          Post Readiness Brief to Issue
        </Button>
        <Button appearance="subtle" isDisabled={busy} onClick={() => handleDecision('APPROVE')}>
          Approve Release
        </Button>
        <Button appearance="danger" isDisabled={busy} onClick={() => handleDecision('HOLD')}>
          Hold Release
        </Button>
        <Button appearance="default" isDisabled={busy} onClick={loadReadiness}>
          Re-Scan
        </Button>
      </ButtonGroup>

      <Stack space="space.100">
        <Heading as="h4">7 Context-Aware Release Guardrails</Heading>
        <DynamicTable
          head={{
            cells: [
              { key: 'title', content: 'Guardrail' },
              { key: 'status', content: 'Status' },
              { key: 'detail', content: 'Evidence' }
            ]
          }}
          rows={checkRows}
        />
      </Stack>

      <Box xcss={cardStyle}>
        <Stack space="space.075">
          <Heading as="h4">Tailored Pre-Ship &amp; Rollback Checklist</Heading>
          {(report.checklist || []).map((item, idx) => (
            <Text key={idx}>• {item}</Text>
          ))}
        </Stack>
      </Box>

      {(report.confluenceDocs || []).length > 0 && (
        <Box xcss={cardStyle}>
          <Stack space="space.075">
            <Heading as="h4">Matched Confluence Runbooks &amp; Specs</Heading>
            {report.confluenceDocs.map((doc) => (
              <Text key={doc.id}>
                • [{doc.spaceKey || 'WIKI'}] {doc.title}
              </Text>
            ))}
          </Stack>
        </Box>
      )}

      {(report.recentDecisions || []).length > 0 && (
        <Box xcss={cardStyle}>
          <Stack space="space.075">
            <Heading as="h4">Forge Storage Audit Trail</Heading>
            {report.recentDecisions.slice(0, 3).map((d, i) => (
              <Text key={i}>
                • {d.decision} ({d.scoreAtDecision}/100) — {d.note} [{d.timestamp.slice(0, 16).replace('T', ' ')} UTC]
              </Text>
            ))}
          </Stack>
        </Box>
      )}
    </Stack>
  );
};

ForgeReconciler.render(<App />);
