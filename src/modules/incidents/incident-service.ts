import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { AppError } from '../../kernel/errors.ts';
import type { Clock } from '../../kernel/clock.ts';
import type { AutomaticIncidentResult, IncidentStore } from './store.ts';
import { defaultIncidentAlertPreferences, parseIncidentAlertPreferences, quietHoursEndAt, type IncidentAlertCreateInput, type IncidentAlertInbox, type IncidentAlertPreferences, type IncidentAlertRecord } from './alert-controls.ts';
import { calculateIncidentBlastRadius, estimateIncidentCustomerImpact, parseIncidentBlastRadiusInput, type IncidentBlastRadiusResult, type IncidentCustomerImpactEstimate } from './blast-radius.ts';
import type { CompleteRunbookStepInput, CreateIncidentActionItemInput, CreateRunbookInput, CreateRunbookFromLearningLoopInput, DeclareAutomaticIncidentInput, DeclareManualIncidentInput, IncidentActionItemMutationResult, IncidentActionItemRecord, IncidentAutoTrigger, IncidentEventRecord, IncidentLearningAlertCandidate, IncidentLearningLoopMutationResult, IncidentLearningLoopRecord, IncidentLearningTestCandidate, IncidentLifecycleMutationResult, IncidentMobileAction, IncidentMobileActionResult, IncidentMobileInbox, IncidentAnalyticsResult, IncidentMetric, IncidentPostmortemDraft, IncidentDrillMode, IncidentDrillRecord, CreateIncidentDrillInput, IncidentRecord, IncidentSecurityEvidenceSnapshot, IncidentSecurityModeView, IncidentReplayResult, IncidentPublicPostmortemRecord, IncidentPublicPostmortemView, PublishIncidentPostmortemInput, SimilarPastIncidentMatch, SimilarPastIncidentSearchResult, RunbookAuditEventRecord, RunbookExecutionMutationResult, RunbookExecutionRecord, RunbookRecord, RunbookStepDefinition } from './types.ts';

export type IncidentServiceResult = AutomaticIncidentResult;

function runbookText(value: unknown, field: string, min: number, max: number): string {
  if (typeof value !== 'string') throw new AppError(400, 'runbook_invalid', field + ' must be text.');
  const cleaned = value.trim();
  if (cleaned.length < min || cleaned.length > max) throw new AppError(400, 'runbook_invalid', field + ' must contain ' + min + ' to ' + max + ' characters.');
  return cleaned;
}
function runbookIdentifier(value: unknown, field: string): string {
  const cleaned = runbookText(value, field, 1, 128);
  if (!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(cleaned)) throw new AppError(400, 'runbook_invalid', field + ' contains unsupported characters.');
  return cleaned;
}
function runbookSteps(value: unknown): RunbookStepDefinition[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > 50) {
    throw new AppError(400, 'runbook_invalid', 'steps must contain between 1 and 50 ordered steps.');
  }
  return value.map((candidate, index) => {
    if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
      throw new AppError(400, 'runbook_invalid', 'Each step must be an object.');
    }
    const step = candidate as Record<string, unknown>;
    for (const key of Object.keys(step)) {
      if (key !== 'title' && key !== 'instructions') throw new AppError(400, 'runbook_invalid', 'Unknown step field: ' + key);
    }
    return {
      id: randomUUID(),
      position: index + 1,
      title: runbookText(step.title, 'step.title', 2, 160),
      instructions: runbookText(step.instructions, 'step.instructions', 2, 2000),
      confirmationRequired: true,
    };
  });
}

function cleanText(value: unknown, field: string, min: number, max: number): string {
  if (typeof value !== 'string') throw new AppError(400, 'incident_invalid', field + ' must be text.');
  const cleaned = value.trim();
  if (cleaned.length < min || cleaned.length > max) throw new AppError(400, 'incident_invalid', field + ' must contain ' + min + ' to ' + max + ' characters.');
  return cleaned;
}
function validIdentifier(value: unknown, field: string): string {
  const cleaned = cleanText(value, field, 1, 128);
  if (!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(cleaned)) throw new AppError(400, 'incident_invalid', field + ' contains unsupported characters.');
  return cleaned;
}
function incidentSearchTerms(incident: IncidentRecord): Set<string> {
  const text = [incident.title, incident.description, incident.source ?? ''].join(' ')
    .normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
  return new Set(text.match(/[\p{L}\p{N}]{3,}/gu) ?? []);
}

function validDescription(value: unknown): string {
  if (value === undefined) return '';
  if (typeof value !== 'string' || value.trim().length > 2000) throw new AppError(400, 'incident_invalid', 'description must not exceed 2000 characters.');
  return value.trim();
}

function mobileActionsFor(status: IncidentRecord['status']): IncidentMobileAction[] {
  if (status === 'open') return ['acknowledge', 'resolve'];
  if (status === 'acknowledged') return ['resolve'];
  return [];
}

export class IncidentService {
  private readonly store: IncidentStore;
  private readonly clock: Clock;
  private readonly automaticTriggers: readonly IncidentAutoTrigger[];

  constructor(store: IncidentStore, clock: Clock, automaticTriggers: readonly IncidentAutoTrigger[] = []) {
    this.store = store;
    this.clock = clock;
    this.automaticTriggers = automaticTriggers;
  }

  async declareManual(ownerId: string, input: DeclareManualIncidentInput): Promise<IncidentRecord> {
    const title = cleanText(input.title, 'title', 2, 160);
    const description = validDescription(input.description);
    const now = this.clock();
    const incident: IncidentRecord = {
      id: randomUUID(), ownerId, title, description, origin: 'manual', status: 'open',
      source: null, dedupeKey: null, createdBy: ownerId, createdAt: now, updatedAt: now,
    };
    const event: IncidentEventRecord = {
      id: randomUUID(), incidentId: incident.id, ownerId, eventType: 'incident.declared',
      actorKind: 'user', actorId: ownerId, source: null, externalEventId: null,
      payload: { origin: 'manual', title, description }, occurredAt: now, createdAt: now,
    };
    return this.store.createManual(incident, event);
  }

  async declareAutomatically(ownerId: string, input: DeclareAutomaticIncidentInput): Promise<IncidentServiceResult> {
    if (this.automaticTriggers.length === 0) {
      throw new AppError(503, 'incident_automatic_disabled', 'Automatic incident declaration is disabled until an exact source/signal trigger is configured.');
    }
    const source = validIdentifier(input.source, 'source');
    const signal = validIdentifier(input.signal, 'signal');
    if (!this.automaticTriggers.some((rule) => rule.source === source && rule.signal === signal)) {
      throw new AppError(403, 'incident_trigger_not_configured', 'This source/signal pair is not enabled for automatic incident declaration.');
    }
    const eventId = validIdentifier(input.eventId, 'eventId');
    const dedupeKey = input.dedupeKey === undefined ? null : validIdentifier(input.dedupeKey, 'dedupeKey');
    const title = cleanText(input.title, 'title', 2, 160);
    const description = validDescription(input.description);
    const now = this.clock();
    const detectedAt = input.detectedAt;
    if (detectedAt !== undefined && (!Number.isSafeInteger(detectedAt) || detectedAt < 0 || detectedAt > now)) {
      throw new AppError(400, 'incident_monitor_timestamp_invalid', 'detectedAt must be a non-negative Unix-millisecond timestamp no later than server time.');
    }
    const incident: IncidentRecord = {
      id: randomUUID(), ownerId, title, description, origin: 'automatic', status: 'open',
      source, dedupeKey, createdBy: ownerId, createdAt: now, updatedAt: now,
    };
    const event: IncidentEventRecord = {
      id: randomUUID(), incidentId: incident.id, ownerId, eventType: 'incident.declared',
      actorKind: 'system', actorId: source, source, externalEventId: eventId,
      payload: { source, signal, eventId, dedupeKey, title, description, ...(detectedAt === undefined ? {} : { detectedAt }) },
      occurredAt: now, createdAt: now,
    };
    const preferences = await this.getAlertPreferences(ownerId);
    const alertInput: IncidentAlertCreateInput = {
      id: event.id, ownerId, incidentId: incident.id, source, signal, eventId,
      occurredAt: now,
      availableAt: quietHoursEndAt(now, preferences.quietHours),
      repeatIntervalMs: preferences.minimumRepeatIntervalMinutes * 60_000,
    };
    return this.store.declareAutomatic(incident, event, alertInput);
  }

  async transition(ownerId: string, incidentId: string, status: 'acknowledged' | 'resolved'): Promise<IncidentLifecycleMutationResult> {
    const current = await this.get(ownerId, incidentId);
    if (current.status === status) return { incident: current, changed: false };
    if (current.status === 'resolved' || (status === 'acknowledged' && current.status !== 'open')) throw new AppError(409, 'incident_transition_conflict', 'A resolved incident cannot be acknowledged or changed again.');
    const now = Math.max(this.clock(), current.updatedAt, current.createdAt);
    const event: IncidentEventRecord = { id: randomUUID(), incidentId: current.id, ownerId, eventType: status === 'acknowledged' ? 'incident.acknowledged' : 'incident.resolved', actorKind: 'user', actorId: ownerId, source: null, externalEventId: null, payload: { previousStatus: current.status, status }, occurredAt: now, createdAt: now };
    const result = await this.store.transition(ownerId, current.id, status, event);
    if (result) return result;
    const latest = await this.get(ownerId, current.id);
    if (latest.status === status) return { incident: latest, changed: false };
    throw new AppError(409, 'incident_transition_conflict', 'The incident changed concurrently; refresh its current state and retry.');
  }
  async analytics(ownerId: string): Promise<IncidentAnalyticsResult> {
    const [incidentRows, events] = await Promise.all([this.store.listByOwner(ownerId, 1001), this.store.listEventsByOwner(ownerId, 5001)]);
    const incidents = incidentRows.slice(0, 1000);
    const eventRowsByIncident = new Map<string, IncidentEventRecord[]>();
    for (const e of events) { const rows = eventRowsByIncident.get(e.incidentId) ?? []; rows.push(e); eventRowsByIncident.set(e.incidentId, rows); }
    const fingerprintFor = (i: IncidentRecord): string => { const title = i.title.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim(); return i.source && i.dedupeKey ? 'source:' + i.source + ':' + i.dedupeKey : 'title:' + title; };
    const counts = new Map<string, number>();
    for (const i of incidents) { const k=fingerprintFor(i); counts.set(k,(counts.get(k)??0)+1); }
    const metrics: IncidentMetric[] = incidents.map((i) => {
      const rows=(eventRowsByIncident.get(i.id)??[]).sort((a,b)=>a.occurredAt-b.occurredAt||a.createdAt-b.createdAt);
      const ack=rows.find(e=>e.eventType==='incident.acknowledged')?.occurredAt??null;
      const resolved=rows.find(e=>e.eventType==='incident.resolved')?.occurredAt??null;
      const detection=rows.find(e=>e.eventType==='incident.declared'&&typeof e.payload.detectedAt==='number'&&Number.isSafeInteger(e.payload.detectedAt)&&e.payload.detectedAt<=e.createdAt);
      const detectedAt=detection&&typeof detection.payload.detectedAt==='number'?detection.payload.detectedAt:null;
      const detectionSource=detectedAt===null?null:detection?.source??null;
      const timeToDetectMs=detectedAt===null?null:Math.max(0,(detection?.createdAt??i.createdAt)-detectedAt);
      return {incidentId:i.id,title:i.title,status:i.status,createdAt:i.createdAt,detectedAt,detectionSource,acknowledgedAt:ack,resolvedAt:resolved,timeToDetectMs,timeToDetectUnavailableReason:detectedAt===null?'source_outage_start_time_not_recorded':null,timeToAcknowledgeMs:ack===null?null:Math.max(0,ack-i.createdAt),timeToResolveMs:resolved===null?null:Math.max(0,resolved-i.createdAt),recurrenceCount:counts.get(fingerprintFor(i))??1};
    });
    const avg=(values:readonly(number|null)[]):number|null=>{const v=values.filter((x):x is number=>x!==null);return v.length?Math.round(v.reduce((a,b)=>a+b,0)/v.length):null;};
    return {generatedAt:this.clock(),coverage:{incidentLimit:1000,incidentsTruncated:incidentRows.length>1000,eventLimit:5000,eventsTruncated:events.length>5000},incidentCount:metrics.length,acknowledgedCount:metrics.filter(x=>x.acknowledgedAt!==null).length,resolvedCount:metrics.filter(x=>x.resolvedAt!==null).length,recurrentIncidentCount:metrics.filter(x=>x.recurrenceCount>1).length,averageTimeToAcknowledgeMs:avg(metrics.map(x=>x.timeToAcknowledgeMs)),averageTimeToResolveMs:avg(metrics.map(x=>x.timeToResolveMs)),incidents:metrics};
  }
  async list(ownerId: string): Promise<IncidentRecord[]> {
    return this.store.listByOwner(ownerId, 100);
  }

  /** OB-067 - a compact, bounded inbox containing only incidents that still need a response. */
  async mobileInbox(ownerId: string): Promise<IncidentMobileInbox> {
    const sourceRows = await this.store.listByOwner(ownerId, 101);
    const activeRows = sourceRows.filter((incident) => incident.status !== 'resolved');
    return {
      generatedAt: this.clock(),
      limit: 50,
      truncated: sourceRows.length > 100 || activeRows.length > 50,
      incidents: activeRows.slice(0, 50).map((incident) => ({
        id: incident.id,
        title: incident.title,
        description: incident.description,
        origin: incident.origin,
        status: incident.status,
        source: incident.source,
        createdAt: incident.createdAt,
        updatedAt: incident.updatedAt,
        availableActions: mobileActionsFor(incident.status),
      })),
    };
  }

  /** OB-067 - one-tap actions reuse the same atomic, audited lifecycle transition as desktop callers. */
  async mobileAction(ownerId: string, incidentId: string, action: unknown): Promise<IncidentMobileActionResult> {
    if (action !== 'acknowledge' && action !== 'resolve') {
      throw new AppError(400, 'incident_mobile_action_invalid', 'action must be acknowledge or resolve.');
    }
    const result = await this.transition(ownerId, incidentId, action === 'acknowledge' ? 'acknowledged' : 'resolved');
    return {
      action,
      incident: result.incident,
      changed: result.changed,
      availableActions: mobileActionsFor(result.incident.status),
    };
  }

  async getAlertPreferences(ownerId: string): Promise<IncidentAlertPreferences> {
    return (await this.store.getAlertPreferences(ownerId)) ?? defaultIncidentAlertPreferences(ownerId);
  }

  async updateAlertPreferences(ownerId: string, input: unknown): Promise<IncidentAlertPreferences> {
    return this.store.saveAlertPreferences(parseIncidentAlertPreferences(ownerId, input, this.clock()));
  }

  async listAlerts(ownerId: string): Promise<IncidentAlertInbox> {
    const now = this.clock();
    const rows = await this.store.listAlertsByOwner(ownerId, 101);
    return {
      generatedAt: now,
      limit: 100,
      truncated: rows.length > 100,
      alerts: rows.slice(0, 100).map((alert) => ({
        ...alert,
        deliveryState: alert.status === 'read' ? 'read' : alert.availableAt <= now ? 'available' : 'deferred',
      })),
    };
  }

  async markAlertRead(ownerId: string, alertId: string): Promise<{ alert: IncidentAlertRecord; changed: boolean }> {
    const now = this.clock();
    const result = await this.store.markAlertRead(ownerId, validIdentifier(alertId, 'alertId'), now);
    if (!result) throw new AppError(404, 'incident_alert_not_found', 'Alert not found.');
    if (!result.changed && result.alert.status === 'pending' && result.alert.availableAt > now) {
      throw new AppError(409, 'incident_alert_deferred', 'This alert is deferred until its quiet-hours or repeat interval ends.');
    }
    return result;
  }

  async searchSimilarPastIncidents(ownerId: string, incidentId: string): Promise<SimilarPastIncidentSearchResult> {
    const source = await this.get(ownerId, incidentId);
    const candidates = await this.store.listBefore(ownerId, source.createdAt, 1001);
    const searched = candidates.slice(0, 1000);
    const sourceTerms = incidentSearchTerms(source);
    const matches: SimilarPastIncidentMatch[] = [];
    for (const candidate of searched) {
      const candidateTerms = incidentSearchTerms(candidate);
      const matchingTerms = [...sourceTerms].filter((term) => candidateTerms.has(term)).sort();
      if (matchingTerms.length === 0) continue;
      const unionSize = new Set([...sourceTerms, ...candidateTerms]).size;
      if (unionSize === 0) continue;
      matches.push({
        id: candidate.id,
        title: candidate.title,
        description: candidate.description,
        origin: candidate.origin,
        source: candidate.source,
        createdAt: candidate.createdAt,
        similarityScore: Number((matchingTerms.length / unionSize).toFixed(4)),
        matchingTerms,
      });
    }
    matches.sort((a, b) => b.similarityScore - a.similarityScore || b.createdAt - a.createdAt || a.id.localeCompare(b.id));
    return {
      sourceIncidentId: source.id,
      method: 'token-jaccard-v1',
      searchedIncidentCount: searched.length,
      historyTruncated: candidates.length > 1000,
      matches: matches.slice(0, 20),
    };
  }

  async blastRadius(ownerId: string, value: unknown): Promise<IncidentBlastRadiusResult> {
    const input = parseIncidentBlastRadiusInput(value);
    await this.get(ownerId, input.incidentId);
    return calculateIncidentBlastRadius(input, this.clock());
  }

  async estimateCustomerImpact(ownerId: string, value: unknown): Promise<IncidentCustomerImpactEstimate> {
    const input = parseIncidentBlastRadiusInput(value);
    await this.get(ownerId, input.incidentId);
    return estimateIncidentCustomerImpact(input, this.clock());
  }

  async get(ownerId: string, incidentId: string): Promise<IncidentRecord> {
    const id = validIdentifier(incidentId, 'incidentId');
    const incident = await this.store.get(ownerId, id);
    if (!incident) throw new AppError(404, 'incident_not_found', 'Incident not found.');
    return incident;
  }

  /**
   * OB-074: project persisted incident events into a deterministic, read-only replay.
   * No commands are executed and the event stream is never modified.
   */
  async replay(ownerId: string, incidentId: string): Promise<IncidentReplayResult> {
    const incident = await this.get(ownerId, incidentId);
    const fetched = await this.store.listEvents(ownerId, incident.id, 501);
    const truncated = fetched.length > 500;
    const events = fetched.slice(0, 500);
    const firstAt = events[0]?.occurredAt ?? incident.createdAt;
    const lastAt = events[events.length - 1]?.occurredAt ?? firstAt;
    let status: IncidentRecord['status'] = 'open';
    const frames = events.map((event, index) => {
      if (event.eventType === 'incident.acknowledged') status = 'acknowledged';
      else if (event.eventType === 'incident.resolved') status = 'resolved';
      const previousAt = index === 0 ? firstAt : events[index - 1]!.occurredAt;
      return {
        sequence: index + 1,
        elapsedMsFromStart: Math.max(0, event.occurredAt - firstAt),
        gapMsFromPrevious: index === 0 ? 0 : Math.max(0, event.occurredAt - previousAt),
        statusAfter: status,
        event,
      };
    });
    return {
      schemaVersion: 1,
      incident: { id: incident.id, title: incident.title, origin: incident.origin, createdAt: incident.createdAt },
      generatedAt: this.clock(),
      eventLimit: 500,
      truncated,
      durationMs: Math.max(0, lastAt - firstAt),
      frames,
    };
  }

  /**
   * OB-069: turn on security mode and seal a point-in-time evidence package.
   * The current incident model is owner-scoped; this does not create collaborator roles
   * or grant access to anyone beyond the existing owner.
   */
  async enableSecurityMode(ownerId: string, incidentId: string): Promise<IncidentSecurityModeView> {
    const incident = await this.get(ownerId, incidentId);
    const existing = await this.getSecurityMode(ownerId, incident.id);
    if (existing.enabled) return existing;

    const evidenceEvents = await this.store.listEvents(ownerId, incident.id, 501);
    if (evidenceEvents.length > 500) {
      throw new AppError(409, 'incident_security_evidence_limit_exceeded',
        'This incident exceeds the 500-event evidence snapshot limit. No partial security snapshot was created.');
    }
    const snapshot: IncidentSecurityEvidenceSnapshot = {
      schemaVersion: 1,
      incident,
      events: evidenceEvents,
    };
    const evidenceSha256 = createHash('sha256').update(JSON.stringify(snapshot)).digest('hex');
    const enabledAt = Math.max(this.clock(), incident.updatedAt);
    const event: IncidentEventRecord = {
      id: randomUUID(),
      incidentId: incident.id,
      ownerId,
      eventType: 'incident.security_mode.enabled',
      actorKind: 'user',
      actorId: ownerId,
      source: null,
      externalEventId: null,
      payload: {
        schemaVersion: 1,
        visibility: 'owner_only',
        enabledAt,
        enabledBy: ownerId,
        evidenceEventCount: evidenceEvents.length,
        evidenceEventIds: evidenceEvents.map((item) => item.id),
        evidenceSha256,
        evidenceSnapshot: snapshot,
      },
      occurredAt: enabledAt,
      createdAt: enabledAt,
    };
    await this.store.enableSecurityMode(event);
    return this.getSecurityMode(ownerId, incident.id);
  }

  /** Verify the digest before returning sealed evidence; corrupted snapshots fail closed. */
  async getSecurityMode(ownerId: string, incidentId: string): Promise<IncidentSecurityModeView> {
    const incident = await this.get(ownerId, incidentId);
    const events = await this.store.listEvents(ownerId, incident.id, 501);
    const activation = events.find((item) => item.eventType === 'incident.security_mode.enabled');
    if (!activation) {
      return {
        incidentId: incident.id, enabled: false, visibility: 'owner_only',
        enabledAt: null, enabledBy: null, evidenceEventCount: 0,
        evidenceSha256: null, evidenceSnapshot: null, integrity: 'not_enabled',
      };
    }

    const payload = activation.payload;
    const raw = payload.evidenceSnapshot;
    const snapshot = raw && typeof raw === 'object' && !Array.isArray(raw)
      ? raw as IncidentSecurityEvidenceSnapshot
      : null;
    const eventIds = payload.evidenceEventIds;
    const structurallyValid = snapshot !== null &&
      snapshot.schemaVersion === 1 &&
      snapshot.incident?.id === incident.id &&
      snapshot.incident.ownerId === ownerId &&
      Array.isArray(snapshot.events) &&
      snapshot.events.length <= 500 &&
      snapshot.events.every((item) => item && item.incidentId === incident.id && item.ownerId === ownerId) &&
      Array.isArray(eventIds) &&
      eventIds.length === snapshot.events.length &&
      eventIds.every((id, index) => typeof id === 'string' && id === snapshot.events[index]?.id);
    const digest = typeof payload.evidenceSha256 === 'string' && /^[0-9a-f]{64}$/.test(payload.evidenceSha256)
      ? payload.evidenceSha256
      : null;
    const actual = structurallyValid && snapshot !== null
      ? createHash('sha256').update(JSON.stringify(snapshot)).digest('hex')
      : null;
    const integrity = digest !== null && actual === digest ? 'verified' : 'invalid';
    return {
      incidentId: incident.id,
      enabled: true,
      visibility: 'owner_only',
      enabledAt: typeof payload.enabledAt === 'number' ? payload.enabledAt : activation.occurredAt,
      enabledBy: typeof payload.enabledBy === 'string' ? payload.enabledBy : activation.actorId,
      evidenceEventCount: typeof payload.evidenceEventCount === 'number' ? payload.evidenceEventCount : -1,
      evidenceSha256: digest,
      evidenceSnapshot: integrity === 'verified' ? snapshot : null,
      integrity,
    };
  }

  async listEvents(ownerId: string, incidentId: string): Promise<IncidentEventRecord[]> {
    return (await this.timeline(ownerId, incidentId)).timeline;
  }

  /** Read-only timeline projection; every entry is an existing immutable incident event. */
  async timeline(ownerId: string, incidentId: string): Promise<{ incident: IncidentRecord; timeline: IncidentEventRecord[] }> {
    const incident = await this.get(ownerId, incidentId);
    const timeline = await this.store.listEvents(ownerId, incident.id, 500);
    return { incident, timeline };
  }

  /** Build a reviewable postmortem draft without asserting facts absent from the event stream. */
  /**
   * OB-075: this owner-authenticated call is the explicit publication approval.
   * Only owner-authored text is made public; internal timeline and evidence are excluded.
   */
  async publishPostmortem(ownerId: string, input: PublishIncidentPostmortemInput): Promise<{
    publicationId: string; publicToken: string; publicPath: string; publishedAt: number;
  }> {
    const incident = await this.get(ownerId, input.incidentId);
    const title = cleanText(input.title, 'title', 2, 160);
    const summary = cleanText(input.summary, 'summary', 5, 2000);
    const rootCause = cleanText(input.rootCause, 'rootCause', 5, 5000);
    const impact = cleanText(input.impact, 'impact', 5, 5000);
    const publishedAt = Math.max(this.clock(), incident.updatedAt + 1);
    const publicToken = randomBytes(32).toString('base64url');
    const tokenHash = createHash('sha256').update(publicToken).digest('hex');
    const record: IncidentPublicPostmortemRecord = {
      id: randomUUID(), ownerId, incidentId: incident.id, tokenHash,
      title, summary, rootCause, impact, publishedAt, revokedAt: null,
    };
    const contentSha256 = createHash('sha256')
      .update(JSON.stringify({ title, summary, rootCause, impact }))
      .digest('hex');
    const event: IncidentEventRecord = {
      id: randomUUID(), incidentId: incident.id, ownerId,
      eventType: 'incident.postmortem.published',
      actorKind: 'user', actorId: ownerId, source: null, externalEventId: null,
      payload: { publicationId: record.id, contentSha256, approvedBy: ownerId },
      occurredAt: publishedAt, createdAt: publishedAt,
    };
    const created = await this.store.createPublicPostmortem(record, event);
    if (!created) {
      throw new AppError(409, 'incident_postmortem_publication_conflict',
        'An active public postmortem already exists for this incident. Revoke it before publishing a replacement.');
    }
    return {
      publicationId: created.id,
      publicToken,
      publicPath: '/v1/public/postmortems/get',
      publishedAt: created.publishedAt,
    };
  }

  async getPublicPostmortem(publicToken: string): Promise<IncidentPublicPostmortemView | null> {
    if (typeof publicToken !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(publicToken)) return null;
    const tokenHash = createHash('sha256').update(publicToken).digest('hex');
    const record = await this.store.getPublicPostmortemByTokenHash(tokenHash);
    if (!record || record.revokedAt !== null) return null;
    return {
      title: record.title,
      summary: record.summary,
      rootCause: record.rootCause,
      impact: record.impact,
      publishedAt: record.publishedAt,
    };
  }

  async revokePublicPostmortem(ownerId: string, publicationId: string): Promise<{
    publicationId: string; revoked: boolean; revokedAt: number | null;
  }> {
    const id = validIdentifier(publicationId, 'publicationId');
    const record = await this.store.revokePublicPostmortem(ownerId, id, this.clock(), randomUUID());
    if (!record) throw new AppError(404, 'incident_postmortem_publication_not_found', 'Public postmortem publication not found.');
    return { publicationId: record.id, revoked: record.revokedAt !== null, revokedAt: record.revokedAt };
  }

  async draftPostmortem(ownerId: string, incidentId: string): Promise<IncidentPostmortemDraft> {
    const { incident, timeline } = await this.timeline(ownerId, incidentId);
    const entries = timeline.map((event) => {
      const payloadTitle = event.payload.title;
      const payloadSignal = event.payload.signal;
      const payloadDescription = event.payload.description;
      const title = typeof payloadTitle === 'string' && payloadTitle.trim() !== '' ? payloadTitle.trim() : event.eventType;
      const signal = typeof payloadSignal === 'string' && payloadSignal.trim() !== '' ? 'Signal: ' + payloadSignal.trim() : null;
      const description = typeof payloadDescription === 'string' && payloadDescription.trim() !== '' ? payloadDescription.trim() : null;
      const summary = [title, signal, description].filter((part): part is string => part !== null).join(' — ');
      return {
        eventId: event.id,
        eventType: event.eventType,
        actorKind: event.actorKind,
        actorId: event.actorId,
        source: event.source,
        externalEventId: event.externalEventId,
        occurredAt: event.occurredAt,
        summary,
      };
    });
    const evidenceEventIds = timeline.map((event) => event.id);
    return {
      incident: {
        id: incident.id, title: incident.title, description: incident.description,
        origin: incident.origin, createdAt: incident.createdAt,
      },
      status: 'draft',
      generatedAt: this.clock(),
      rootCause: { status: 'needs_review', text: null, evidenceEventIds: [] },
      impact: { status: 'needs_review', text: null, evidenceEventIds: [] },
      timeline: entries,
      evidenceEventIds,
      reviewRequired: ['rootCause', 'impact'],
    };
  }

  async createActionItem(ownerId: string, input: CreateIncidentActionItemInput): Promise<IncidentActionItemRecord> {
    const incidentId = validIdentifier(input.incidentId, 'incidentId');
    const incident = await this.get(ownerId, incidentId);
    const title = cleanText(input.title, 'title', 2, 160);
    const description = validDescription(input.description);
    const now = this.clock();
    const item: IncidentActionItemRecord = {
      id: randomUUID(), incidentId: incident.id, ownerId, title, description,
      status: 'open', createdBy: ownerId, createdAt: now, updatedAt: now,
      completedBy: null, completedAt: null,
    };
    const event: IncidentEventRecord = {
      id: randomUUID(), incidentId: incident.id, ownerId, eventType: 'incident.action_item.created',
      actorKind: 'user', actorId: ownerId, source: null, externalEventId: null,
      payload: { actionItemId: item.id, title, description }, occurredAt: now, createdAt: now,
    };
    const created = await this.store.createActionItem(item, event);
    if (!created) throw new AppError(404, 'incident_not_found', 'Incident not found.');
    return created;
  }

  async listActionItems(ownerId: string, incidentId: string): Promise<IncidentActionItemRecord[]> {
    const incident = await this.get(ownerId, incidentId);
    return this.store.listActionItems(ownerId, incident.id, 500);
  }

  async completeActionItem(ownerId: string, actionItemId: string): Promise<IncidentActionItemMutationResult> {
    const id = validIdentifier(actionItemId, 'actionItemId');
    const current = await this.store.getActionItem(ownerId, id);
    if (!current) throw new AppError(404, 'incident_action_item_not_found', 'Action item not found.');
    const now = this.clock();
    const event: IncidentEventRecord = {
      id: randomUUID(), incidentId: current.incidentId, ownerId, eventType: 'incident.action_item.completed',
      actorKind: 'user', actorId: ownerId, source: null, externalEventId: null,
      payload: { actionItemId: current.id, title: current.title }, occurredAt: now, createdAt: now,
    };
    const result = await this.store.completeActionItem(ownerId, id, event);
    if (!result) throw new AppError(404, 'incident_action_item_not_found', 'Action item not found.');
    return result;
  }


  /** Build an idempotent, evidence-linked learning snapshot. Suggestions remain drafts until the owner reviews them. */
  async generateLearningLoop(ownerId: string, incidentId: string): Promise<IncidentLearningLoopMutationResult> {
    const incident = await this.get(ownerId, incidentId);
    const [allEvents, actionItems] = await Promise.all([
      this.store.listEvents(ownerId, incident.id, 500),
      this.store.listActionItems(ownerId, incident.id, 500),
    ]);
    // A generated event is an audit record for the loop, not new incident evidence.
    const evidenceEvents = allEvents.filter((event) => event.eventType !== 'incident.learning.generated');
    const evidenceEventIds = evidenceEvents.map((event) => event.id);
    const fingerprint = createHash('sha256').update(JSON.stringify({
      evidenceEventIds,
      actionItems: actionItems.map((item) => ({
        id: item.id, title: item.title, description: item.description,
        status: item.status, updatedAt: item.updatedAt,
      })),
    })).digest('hex');

    const testGroups = new Map<string, {
      title: string; given: string; when: string; then: string; evidenceEventIds: string[];
    }>();
    for (const event of evidenceEvents) {
      const signal = typeof event.payload.signal === 'string' ? event.payload.signal.trim() : '';
      let key: string;
      let candidate: { title: string; given: string; when: string; then: string };
      if (event.source && signal) {
        key = 'signal:' + event.source + ':' + signal;
        candidate = {
          title: 'Regression test: duplicate ' + event.source + '/' + signal + ' delivery',
          given: 'A previously accepted event from source "' + event.source + '" with signal "' + signal + '" and a stable external event ID.',
          when: 'The same source and external event ID are delivered again.',
          then: 'The existing incident is returned and no duplicate incident event is appended.',
        };
      } else if (event.eventType === 'incident.action_item.completed') {
        key = 'action-item-completion';
        candidate = {
          title: 'Regression test: action-item completion is idempotent',
          given: 'An action item linked to this incident has already been completed.',
          when: 'The same action item is completed again.',
          then: 'The completed state is returned without appending a second completion event.',
        };
      } else if (event.eventType === 'incident.action_item.created') {
        key = 'action-item-owner-scope';
        candidate = {
          title: 'Regression test: action items remain owner-scoped',
          given: 'An action item is linked to this incident and its owner.',
          when: 'A different account attempts to read the action item.',
          then: 'The other account cannot read the action item or its incident.',
        };
      } else if (event.eventType === 'incident.declared') {
        key = 'manual-declaration';
        candidate = {
          title: 'Regression test: incident declaration is auditable',
          given: 'An authenticated owner submits a valid manual incident declaration.',
          when: 'The owner reads the incident and its timeline.',
          then: 'The incident and its immutable declaration event are returned consistently.',
        };
      } else {
        key = 'event:' + event.eventType;
        candidate = {
          title: 'Regression test: preserve ' + event.eventType,
          given: 'The incident has recorded evidence of event type "' + event.eventType + '".',
          when: 'The incident timeline is read by its owner.',
          then: 'The same event remains visible and its source record is not mutated.',
        };
      }
      const existing = testGroups.get(key);
      if (existing) existing.evidenceEventIds.push(event.id);
      else testGroups.set(key, { ...candidate, evidenceEventIds: [event.id] });
    }
    const tests: IncidentLearningTestCandidate[] = [...testGroups.values()].map((candidate) => ({
      id: randomUUID(), ...candidate, status: 'draft', requiresCodeBinding: true,
    }));

    const alertGroups = new Map<string, { source: string; signal: string; evidenceEventIds: string[] }>();
    for (const event of evidenceEvents) {
      const signal = typeof event.payload.signal === 'string' ? event.payload.signal.trim() : '';
      if (!event.source || !signal) continue;
      const key = event.source + ':' + signal;
      const existing = alertGroups.get(key);
      if (existing) existing.evidenceEventIds.push(event.id);
      else alertGroups.set(key, { source: event.source, signal, evidenceEventIds: [event.id] });
    }
    const alerts: IncidentLearningAlertCandidate[] = alertGroups.size > 0
      ? [...alertGroups.values()].map((candidate) => ({
        id: randomUUID(),
        title: 'Review alert for ' + candidate.source + '/' + candidate.signal,
        source: candidate.source,
        signal: candidate.signal,
        match: 'exact_source_signal',
        threshold: null,
        enabled: false,
        status: 'draft',
        evidenceEventIds: candidate.evidenceEventIds,
        requiresOwnerInput: ['threshold', 'notification_routing'],
      }))
      : [{
        id: randomUUID(),
        title: 'Define alert coverage for ' + incident.title,
        source: null,
        signal: null,
        match: 'needs_owner_input',
        threshold: null,
        enabled: false,
        status: 'draft',
        evidenceEventIds,
        requiresOwnerInput: ['source', 'signal', 'threshold', 'notification_routing'],
      }];

    const runbookActionItems = actionItems.map((item) => ({
      id: item.id, title: item.title, description: item.description, status: item.status,
    }));
    const context = [incident.title, incident.description].filter((part) => part.trim() !== '').join('\n');
    const runbookUpdates = [{
      id: randomUUID(),
      title: 'Runbook update draft: ' + incident.title,
      context,
      evidenceEventIds,
      actionItems: runbookActionItems,
      status: 'draft' as const,
      published: false as const,
      requiresOwnerReview: true as const,
      requiresOwnerInput: runbookActionItems.length === 0
        ? ['verified_recovery_steps']
        : ['review_action_items_as_runbook_steps'],
    }];

    const generatedAt = this.clock();
    const draft: IncidentLearningLoopRecord = {
      id: randomUUID(), incidentId: incident.id, ownerId, revision: 1, fingerprint,
      evidenceEventIds, tests, alerts, runbookUpdates, generatedAt,
    };
    const event: IncidentEventRecord = {
      id: randomUUID(), incidentId: incident.id, ownerId, eventType: 'incident.learning.generated',
      actorKind: 'system', actorId: 'incident-learning', source: null, externalEventId: null,
      payload: {
        learningLoopId: draft.id, fingerprint, evidenceEventIds,
        testCount: tests.length, alertCount: alerts.length, runbookUpdateCount: runbookUpdates.length,
      },
      occurredAt: generatedAt, createdAt: generatedAt,
    };
    const result = await this.store.createLearningLoop(draft, event);
    if (!result) throw new AppError(404, 'incident_not_found', 'Incident not found.');
    return result;
  }

  async getLearningLoop(ownerId: string, incidentId: string): Promise<IncidentLearningLoopRecord> {
    const incident = await this.get(ownerId, incidentId);
    const learningLoop = await this.store.getLearningLoop(ownerId, incident.id);
    if (!learningLoop) throw new AppError(404, 'incident_learning_loop_not_found', 'No learning loop has been generated for this incident.');
    return learningLoop;
  }



  async createRunbook(ownerId: string, input: CreateRunbookInput): Promise<RunbookRecord> {
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new AppError(400, 'runbook_invalid', 'A runbook object is required.');
    const fields = input as unknown as Record<string, unknown>;
    for (const key of Object.keys(fields)) {
      if (!['title', 'description', 'steps', 'sourceIncidentId'].includes(key)) throw new AppError(400, 'runbook_invalid', 'Unknown runbook field: ' + key);
    }
    if (typeof fields.description === 'string' && fields.description.startsWith('FORGE_DRILL_V1:')) throw new AppError(400, 'runbook_invalid', 'The drill metadata namespace is reserved. Use the incident drill API.');
    return this.createRunbookRecord(ownerId, {
      title: fields.title,
      description: fields.description,
      steps: fields.steps,
      sourceIncidentId: fields.sourceIncidentId,
    }, null, null);
  }

  async createRunbookFromLearningLoop(ownerId: string, input: CreateRunbookFromLearningLoopInput): Promise<RunbookRecord> {
    const incidentId = runbookIdentifier(input.incidentId, 'incidentId');
    const runbookUpdateId = runbookIdentifier(input.runbookUpdateId, 'runbookUpdateId');
    const loop = await this.getLearningLoop(ownerId, incidentId);
    const update = loop.runbookUpdates.find((item) => item.id === runbookUpdateId);
    if (!update) throw new AppError(404, 'runbook_learning_update_not_found', 'The learning-loop runbook update was not found.');
    const actionableItems = update.actionItems.filter((item) => item.status === 'open');
    if (actionableItems.length === 0) {
      throw new AppError(409, 'runbook_steps_required', 'The learning-loop draft has no open action items to turn into steps. Supply verified recovery steps in a new runbook instead.');
    }
    return this.createRunbookRecord(ownerId, {
      title: update.title.replace(/^Runbook update draft:\s*/i, ''),
      description: update.context,
      sourceIncidentId: incidentId,
      steps: actionableItems.map((item) => ({
        title: item.title,
        instructions: item.description.trim() || item.title,
      })),
    }, loop.id, update.id);
  }

  private async createRunbookRecord(
    ownerId: string,
    input: { title: unknown; description?: unknown; sourceIncidentId?: unknown; steps: unknown },
    sourceLearningLoopId: string | null,
    sourceLearningUpdateId: string | null,
  ): Promise<RunbookRecord> {
    const title = runbookText(input.title, 'title', 2, 160);
    const description = input.description === undefined ? '' : runbookText(input.description, 'description', 0, 2000);
    const steps = runbookSteps(input.steps);
    const sourceIncidentId = input.sourceIncidentId === undefined ? null : runbookIdentifier(input.sourceIncidentId, 'sourceIncidentId');
    if (sourceIncidentId !== null) await this.get(ownerId, sourceIncidentId);
    if ((sourceLearningLoopId === null) !== (sourceLearningUpdateId === null) ||
      (sourceLearningLoopId !== null && sourceIncidentId === null)) {
      throw new AppError(400, 'runbook_invalid', 'Learning-loop provenance requires an incident and both source identifiers.');
    }
    const now = this.clock();
    const runbook: RunbookRecord = {
      id: randomUUID(), ownerId, title, description, status: 'draft', revision: 1, steps,
      sourceIncidentId, sourceLearningLoopId, sourceLearningUpdateId,
      createdBy: ownerId, createdAt: now, updatedAt: now, publishedAt: null,
    };
    const event: RunbookAuditEventRecord = {
      id: randomUUID(), ownerId, runbookId: runbook.id, executionId: null,
      eventType: 'runbook.created', actorId: ownerId,
      payload: {
        title, revision: runbook.revision, stepCount: steps.length,
        sourceIncidentId, sourceLearningLoopId, sourceLearningUpdateId,
      },
      occurredAt: now,
    };
    const saved = await this.store.createRunbook(runbook, event);
    if (!saved) throw new AppError(404, 'incident_not_found', 'The linked incident or learning-loop update was not found.');
    return saved;
  }

  private incidentDrillMetadata(description: string): { mode: IncidentDrillMode; scenario: string; objectives: string[] } | null {
    const prefix = 'FORGE_DRILL_V1:';
    if (!description.startsWith(prefix)) return null;
    try {
      const parsed = JSON.parse(description.slice(prefix.length)) as Record<string, unknown>;
      if (parsed.version !== 1 || (parsed.mode !== 'tabletop' && parsed.mode !== 'game_day') || typeof parsed.scenario !== 'string' || !Array.isArray(parsed.objectives) || !parsed.objectives.every((x) => typeof x === 'string')) return null;
      return { mode: parsed.mode, scenario: parsed.scenario, objectives: parsed.objectives as string[] };
    } catch { return null; }
  }
  private toIncidentDrill(runbook: RunbookRecord): IncidentDrillRecord {
    const metadata = this.incidentDrillMetadata(runbook.description);
    if (!metadata) throw new AppError(404, 'incident_drill_not_found', 'Incident drill not found.');
    return { id: runbook.id, runbookId: runbook.id, ownerId: runbook.ownerId, title: runbook.title, ...metadata, status: runbook.status, revision: runbook.revision, steps: runbook.steps, createdAt: runbook.createdAt, updatedAt: runbook.updatedAt, publishedAt: runbook.publishedAt };
  }
  async createDrill(ownerId: string, input: CreateIncidentDrillInput): Promise<IncidentDrillRecord> {
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new AppError(400, 'incident_drill_invalid', 'A drill object is required.');
    const fields = input as unknown as Record<string, unknown>;
    for (const key of Object.keys(fields)) if (!['title','mode','scenario','objectives','steps'].includes(key)) throw new AppError(400, 'incident_drill_invalid', 'Unknown drill field: ' + key);
    const title = runbookText(fields.title, 'title', 4, 160);
    if (fields.mode !== 'tabletop' && fields.mode !== 'game_day') throw new AppError(400, 'incident_drill_invalid', 'mode must be tabletop or game_day.');
    const scenario = runbookText(fields.scenario, 'scenario', 20, 500);
    if (!Array.isArray(fields.objectives) || fields.objectives.length < 1 || fields.objectives.length > 10) throw new AppError(400, 'incident_drill_invalid', 'objectives must contain 1 to 10 entries.');
    const objectives = fields.objectives.map((item, index) => runbookText(item, 'objectives[' + index + ']', 3, 100));
    if (new Set(objectives.map((x) => x.toLowerCase())).size !== objectives.length) throw new AppError(400, 'incident_drill_invalid', 'objectives must be unique.');
    const description = 'FORGE_DRILL_V1:' + JSON.stringify({ version: 1, mode: fields.mode, scenario, objectives });
    if (description.length > 1900) throw new AppError(400, 'incident_drill_invalid', 'Drill scenario and objectives exceed the supported metadata size.');
    const draft = await this.createRunbookRecord(ownerId, { title, description, steps: fields.steps }, null, null);
    const publishedAt = Math.max(this.clock(), draft.updatedAt);
    const event: RunbookAuditEventRecord = { id: randomUUID(), ownerId, runbookId: draft.id, executionId: null, eventType: 'runbook.published', actorId: ownerId, payload: { title: draft.title, revision: draft.revision, stepCount: draft.steps.length, drillMode: fields.mode }, occurredAt: publishedAt };
    const published = await this.store.publishRunbook(ownerId, draft.id, publishedAt, event);
    if (!published) throw new AppError(409, 'incident_drill_publish_conflict', 'The drill could not be published.');
    return this.toIncidentDrill(published.record);
  }
  async listDrills(ownerId: string): Promise<IncidentDrillRecord[]> {
    const rows = await this.store.listRunbooksByOwner(ownerId, 1000);
    return rows.filter((row) => this.incidentDrillMetadata(row.description) !== null).map((row) => this.toIncidentDrill(row));
  }
  async getDrill(ownerId: string, drillId: string): Promise<IncidentDrillRecord> {
    const id = runbookIdentifier(drillId, 'drillId');
    const row = await this.store.getRunbook(ownerId, id);
    if (!row || !this.incidentDrillMetadata(row.description)) throw new AppError(404, 'incident_drill_not_found', 'Incident drill not found.');
    return this.toIncidentDrill(row);
  }
  async startDrill(ownerId: string, drillId: string): Promise<RunbookExecutionRecord> {
    const drill = await this.getDrill(ownerId, drillId);
    if (drill.status !== 'published') throw new AppError(409, 'incident_drill_not_published', 'Publish the drill before starting it.');
    return this.startRunbookExecution(ownerId, drill.runbookId);
  }
  async listDrillExecutions(ownerId: string): Promise<RunbookExecutionRecord[]> {
    const [executions, runbooks] = await Promise.all([this.store.listRunbookExecutionsByOwner(ownerId, 1000), this.store.listRunbooksByOwner(ownerId, 1000)]);
    const drillIds = new Set(runbooks.filter((row) => this.incidentDrillMetadata(row.description) !== null).map((row) => row.id));
    return executions.filter((execution) => drillIds.has(execution.runbookId));
  }
  async getDrillExecution(ownerId: string, executionId: string): Promise<RunbookExecutionRecord> {
    const id = runbookIdentifier(executionId, 'executionId');
    const execution = await this.store.getRunbookExecution(ownerId, id);
    if (!execution) throw new AppError(404, 'incident_drill_execution_not_found', 'Drill execution not found.');
    const runbook = await this.store.getRunbook(ownerId, execution.runbookId);
    if (!runbook || !this.incidentDrillMetadata(runbook.description)) throw new AppError(404, 'incident_drill_execution_not_found', 'Drill execution not found.');
    return execution;
  }
  async completeDrillStep(ownerId: string, input: CompleteRunbookStepInput): Promise<RunbookExecutionMutationResult> {
    await this.getDrillExecution(ownerId, String(input?.executionId ?? ''));
    return this.completeRunbookStep(ownerId, input);
  }
  private presentRunbook(runbook: RunbookRecord): RunbookRecord {
    const metadata = this.incidentDrillMetadata(runbook.description);
    return metadata ? { ...runbook, description: metadata.scenario + '\\n\\nMode: ' + metadata.mode + '\\nObjectives: ' + metadata.objectives.join('; ') } : runbook;
  }
  async listRunbooks(ownerId: string): Promise<RunbookRecord[]> {
    return (await this.store.listRunbooksByOwner(ownerId, 100)).map((row) => this.presentRunbook(row));
  }

  async getRunbook(ownerId: string, runbookId: string): Promise<RunbookRecord> {
    const id = runbookIdentifier(runbookId, 'runbookId');
    const runbook = await this.store.getRunbook(ownerId, id);
    if (!runbook) throw new AppError(404, 'runbook_not_found', 'Runbook not found.');
    return this.presentRunbook(runbook);
  }

  async publishRunbook(ownerId: string, runbookId: string): Promise<{ runbook: RunbookRecord; changed: boolean }> {
    const id = runbookIdentifier(runbookId, 'runbookId');
    const current = await this.getRunbook(ownerId, id);
    if (current.status === 'published') return { runbook: current, changed: false };
    const now = this.clock();
    const event: RunbookAuditEventRecord = {
      id: randomUUID(), ownerId, runbookId: id, executionId: null,
      eventType: 'runbook.published', actorId: ownerId,
      payload: { title: current.title, revision: current.revision, stepCount: current.steps.length },
      occurredAt: now,
    };
    const result = await this.store.publishRunbook(ownerId, id, now, event);
    if (!result) throw new AppError(404, 'runbook_not_found', 'Runbook not found.');
    return { runbook: result.record, changed: result.changed };
  }

  async startRunbookExecution(ownerId: string, runbookId: string): Promise<RunbookExecutionRecord> {
    const runbook = await this.getRunbook(ownerId, runbookId);
    if (runbook.status !== 'published') throw new AppError(409, 'runbook_not_published', 'Publish the runbook before starting an execution.');
    const now = this.clock();
    const execution: RunbookExecutionRecord = {
      id: randomUUID(), ownerId, runbookId: runbook.id, runbookRevision: runbook.revision,
      runbookTitle: runbook.title, status: 'in_progress',
      steps: runbook.steps.map((step) => ({
        ...step, status: 'pending', completedBy: null, completedAt: null, evidenceNote: null,
      })),
      startedBy: ownerId, startedAt: now, updatedAt: now, completedAt: null,
    };
    const event: RunbookAuditEventRecord = {
      id: randomUUID(), ownerId, runbookId: runbook.id, executionId: execution.id,
      eventType: 'runbook.execution.started', actorId: ownerId,
      payload: { runbookRevision: runbook.revision, stepCount: execution.steps.length },
      occurredAt: now,
    };
    const saved = await this.store.startRunbookExecution(execution, event);
    if (!saved) throw new AppError(409, 'runbook_not_published', 'The runbook is no longer published at the requested revision.');
    return saved;
  }

  async getRunbookExecution(ownerId: string, executionId: string): Promise<RunbookExecutionRecord> {
    const id = runbookIdentifier(executionId, 'executionId');
    const execution = await this.store.getRunbookExecution(ownerId, id);
    if (!execution) throw new AppError(404, 'runbook_execution_not_found', 'Runbook execution not found.');
    return execution;
  }

  async listRunbookExecutions(ownerId: string): Promise<RunbookExecutionRecord[]> {
    return this.store.listRunbookExecutionsByOwner(ownerId, 100);
  }

  async completeRunbookStep(ownerId: string, input: CompleteRunbookStepInput): Promise<RunbookExecutionMutationResult> {
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new AppError(400, 'runbook_invalid', 'A runbook step confirmation object is required.');
    const fields = input as unknown as Record<string, unknown>;
    for (const key of Object.keys(fields)) {
      if (!['executionId', 'stepId', 'confirmed', 'evidenceNote'].includes(key)) throw new AppError(400, 'runbook_invalid', 'Unknown runbook step field: ' + key);
    }
    const executionId = runbookIdentifier(input.executionId, 'executionId');
    const stepId = runbookIdentifier(input.stepId, 'stepId');
    if (input.confirmed !== true) throw new AppError(400, 'runbook_confirmation_required', 'Explicit operator confirmation is required to complete a runbook step.');
    const evidence = input.evidenceNote === undefined ? '' : runbookText(input.evidenceNote, 'evidenceNote', 0, 2000);
    const evidenceNote = evidence === '' ? null : evidence;
    const current = await this.getRunbookExecution(ownerId, executionId);
    const step = current.steps.find((item) => item.id === stepId);
    if (!step) throw new AppError(404, 'runbook_step_not_found', 'Runbook step not found.');
    if (current.status === 'completed' || step.status === 'completed') return { execution: current, changed: false };
    const now = this.clock();
    const event: RunbookAuditEventRecord = {
      id: randomUUID(), ownerId, runbookId: current.runbookId, executionId,
      eventType: 'runbook.execution.step_completed', actorId: ownerId,
      payload: { stepId, stepTitle: step.title, evidenceNote },
      occurredAt: now,
    };
    const result = await this.store.completeRunbookStep(ownerId, executionId, stepId, evidenceNote, event);
    if (!result) throw new AppError(404, 'runbook_execution_not_found', 'Runbook execution or step not found.');
    return result;
  }



}
