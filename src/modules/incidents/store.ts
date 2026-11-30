import type { IncidentAlertCreateInput, IncidentAlertMutationResult, IncidentAlertPreferences, IncidentAlertRecord } from './alert-controls.ts';
import type { IncidentActionItemMutationResult, IncidentActionItemRecord, IncidentEventRecord, IncidentLearningLoopMutationResult, IncidentLearningLoopRecord, IncidentLifecycleMutationResult, IncidentRecord, IncidentStatus, IncidentPublicPostmortemRecord, RunbookAuditEventRecord, RunbookExecutionMutationResult, RunbookExecutionRecord, RunbookMutationResult, RunbookRecord, SlaCreditPolicyEventDraft, SlaCreditPolicyEventRecord, SlaCreditPolicyRecord } from './types.ts';

export interface AutomaticIncidentResult {
  readonly incident: IncidentRecord;
  /** True only when this exact source event was already recorded. */
  readonly duplicate: boolean;
  /** True only when this signal created a new incident rather than joining an open one. */
  readonly created: boolean;
  readonly alert: IncidentAlertRecord | null;
}

export interface IncidentStore {
  createManual(incident: IncidentRecord, event: IncidentEventRecord): Promise<IncidentRecord>;
  declareAutomatic(incident: IncidentRecord, event: IncidentEventRecord, alert?: IncidentAlertCreateInput): Promise<AutomaticIncidentResult>;
  getAlertPreferences(ownerId: string): Promise<IncidentAlertPreferences | null>;
  saveAlertPreferences(preferences: IncidentAlertPreferences): Promise<IncidentAlertPreferences>;
  listAlertsByOwner(ownerId: string, take: number): Promise<IncidentAlertRecord[]>;
  markAlertRead(ownerId: string, alertId: string, readAt: number): Promise<IncidentAlertMutationResult | null>;
  get(ownerId: string, incidentId: string): Promise<IncidentRecord | null>;
  enableSecurityMode(event: IncidentEventRecord): Promise<boolean>;
  createPublicPostmortem(record: IncidentPublicPostmortemRecord, event: IncidentEventRecord): Promise<IncidentPublicPostmortemRecord | null>;
  getPublicPostmortemByTokenHash(tokenHash: string): Promise<IncidentPublicPostmortemRecord | null>;
  revokePublicPostmortem(ownerId: string, publicationId: string, revokedAt: number, eventId: string): Promise<IncidentPublicPostmortemRecord | null>;
  transition(ownerId: string, incidentId: string, status: IncidentStatus, event: IncidentEventRecord): Promise<IncidentLifecycleMutationResult | null>;
  listByOwner(ownerId: string, take: number): Promise<IncidentRecord[]>;
  listBefore(ownerId: string, createdBeforeExclusive: number, take: number): Promise<IncidentRecord[]>;
  listEvents(ownerId: string, incidentId: string, take: number): Promise<IncidentEventRecord[]>;
  listEventsByOwner(ownerId: string, take: number): Promise<IncidentEventRecord[]>;
  createActionItem(item: IncidentActionItemRecord, event: IncidentEventRecord): Promise<IncidentActionItemRecord | null>;
  getActionItem(ownerId: string, actionItemId: string): Promise<IncidentActionItemRecord | null>;
  listActionItems(ownerId: string, incidentId: string, take: number): Promise<IncidentActionItemRecord[]>;
  listActionItemsByOwner(ownerId: string, take: number): Promise<IncidentActionItemRecord[]>;
  completeActionItem(ownerId: string, actionItemId: string, event: IncidentEventRecord): Promise<IncidentActionItemMutationResult | null>;
  getLearningLoop(ownerId: string, incidentId: string): Promise<IncidentLearningLoopRecord | null>;
  listLearningLoopsByOwner(ownerId: string, take: number): Promise<IncidentLearningLoopRecord[]>;
  createLearningLoop(loop: IncidentLearningLoopRecord, event: IncidentEventRecord): Promise<IncidentLearningLoopMutationResult | null>;
  createRunbook(runbook: RunbookRecord, event: RunbookAuditEventRecord): Promise<RunbookRecord | null>;
  getRunbook(ownerId: string, runbookId: string): Promise<RunbookRecord | null>;
  listRunbooksByOwner(ownerId: string, take: number): Promise<RunbookRecord[]>;
  publishRunbook(ownerId: string, runbookId: string, publishedAt: number, event: RunbookAuditEventRecord): Promise<RunbookMutationResult<RunbookRecord> | null>;
  startRunbookExecution(execution: RunbookExecutionRecord, event: RunbookAuditEventRecord): Promise<RunbookExecutionRecord | null>;
  getRunbookExecution(ownerId: string, executionId: string): Promise<RunbookExecutionRecord | null>;
  listRunbookExecutionsByOwner(ownerId: string, take: number): Promise<RunbookExecutionRecord[]>;
  completeRunbookStep(ownerId: string, executionId: string, stepId: string, evidenceNote: string | null, event: RunbookAuditEventRecord): Promise<RunbookExecutionMutationResult | null>;
  listRunbookAuditEventsByOwner(ownerId: string, take: number): Promise<RunbookAuditEventRecord[]>;
  getSlaCreditPolicy(ownerId: string, serviceKey: string): Promise<SlaCreditPolicyRecord | null>;
  listSlaCreditPolicies(ownerId: string): Promise<SlaCreditPolicyRecord[]>;
  saveSlaCreditPolicyDraft(record: SlaCreditPolicyRecord, event: SlaCreditPolicyEventDraft): Promise<SlaCreditPolicyRecord>;
  approveSlaCreditPolicy(ownerId: string, serviceKey: string, adminId: string, approvedAt: number, event: SlaCreditPolicyEventDraft): Promise<SlaCreditPolicyRecord | null>;
  listSlaCreditPolicyEvents(ownerId: string, serviceKey: string): Promise<SlaCreditPolicyEventRecord[]>;
}
