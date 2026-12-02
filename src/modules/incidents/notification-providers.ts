/**
 * OB-066 — provider-neutral outbound notification contracts with fixed provider endpoints.
 *
 * This layer deliberately does not own OAuth, credential persistence, destination
 * persistence, or delivery scheduling. Those belong to the incident integration
 * service/store and must be backed by the deployment's secret manager. These
 * adapters accept a resolved secret only for the duration of one provider call.
 */
export type IncidentNotificationProviderId = 'slack' | 'pagerduty';
export type IncidentNotificationAction = 'trigger' | 'acknowledge' | 'resolve';

export interface IncidentNotificationProviderDescriptor {
  readonly id: IncidentNotificationProviderId;
  readonly displayName: string;
  readonly category: 'chat' | 'paging';
  readonly iconId: string;
  readonly authMethod: 'oauth2' | 'integration_key';
  readonly requiredScopes: readonly string[];
  readonly capabilities: readonly string[];
  readonly setupStatus: 'owner_setup_required';
  readonly setupRequirements: readonly string[];
  /** Only adapter capabilities are listed here; no frontend action is advertised until its route exists. */
  readonly supportedActions: readonly [];
}

export interface IncidentNotificationDeliveryResult {
  readonly provider: IncidentNotificationProviderId;
  readonly accepted: boolean;
  readonly retryable: boolean;
  readonly retryAfterMs: number | null;
  readonly errorCode: string | null;
  readonly providerMessageId: string | null;
}

export type ProviderFetch = (input: string | URL, init?: RequestInit) => Promise<Response>;

export interface SlackMessageInput {
  readonly channelId: string;
  readonly text: string;
}

export interface PagerDutyEventInput {
  readonly action: IncidentNotificationAction;
  readonly routingKey: string;
  readonly dedupKey: string;
  readonly summary?: string;
  readonly source?: string;
  /** PagerDuty's own severity vocabulary; FORGE severity mapping must be owner-configured separately. */
  readonly severity?: 'critical' | 'error' | 'warning' | 'info';
  readonly customDetails?: Readonly<Record<string, unknown>>;
}

const PROVIDERS: readonly IncidentNotificationProviderDescriptor[] = [
  {
    id: 'slack',
    displayName: 'Slack',
    category: 'chat',
    iconId: 'slack',
    authMethod: 'oauth2',
    requiredScopes: ['chat:write'],
    capabilities: ['incident.message'],
    setupStatus: 'owner_setup_required',
    setupRequirements: [
      'Register a Slack app and configure its OAuth credentials',
      'Approve the chat:write bot scope',
      'Register the exact callback URI after the public FORGE origin and callback route are configured',
      'Provide a production secret-manager adapter before storing workspace tokens',
    ],
    supportedActions: [],
  },
  {
    id: 'pagerduty',
    displayName: 'PagerDuty',
    category: 'paging',
    iconId: 'pagerduty',
    authMethod: 'integration_key',
    requiredScopes: [],
    capabilities: ['incident.trigger', 'incident.acknowledge', 'incident.resolve'],
    setupStatus: 'owner_setup_required',
    setupRequirements: [
      'Create an Events API v2 integration on the intended PagerDuty service',
      'Provide its integration key through the production secret manager',
      'Approve the FORGE-severity to PagerDuty-severity mapping before automatic routing',
    ],
    supportedActions: [],
  },
];

export function listIncidentNotificationProviders(): readonly IncidentNotificationProviderDescriptor[] {
  return PROVIDERS.map((provider) => ({
    ...provider,
    requiredScopes: [...provider.requiredScopes],
    capabilities: [...provider.capabilities],
    setupRequirements: [...provider.setupRequirements],
    supportedActions: [],
  }));
}

function failure(
  provider: IncidentNotificationProviderId,
  errorCode: string,
  retryable: boolean,
  retryAfterMs: number | null = null,
): IncidentNotificationDeliveryResult {
  return { provider, accepted: false, retryable, retryAfterMs, errorCode, providerMessageId: null };
}

function validText(value: unknown, max: number): value is string {
  return typeof value === 'string' && value.trim().length > 0 &&
    value.length <= max && !/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/u.test(value);
}

function retryAfterMs(response: Response): number | null {
  const raw = response.headers.get('retry-after');
  if (!raw || !/^[0-9]{1,5}$/.test(raw.trim())) return null;
  const seconds = Number(raw);
  if (!Number.isSafeInteger(seconds) || seconds < 0) return null;
  return Math.min(3_600_000, Math.max(1_000, seconds * 1_000));
}

async function responseObject(response: Response): Promise<Record<string, unknown> | null> {
  const reader = response.body?.getReader();
  if (!reader) return null;
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      total += part.value.byteLength;
      if (total > 16_384) {
        await reader.cancel().catch(() => undefined);
        return null;
      }
      chunks.push(part.value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    const raw = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    const value: unknown = JSON.parse(raw);
    return typeof value === 'object' && value !== null && !Array.isArray(value)
      ? value as Record<string, unknown>
      : null;
  } catch {
    return null;
  }
}

function slackErrorCode(value: unknown): string {
  const known = new Set([
    'account_inactive', 'channel_not_found', 'invalid_auth', 'missing_scope',
    'not_authed', 'not_in_channel', 'no_permission', 'ratelimited',
    'rate_limited', 'restricted_action', 'service_unavailable',
    'team_access_not_granted', 'token_expired', 'token_revoked',
  ]);
  return typeof value === 'string' && known.has(value) ? value : 'provider_rejected';
}

export async function sendSlackMessage(
  input: SlackMessageInput,
  accessToken: string,
  fetcher: ProviderFetch = fetch,
): Promise<IncidentNotificationDeliveryResult> {
  if (typeof input !== 'object' || input === null || !/^[CGD][A-Z0-9]{8,63}$/.test(input.channelId) || !validText(input.text, 40_000) ||
      typeof accessToken !== 'string' || accessToken.length > 4096 ||
      !/^xox[bp]-[A-Za-z0-9-]{16,}$/.test(accessToken)) {
    return failure('slack', 'invalid_delivery_input', false);
  }
  try {
    const response = await fetcher('https://slack.com/api/chat.postMessage', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json; charset=utf-8',
      },
      body: JSON.stringify({
        channel: input.channelId,
        text: input.text,
        unfurl_links: false,
        unfurl_media: false,
      }),
      redirect: 'error',
      signal: AbortSignal.timeout(8_000),
    });
    const body = await responseObject(response);
    const providerError = body?.error;
    if (response.status === 429 || providerError === 'ratelimited' || providerError === 'rate_limited') {
      return failure('slack', 'rate_limited', true, retryAfterMs(response));
    }
    if (!response.ok) return failure('slack', `http_${response.status}`, response.status >= 500, retryAfterMs(response));
    if (body?.ok !== true) {
      const code = slackErrorCode(providerError);
      return failure('slack', code, code === 'service_unavailable', retryAfterMs(response));
    }
    const ts = body.ts;
    return {
      provider: 'slack',
      accepted: true,
      retryable: false,
      retryAfterMs: null,
      errorCode: null,
      providerMessageId: typeof ts === 'string' && ts.length <= 64 ? ts : null,
    };
  } catch {
    return failure('slack', 'network_error', true);
  }
}

export async function sendPagerDutyEvent(
  input: PagerDutyEventInput,
  fetcher: ProviderFetch = fetch,
): Promise<IncidentNotificationDeliveryResult> {
  if (typeof input !== 'object' || input === null || typeof input.routingKey !== 'string' || !/^[A-Za-z0-9]{32}$/.test(input.routingKey) ||
      !validText(input.dedupKey, 255) ||
      !['trigger', 'acknowledge', 'resolve'].includes(input.action)) {
    return failure('pagerduty', 'invalid_delivery_input', false);
  }
  const payload: Record<string, unknown> = {
    routing_key: input.routingKey,
    event_action: input.action,
    dedup_key: input.dedupKey,
  };
  if (input.action === 'trigger') {
    if (!validText(input.summary, 1024) || !validText(input.source, 255) ||
        !['critical', 'error', 'warning', 'info'].includes(input.severity ?? '')) {
      return failure('pagerduty', 'invalid_trigger_payload', false);
    }
    if (input.customDetails !== undefined) {
      if (typeof input.customDetails !== 'object' || input.customDetails === null || Array.isArray(input.customDetails)) {
        return failure('pagerduty', 'invalid_custom_details', false);
      }
      try {
        if (JSON.stringify(input.customDetails).length > 8_192) return failure('pagerduty', 'custom_details_too_large', false);
      } catch {
        return failure('pagerduty', 'invalid_custom_details', false);
      }
    }
    payload.payload = {
      summary: input.summary,
      source: input.source,
      severity: input.severity,
      ...(input.customDetails === undefined ? {} : { custom_details: input.customDetails }),
    };
  }
  try {
    const response = await fetcher('https://events.pagerduty.com/v2/enqueue', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify(payload),
      redirect: 'error',
      signal: AbortSignal.timeout(8_000),
    });
    const body = await responseObject(response);
    if (response.status === 429) return failure('pagerduty', 'rate_limited', true, retryAfterMs(response));
    if (!response.ok) return failure('pagerduty', `http_${response.status}`, response.status >= 500, retryAfterMs(response));
    if (body?.status !== 'success') return failure('pagerduty', 'provider_rejected', false);
    return {
      provider: 'pagerduty',
      accepted: true,
      retryable: false,
      retryAfterMs: null,
      errorCode: null,
      providerMessageId: typeof body.dedup_key === 'string' && body.dedup_key.length <= 255
        ? body.dedup_key
        : input.dedupKey,
    };
  } catch {
    return failure('pagerduty', 'network_error', true);
  }
}
