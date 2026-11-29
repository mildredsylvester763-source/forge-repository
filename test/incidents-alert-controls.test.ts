import { describe, it } from 'node:test';
import { strict as assert } from 'node:assert';
import { GOOD_PASSWORD, sessionCookie, startHarness } from './helpers.ts';
import { IncidentService, InMemoryIncidentStore, quietHoursEndAt } from '../src/modules/incidents/index.ts';

async function signedIn(h: Awaited<ReturnType<typeof startHarness>>, email: string): Promise<{ cookie: string; userId: string }> {
  const registered = await h.post('/v1/auth/register', { email, password: GOOD_PASSWORD, displayName: 'Alert Tester' });
  assert.equal(registered.status, 201);
  const userId = ((await registered.json()) as { user: { id: string } }).user.id;
  const signed = await h.post('/v1/auth/sign-in', { email, password: GOOD_PASSWORD });
  assert.equal(signed.status, 200);
  return { cookie: sessionCookie(signed), userId };
}

describe('quiet hours and alert-fatigue controls (OB-068)', () => {
  it('calculates overnight quiet-hours boundaries in the configured timezone, including DST', () => {
    const allDays = [0,1,2,3,4,5,6];
    const utcNow = Date.UTC(2026, 10, 29, 23, 30);
    assert.equal(quietHoursEndAt(utcNow, {
      timezone: 'UTC', startTime: '22:00', endTime: '07:00', daysOfWeek: allDays,
    }), Date.UTC(2026, 10, 30, 7, 0));
    const dstNow = Date.UTC(2026, 10, 1, 5, 30);
    assert.equal(quietHoursEndAt(dstNow, {
      timezone: 'America/New_York', startTime: '22:00', endTime: '07:00', daysOfWeek: allDays,
    }), Date.UTC(2026, 10, 1, 12, 0));
  });

  it('coalesces repeated signals, defers during quiet hours and applies the owner-selected repeat interval after read', async () => {
    let now = Date.UTC(2026, 10, 29, 23, 30);
    const owner = 'alert-owner';
    const other = 'alert-other';
    const service = new IncidentService(new InMemoryIncidentStore(), () => now, [
      { source: 'monitor', signal: 'service_unavailable' },
    ]);
    await service.updateAlertPreferences(owner, {
      quietHours: { timezone: 'UTC', startTime: '22:00', endTime: '07:00', daysOfWeek: [0,1,2,3,4,5,6] },
      minimumRepeatIntervalMinutes: 30,
    });
    const first = await service.declareAutomatically(owner, {
      source: 'monitor', signal: 'service_unavailable', eventId: 'event-1', dedupeKey: 'api', title: 'API unavailable',
    });
    now += 1_000;
    const second = await service.declareAutomatically(owner, {
      source: 'monitor', signal: 'service_unavailable', eventId: 'event-2', dedupeKey: 'api', title: 'API still unavailable',
    });
    assert.ok(first.alert);
    assert.ok(second.alert);
    assert.equal(first.alert.id, second.alert.id);
    assert.equal(second.alert.occurrenceCount, 2);
    assert.equal(second.alert.availableAt, Date.UTC(2026, 10, 30, 7, 0));
    assert.equal((await service.listAlerts(owner)).alerts[0]?.deliveryState, 'deferred');
    assert.equal((await service.listAlerts(other)).alerts.length, 0);
    await assert.rejects(
      service.markAlertRead(owner, second.alert.id),
      (error: unknown) => typeof error === 'object' && error !== null && 'code' in error && (error as {code:string}).code === 'incident_alert_deferred',
    );
    now = second.alert.availableAt;
    const read = await service.markAlertRead(owner, second.alert.id);
    assert.equal(read.changed, true);
    now += 60_000;
    const next = await service.declareAutomatically(owner, {
      source: 'monitor', signal: 'service_unavailable', eventId: 'event-3', dedupeKey: 'api', title: 'API remains unavailable',
    });
    assert.ok(next.alert);
    assert.notEqual(next.alert.id, second.alert.id);
    assert.equal(next.alert.availableAt, now - 60_000 + 30 * 60_000);
    const duplicate = await service.declareAutomatically(owner, {
      source: 'monitor', signal: 'service_unavailable', eventId: 'event-3', dedupeKey: 'api', title: 'Duplicate event',
    });
    assert.equal(duplicate.duplicate, true);
    assert.equal(duplicate.alert, null);
    assert.equal((await service.listAlerts(owner)).alerts.length, 2);
  });

  it('validates schedules and enforces Plus gating, authenticated ownership and SQLite persistence', async () => {
    const h = await startHarness({
      FORGE_DATABASE_PATH: ':memory:',
      FORGE_INCIDENT_AUTO_TRIGGERS: JSON.stringify([{ source: 'monitor', signal: 'service_unavailable' }]),
    });
    try {
      const owner = await signedIn(h, 'alert-controls-owner@forge.test');
      const free = await signedIn(h, 'alert-controls-free@forge.test');
      const other = await signedIn(h, 'alert-controls-other@forge.test');
      await h.app.plans.setPlan(owner.userId, 'plus');
      await h.app.plans.setPlan(other.userId, 'plus');
      assert.equal((await h.get('/v1/incidents/alert-controls')).status, 401);
      assert.equal((await h.get('/v1/incidents/alert-controls', { cookie: free.cookie })).status, 402);
      const invalid = await h.post('/v1/incidents/alert-controls', {
        quietHours: { timezone: 'Mars/Olympus', startTime: '25:00', endTime: '07:00', daysOfWeek: [0] },
        minimumRepeatIntervalMinutes: 5,
      }, { cookie: owner.cookie });
      assert.equal(invalid.status, 400);
      const saved = await h.post('/v1/incidents/alert-controls', {
        quietHours: null, minimumRepeatIntervalMinutes: 5,
      }, { cookie: owner.cookie });
      assert.equal(saved.status, 200);
      const readPreferences = await h.get('/v1/incidents/alert-controls', { cookie: owner.cookie });
      assert.equal(readPreferences.status, 200);
      assert.equal((await readPreferences.json() as {minimumRepeatIntervalMinutes:number}).minimumRepeatIntervalMinutes, 5);
      const created = await h.post('/v1/incidents/automatic', {
        source: 'monitor', signal: 'service_unavailable', eventId: 'sqlite-alert-1', dedupeKey: 'api', title: 'API unavailable',
      }, { cookie: owner.cookie });
      assert.equal(created.status, 201);
      const createdBody = await created.json() as { alert: { id: string; availableAt: number } };
      assert.ok(createdBody.alert.id);
      const inbox = await h.get('/v1/incidents/alerts', { cookie: owner.cookie });
      assert.equal(inbox.status, 200);
      assert.equal((await inbox.json() as {alerts:unknown[]}).alerts.length, 1);
      const marked = await h.post('/v1/incidents/alerts/read', { alertId: createdBody.alert.id }, { cookie: owner.cookie });
      assert.equal(marked.status, 200);
      assert.equal((await marked.json() as {changed:boolean}).changed, true);
      const foreign = await h.post('/v1/incidents/alerts/read', { alertId: createdBody.alert.id }, { cookie: other.cookie });
      assert.equal(foreign.status, 404);
      const exportResponse = await h.post('/v1/account/export', {}, { cookie: owner.cookie });
      assert.equal(exportResponse.status, 200);
      const exported = await exportResponse.json() as { modules: { incidents: { alertPreferences: unknown; alerts: unknown[] } } };
      assert.ok(exported.modules.incidents.alertPreferences);
      assert.equal(exported.modules.incidents.alerts.length, 1);
    } finally { await h.close(); }
  });
});
