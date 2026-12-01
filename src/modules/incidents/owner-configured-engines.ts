/**
 * Owner-configured incident workflow engines for OB-066 and OB-070..073.
 * Deterministic policy/evidence engines only: no provider, legal deadline,
 * vendor mapping, status meaning, target, or recovery criterion is inferred.
 */

export type IncidentDeliveryChannel = 'push' | 'email' | 'sms' | 'chat' | 'voice' | 'paging';
export type IncidentSeverity = 'critical' | 'high' | 'medium' | 'low';

export interface IncidentDeliveryTarget {
  readonly id: string;
  readonly ownerId: string;
  readonly provider: string;
  readonly channel: IncidentDeliveryChannel;
  readonly destinationRef: string | null;
  readonly credentialRef: string | null;
  readonly enabled: boolean;
}
export interface IncidentNotificationRule {
  readonly id: string;
  readonly ownerId: string;
  readonly severity: IncidentSeverity;
  readonly targetIds: readonly string[];
  readonly enabled: boolean;
}
export interface IncidentNotificationPlanInput {
  readonly ownerId: string;
  readonly severity: IncidentSeverity;
  readonly targets: readonly IncidentDeliveryTarget[];
  readonly rules: readonly IncidentNotificationRule[];
  readonly availableAdapters: readonly string[];
}
export interface PlannedIncidentDelivery {
  readonly targetId: string;
  readonly provider: string | null;
  readonly channel: IncidentDeliveryChannel | null;
  readonly ready: boolean;
  readonly blockedReason: 'target_not_found' | 'target_owner_mismatch' | 'target_disabled' |
    'provider_adapter_unavailable' | 'destination_reference_missing' | 'credential_reference_missing' | null;
}
export interface IncidentNotificationPlan {
  readonly status: 'unconfigured' | 'blocked' | 'ready';
  readonly matchedRuleIds: readonly string[];
  readonly deliveries: readonly PlannedIncidentDelivery[];
}

/** OB-066: owner-scoped delivery preflight; this function never sends a message. */
export function planIncidentNotifications(input: IncidentNotificationPlanInput): IncidentNotificationPlan {
  identifier(input.ownerId, 'ownerId');
  const adapters = new Set(input.availableAdapters.map((value) => identifier(value, 'adapter')));
  const rules = input.rules.filter((rule) => {
    identifier(rule.id, 'rule.id');
    identifier(rule.ownerId, 'rule.ownerId');
    return rule.enabled && rule.ownerId === input.ownerId && rule.severity === input.severity;
  });
  if (rules.length === 0) return { status: 'unconfigured', matchedRuleIds: [], deliveries: [] };
  const targets = new Map<string, IncidentDeliveryTarget>();
  for (const target of input.targets) {
    identifier(target.id, 'target.id');
    identifier(target.ownerId, 'target.ownerId');
    identifier(target.provider, 'target.provider');
    if (targets.has(target.id)) throw new TypeError('delivery target IDs must be unique');
    targets.set(target.id, target);
  }
  const ids = [...new Set(rules.flatMap((rule) => {
    if (!Array.isArray(rule.targetIds) || rule.targetIds.length > 50) throw new TypeError('rule targetIds must contain at most 50 entries');
    return rule.targetIds.map((value) => identifier(value, 'targetId'));
  }))];
  const deliveries = ids.map((id): PlannedIncidentDelivery => {
    const target = targets.get(id);
    if (!target) return { targetId: id, provider: null, channel: null, ready: false, blockedReason: 'target_not_found' };
    if (target.ownerId !== input.ownerId) return { targetId: id, provider: null, channel: null, ready: false, blockedReason: 'target_owner_mismatch' };
    if (!target.enabled) return { targetId: id, provider: target.provider, channel: target.channel, ready: false, blockedReason: 'target_disabled' };
    if (!adapters.has(target.provider)) return { targetId: id, provider: target.provider, channel: target.channel, ready: false, blockedReason: 'provider_adapter_unavailable' };
    if (!target.destinationRef) return { targetId: id, provider: target.provider, channel: target.channel, ready: false, blockedReason: 'destination_reference_missing' };
    if (!target.credentialRef) return { targetId: id, provider: target.provider, channel: target.channel, ready: false, blockedReason: 'credential_reference_missing' };
    return { targetId: id, provider: target.provider, channel: target.channel, ready: true, blockedReason: null };
  });
  return { status: deliveries.length > 0 && deliveries.every((item) => item.ready) ? 'ready' : 'blocked',
    matchedRuleIds: rules.map((rule) => rule.id), deliveries };
}

export interface LegalNoticePolicy {
  readonly id: string; readonly ownerId: string; readonly jurisdictionCode: string; readonly triggerKey: string;
  readonly deadlineMs: number; readonly recipientRefs: readonly string[]; readonly templateRef: string;
  readonly channels: readonly IncidentDeliveryChannel[]; readonly enabled: boolean;
  readonly approvedBy: string | null; readonly approvedAt: number | null;
}
export interface LegalNoticeEvaluationInput { readonly ownerId: string; readonly triggerKey: string; readonly triggeredAt: number; readonly now: number; }
export interface LegalNoticeEvaluation {
  readonly status: 'policy_disabled' | 'policy_unapproved' | 'not_applicable' | 'pending' | 'due' | 'overdue';
  readonly policyId: string; readonly jurisdictionCode: string; readonly deadlineAt: number | null;
  readonly recipientRefs: readonly string[]; readonly templateRef: string | null; readonly channels: readonly IncidentDeliveryChannel[];
}
/** OB-070: evaluate only an explicit, owner-approved legal notice policy. */
export function evaluateLegalNotice(policy: LegalNoticePolicy, input: LegalNoticeEvaluationInput): LegalNoticeEvaluation {
  identifier(policy.id, 'policy.id'); identifier(policy.ownerId, 'policy.ownerId');
  identifier(policy.jurisdictionCode, 'jurisdictionCode'); identifier(policy.triggerKey, 'triggerKey');
  identifier(input.ownerId, 'ownerId'); identifier(input.triggerKey, 'triggerKey');
  timestamp(input.triggeredAt, 'triggeredAt'); timestamp(input.now, 'now');
  if (policy.ownerId !== input.ownerId) throw new TypeError('legal notice policy owner mismatch');
  if (!policy.enabled) return legalNoticeResult(policy, 'policy_disabled', null);
  if (!policy.approvedBy || policy.approvedAt === null) return legalNoticeResult(policy, 'policy_unapproved', null);
  identifier(policy.approvedBy, 'approvedBy'); timestamp(policy.approvedAt, 'approvedAt');
  if (policy.approvedAt > input.now) throw new TypeError('approvedAt cannot be in the future');
  if (policy.triggerKey !== input.triggerKey) return legalNoticeResult(policy, 'not_applicable', null);
  positiveInteger(policy.deadlineMs, 'deadlineMs');
  if (!Array.isArray(policy.recipientRefs) || policy.recipientRefs.length === 0 || policy.recipientRefs.length > 100) throw new TypeError('recipientRefs must contain 1 to 100 owner-supplied references');
  policy.recipientRefs.forEach((value) => identifier(value, 'recipientRef'));
  identifier(policy.templateRef, 'templateRef');
  if (!Array.isArray(policy.channels) || policy.channels.length === 0) throw new TypeError('channels must be explicitly configured');
  const deadlineAt = input.triggeredAt + policy.deadlineMs;
  if (!Number.isSafeInteger(deadlineAt)) throw new RangeError('legal notice deadline exceeds safe timestamp range');
  return legalNoticeResult(policy, input.now > deadlineAt ? 'overdue' : input.now === deadlineAt ? 'due' : 'pending', deadlineAt);
}
function legalNoticeResult(policy: LegalNoticePolicy, status: LegalNoticeEvaluation['status'], deadlineAt: number | null): LegalNoticeEvaluation {
  const approved = policy.enabled && policy.approvedBy !== null && policy.approvedAt !== null;
  return { status, policyId: policy.id, jurisdictionCode: policy.jurisdictionCode, deadlineAt,
    recipientRefs: approved ? policy.recipientRefs : [], templateRef: approved ? policy.templateRef : null,
    channels: approved ? policy.channels : [] };
}

export type VendorSignalDisposition = 'outage' | 'degraded' | 'recovered';
export interface VendorDependencyBinding {
  readonly ownerId: string; readonly sourceId: string; readonly vendorKey: string; readonly dependencyKey: string;
  readonly affectedServiceKeys: readonly string[]; readonly signalMap: Readonly<Record<string, VendorSignalDisposition>>;
  readonly maxEventAgeMs: number; readonly enabled: boolean;
}
export interface VendorDependencyEvent {
  readonly ownerId: string; readonly sourceId: string; readonly vendorKey: string; readonly dependencyKey: string;
  readonly signal: string; readonly eventId: string; readonly detectedAt: number; readonly receivedAt: number;
  readonly signatureVerified: boolean;
}
export interface VendorDependencyEvaluation {
  readonly status: 'unconfigured' | 'owner_mismatch' | 'untrusted' | 'future_event' | 'stale_event' | 'unknown_signal' | 'accepted';
  readonly vendorKey: string | null; readonly dependencyKey: string | null; readonly disposition: VendorSignalDisposition | null;
  readonly affectedServiceKeys: readonly string[]; readonly externalEventId: string | null;
}
/** OB-071: map an authenticated vendor signal only through an explicit dependency binding. */
export function evaluateVendorDependencyEvent(binding: VendorDependencyBinding | null, event: VendorDependencyEvent): VendorDependencyEvaluation {
  identifier(event.ownerId, 'ownerId'); identifier(event.sourceId, 'sourceId');
  identifier(event.vendorKey, 'vendorKey'); identifier(event.dependencyKey, 'dependencyKey');
  identifier(event.signal, 'signal'); identifier(event.eventId, 'eventId');
  timestamp(event.detectedAt, 'detectedAt'); timestamp(event.receivedAt, 'receivedAt');
  if (!binding || !binding.enabled) return vendorResult('unconfigured');
  if (binding.ownerId !== event.ownerId || binding.sourceId !== event.sourceId ||
      binding.vendorKey !== event.vendorKey || binding.dependencyKey !== event.dependencyKey) return vendorResult('owner_mismatch');
  if (!event.signatureVerified) return vendorResult('untrusted');
  positiveInteger(binding.maxEventAgeMs, 'maxEventAgeMs');
  if (event.detectedAt > event.receivedAt) return vendorResult('future_event');
  if (event.receivedAt - event.detectedAt > binding.maxEventAgeMs) return vendorResult('stale_event');
  const disposition = binding.signalMap[event.signal];
  if (!disposition) return vendorResult('unknown_signal');
  if (!Array.isArray(binding.affectedServiceKeys) || binding.affectedServiceKeys.length === 0 || binding.affectedServiceKeys.length > 100) throw new TypeError('affectedServiceKeys must contain 1 to 100 configured service keys');
  binding.affectedServiceKeys.forEach((value) => identifier(value, 'affectedServiceKey'));
  return { status: 'accepted', vendorKey: binding.vendorKey, dependencyKey: binding.dependencyKey,
    disposition, affectedServiceKeys: [...new Set(binding.affectedServiceKeys)], externalEventId: event.eventId };
}
function vendorResult(status: Exclude<VendorDependencyEvaluation['status'], 'accepted'>): VendorDependencyEvaluation {
  return { status, vendorKey: null, dependencyKey: null, disposition: null, affectedServiceKeys: [], externalEventId: null };
}

export type CanonicalThirdPartyStatus = 'operational' | 'degraded' | 'outage' | 'maintenance';
export interface ThirdPartyStatusSource {
  readonly ownerId: string; readonly sourceId: string; readonly providerKey: string; readonly serviceKey: string;
  readonly statusMap: Readonly<Record<string, CanonicalThirdPartyStatus>>; readonly staleAfterMs: number; readonly enabled: boolean;
}
export interface ThirdPartyStatusSnapshot {
  readonly ownerId: string; readonly sourceId: string; readonly rawStatus: string;
  readonly observedAt: number; readonly receivedAt: number; readonly signatureVerified: boolean;
}
export interface ThirdPartyStatusEvaluation {
  readonly status: CanonicalThirdPartyStatus | 'unknown';
  readonly reason: 'source_disabled' | 'source_mismatch' | 'untrusted' | 'future_snapshot' | 'stale_snapshot' | 'unmapped_provider_status' | null;
  readonly providerKey: string | null; readonly serviceKey: string | null; readonly observedAt: number | null;
}
/** OB-072: normalize trusted status data; stale/missing/unmapped data is explicitly unknown. */
export function evaluateThirdPartyStatus(source: ThirdPartyStatusSource | null, snapshot: ThirdPartyStatusSnapshot): ThirdPartyStatusEvaluation {
  identifier(snapshot.ownerId, 'ownerId'); identifier(snapshot.sourceId, 'sourceId');
  if (!source || !source.enabled) return thirdPartyUnknown('source_disabled');
  if (source.ownerId !== snapshot.ownerId || source.sourceId !== snapshot.sourceId) return thirdPartyUnknown('source_mismatch');
  if (!snapshot.signatureVerified) return thirdPartyUnknown('untrusted');
  timestamp(snapshot.observedAt, 'observedAt'); timestamp(snapshot.receivedAt, 'receivedAt');
  if (snapshot.observedAt > snapshot.receivedAt) return thirdPartyUnknown('future_snapshot');
  positiveInteger(source.staleAfterMs, 'staleAfterMs');
  if (snapshot.receivedAt - snapshot.observedAt > source.staleAfterMs) return thirdPartyUnknown('stale_snapshot');
  const canonical = source.statusMap[snapshot.rawStatus];
  if (!canonical) return thirdPartyUnknown('unmapped_provider_status');
  return { status: canonical, reason: null, providerKey: source.providerKey, serviceKey: source.serviceKey, observedAt: snapshot.observedAt };
}
function thirdPartyUnknown(reason: Exclude<ThirdPartyStatusEvaluation['reason'], null>): ThirdPartyStatusEvaluation {
  return { status: 'unknown', reason, providerKey: null, serviceKey: null, observedAt: null };
}

export interface RecoveryVerificationPolicy {
  readonly ownerId: string; readonly serviceKey: string; readonly requiredCheckIds: readonly string[];
  readonly maxEvidenceAgeMs: number; readonly enabled: boolean; readonly approvedBy: string | null; readonly approvedAt: number | null;
}
export interface RecoveryEvidence {
  readonly ownerId: string; readonly serviceKey: string; readonly checkId: string; readonly evidenceId: string;
  readonly sourceId: string; readonly outcome: 'pass' | 'fail'; readonly observedAt: number;
  readonly signatureVerified: boolean; readonly readOnly: boolean;
}
export interface RecoveryVerificationResult {
  readonly status: 'policy_disabled' | 'policy_unapproved' | 'owner_mismatch' | 'unknown' | 'not_recovered' | 'recovered';
  readonly aiConfirmed: false; readonly serviceKey: string | null; readonly evaluatedCheckIds: readonly string[];
  readonly missingOrInvalidCheckIds: readonly string[]; readonly failedCheckIds: readonly string[]; readonly latestEvidenceAt: number | null;
}
/** OB-073: aggregate approved, fresh, signed read-only evidence; this is not AI confirmation. */
export function evaluateRecoveryEvidence(policy: RecoveryVerificationPolicy | null, ownerId: string, serviceKey: string,
  evidence: readonly RecoveryEvidence[], now: number): RecoveryVerificationResult {
  identifier(ownerId, 'ownerId'); identifier(serviceKey, 'serviceKey'); timestamp(now, 'now');
  if (!policy || !policy.enabled) return recoveryResult('policy_disabled');
  if (policy.ownerId !== ownerId || policy.serviceKey !== serviceKey) return recoveryResult('owner_mismatch');
  if (!policy.approvedBy || policy.approvedAt === null) return recoveryResult('policy_unapproved');
  identifier(policy.approvedBy, 'approvedBy'); timestamp(policy.approvedAt, 'approvedAt');
  if (policy.approvedAt > now) throw new TypeError('approvedAt cannot be in the future');
  positiveInteger(policy.maxEvidenceAgeMs, 'maxEvidenceAgeMs');
  if (!Array.isArray(policy.requiredCheckIds) || policy.requiredCheckIds.length === 0 || policy.requiredCheckIds.length > 50) throw new TypeError('requiredCheckIds must contain 1 to 50 approved checks');
  const required = [...new Set(policy.requiredCheckIds.map((value) => identifier(value, 'requiredCheckId')))];
  if (required.length !== policy.requiredCheckIds.length) throw new TypeError('requiredCheckIds must be unique');
  const evaluated: string[] = []; const invalid: string[] = []; const failed: string[] = []; const times: number[] = [];
  for (const checkId of required) {
    const candidates = evidence.filter((item) => item.ownerId === ownerId && item.serviceKey === serviceKey &&
      item.checkId === checkId && item.signatureVerified && item.readOnly &&
      Number.isSafeInteger(item.observedAt) && item.observedAt <= now).sort((a, b) => b.observedAt - a.observedAt);
    const latest = candidates[0];
    if (!latest || now - latest.observedAt > policy.maxEvidenceAgeMs) { invalid.push(checkId); continue; }
    identifier(latest.evidenceId, 'evidenceId'); identifier(latest.sourceId, 'sourceId');
    evaluated.push(checkId); times.push(latest.observedAt);
    if (latest.outcome === 'fail') failed.push(checkId);
  }
  const base = { aiConfirmed: false as const, serviceKey, evaluatedCheckIds: evaluated,
    missingOrInvalidCheckIds: invalid, failedCheckIds: failed, latestEvidenceAt: times.length > 0 ? Math.min(...times) : null };
  if (invalid.length > 0) return { ...base, status: 'unknown' };
  return { ...base, status: failed.length > 0 ? 'not_recovered' : 'recovered' };
}
function recoveryResult(status: RecoveryVerificationResult['status']): RecoveryVerificationResult {
  return { status, aiConfirmed: false, serviceKey: null, evaluatedCheckIds: [], missingOrInvalidCheckIds: [], failedCheckIds: [], latestEvidenceAt: null };
}

function identifier(value: string, field: string): string {
  if (typeof value !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(value)) throw new TypeError(field + ' must be a 1–128 character identifier');
  return value;
}
function timestamp(value: number, field: string): number {
  if (!Number.isSafeInteger(value) || value < 0) throw new TypeError(field + ' must be a non-negative safe integer timestamp');
  return value;
}
function positiveInteger(value: number, field: string): number {
  if (!Number.isSafeInteger(value) || value < 1) throw new TypeError(field + ' must be a positive safe integer');
  return value;
}
