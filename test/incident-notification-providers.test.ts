import { describe, it } from 'node:test';
import { strict as assert } from 'node:assert';
import {
  listIncidentNotificationProviders,
  sendPagerDutyEvent,
  sendSlackMessage,
  type ProviderFetch,
} from '../src/modules/incidents/notification-providers.ts';

describe('OB-066 outside paging and chat provider adapters', () => {
  it('exposes safe provider metadata without credentials or false connected status', () => {
    const providers = listIncidentNotificationProviders();
    assert.deepEqual(providers.map((item) => item.id), ['slack', 'pagerduty']);
    const slack = providers[0]!;
    assert.equal(slack.authMethod, 'oauth2');
    assert.deepEqual(slack.requiredScopes, ['chat:write']);
    assert.equal(slack.setupStatus, 'owner_setup_required');
    assert.deepEqual(slack.supportedActions, []);
    assert.equal(JSON.stringify(providers).includes('access_token'), false);
    assert.equal(JSON.stringify(providers).includes('client_secret'), false);
  });

  it('posts Slack messages with bearer auth, fixed origin and no link unfurling', async () => {
    const token = 'xoxb-abcdefghijklmnopqrstuvwx123456';
    let requestedUrl = '';
    let request: RequestInit | undefined;
    const fetcher: ProviderFetch = async (url, init) => {
      requestedUrl = String(url); request = init;
      return new Response(JSON.stringify({ ok: true, channel: 'C12345678', ts: '1700000000.000001' }), { status: 200 });
    };
    const result = await sendSlackMessage({ channelId: 'C12345678', text: 'API is unavailable' }, token, fetcher);
    assert.equal(result.accepted, true);
    assert.equal(requestedUrl, 'https://slack.com/api/chat.postMessage');
    assert.equal(new Headers(request?.headers).get('authorization'), `Bearer ${token}`);
    assert.equal(request?.redirect, 'error');
    const body = JSON.parse(String(request?.body)) as Record<string, unknown>;
    assert.equal(body.channel, 'C12345678');
    assert.equal(body.text, 'API is unavailable');
    assert.equal(body.unfurl_links, false);
    assert.equal(body.unfurl_media, false);
    assert.equal(JSON.stringify(result).includes(token), false);
  });

  it('honors Slack Retry-After and keeps provider error details bounded', async () => {
    const fetcher: ProviderFetch = async () => new Response(JSON.stringify({ ok: false, error: 'ratelimited' }), {
      status: 429, headers: { 'retry-after': '7' },
    });
    const result = await sendSlackMessage(
      { channelId: 'C12345678', text: 'incident update' },
      'xoxb-abcdefghijklmnopqrstuvwx123456',
      fetcher,
    );
    assert.equal(result.accepted, false);
    assert.equal(result.retryable, true);
    assert.equal(result.retryAfterMs, 7000);
    assert.equal(result.errorCode, 'rate_limited');
  });

  it('does not retry permanent Slack permission failures or accept invalid destinations', async () => {
    let calls = 0;
    const fetcher: ProviderFetch = async () => {
      calls += 1;
      return new Response(JSON.stringify({ ok: false, error: 'not_in_channel' }), { status: 200 });
    };
    const denied = await sendSlackMessage(
      { channelId: 'C12345678', text: 'incident update' },
      'xoxb-abcdefghijklmnopqrstuvwx123456',
      fetcher,
    );
    const invalid = await sendSlackMessage(
      { channelId: 'https://attacker.example', text: 'incident update' },
      'xoxb-abcdefghijklmnopqrstuvwx123456',
      fetcher,
    );
    assert.equal(denied.errorCode, 'not_in_channel');
    assert.equal(denied.retryable, false);
    assert.equal(invalid.errorCode, 'invalid_delivery_input');
    assert.equal(calls, 1);
  });

  it('sends PagerDuty Events API v2 actions with the routing key only in the request body', async () => {
    const routingKey = 'a'.repeat(32);
    let requestedUrl = '';
    let request: RequestInit | undefined;
    const fetcher: ProviderFetch = async (url, init) => {
      requestedUrl = String(url); request = init;
      return new Response(JSON.stringify({ status: 'success', message: 'Event processed', dedup_key: 'incident-123' }), { status: 202 });
    };
    const result = await sendPagerDutyEvent({
      action: 'trigger',
      routingKey,
      dedupKey: 'incident-123',
      summary: 'Payments API unavailable',
      source: 'forge-payments-api',
      severity: 'critical',
      customDetails: { incidentId: 'incident-123' },
    }, fetcher);
    assert.equal(result.accepted, true);
    assert.equal(requestedUrl, 'https://events.pagerduty.com/v2/enqueue');
    assert.equal(request?.redirect, 'error');
    const body = JSON.parse(String(request?.body)) as Record<string, unknown>;
    assert.equal(body.routing_key, routingKey);
    assert.equal(body.event_action, 'trigger');
    assert.equal(body.dedup_key, 'incident-123');
    assert.equal(JSON.stringify(result).includes(routingKey), false);
  });

  it('requires explicit PagerDuty severity/source data and retries transient provider failures', async () => {
    let calls = 0;
    const transient = await sendPagerDutyEvent({
      action: 'trigger', routingKey: 'a'.repeat(32), dedupKey: 'incident-1',
      summary: 'API down', source: 'api', severity: 'critical',
    }, async () => { calls += 1; return new Response('{}', { status: 503 }); });
    assert.equal(transient.accepted, false);
    assert.equal(transient.errorCode, 'http_503');
    assert.equal(transient.retryable, true);
    const missingSeverity = await sendPagerDutyEvent({
      action: 'trigger', routingKey: 'a'.repeat(32), dedupKey: 'incident-2',
      summary: 'API down', source: 'api',
    }, async () => { calls += 1; return new Response('{}', { status: 202 }); });
    assert.equal(missingSeverity.errorCode, 'invalid_trigger_payload');
    assert.equal(calls, 1);
  });

  it('rejects non-object adapter inputs without throwing', async () => {
    const slack = await sendSlackMessage(null as never, 'xoxb-abcdefghijklmnopqrstuvwx123456');
    const pagerDuty = await sendPagerDutyEvent(null as never);
    assert.equal(slack.errorCode, 'invalid_delivery_input');
    assert.equal(pagerDuty.errorCode, 'invalid_delivery_input');
  });

  it('bounds provider response bodies before parsing them', async () => {
    const oversized = await sendSlackMessage(
      { channelId: 'C12345678', text: 'incident update' },
      'xoxb-abcdefghijklmnopqrstuvwx123456',
      async () => new Response('x'.repeat(16_385), { status: 200 }),
    );
    assert.equal(oversized.accepted, false);
    assert.equal(oversized.errorCode, 'provider_rejected');
    assert.equal(oversized.retryable, false);
  });

  it('sends acknowledge and resolve without inventing a trigger payload', async () => {
    const seen: Record<string, unknown>[] = [];
    const fetcher: ProviderFetch = async (_url, init) => {
      seen.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      return new Response(JSON.stringify({ status: 'success', dedup_key: 'incident-1' }), { status: 202 });
    };
    const ack = await sendPagerDutyEvent({ action: 'acknowledge', routingKey: 'b'.repeat(32), dedupKey: 'incident-1' }, fetcher);
    const resolve = await sendPagerDutyEvent({ action: 'resolve', routingKey: 'b'.repeat(32), dedupKey: 'incident-1' }, fetcher);
    assert.equal(ack.accepted, true);
    assert.equal(resolve.accepted, true);
    assert.equal('payload' in seen[0]!, false);
    assert.equal(seen[1]?.event_action, 'resolve');
  });
});
