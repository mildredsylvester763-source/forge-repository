import { describe, it } from 'node:test';
import { strict as assert } from 'node:assert';
import { randomUUID } from 'node:crypto';
import { openDatabase, migrate } from '../src/kernel/sqlite.ts';
import { kernelMigrations } from '../src/kernel/migrations.ts';
import { identityMigrations } from '../src/modules/identity/index.ts';
import { incidentMigrations } from '../src/modules/incidents/index.ts';
import { InMemoryIncidentStore, SqliteIncidentStore, PostgresIncidentStore, SlaCreditPolicyService, calculateSlaCreditPreview } from '../src/modules/incidents/index.ts';
import { makeTestPool } from './pg-helpers.ts';

const completePolicy = {
  ownerId: 'sla-customer',
  serviceKey: 'api-primary',
  reason: 'Owner policy configuration test',
  uptimeTarget: { target: 'fixture-only', window: 'fixture-only' },
  downtimeSource: 'monitor-fixture',
  maintenanceExclusions: [],
  formula: { op: 'multiply', left: { op: 'input', name: 'units' }, right: { op: 'constant', value: 3 } },
  creditCapMinor: 50,
  currencyCode: 'NGN',
  creditDestination: 'fixture-destination',
};

describe('OB-063 configurable SLA credit policy', () => {
  it('fails closed, requires explicit admin approval, resets on edits and previews only capped integer results', async () => {
    let now = 1_800_000_000_000;
    const store = new InMemoryIncidentStore();
    const service = new SlaCreditPolicyService(store, ['configured-admin'], () => now);
    await assert.rejects(() => service.configure('not-admin', completePolicy), /administrator/);
    const draft = await service.configure('configured-admin', completePolicy);
    assert.equal(draft.enabled, false);
    assert.equal(draft.approvalStatus, 'pending');
    assert.equal(draft.uptimeTarget?.target, 'fixture-only');
    assert.equal(draft.downtimeSource, 'monitor-fixture');
    assert.equal(draft.creditDestination, 'fixture-destination');
    assert.equal((await service.eventsForAdmin('configured-admin', 'sla-customer', 'api-primary')).length, 1);
    assert.throws(() => calculateSlaCreditPreview(draft, { source: 'monitor-fixture', inputs: { units: 40 } }), /disabled/);
    await assert.rejects(() => service.approve('configured-admin', { ownerId: 'sla-customer', serviceKey: 'api-primary', reason: 'Approve incomplete' }), /explicitly configured/);
    const approved = await service.approve('configured-admin', { ownerId: 'sla-customer', serviceKey: 'api-primary', reason: 'Explicit fixture approval' });
    assert.equal(approved.enabled, true);
    assert.equal(approved.approvalStatus, 'approved');
    assert.equal(approved.approvedBy, 'configured-admin');
    const preview = calculateSlaCreditPreview(approved, { source: 'monitor-fixture', inputs: { units: 40 } });
    assert.deepEqual(preview, { amountMinor: 50, currencyCode: 'NGN', destination: 'fixture-destination', capped: true, posted: false });
    assert.throws(() => calculateSlaCreditPreview(approved, { source: 'untrusted-source', inputs: { units: 40 } }), /source/);
    now += 10;
    const edited = await service.configure('configured-admin', { ...completePolicy, creditCapMinor: 75, reason: 'Revised fixture policy' });
    assert.equal(edited.enabled, false);
    assert.equal(edited.approvalStatus, 'pending');
    assert.equal(edited.approvedBy, null);
    assert.equal(edited.revision, 2);
    assert.equal((await service.eventsForAdmin('configured-admin', 'sla-customer', 'api-primary')).length, 3);
    assert.throws(() => calculateSlaCreditPreview(edited, { source: 'monitor-fixture', inputs: { units: 40 } }), /disabled/);
  });

  it('refuses incomplete values and formulas that would require an unapproved rounding rule', async () => {
    const store = new InMemoryIncidentStore();
    const service = new SlaCreditPolicyService(store, ['admin'], () => 1_800_000_000_000);
    const incomplete = await service.configure('admin', { ownerId: 'owner', serviceKey: 'service', reason: 'Incomplete fixture' });
    assert.equal(incomplete.enabled, false);
    await assert.rejects(() => service.approve('admin', { ownerId: 'owner', serviceKey: 'service', reason: 'Try incomplete' }), /explicitly configured/);
    const full = await service.configure('admin', {
      ...completePolicy, ownerId: 'owner', serviceKey: 'rounding-service',
      formula: { op: 'divide', left: { op: 'input', name: 'numerator' }, right: { op: 'constant', value: 2 } },
      creditCapMinor: 100, reason: 'Rounding fixture policy',
    });
    const approved = await service.approve('admin', { ownerId: 'owner', serviceKey: 'rounding-service', reason: 'Approve fixture' });
    assert.equal(full.enabled, false);
    assert.throws(() => calculateSlaCreditPreview(approved, { source: 'monitor-fixture', inputs: { numerator: 3 } }), /fractional minor unit/);
    await assert.rejects(() => service.configure('stranger', completePolicy), /administrator/);
    const noAdmins = new SlaCreditPolicyService(store, [], () => 1_800_000_000_000);
    await assert.rejects(() => noAdmins.configure('admin', completePolicy), /administrator/);
  });

  it('persists policy values and append-only events in SQLite; configuration updates disable prior approval', async () => {
    const db = openDatabase(':memory:');
    try {
      migrate(db, 'kernel', kernelMigrations);
      migrate(db, 'identity', identityMigrations);
      migrate(db, 'incidents', incidentMigrations);
      const now = 1_800_000_000_000;
      const adminId = randomUUID(), ownerId = randomUUID();
      for (const [id, email] of [[adminId, 'sla-admin@forge.test'], [ownerId, 'sla-owner@forge.test']] as const) {
        db.prepare('INSERT INTO users (id,email,display_name,password_hash,status,created_at,updated_at,password_changed_at,password_compromised_at,version) VALUES (?,?,?,?,?,?,?,?,?,?)')
          .run(id, email, 'SLA Test', 'test-hash', 'active', now, now, now, null, 1);
      }
      const store = new SqliteIncidentStore(db);
      const service = new SlaCreditPolicyService(store, [adminId], () => now);
      const saved = await service.configure(adminId, { ...completePolicy, ownerId, reason: 'SQLite configuration' });
      assert.equal(saved.enabled, false);
      const approved = await service.approve(adminId, { ownerId, serviceKey: 'api-primary', reason: 'SQLite approval' });
      assert.equal(approved.enabled, true);
      const persisted = await new SqliteIncidentStore(db).getSlaCreditPolicy(ownerId, 'api-primary');
      assert.equal(persisted?.enabled, true);
      assert.equal(persisted?.creditCapMinor, 50);
      assert.equal((await store.listSlaCreditPolicyEvents(ownerId, 'api-primary')).length, 2);
      const edited = await service.configure(adminId, { ...completePolicy, ownerId, creditCapMinor: 80, reason: 'SQLite edit' });
      assert.equal(edited.enabled, false);
      assert.equal((await store.listSlaCreditPolicyEvents(ownerId, 'api-primary')).length, 3);
      assert.throws(() => db.prepare('UPDATE incident_sla_credit_policy_events SET reason=? WHERE event_sequence=1').run('tamper'));
    } finally {
      db.close();
    }
  });

  it('persists and atomically approves policy configuration in PostgreSQL', async (t) => {
    const testPool = await makeTestPool();
    try {
      if (!testPool.real) {
        t.skip('requires the CI PostgreSQL service');
        return;
      }
      const now = 1_800_000_000_000;
      const adminId = randomUUID(), ownerId = randomUUID();
      for (const [id, email] of [[adminId, 'sla-admin-' + adminId + '@forge.test'], [ownerId, 'sla-owner-' + ownerId + '@forge.test']] as const) {
        await testPool.pool.query(
          'INSERT INTO users (id,email,display_name,password_hash,status,created_at,updated_at,password_changed_at,password_compromised_at,version) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',
          [id, email, 'SLA Test', 'test-hash', 'active', now, now, now, null, 1],
        );
      }
      const store = new PostgresIncidentStore(testPool.pool);
      const service = new SlaCreditPolicyService(store, [adminId], () => now);
      const saved = await service.configure(adminId, { ...completePolicy, ownerId, reason: 'Postgres configuration' });
      assert.equal(saved.enabled, false);
      const approved = await service.approve(adminId, { ownerId, serviceKey: 'api-primary', reason: 'Postgres approval' });
      assert.equal(approved.enabled, true);
      assert.equal((await store.listSlaCreditPolicyEvents(ownerId, 'api-primary')).length, 2);
      const second = await service.configure(adminId, { ...completePolicy, ownerId, creditCapMinor: 60, reason: 'Postgres update' });
      assert.equal(second.enabled, false);
    } finally {
      await testPool.pool.end();
      await testPool.cleanup();
    }
  });
});
