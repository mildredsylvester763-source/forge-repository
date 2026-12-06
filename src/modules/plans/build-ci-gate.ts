import { AppError } from '../../kernel/errors.ts';
import type { RouteTable, RequestContext } from '../../kernel/http.ts';
import type { IdentityService } from '../identity/identity-service.ts';
import type { PlansService } from './plans-service.ts';

interface CookieConfig { name: string; }

/** Routes whose POST body carries a candidate pipeline definition. */
const CANDIDATE_ROUTES = [
  '/v1/build-ci/pipelines',
  '/v1/build-ci/pipelines/dry-run',
  '/v1/build-ci/pipelines/dry-run/scenarios',
] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * True when a raw pipeline definition uses the BD-017 surface: step conditions,
 * step path filters or trigger path filters. Works on unvalidated input so the
 * gate can inspect a candidate before the pipeline validator runs.
 */
export function definitionUsesConditionalFeatures(definition: unknown): boolean {
  if (!isRecord(definition)) return false;
  const triggers = definition.triggers;
  if (Array.isArray(triggers) && triggers.some((t) => isRecord(t) && Array.isArray(t.paths) && t.paths.length > 0)) return true;
  const steps = definition.steps;
  if (!Array.isArray(steps)) return false;
  return steps.some((s) => isRecord(s) && (isRecord(s.when) || (Array.isArray(s.paths) && s.paths.length > 0)));
}

/**
 * BD-017 only. The per-route Build & CI gates live in ROUTE_GATES and are enforced by
 * applyRouteGates; this adds the check that depends on the request body: a definition that
 * uses step conditions or path filters needs the BD-017 plan wherever it is submitted.
 */
export function gateBuildCiRoutes(routes: RouteTable, plans: PlansService, identity: IdentityService, cookie: CookieConfig): RouteTable {
  const gated: RouteTable = { ...routes };
  for (const path of CANDIDATE_ROUTES) {
    const inner = routes[path];
    const handler = inner?.POST;
    if (!inner || !handler) continue;
    gated[path] = {
      ...inner,
      POST: async (ctx: RequestContext) => {
        const auth = await identity.authenticate(ctx.cookie(cookie.name));
        if (!auth) throw new AppError(401, 'unauthenticated', 'Sign in required.');
        let definition: unknown;
        try {
          definition = (await ctx.json()).definition;
        } catch {
          // Invalid content type or JSON is the inner route's validation error to raise.
          return handler(ctx);
        }
        if (definitionUsesConditionalFeatures(definition)) {
          const verdict = await plans.canUse(auth.user.id, 'BD-017');
          if (!verdict.allowed) {
            throw new AppError(402, 'plan_required', 'Conditional and path-based pipelines require a higher plan.', {
              details: { feature: 'BD-017', gate: verdict.gate, plan: verdict.plan, reason: verdict.reason },
            });
          }
        }
        return handler(ctx);
      },
    };
  }
  return gated;
}
