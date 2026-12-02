import { createHmac, timingSafeEqual } from 'node:crypto';
import { AppError } from '../../kernel/errors.ts';
import type { HttpResult, RequestContext, RouteTable } from '../../kernel/http.ts';
import { parseFields } from '../../kernel/validate.ts';
import { IdentityService, sessionCredential } from '../identity/index.ts';
import type { IncidentService } from './incident-service.ts';
import { listIncidentNotificationProviders } from './notification-providers.ts';
import type { CompleteRunbookStepInput, CreateRunbookInput, CreateIncidentDrillInput, IncidentMonitorSource } from './types.ts';

function validMonitorSignature(secret: Buffer, timestamp: string | undefined, signature: string | undefined, rawBody: Buffer, now: number): boolean {
  if (!timestamp || !/^[0-9]{10}$/.test(timestamp) || !signature || !/^sha256=[a-f0-9]{64}$/i.test(signature)) return false;
  const sentAt = Number(timestamp) * 1000;
  if (!Number.isSafeInteger(sentAt) || Math.abs(now - sentAt) > 5 * 60_000) return false;
  const supplied = Buffer.from(signature.slice(7).toLowerCase(), 'hex');
  const expected = createHmac('sha256', secret).update(timestamp).update('.').update(rawBody).digest();
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

export function incidentRoutes(service: IncidentService, identity: IdentityService, cookie: { name: string }, monitorSources: readonly IncidentMonitorSource[] = [], clock: () => number = Date.now, authorizeMonitor: ((ownerId: string) => Promise<void>) | null = null): RouteTable {
  const requireUser = async (ctx: RequestContext): Promise<string> => {
    const auth = await identity.authenticate(sessionCredential(ctx, cookie.name));
    if (!auth) throw new AppError(401, 'unauthenticated', 'Sign in required.');
    return auth.user.id;
  };
  return {
    /** HMAC-authenticated machine endpoint. Signature covers `${timestamp}.${rawBody}`. */
    '/v1/incidents/monitor-events': {
      POST: async (ctx): Promise<HttpResult> => {
        const sourceId = (ctx.header('x-forge-source') ?? '').trim();
        const monitor = monitorSources.find((item) => item.source === sourceId);
        if (!monitor) throw new AppError(401, 'incident_monitor_unauthorized', 'Monitoring source authentication failed.');
        const raw = ctx.rawBody ? await ctx.rawBody() : Buffer.from(JSON.stringify(await ctx.json()));
        if (!validMonitorSignature(monitor.secret, ctx.header('x-forge-timestamp'), ctx.header('x-forge-signature'), raw, clock())) {
          throw new AppError(401, 'incident_monitor_unauthorized', 'Monitoring source authentication failed.');
        }
        const body = await ctx.json();
        const { detectedAt, ...textFields } = body;
        const input = parseFields(textFields, {
          source: { max: 64 }, signal: { max: 64 }, eventId: { max: 128 }, dedupeKey: { max: 128, optional: true },
          title: { max: 160 }, description: { max: 2000, optional: true },
        });
        if (input.source !== monitor.source) throw new AppError(400, 'incident_monitor_source_mismatch', 'The signed source does not match the configured source.');
        if (typeof detectedAt !== 'number' || !Number.isSafeInteger(detectedAt) || detectedAt < 0 || detectedAt > clock()) {
          throw new AppError(400, 'incident_monitor_timestamp_invalid', 'detectedAt must be a non-negative Unix-millisecond timestamp no later than server time.');
        }
        if (!authorizeMonitor) throw new AppError(503, 'incident_monitor_entitlement_unavailable', 'Monitor ingestion entitlement checks are unavailable.');
        await authorizeMonitor(monitor.ownerId);
        const result = await service.declareAutomatically(monitor.ownerId, { ...input, detectedAt });
        return { status: result.created ? 201 : 200, body: result };
      },
    },
    '/v1/incidents': {
      GET: async (ctx): Promise<HttpResult> => ({ status: 200, body: { incidents: await service.list(await requireUser(ctx)) } }),
      POST: async (ctx): Promise<HttpResult> => {
        const ownerId = await requireUser(ctx);
        const body = parseFields(await ctx.json(), { title: { max: 160 }, description: { max: 2000, optional: true } });
        return { status: 201, body: { incident: await service.declareManual(ownerId, body) } };
      },
    },
    '/v1/incidents/alert-controls': {
      GET: async (ctx): Promise<HttpResult> => ({ status: 200, body: await service.getAlertPreferences(await requireUser(ctx)) }),
      POST: async (ctx): Promise<HttpResult> => {
        const ownerId = await requireUser(ctx);
        return { status: 200, body: await service.updateAlertPreferences(ownerId, await ctx.json()) };
      },
    },
    '/v1/incidents/alerts': {
      GET: async (ctx): Promise<HttpResult> => ({ status: 200, body: await service.listAlerts(await requireUser(ctx)) }),
    },
    '/v1/incidents/alerts/read': {
      POST: async (ctx): Promise<HttpResult> => {
        const ownerId = await requireUser(ctx);
        const body = parseFields(await ctx.json(), { alertId: { max: 128 } });
        return { status: 200, body: await service.markAlertRead(ownerId, body.alertId) };
      },
    },
    '/v1/incidents/security-mode/enable': {
      POST: async (ctx): Promise<HttpResult> => {
        const ownerId = await requireUser(ctx);
        const body = parseFields(await ctx.json(), { incidentId: { max: 128 } });
        return { status: 200, body: await service.enableSecurityMode(ownerId, body.incidentId) };
      },
    },
    '/v1/incidents/security-mode/get': {
      POST: async (ctx): Promise<HttpResult> => {
        const ownerId = await requireUser(ctx);
        const body = parseFields(await ctx.json(), { incidentId: { max: 128 } });
        return { status: 200, body: await service.getSecurityMode(ownerId, body.incidentId) };
      },
    },
    '/v1/incidents/replay': {
      POST: async (ctx): Promise<HttpResult> => {
        const ownerId = await requireUser(ctx);
        const body = parseFields(await ctx.json(), { incidentId: { max: 128 } });
        return { status: 200, body: await service.replay(ownerId, body.incidentId) };
      },
    },
    '/v1/incidents/mobile': {
      GET: async (ctx): Promise<HttpResult> => ({
        status: 200,
        body: await service.mobileInbox(await requireUser(ctx)),
      }),
    },
    '/v1/incidents/mobile/action': {
      POST: async (ctx): Promise<HttpResult> => {
        const ownerId = await requireUser(ctx);
        const body = parseFields(await ctx.json(), { incidentId: { max: 128 }, action: { max: 16 } });
        return { status: 200, body: await service.mobileAction(ownerId, body.incidentId, body.action) };
      },
    },
    '/v1/incidents/get': {
      POST: async (ctx): Promise<HttpResult> => {
        const ownerId = await requireUser(ctx);
        const body = parseFields(await ctx.json(), { incidentId: { max: 128 } });
        return { status: 200, body: { incident: await service.get(ownerId, body.incidentId) } };
      },
    },
    '/v1/incidents/automatic': {
      POST: async (ctx): Promise<HttpResult> => {
        const ownerId = await requireUser(ctx);
        const body = parseFields(await ctx.json(), {
          source: { max: 64 }, signal: { max: 64 }, eventId: { max: 128 }, dedupeKey: { max: 128, optional: true },
          title: { max: 160 }, description: { max: 2000, optional: true },
        });
        const result = await service.declareAutomatically(ownerId, body);
        return { status: result.created ? 201 : 200, body: result };
      },
    },
    '/v1/incidents/acknowledge': { POST: async (ctx): Promise<HttpResult> => { const ownerId = await requireUser(ctx); const body = parseFields(await ctx.json(), { incidentId: { max: 128 } }); return { status: 200, body: await service.transition(ownerId, body.incidentId, 'acknowledged') }; } },
    '/v1/incidents/resolve': { POST: async (ctx): Promise<HttpResult> => { const ownerId = await requireUser(ctx); const body = parseFields(await ctx.json(), { incidentId: { max: 128 } }); return { status: 200, body: await service.transition(ownerId, body.incidentId, 'resolved') }; } },
    '/v1/incidents/integrations/providers': {
      GET: async (ctx): Promise<HttpResult> => {
        await requireUser(ctx);
        return { status: 200, body: { providers: listIncidentNotificationProviders() } };
      },
    },
    '/v1/incidents/analytics': { POST: async (ctx): Promise<HttpResult> => { const ownerId = await requireUser(ctx); return { status: 200, body: await service.analytics(ownerId) }; } },
    '/v1/incidents/similar': {
      POST: async (ctx): Promise<HttpResult> => {
        const ownerId = await requireUser(ctx);
        const body = parseFields(await ctx.json(), { incidentId: { max: 128 } });
        return { status: 200, body: await service.searchSimilarPastIncidents(ownerId, body.incidentId) };
      },
    },
    '/v1/incidents/blast-radius': {
      POST: async (ctx): Promise<HttpResult> => {
        const ownerId = await requireUser(ctx);
        return { status: 200, body: await service.blastRadius(ownerId, await ctx.json()) };
      },
    },
    '/v1/incidents/customer-impact/estimate': {
      POST: async (ctx): Promise<HttpResult> => {
        const ownerId = await requireUser(ctx);
        return { status: 200, body: await service.estimateCustomerImpact(ownerId, await ctx.json()) };
      },
    },
    '/v1/incidents/timeline': {
      POST: async (ctx): Promise<HttpResult> => {
        const ownerId = await requireUser(ctx);
        const body = parseFields(await ctx.json(), { incidentId: { max: 128 } });
        return { status: 200, body: await service.timeline(ownerId, body.incidentId) };
      },
    },
    '/v1/incidents/postmortem/publish': {
      POST: async (ctx): Promise<HttpResult> => {
        const ownerId = await requireUser(ctx);
        const body = parseFields(await ctx.json(), {
          incidentId: { max: 128 }, title: { max: 160 }, summary: { max: 2000 },
          rootCause: { max: 5000 }, impact: { max: 5000 },
        });
        return { status: 201, body: await service.publishPostmortem(ownerId, body) };
      },
    },
    '/v1/incidents/postmortem/revoke': {
      POST: async (ctx): Promise<HttpResult> => {
        const ownerId = await requireUser(ctx);
        const body = parseFields(await ctx.json(), { publicationId: { max: 128 } });
        return { status: 200, body: await service.revokePublicPostmortem(ownerId, body.publicationId) };
      },
    },
    '/v1/public/postmortems/get': {
      POST: async (ctx): Promise<HttpResult> => {
        const body = parseFields(await ctx.json(), { publicToken: { max: 43 } });
        const postmortem = await service.getPublicPostmortem(body.publicToken);
        if (!postmortem) throw new AppError(404, 'public_postmortem_not_found', 'Published postmortem not found.');
        return { status: 200, body: { postmortem } };
      },
    },
    '/v1/incidents/postmortem/draft': {
      POST: async (ctx): Promise<HttpResult> => {
        const ownerId = await requireUser(ctx);
        const body = parseFields(await ctx.json(), { incidentId: { max: 128 } });
        return { status: 200, body: await service.draftPostmortem(ownerId, body.incidentId) };
      },
    },
    '/v1/incidents/action-items': {
      POST: async (ctx): Promise<HttpResult> => {
        const ownerId = await requireUser(ctx);
        const body = parseFields(await ctx.json(), {
          incidentId: { max: 128 }, title: { max: 160 }, description: { max: 2000, optional: true },
        });
        return { status: 201, body: { actionItem: await service.createActionItem(ownerId, body) } };
      },
    },
    '/v1/incidents/action-items/list': {
      POST: async (ctx): Promise<HttpResult> => {
        const ownerId = await requireUser(ctx);
        const body = parseFields(await ctx.json(), { incidentId: { max: 128 } });
        return { status: 200, body: { actionItems: await service.listActionItems(ownerId, body.incidentId) } };
      },
    },
    '/v1/incidents/action-items/complete': {
      POST: async (ctx): Promise<HttpResult> => {
        const ownerId = await requireUser(ctx);
        const body = parseFields(await ctx.json(), { actionItemId: { max: 128 } });
        return { status: 200, body: await service.completeActionItem(ownerId, body.actionItemId) };
      },
    },

    '/v1/incidents/learning-loop': {
      POST: async (ctx): Promise<HttpResult> => {
        const ownerId = await requireUser(ctx);
        const body = parseFields(await ctx.json(), { incidentId: { max: 128 } });
        const result = await service.generateLearningLoop(ownerId, body.incidentId);
        return { status: result.created ? 201 : 200, body: result };
      },
    },
    '/v1/incidents/learning-loop/get': {
      POST: async (ctx): Promise<HttpResult> => {
        const ownerId = await requireUser(ctx);
        const body = parseFields(await ctx.json(), { incidentId: { max: 128 } });
        return { status: 200, body: { learningLoop: await service.getLearningLoop(ownerId, body.incidentId) } };
      },
    },


    '/v1/incidents/drills': {
      GET: async (ctx): Promise<HttpResult> => ({ status: 200, body: { drills: await service.listDrills(await requireUser(ctx)) } }),
      POST: async (ctx): Promise<HttpResult> => { const ownerId = await requireUser(ctx); const body = await ctx.json() as unknown as CreateIncidentDrillInput; return { status: 201, body: { drill: await service.createDrill(ownerId, body) } }; },
    },
    '/v1/incidents/drills/get': { POST: async (ctx): Promise<HttpResult> => { const ownerId = await requireUser(ctx); const body = parseFields(await ctx.json(), { drillId: { max: 128 } }); return { status: 200, body: { drill: await service.getDrill(ownerId, body.drillId) } }; } },
    '/v1/incidents/drills/start': { POST: async (ctx): Promise<HttpResult> => { const ownerId = await requireUser(ctx); const body = parseFields(await ctx.json(), { drillId: { max: 128 } }); return { status: 201, body: { execution: await service.startDrill(ownerId, body.drillId) } }; } },
    '/v1/incidents/drills/executions': { GET: async (ctx): Promise<HttpResult> => ({ status: 200, body: { executions: await service.listDrillExecutions(await requireUser(ctx)) } }) },
    '/v1/incidents/drills/executions/get': { POST: async (ctx): Promise<HttpResult> => { const ownerId = await requireUser(ctx); const body = parseFields(await ctx.json(), { executionId: { max: 128 } }); return { status: 200, body: { execution: await service.getDrillExecution(ownerId, body.executionId) } }; } },
    '/v1/incidents/drills/executions/step/complete': { POST: async (ctx): Promise<HttpResult> => { const ownerId = await requireUser(ctx); const body = await ctx.json() as unknown as CompleteRunbookStepInput; return { status: 200, body: await service.completeDrillStep(ownerId, body) }; } },
    '/v1/runbooks': {
      GET: async (ctx): Promise<HttpResult> => ({ status: 200, body: { runbooks: await service.listRunbooks(await requireUser(ctx)) } }),
      POST: async (ctx): Promise<HttpResult> => {
        const ownerId = await requireUser(ctx);
        const body = await ctx.json() as unknown as CreateRunbookInput;
        return { status: 201, body: { runbook: await service.createRunbook(ownerId, body) } };
      },
    },
    '/v1/runbooks/get': {
      POST: async (ctx): Promise<HttpResult> => {
        const ownerId = await requireUser(ctx);
        const body = parseFields(await ctx.json(), { runbookId: { max: 128 } });
        return { status: 200, body: { runbook: await service.getRunbook(ownerId, body.runbookId) } };
      },
    },
    '/v1/runbooks/from-learning-loop': {
      POST: async (ctx): Promise<HttpResult> => {
        const ownerId = await requireUser(ctx);
        const body = parseFields(await ctx.json(), { incidentId: { max: 128 }, runbookUpdateId: { max: 128 } });
        return { status: 201, body: { runbook: await service.createRunbookFromLearningLoop(ownerId, body) } };
      },
    },
    '/v1/runbooks/publish': {
      POST: async (ctx): Promise<HttpResult> => {
        const ownerId = await requireUser(ctx);
        const body = parseFields(await ctx.json(), { runbookId: { max: 128 } });
        return { status: 200, body: await service.publishRunbook(ownerId, body.runbookId) };
      },
    },
    '/v1/runbooks/executions': {
      GET: async (ctx): Promise<HttpResult> => ({ status: 200, body: { executions: await service.listRunbookExecutions(await requireUser(ctx)) } }),
    },
    '/v1/runbooks/executions/start': {
      POST: async (ctx): Promise<HttpResult> => {
        const ownerId = await requireUser(ctx);
        const body = parseFields(await ctx.json(), { runbookId: { max: 128 } });
        return { status: 201, body: { execution: await service.startRunbookExecution(ownerId, body.runbookId) } };
      },
    },
    '/v1/runbooks/executions/get': {
      POST: async (ctx): Promise<HttpResult> => {
        const ownerId = await requireUser(ctx);
        const body = parseFields(await ctx.json(), { executionId: { max: 128 } });
        return { status: 200, body: { execution: await service.getRunbookExecution(ownerId, body.executionId) } };
      },
    },
    '/v1/runbooks/executions/step/complete': {
      POST: async (ctx): Promise<HttpResult> => {
        const ownerId = await requireUser(ctx);
        const body = await ctx.json() as unknown as CompleteRunbookStepInput;
        return { status: 200, body: await service.completeRunbookStep(ownerId, body) };
      },
    },

  };
}
