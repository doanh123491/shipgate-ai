import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Badge,
  Box,
  Button,
  DynamicTable,
  Heading,
  Inline,
  Lozenge,
  SectionMessage,
  Spinner,
  Stack,
  Text,
  xcss
} from '@forge/react';
import { invoke } from '@forge/bridge';

const cardStyle = xcss({
  backgroundColor: 'elevation.surface.sunken',
  padding: 'space.200',
  borderRadius: 'border.radius.200'
});

function verdictAppearance(v) {
  if (v === 'READY_TO_SHIP') return 'success';
  if (v === 'SHIP_WITH_CAUTION') return 'moved';
  return 'removed';
}

const ProjectPage = () => {
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const scan = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await invoke('scanProjectReleaseRisk');
      setSummary(res);
    } catch (e) {
      setError(e?.message || 'Failed to scan project release risk.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    scan();
  }, []);

  if (loading) {
    return (
      <Inline alignBlock="center" space="space.100">
        <Spinner size="medium" />
        <Text>Scanning open project issues for release blockers and blast radius...</Text>
      </Inline>
    );
  }

  if (error) {
    return (
      <SectionMessage appearance="error" title="Scan Error">
        <Text>{error}</Text>
      </SectionMessage>
    );
  }

  if (!summary) return null;

  const rows = (summary.topRiskIssues || []).map((r) => ({
    key: r.issueKey,
    cells: [
      { key: 'issue', content: <Text>{r.issueKey}</Text> },
      { key: 'summary', content: <Text>{r.summary}</Text> },
      {
        key: 'score',
        content: (
          <Badge appearance={r.readinessScore >= 82 ? 'added' : 'important'}>{r.readinessScore}/100</Badge>
        )
      },
      {
        key: 'blast',
        content: <Lozenge appearance={r.blastRadius === 'CRITICAL' ? 'removed' : 'moved'}>{r.blastRadius}</Lozenge>
      },
      {
        key: 'verdict',
        content: <Lozenge appearance={verdictAppearance(r.verdict)}>{r.verdict}</Lozenge>
      },
      {
        key: 'blockers',
        content: <Text>{r.openBlockers.length > 0 ? r.openBlockers.map((b) => b.key).join(', ') : 'None'}</Text>
      }
    ]
  }));

  return (
    <Stack space="space.250">
      <Inline spread="space-between" alignBlock="center">
        <Stack space="space.050">
          <Heading as="h2">ShipGate AI — Release Command Center ({summary.projectKey})</Heading>
          <Text>
            Context-aware release readiness across open issues · Powered by Atlassian Forge, Rovo Agent &amp; MCP
          </Text>
        </Stack>
        <Button appearance="primary" onClick={scan}>
          Refresh Project Scan
        </Button>
      </Inline>

      <Box xcss={cardStyle}>
        <Inline space="space.300">
          <Stack space="space.050">
            <Text>Release Gate Status</Text>
            <Lozenge
              appearance={
                summary.releaseStatus === 'GREEN'
                  ? 'success'
                  : summary.releaseStatus === 'CAUTION'
                    ? 'moved'
                    : 'removed'
              }
              isBold
            >
              {summary.releaseStatus}
            </Lozenge>
          </Stack>
          <Stack space="space.050">
            <Text>Avg Readiness Score</Text>
            <Heading as="h3">{summary.averageReadinessScore} / 100</Heading>
          </Stack>
          <Stack space="space.050">
            <Text>Hold Release</Text>
            <Heading as="h3">{summary.counts.HOLD_RELEASE}</Heading>
          </Stack>
          <Stack space="space.050">
            <Text>Ship With Caution</Text>
            <Heading as="h3">{summary.counts.SHIP_WITH_CAUTION}</Heading>
          </Stack>
          <Stack space="space.050">
            <Text>Ready To Ship</Text>
            <Heading as="h3">{summary.counts.READY_TO_SHIP}</Heading>
          </Stack>
          <Stack space="space.050">
            <Text>Open P0/P1 Bugs</Text>
            <Heading as="h3">{summary.openHighPriBugs}</Heading>
          </Stack>
        </Inline>
      </Box>

      <DynamicTable
        head={{
          cells: [
            { key: 'issue', content: 'Issue' },
            { key: 'summary', content: 'Summary' },
            { key: 'score', content: 'Score' },
            { key: 'blast', content: 'Blast Radius' },
            { key: 'verdict', content: 'Verdict' },
            { key: 'blockers', content: 'Open Blockers' }
          ]
        }}
        rows={rows}
        emptyView={<Text>No open issues found in project {summary.projectKey}.</Text>}
      />
    </Stack>
  );
};

ForgeReconciler.render(<ProjectPage />);
