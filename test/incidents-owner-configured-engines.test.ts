import { describe, it } from 'node:test';
import { strict as assert } from 'node:assert';
import {
  evaluateLegalNotice, evaluateRecoveryEvidence, evaluateThirdPartyStatus, evaluateVendorDependencyEvent, planIncidentNotifications,
  type IncidentDeliveryTarget, type IncidentNotificationRule, type LegalNoticePolicy, type RecoveryEvidence,
  type RecoveryVerificationPolicy, type ThirdPartyStatusSource, type VendorDependencyBinding, type VendorDependencyEvent,
} from '../src/modules/incidents/owner-configured-engines.ts';

describe('OB-066 incident notification routing preflight', () => {
  const target: IncidentDeliveryTarget = { id: 'pager-primary', ownerId: 'owner-1', provider: 'pager-provider',
    channel: 'paging', destinationRef: 'dest:primary', credentialRef: 'secret:pager', enabled: true };
  const rule: IncidentNotificationRule = { id: 'critical-route', ownerId: 'owner-1', severity: 'critical', targetIds: ['pager-primary'], enabled: true };
  it('blocks delivery when the actual provider adapter is unavailable', () => {
    const result = planIncidentNotifications({ ownerId: 'owner-1', severity: 'critical', targets: [target], rules: [rule], availableAdapters: [] });
    assert.equal(result.status, 'blocked'); assert.equal(result.deliveries[0]?.blockedReason, 'provider_adapter_unavailable');
  });
  it('preflights only owner-owned destinations and never returns credential references', () => {
    const result = planIncidentNotifications({ ownerId: 'owner-1', severity: 'critical', targets: [target], rules: [rule], availableAdapters: ['pager-provider'] });
    assert.equal(result.status, 'ready'); assert.equal(result.deliveries[0]?.ready, true);
    assert.equal(JSON.stringify(result).includes('secret:pager'), false);
  });
  it('rejects cross-owner targets and deduplicates multiple rules', () => {
    const foreign = planIncidentNotifications({ ownerId: 'owner-1', severity: 'critical', targets: [{ ...target, ownerId: 'owner-2' }], rules: [rule], availableAdapters: ['pager-provider'] });
    assert.equal(foreign.deliveries[0]?.blockedReason, 'target_owner_mismatch');
    const doubled = planIncidentNotifications({ ownerId: 'owner-1', severity: 'critical', targets: [target], rules: [rule, { ...rule, id: 'secondary' }], availableAdapters: ['pager-provider'] });
    assert.equal(doubled.deliveries.length, 1);
  });
});

describe('OB-070 approved legal notice policies', () => {
  const policy: LegalNoticePolicy = { id: 'notice-1', ownerId: 'owner-1', jurisdictionCode: 'NG-NDPA',
    triggerKey: 'personal-data-breach-confirmed', deadlineMs: 259200000, recipientRefs: ['legal-contact-1'],
    templateRef: 'template:approved-breach', channels: ['email'], enabled: true, approvedBy: 'legal-owner', approvedAt: 100 };
  it('does not invent deadlines or recipients for an unapproved policy', () => {
    const result = evaluateLegalNotice({ ...policy, approvedBy: null, approvedAt: null },
      { ownerId: 'owner-1', triggerKey: policy.triggerKey, triggeredAt: 1000, now: 2000 });
    assert.equal(result.status, 'policy_unapproved'); assert.equal(result.deadlineAt, null); assert.deepEqual(result.recipientRefs, []);
  });
  it('uses exactly the approved deadline and trigger key', () => {
    const result = evaluateLegalNotice(policy, { ownerId: 'owner-1', triggerKey: policy.triggerKey, triggeredAt: 1000, now: 259201000 });
    assert.equal(result.status, 'due'); assert.equal(result.deadlineAt, 259201000);
    assert.equal(evaluateLegalNotice(policy, { ownerId: 'owner-1', triggerKey: 'outage', triggeredAt: 1000, now: 2000 }).status, 'not_applicable');
  });
});

describe('OB-071 trusted vendor dependency mapping', () => {
  const binding: VendorDependencyBinding = { ownerId: 'owner-1', sourceId: 'vendor-monitor', vendorKey: 'payments-vendor',
    dependencyKey: 'payment-api', affectedServiceKeys: ['checkout', 'billing'],
    signalMap: { outage: 'outage', degraded: 'degraded', restored: 'recovered' }, maxEventAgeMs: 300000, enabled: true };
  const event: VendorDependencyEvent = { ownerId: 'owner-1', sourceId: 'vendor-monitor', vendorKey: 'payments-vendor',
    dependencyKey: 'payment-api', signal: 'outage', eventId: 'vendor-event-1', detectedAt: 10000, receivedAt: 11000, signatureVerified: true };
  it('maps only signed fresh signals through an exact dependency binding', () => {
    const result = evaluateVendorDependencyEvent(binding, event);
    assert.equal(result.status, 'accepted'); assert.equal(result.disposition, 'outage'); assert.deepEqual(result.affectedServiceKeys, ['checkout', 'billing']);
  });
  it('rejects unsigned, stale, future and unknown signals', () => {
    assert.equal(evaluateVendorDependencyEvent(binding, { ...event, signatureVerified: false }).status, 'untrusted');
    assert.equal(evaluateVendorDependencyEvent(binding, { ...event, detectedAt: 1, receivedAt: 1000000 }).status, 'stale_event');
    assert.equal(evaluateVendorDependencyEvent(binding, { ...event, detectedAt: 20000, receivedAt: 19000 }).status, 'future_event');
    assert.equal(evaluateVendorDependencyEvent(binding, { ...event, signal: 'unmapped' }).status, 'unknown_signal');
    assert.equal(evaluateVendorDependencyEvent(null, event).status, 'unconfigured');
  });
});

describe('OB-072 third-party status normalization', () => {
  const source: ThirdPartyStatusSource = { ownerId: 'owner-1', sourceId: 'provider-status', providerKey: 'status-provider',
    serviceKey: 'payment-api', statusMap: { operational: 'operational', partial_outage: 'degraded', major_outage: 'outage', maintenance: 'maintenance' },
    staleAfterMs: 60000, enabled: true };
  const snapshot = { ownerId: 'owner-1', sourceId: 'provider-status', rawStatus: 'partial_outage', observedAt: 10000, receivedAt: 11000, signatureVerified: true };
  it('normalizes explicitly mapped, fresh status values', () => {
    const result = evaluateThirdPartyStatus(source, snapshot);
    assert.equal(result.status, 'degraded'); assert.equal(result.serviceKey, 'payment-api');
  });
  it('returns unknown rather than guessing when source data is stale, untrusted or unmapped', () => {
    assert.equal(evaluateThirdPartyStatus(source, { ...snapshot, receivedAt: 100000 }).reason, 'stale_snapshot');
    assert.equal(evaluateThirdPartyStatus(source, { ...snapshot, signatureVerified: false }).reason, 'untrusted');
    assert.equal(evaluateThirdPartyStatus(source, { ...snapshot, rawStatus: 'new_provider_state' }).reason, 'unmapped_provider_status');
    assert.equal(evaluateThirdPartyStatus(null, snapshot).reason, 'source_disabled');
  });
});

describe('OB-073 evidence-based recovery evaluation', () => {
  const policy: RecoveryVerificationPolicy = { ownerId: 'owner-1', serviceKey: 'api', requiredCheckIds: ['health', 'database'],
    maxEvidenceAgeMs: 60000, enabled: true, approvedBy: 'service-owner', approvedAt: 100 };
  const evidence: RecoveryEvidence[] = [
    { ownerId: 'owner-1', serviceKey: 'api', checkId: 'health', evidenceId: 'e-health', sourceId: 'monitor-a', outcome: 'pass', observedAt: 10000, signatureVerified: true, readOnly: true },
    { ownerId: 'owner-1', serviceKey: 'api', checkId: 'database', evidenceId: 'e-db', sourceId: 'monitor-a', outcome: 'pass', observedAt: 11000, signatureVerified: true, readOnly: true },
  ];
  it('reports recovered only when every required check has fresh signed read-only evidence', () => {
    const result = evaluateRecoveryEvidence(policy, 'owner-1', 'api', evidence, 12000);
    assert.equal(result.status, 'recovered'); assert.equal(result.aiConfirmed, false); assert.equal(result.evaluatedCheckIds.length, 2);
  });
  it('returns unknown for missing, stale, unsigned or non-read-only evidence', () => {
    assert.equal(evaluateRecoveryEvidence(policy, 'owner-1', 'api', evidence.slice(0, 1), 12000).status, 'unknown');
    assert.equal(evaluateRecoveryEvidence(policy, 'owner-1', 'api', [{ ...evidence[0]!, signatureVerified: false }, evidence[1]!], 12000).status, 'unknown');
    assert.equal(evaluateRecoveryEvidence(policy, 'owner-1', 'api', evidence, 100000).status, 'unknown');
    assert.equal(evaluateRecoveryEvidence(policy, 'owner-1', 'api', [{ ...evidence[0]!, readOnly: false }, evidence[1]!], 12000).status, 'unknown');
  });
  it('reports not recovered when a signed, fresh required check fails', () => {
    const result = evaluateRecoveryEvidence(policy, 'owner-1', 'api', [evidence[0]!, { ...evidence[1]!, outcome: 'fail' }], 12000);
    assert.equal(result.status, 'not_recovered'); assert.deepEqual(result.failedCheckIds, ['database']);
    assert.equal(evaluateRecoveryEvidence(policy, 'owner-2', 'api', evidence, 12000).status, 'owner_mismatch');
  });
});
