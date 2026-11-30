
export type SlaCreditApprovalStatus = 'pending' | 'approved';
export type SlaCreditFormulaNode =
  | { readonly op: 'constant'; readonly value: number }
  | { readonly op: 'input'; readonly name: string }
  | { readonly op: 'negate'; readonly value: SlaCreditFormulaNode }
  | { readonly op: 'add' | 'subtract' | 'multiply' | 'divide' | 'min' | 'max'; readonly left: SlaCreditFormulaNode; readonly right: SlaCreditFormulaNode };
export interface SlaCreditPolicyRecord {
  readonly id: string; readonly ownerId: string; readonly serviceKey: string;
  readonly enabled: boolean; readonly approvalStatus: SlaCreditApprovalStatus;
  readonly uptimeTarget: Readonly<Record<string, unknown>> | null;
  readonly downtimeSource: string | null; readonly maintenanceExclusions: readonly unknown[] | null;
  readonly formula: SlaCreditFormulaNode | null; readonly creditCapMinor: number | null;
  readonly currencyCode: string | null; readonly creditDestination: string | null;
  readonly revision: number; readonly createdAt: number; readonly updatedAt: number;
  readonly approvedBy: string | null; readonly approvedAt: number | null;
}
export interface SlaCreditPolicyEventDraft {
  readonly id: string; readonly ownerId: string; readonly serviceKey: string;
  readonly eventType: 'configured' | 'approved'; readonly actorId: string; readonly reason: string;
  readonly payload: Readonly<Record<string, unknown>>; readonly occurredAt: number;
}
export interface SlaCreditPolicyEventRecord extends SlaCreditPolicyEventDraft {
  readonly policyId: string; readonly eventSequence: number;
}

export type IncidentOrigin = 'manual' | 'automatic';
export type IncidentStatus = 'open' | 'acknowledged' | 'resolved';
export type IncidentActorKind = 'user' | 'system';

export interface IncidentRecord {
  readonly id: string;
  readonly ownerId: string;
  readonly title: string;
  readonly description: string;
  readonly origin: IncidentOrigin;
  readonly status: IncidentStatus;
  readonly source: string | null;
  readonly dedupeKey: string | null;
  readonly createdBy: string;
  readonly createdAt: number;
  readonly updatedAt: number;
}

export interface IncidentLifecycleMutationResult { readonly incident: IncidentRecord; readonly changed: boolean; }

export type IncidentMobileAction = 'acknowledge' | 'resolve';

export interface IncidentMobileCard {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly origin: IncidentOrigin;
  readonly status: IncidentStatus;
  readonly source: string | null;
  readonly createdAt: number;
  readonly updatedAt: number;
  readonly availableActions: readonly IncidentMobileAction[];
}

export interface IncidentMobileInbox {
  readonly generatedAt: number;
  readonly limit: number;
  readonly truncated: boolean;
  readonly incidents: readonly IncidentMobileCard[];
}

export interface IncidentMobileActionResult {
  readonly action: IncidentMobileAction;
  readonly incident: IncidentRecord;
  readonly changed: boolean;
  readonly availableActions: readonly IncidentMobileAction[];
}
export interface IncidentMetric { readonly incidentId:string; readonly title:string; readonly status:IncidentStatus; readonly createdAt:number; /** Source-reported outage start; null until a trusted monitor contract is integrated. */ readonly detectedAt:number|null; /** Authenticated monitor identity that supplied detectedAt; null while unconfigured. */ readonly detectionSource:string|null; readonly acknowledgedAt:number|null; readonly resolvedAt:number|null; readonly timeToDetectMs:number|null; readonly timeToDetectUnavailableReason:'source_outage_start_time_not_recorded'|null; readonly timeToAcknowledgeMs:number|null; readonly timeToResolveMs:number|null; readonly recurrenceCount:number; }
export interface IncidentAnalyticsResult { readonly generatedAt:number; readonly coverage:{readonly incidentLimit:number;readonly incidentsTruncated:boolean;readonly eventLimit:number;readonly eventsTruncated:boolean}; readonly incidentCount:number; readonly acknowledgedCount:number; readonly resolvedCount:number; readonly recurrentIncidentCount:number; readonly averageTimeToAcknowledgeMs:number|null; readonly averageTimeToResolveMs:number|null; readonly incidents:readonly IncidentMetric[]; }
export interface SimilarPastIncidentMatch {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly origin: IncidentOrigin;
  readonly source: string | null;
  readonly createdAt: number;
  readonly similarityScore: number;
  readonly matchingTerms: readonly string[];
}

export interface SimilarPastIncidentSearchResult {
  readonly sourceIncidentId: string;
  readonly method: 'token-jaccard-v1';
  readonly searchedIncidentCount: number;
  readonly historyTruncated: boolean;
  readonly matches: readonly SimilarPastIncidentMatch[];
}

export interface IncidentEventRecord {
  readonly id: string;
  readonly incidentId: string;
  readonly ownerId: string;
  readonly eventType: string;
  readonly actorKind: IncidentActorKind;
  readonly actorId: string;
  readonly source: string | null;
  readonly externalEventId: string | null;
  readonly payload: Readonly<Record<string, unknown>>;
  readonly occurredAt: number;
  readonly createdAt: number;
}

export interface IncidentPostmortemSection {
  readonly status: 'needs_review';
  readonly text: null;
  readonly evidenceEventIds: readonly string[];
}

export interface IncidentPostmortemTimelineEntry {
  readonly eventId: string;
  readonly eventType: string;
  readonly actorKind: IncidentActorKind;
  readonly actorId: string;
  readonly source: string | null;
  readonly externalEventId: string | null;
  readonly occurredAt: number;
  readonly summary: string;
}

export interface IncidentPostmortemDraft {
  readonly incident: {
    readonly id: string;
    readonly title: string;
    readonly description: string;
    readonly origin: IncidentOrigin;
    readonly createdAt: number;
  };
  readonly status: 'draft';
  readonly generatedAt: number;
  readonly rootCause: IncidentPostmortemSection;
  readonly impact: IncidentPostmortemSection;
  readonly timeline: readonly IncidentPostmortemTimelineEntry[];
  readonly evidenceEventIds: readonly string[];
  readonly reviewRequired: readonly ('rootCause' | 'impact')[];
}

export interface IncidentAutoTrigger {
  readonly source: string;
  readonly signal: string;
}

/** Tenant-bound machine credential for source-authenticated monitoring webhooks. */
export interface IncidentMonitorSource {
  readonly source: string;
  readonly ownerId: string;
  /** At least 32 random bytes; supplied only through secret configuration. */
  readonly secret: Buffer;
}

export interface DeclareManualIncidentInput {
  readonly title: string;
  readonly description?: string;
}

export interface DeclareAutomaticIncidentInput {
  readonly source: string;
  readonly signal: string;
  readonly eventId: string;
  readonly dedupeKey?: string;
  readonly title: string;
  readonly description?: string;
  /** Trusted monitor's source-reported outage start in Unix milliseconds. */
  readonly detectedAt?: number;
}


export type IncidentActionItemStatus = 'open' | 'completed';

export interface IncidentActionItemRecord {
  readonly id: string;
  readonly incidentId: string;
  readonly ownerId: string;
  readonly title: string;
  readonly description: string;
  readonly status: IncidentActionItemStatus;
  readonly createdBy: string;
  readonly createdAt: number;
  readonly updatedAt: number;
  readonly completedBy: string | null;
  readonly completedAt: number | null;
}

export interface IncidentActionItemMutationResult {
  readonly actionItem: IncidentActionItemRecord;
  readonly changed: boolean;
}

export interface CreateIncidentActionItemInput {
  readonly incidentId: string;
  readonly title: string;
  readonly description?: string;
}


export interface IncidentLearningTestCandidate {
  readonly id: string;
  readonly title: string;
  readonly given: string;
  readonly when: string;
  readonly then: string;
  readonly evidenceEventIds: readonly string[];
  readonly status: 'draft';
  /** A real repository/code target must be bound before this specification can execute. */
  readonly requiresCodeBinding: true;
}

export interface IncidentLearningAlertCandidate {
  readonly id: string;
  readonly title: string;
  readonly source: string | null;
  readonly signal: string | null;
  readonly match: 'exact_source_signal' | 'needs_owner_input';
  readonly threshold: null;
  readonly enabled: false;
  readonly status: 'draft';
  readonly evidenceEventIds: readonly string[];
  readonly requiresOwnerInput: readonly string[];
}

export interface IncidentLearningRunbookUpdate {
  readonly id: string;
  readonly title: string;
  readonly context: string;
  readonly evidenceEventIds: readonly string[];
  readonly actionItems: readonly Pick<IncidentActionItemRecord, 'id' | 'title' | 'description' | 'status'>[];
  readonly status: 'draft';
  readonly published: false;
  readonly requiresOwnerReview: true;
  readonly requiresOwnerInput: readonly string[];
}

export interface IncidentLearningLoopRecord {
  readonly id: string;
  readonly incidentId: string;
  readonly ownerId: string;
  readonly revision: number;
  readonly fingerprint: string;
  readonly evidenceEventIds: readonly string[];
  readonly tests: readonly IncidentLearningTestCandidate[];
  readonly alerts: readonly IncidentLearningAlertCandidate[];
  readonly runbookUpdates: readonly IncidentLearningRunbookUpdate[];
  readonly generatedAt: number;
}

export interface IncidentLearningLoopMutationResult {
  readonly learningLoop: IncidentLearningLoopRecord;
  readonly created: boolean;
}


export type RunbookStatus = 'draft' | 'published';
export type RunbookExecutionStatus = 'in_progress' | 'completed';
export type RunbookStepStatus = 'pending' | 'completed';

export interface RunbookStepDefinition {
  readonly id: string;
  readonly position: number;
  readonly title: string;
  readonly instructions: string;
  /** Steps are operator-confirmed; this service does not execute arbitrary shell or remote commands. */
  readonly confirmationRequired: true;
}

export interface RunbookRecord {
  readonly id: string;
  readonly ownerId: string;
  readonly title: string;
  readonly description: string;
  readonly status: RunbookStatus;
  readonly revision: number;
  readonly steps: readonly RunbookStepDefinition[];
  readonly sourceIncidentId: string | null;
  readonly sourceLearningLoopId: string | null;
  readonly sourceLearningUpdateId: string | null;
  readonly createdBy: string;
  readonly createdAt: number;
  readonly updatedAt: number;
  readonly publishedAt: number | null;
}

export interface RunbookExecutionStep extends RunbookStepDefinition {
  readonly status: RunbookStepStatus;
  readonly completedBy: string | null;
  readonly completedAt: number | null;
  readonly evidenceNote: string | null;
}

export interface RunbookExecutionRecord {
  readonly id: string;
  readonly ownerId: string;
  readonly runbookId: string;
  readonly runbookRevision: number;
  readonly runbookTitle: string;
  readonly status: RunbookExecutionStatus;
  readonly steps: readonly RunbookExecutionStep[];
  readonly startedBy: string;
  readonly startedAt: number;
  readonly updatedAt: number;
  readonly completedAt: number | null;
}

export interface RunbookAuditEventRecord {
  readonly id: string;
  readonly ownerId: string;
  readonly runbookId: string;
  readonly executionId: string | null;
  readonly eventType: string;
  readonly actorId: string;
  readonly payload: Readonly<Record<string, unknown>>;
  readonly occurredAt: number;
}

export interface RunbookMutationResult<T> {
  readonly record: T;
  readonly changed: boolean;
}

export interface RunbookExecutionMutationResult {
  readonly execution: RunbookExecutionRecord;
  readonly changed: boolean;
}

export type IncidentDrillMode = 'tabletop' | 'game_day';
export interface CreateIncidentDrillInput { readonly title: unknown; readonly mode: unknown; readonly scenario: unknown; readonly objectives: unknown; readonly steps: unknown; }
export interface IncidentDrillRecord {
  readonly id: string; readonly runbookId: string; readonly ownerId: string; readonly title: string;
  readonly mode: IncidentDrillMode; readonly scenario: string; readonly objectives: readonly string[];
  readonly status: RunbookStatus; readonly revision: number; readonly steps: readonly RunbookStepDefinition[];
  readonly createdAt: number; readonly updatedAt: number; readonly publishedAt: number | null;
}

export interface CreateRunbookInput {
  readonly title: unknown;
  readonly description?: unknown;
  readonly steps: unknown;
  readonly sourceIncidentId?: unknown;
}

export interface CreateRunbookFromLearningLoopInput {
  readonly incidentId: unknown;
  readonly runbookUpdateId: unknown;
}

export interface CompleteRunbookStepInput {
  readonly executionId: unknown;
  readonly stepId: unknown;
  readonly confirmed: unknown;
  readonly evidenceNote?: unknown;
}


/** Point-in-time evidence sealed when an Enterprise security incident is activated. */
export interface IncidentSecurityEvidenceSnapshot {
  readonly schemaVersion: 1;
  readonly incident: IncidentRecord;
  readonly events: readonly IncidentEventRecord[];
}

export interface IncidentSecurityModeView {
  readonly incidentId: string;
  readonly enabled: boolean;
  /** Existing incidents are account-owner scoped; this mode does not grant collaborator access. */
  readonly visibility: 'owner_only';
  readonly enabledAt: number | null;
  readonly enabledBy: string | null;
  readonly evidenceEventCount: number;
  readonly evidenceSha256: string | null;
  readonly evidenceSnapshot: IncidentSecurityEvidenceSnapshot | null;
  readonly integrity: 'not_enabled' | 'verified' | 'invalid';
}


/** Read-only replay frame derived exclusively from persisted incident events. */
export interface IncidentReplayFrame {
  readonly sequence: number;
  readonly elapsedMsFromStart: number;
  readonly gapMsFromPrevious: number;
  readonly statusAfter: IncidentStatus;
  readonly event: IncidentEventRecord;
}

export interface IncidentReplayResult {
  readonly schemaVersion: 1;
  readonly incident: { readonly id: string; readonly title: string; readonly origin: IncidentOrigin; readonly createdAt: number };
  readonly generatedAt: number;
  readonly eventLimit: 500;
  readonly truncated: boolean;
  readonly durationMs: number;
  readonly frames: readonly IncidentReplayFrame[];
}


/** Public content is manually authored and approved by the incident owner before publication. */
export interface IncidentPublicPostmortemRecord {
  readonly id: string;
  readonly ownerId: string;
  readonly incidentId: string;
  readonly tokenHash: string;
  readonly title: string;
  readonly summary: string;
  readonly rootCause: string;
  readonly impact: string;
  readonly publishedAt: number;
  readonly revokedAt: number | null;
}

export interface IncidentPublicPostmortemView {
  readonly title: string;
  readonly summary: string;
  readonly rootCause: string;
  readonly impact: string;
  readonly publishedAt: number;
}


export interface PublishIncidentPostmortemInput {
  readonly incidentId: string;
  readonly title: string;
  readonly summary: string;
  readonly rootCause: string;
  readonly impact: string;
}
