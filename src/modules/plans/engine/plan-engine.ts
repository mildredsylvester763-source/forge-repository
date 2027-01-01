/**
 * FORGE plan gates — the PLAN GATE LAW (8 Nov 2026).
 * Every feature in the catalog carries exactly ONE gate: the lowest plan that unlocks it.
 * Internal rows are forge machinery: never sold, never enforced. Prices live in config only,
 * never here.
 *
 * 3 Dec 2026 — rank and group (Plan Hooks Part B). Every plan has a RANK (0 to 4, how high
 * its features go) and a GROUP (0 personal, 1 team, 2 enterprise):
 *   free 0/0, plus 1/0, pro 2/0, max 3/0, ultra 4/0,
 *   studio 3/1, team 2/1 (shown as Business Plus), business_pro 3/1, enterprise 4/2.
 * Plus and Pro rows need that rank. Team rows need a group plan of rank 2 or higher.
 * Enterprise rows need the enterprise group. No catalog row is tagged Max or Ultra yet, so
 * those two gates do not exist yet; the plans already carry ranks 3 and 4 for them.
 *
 * 10 Nov 2026 — the engine law, from the With-Plans catalog, the Plan Hooks build notes
 * and the Engine Row Map (Google Drive): the TEN creative engines are open to every plan
 * at free level, limited by credits; a pass or an all-round plan raises the limits and
 * removes the watermark. Engine rows are NEVER locked — checkEntitlement and canUse always
 * allow them and say which limit level applies (free_level or paid_level). Passes are sold
 * per engine, under any base plan, and never bundled into one "creative" pass.
 */
export type PlanId = 'free' | 'plus' | 'pro' | 'max' | 'ultra' | 'studio' | 'team' | 'business_pro' | 'enterprise';
export type GateId = 'free' | 'plus' | 'pro' | 'team' | 'enterprise' | 'internal' | 'engine';

export const PLAN_IDS: readonly PlanId[] = ['free', 'plus', 'pro', 'max', 'ultra', 'studio', 'team', 'business_pro', 'enterprise'];

/** Every user is at least Free; no account row is needed for it. */
export const DEFAULT_PLAN: PlanId = 'free';

export interface PlanLevel {
  /** 0 free, 1 plus, 2 pro, 3 max, 4 ultra. */
  readonly rank: number;
  /** 0 personal, 1 team, 2 enterprise. */
  readonly group: number;
}

export const PLAN_LEVELS: Readonly<Record<PlanId, PlanLevel>> = {
  free: { rank: 0, group: 0 },
  plus: { rank: 1, group: 0 },
  pro: { rank: 2, group: 0 },
  max: { rank: 3, group: 0 },
  ultra: { rank: 4, group: 0 },
  studio: { rank: 3, group: 1 },
  team: { rank: 2, group: 1 },
  business_pro: { rank: 3, group: 1 },
  enterprise: { rank: 4, group: 2 },
};

/** The lowest rank and group that satisfy each enforced gate. */
const GATE_NEEDS: Readonly<Record<Exclude<GateId, 'internal' | 'engine'>, PlanLevel>> = {
  free: { rank: 0, group: 0 },
  plus: { rank: 1, group: 0 },
  pro: { rank: 2, group: 0 },
  team: { rank: 2, group: 1 },
  enterprise: { rank: 4, group: 2 },
};

/**
 * The ten creative engines (Engine Row Map + With-Plans catalog, 10 Nov 2026), by code.
 * Sold per engine under any base plan; open to every plan at free level.
 */
export const ENGINES: readonly string[] = ['painting', 'manhwa', 'music', 'voice', 'audio', 'video', 'film', '3d', 'games', 'writing'];

/** The catalog full name for each engine code, as used in the With-Plans docs. */
export const ENGINE_NAMES: Readonly<Record<string, string>> = {
  painting: 'Painting',
  manhwa: 'Manhwa / comics',
  music: 'Music',
  voice: 'Voice',
  audio: 'Audio',
  video: 'Video and animation',
  film: 'Film',
  '3d': '3D and world',
  games: 'Games',
  writing: 'Writing',
};

export function isEngineCode(value: unknown): value is string {
  return typeof value === 'string' && (ENGINES as readonly string[]).includes(value);
}

/** Engine rows name their engines here (Engine Row Map, 10 Nov 2026). TQ-027 spans three. */
export const ENGINE_BY_FEATURE: Readonly<Record<string, readonly string[]>> = {
  'TQ-027': ['manhwa', '3d', 'music'],
  'RV-035': ENGINES,
};

export interface PlanRecord {
  readonly userId: string;
  readonly plan: PlanId;
  readonly enginePasses: readonly string[];
  readonly updatedAt: number;
}

/** The verdict of a gate check; serializable as-is (it is served by /v1/plans/check). */
export interface Entitlement {
  readonly allowed: boolean;
  readonly feature: string;
  readonly gate: GateId;
  readonly plan: PlanId;
  readonly reason: 'unlocked' | 'plan_too_low' | 'internal';
  /** Engine rows only: overall paid level is granted only when every named engine is paid. */
  readonly engineLimits?: 'free_level' | 'paid_level';
  /** Engine rows only: per-engine limits, so one pass never unlocks another engine. */
  readonly engineLevels?: Readonly<Record<string, 'free' | 'paid'>>;
}

/** Gate prices surfaced to clients (GET /v1/plans/me). Values come from config; this shape is the contract. */
export interface PlanPrices {
  readonly plusUsdPerMonth: number;
  readonly proUsdPerMonth: number;
  readonly maxUsdPerMonth: number;
  readonly ultraUsdPerMonth: number;
  readonly studioUsdPerMonth: number;
  readonly teamUsdPerSeatPerMonth: number;
  readonly businessProUsdPerSeatPerMonth: number;
  readonly teamMinSeats: number;
  readonly enterpriseFromUsdPerMonth: number;
}

export function isPlanId(value: unknown): value is PlanId {
  return typeof value === 'string' && (PLAN_IDS as readonly string[]).includes(value);
}

/**
 * Pure cumulative-plan check. Internal rows are never gated. Engine rows are NEVER locked:
 * each engine is paid only when the matching pass is owned; a multi-engine row is fully
 * paid only when every named engine is paid. Access is always yes, only limits change.
 */
export function checkEntitlement(record: Pick<PlanRecord, 'plan' | 'enginePasses'>, feature: string, gate: GateId): Entitlement {
  const plan = record.plan;
  if (gate === 'internal') return { allowed: true, feature, gate, plan, reason: 'internal' };
  if (gate === 'engine') {
    const engines = ENGINE_BY_FEATURE[feature] ?? [];
    const engineLevels = Object.fromEntries(
      engines.map((engine) => [engine, record.enginePasses.includes(engine) ? 'paid' : 'free']),
    ) as Record<string, 'free' | 'paid'>;
    const allPaid = engines.length > 0 && engines.every((engine) => engineLevels[engine] === 'paid');
    return {
      allowed: true,
      feature,
      gate,
      plan,
      reason: 'unlocked',
      engineLimits: allPaid ? 'paid_level' : 'free_level',
      engineLevels,
    };
  }
  // A plan code this build does not know is refused, never guessed.
  const level: PlanLevel | undefined = PLAN_LEVELS[plan];
  const needs = GATE_NEEDS[gate];
  const allowed = level !== undefined && level.rank >= needs.rank && level.group >= needs.group;
  return { allowed, feature, gate, plan, reason: allowed ? 'unlocked' : 'plan_too_low' };
}
