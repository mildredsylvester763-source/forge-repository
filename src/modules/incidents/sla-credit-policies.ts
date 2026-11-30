import { randomUUID } from 'node:crypto';
import { AppError } from '../../kernel/errors.ts';
import type { HttpResult, RequestContext, RouteTable } from '../../kernel/http.ts';
import { IdentityService, sessionCredential } from '../identity/index.ts';
import type { IncidentStore } from './store.ts';
import type { SlaCreditFormulaNode, SlaCreditPolicyEventDraft, SlaCreditPolicyRecord } from './types.ts';

function objectValue(value: unknown, field: string, maxLength = 8192): Readonly<Record<string, unknown>> | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'object' || Array.isArray(value)) throw new AppError(400, 'sla_credit_policy_invalid', field + ' must be an object or null.');
  const serialized = JSON.stringify(value);
  if (!serialized || serialized.length > maxLength) throw new AppError(400, 'sla_credit_policy_invalid', field + ' is too large or cannot be serialized.');
  return JSON.parse(serialized) as Record<string, unknown>;
}

function arrayValue(value: unknown, field: string, maxLength = 8192): readonly unknown[] | null {
  if (value === null || value === undefined) return null;
  if (!Array.isArray(value)) throw new AppError(400, 'sla_credit_policy_invalid', field + ' must be an array or null.');
  const serialized = JSON.stringify(value);
  if (serialized.length > maxLength) throw new AppError(400, 'sla_credit_policy_invalid', field + ' is too large or cannot be serialized.');
  return JSON.parse(serialized) as unknown[];
}

function parseFormulaNode(value: unknown, depth = 0, counter = { count: 0 }): SlaCreditFormulaNode {
  counter.count += 1;
  if (depth > 12 || counter.count > 128 || !value || typeof value !== 'object' || Array.isArray(value)) {
    throw new AppError(400, 'sla_credit_formula_invalid', 'The formula must be a bounded integer-expression tree.');
  }
  const node = value as Record<string, unknown>;
  const keys = Object.keys(node);
  if (node.op === 'constant') {
    if (keys.some((key) => key !== 'op' && key !== 'value') || typeof node.value !== 'number' || !Number.isSafeInteger(node.value)) {
      throw new AppError(400, 'sla_credit_formula_invalid', 'Formula constants must be safe integers.');
    }
    return { op: 'constant', value: node.value };
  }
  if (node.op === 'input') {
    if (keys.some((key) => key !== 'op' && key !== 'name') || typeof node.name !== 'string' || !/^[A-Za-z][A-Za-z0-9_.-]{0,63}$/.test(node.name)) {
      throw new AppError(400, 'sla_credit_formula_invalid', 'Formula input names must be valid identifiers.');
    }
    return { op: 'input', name: node.name };
  }
  if (node.op === 'negate') {
    if (keys.some((key) => key !== 'op' && key !== 'value')) throw new AppError(400, 'sla_credit_formula_invalid', 'The negate formula node has unknown fields.');
    return { op: 'negate', value: parseFormulaNode(node.value, depth + 1, counter) };
  }
  const binary = ['add', 'subtract', 'multiply', 'divide', 'min', 'max'];
  if (typeof node.op !== 'string' || !binary.includes(node.op) ||
    keys.some((key) => key !== 'op' && key !== 'left' && key !== 'right') ||
    !Object.prototype.hasOwnProperty.call(node, 'left') || !Object.prototype.hasOwnProperty.call(node, 'right')) {
    throw new AppError(400, 'sla_credit_formula_invalid', 'Formula operators must be supported binary integer operations.');
  }
  return {
    op: node.op as 'add' | 'subtract' | 'multiply' | 'divide' | 'min' | 'max',
    left: parseFormulaNode(node.left, depth + 1, counter),
    right: parseFormulaNode(node.right, depth + 1, counter),
  };
}

function evaluateFormula(node: SlaCreditFormulaNode, inputs: Readonly<Record<string, number>>): bigint {
  if (node.op === 'constant') return BigInt(node.value);
  if (node.op === 'input') {
    const value = inputs[node.name];
    if (typeof value !== 'number' || !Number.isSafeInteger(value)) {
      throw new AppError(422, 'sla_credit_formula_input_missing', 'A required integer measurement input is missing: ' + node.name);
    }
    return BigInt(value);
  }
  if (node.op === 'negate') return -evaluateFormula(node.value, inputs);
  const left = evaluateFormula(node.left, inputs);
  const right = evaluateFormula(node.right, inputs);
  if (node.op === 'add') return left + right;
  if (node.op === 'subtract') return left - right;
  if (node.op === 'multiply') return left * right;
  if (node.op === 'min') return left < right ? left : right;
  if (node.op === 'max') return left > right ? left : right;
  if (right === 0n) throw new AppError(422, 'sla_credit_formula_division_by_zero', 'The configured formula divides by zero.');
  if (left % right !== 0n) {
    throw new AppError(422, 'sla_credit_formula_rounding_undefined', 'The configured formula produces a fractional minor unit; no rounding policy has been approved.');
  }
  return left / right;
}

export interface SlaCreditCalculationPreview {
  readonly amountMinor: number;
  readonly currencyCode: string;
  readonly destination: string;
  readonly capped: boolean;
  readonly posted: false;
}

export function calculateSlaCreditPreview(
  policy: SlaCreditPolicyRecord,
  measurement: { readonly source: string; readonly inputs: Readonly<Record<string, number>> },
): SlaCreditCalculationPreview {
  if (!policy.enabled || policy.approvalStatus !== 'approved') {
    throw new AppError(409, 'sla_credit_policy_disabled', 'SLA credits are disabled until an administrator approves a complete policy.');
  }
  if (!policy.downtimeSource || measurement.source !== policy.downtimeSource) {
    throw new AppError(422, 'sla_credit_source_mismatch', 'The measurement source does not match the approved SLA downtime source.');
  }
  if (!policy.formula || policy.creditCapMinor === null || !policy.currencyCode || !policy.creditDestination) {
    throw new AppError(409, 'sla_credit_policy_incomplete', 'The approved SLA credit policy is missing required calculation values.');
  }
  const result = evaluateFormula(policy.formula, measurement.inputs);
  if (result < 0n) throw new AppError(422, 'sla_credit_formula_negative', 'The configured formula produced a negative credit.');
  const cap = BigInt(policy.creditCapMinor);
  const capped = result > cap;
  const amount = capped ? cap : result;
  return { amountMinor: Number(amount), currencyCode: policy.currencyCode, destination: policy.creditDestination, capped, posted: false };
}

function requiredText(value: unknown, field: string, max: number): string {
  if (typeof value !== 'string') throw new AppError(400, 'sla_credit_policy_invalid', field + ' is required.');
  const cleaned = value.trim();
  if (cleaned.length < 1 || cleaned.length > max) throw new AppError(400, 'sla_credit_policy_invalid', field + ' must contain 1 to ' + max + ' characters.');
  return cleaned;
}
function reasonText(value: unknown): string {
  if (typeof value !== 'string' || value.trim().length < 5 || value.trim().length > 500) {
    throw new AppError(400, 'sla_credit_policy_invalid', 'reason must contain 5 to 500 characters.');
  }
  return value.trim();
}
function recordBody(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new AppError(400, 'sla_credit_policy_invalid', 'A policy object is required.');
  return value as Record<string, unknown>;
}
function nullableText(value: unknown, field: string, max: number): string | null {
  if (value === null || value === undefined) return null;
  return requiredText(value, field, max);
}

export class SlaCreditPolicyService {
  private readonly store: IncidentStore;
  private readonly adminUsers: readonly string[];
  private readonly clock: () => number;

  constructor(store: IncidentStore, adminUsers: readonly string[], clock: () => number = Date.now) {
    this.store = store;
    this.adminUsers = adminUsers;
    this.clock = clock;
  }

  private assertAdmin(adminId: string): void {
    if (!this.adminUsers.includes(adminId)) throw new AppError(403, 'admin_forbidden', 'This action requires a configured FORGE administrator.');
  }

  async getForOwner(ownerId: string, serviceKey: string): Promise<SlaCreditPolicyRecord | null> {
    return this.store.getSlaCreditPolicy(ownerId, serviceKey);
  }

  async listForAdmin(adminId: string, ownerId: string): Promise<SlaCreditPolicyRecord[]> {
    this.assertAdmin(adminId);
    return this.store.listSlaCreditPolicies(ownerId);
  }

  async eventsForAdmin(adminId: string, ownerId: string, serviceKey: string) {
    this.assertAdmin(adminId);
    return this.store.listSlaCreditPolicyEvents(ownerId, serviceKey);
  }

  async configure(adminId: string, body: unknown): Promise<SlaCreditPolicyRecord> {
    this.assertAdmin(adminId);
    const dto = recordBody(body);
    const allowed = new Set(['ownerId','serviceKey','reason','uptimeTarget','downtimeSource','maintenanceExclusions','formula','creditCapMinor','currencyCode','creditDestination']);
    for (const key of Object.keys(dto)) if (!allowed.has(key)) throw new AppError(400, 'sla_credit_policy_invalid', 'Unknown policy field: ' + key);
    const ownerId = requiredText(dto.ownerId, 'ownerId', 128);
    const serviceKey = requiredText(dto.serviceKey, 'serviceKey', 128);
    if (!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(serviceKey)) throw new AppError(400, 'sla_credit_policy_invalid', 'serviceKey contains unsupported characters.');
    const reason = reasonText(dto.reason);
    const uptimeTarget = objectValue(dto.uptimeTarget ?? null, 'uptimeTarget');
    const downtimeSource = nullableText(dto.downtimeSource, 'downtimeSource', 128);
    const maintenanceExclusions = arrayValue(dto.maintenanceExclusions ?? null, 'maintenanceExclusions');
    const formula = dto.formula === null || dto.formula === undefined ? null : parseFormulaNode(dto.formula);
    const creditCapMinor = dto.creditCapMinor === null || dto.creditCapMinor === undefined ? null : dto.creditCapMinor;
    if (creditCapMinor !== null && (typeof creditCapMinor !== 'number' || !Number.isSafeInteger(creditCapMinor) || creditCapMinor < 0)) {
      throw new AppError(400, 'sla_credit_policy_invalid', 'creditCapMinor must be a non-negative safe integer or null.');
    }
    const currencyCode = nullableText(dto.currencyCode, 'currencyCode', 3);
    if (currencyCode !== null && !/^[A-Z]{3}$/.test(currencyCode)) throw new AppError(400, 'sla_credit_policy_invalid', 'currencyCode must be an uppercase three-letter code.');
    const creditDestination = nullableText(dto.creditDestination, 'creditDestination', 64);
    const now = this.clock();
    const record: SlaCreditPolicyRecord = {
      id: randomUUID(), ownerId, serviceKey, enabled: false, approvalStatus: 'pending',
      uptimeTarget, downtimeSource, maintenanceExclusions, formula, creditCapMinor,
      currencyCode, creditDestination, revision: 1, createdAt: now, updatedAt: now,
      approvedBy: null, approvedAt: null,
    };
    const event: SlaCreditPolicyEventDraft = {
      id: randomUUID(), ownerId, serviceKey, eventType: 'configured', actorId: adminId,
      reason, payload: { uptimeTarget, downtimeSource, maintenanceExclusions, formula, creditCapMinor, currencyCode, creditDestination },
      occurredAt: now,
    };
    return this.store.saveSlaCreditPolicyDraft(record, event);
  }

  async approve(adminId: string, body: unknown): Promise<SlaCreditPolicyRecord> {
    this.assertAdmin(adminId);
    const dto = recordBody(body);
    for (const key of Object.keys(dto)) if (!['ownerId','serviceKey','reason'].includes(key)) throw new AppError(400, 'sla_credit_policy_invalid', 'Unknown approval field: ' + key);
    const ownerId = requiredText(dto.ownerId, 'ownerId', 128);
    const serviceKey = requiredText(dto.serviceKey, 'serviceKey', 128);
    const reason = reasonText(dto.reason);
    const now = this.clock();
    const event: SlaCreditPolicyEventDraft = {
      id: randomUUID(), ownerId, serviceKey, eventType: 'approved', actorId: adminId,
      reason, payload: { approval: 'explicit_admin_approval' }, occurredAt: now,
    };
    const saved = await this.store.approveSlaCreditPolicy(ownerId, serviceKey, adminId, now, event);
    if (!saved) throw new AppError(409, 'sla_credit_policy_incomplete', 'A policy can be approved only after every SLA value is explicitly configured.');
    return saved;
  }
}

export function slaCreditPolicyRoutes(
  store: IncidentStore,
  identity: IdentityService,
  cookie: { name: string },
  adminUsers: readonly string[],
  clock: () => number,
): RouteTable {
  const service = new SlaCreditPolicyService(store, adminUsers, clock);
  const requireUser = async (ctx: RequestContext): Promise<string> => {
    const auth = await identity.authenticate(sessionCredential(ctx, cookie.name));
    if (!auth) throw new AppError(401, 'unauthenticated', 'Sign in required.');
    return auth.user.id;
  };
  return {
    '/v1/incidents/sla-credit-policy': {
      POST: async (ctx): Promise<HttpResult> => {
        const ownerId = await requireUser(ctx);
        const body = recordBody(await ctx.json());
        const serviceKey = requiredText(body.serviceKey, 'serviceKey', 128);
        return { status: 200, body: { policy: await service.getForOwner(ownerId, serviceKey) } };
      },
    },
    '/v1/admin/incidents/sla-credit-policies/configure': {
      POST: async (ctx): Promise<HttpResult> => {
        const adminId = await requireUser(ctx);
        return { status: 200, body: { policy: await service.configure(adminId, await ctx.json()) } };
      },
    },
    '/v1/admin/incidents/sla-credit-policies/approve': {
      POST: async (ctx): Promise<HttpResult> => {
        const adminId = await requireUser(ctx);
        return { status: 200, body: { policy: await service.approve(adminId, await ctx.json()) } };
      },
    },
    '/v1/admin/incidents/sla-credit-policies/list': {
      POST: async (ctx): Promise<HttpResult> => {
        const adminId = await requireUser(ctx);
        const body = recordBody(await ctx.json());
        const ownerId = requiredText(body.ownerId, 'ownerId', 128);
        return { status: 200, body: { policies: await service.listForAdmin(adminId, ownerId) } };
      },
    },
    '/v1/admin/incidents/sla-credit-policies/events': {
      POST: async (ctx): Promise<HttpResult> => {
        const adminId = await requireUser(ctx);
        const body = recordBody(await ctx.json());
        const ownerId = requiredText(body.ownerId, 'ownerId', 128);
        const serviceKey = requiredText(body.serviceKey, 'serviceKey', 128);
        return { status: 200, body: { events: await service.eventsForAdmin(adminId, ownerId, serviceKey) } };
      },
    },
  };
}
