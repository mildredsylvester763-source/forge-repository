import test from 'node:test';
import assert from 'node:assert/strict';
import { AppError } from '../src/kernel/errors.ts';
import { definitionUsesConditionalFeatures, gateBuildCiRoutes } from '../src/modules/plans/build-ci-gate.ts';

const plain = { triggers: [{ kind: 'manual' }], steps: [{ id: 'a' }] };
const conditional = { triggers: [{ kind: 'push', paths: ['src/**'] }], steps: [{ id: 'a' }] };

test('detects the BD-017 surface only', () => {
  assert.equal(definitionUsesConditionalFeatures(plain), false);
  assert.equal(definitionUsesConditionalFeatures(conditional), true);
  assert.equal(definitionUsesConditionalFeatures({ steps: [{ when: {} }] }), true);
});

test('a conditional definition is refused when the plan does not unlock BD-017', async () => {
  const routes = gateBuildCiRoutes(
    { '/v1/build-ci/pipelines': { POST: async () => ({ status: 201, body: {} }) } },
    { canUse: async () => ({ allowed: false, gate: 'plus', plan: 'free', reason: 'plan_too_low' }) } as never,
    { authenticate: async () => ({ user: { id: 'u' } }) } as never,
    { name: 'session' },
  );
  const post = routes['/v1/build-ci/pipelines']!.POST!;
  const ctx = (definition: unknown) => ({ cookie: () => 's', json: async () => ({ definition }) }) as never;
  assert.equal((await post(ctx(plain))).status, 201);
  await assert.rejects(post(ctx(conditional)), (error: unknown) => error instanceof AppError && error.code === 'plan_required');
});
