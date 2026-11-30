import { describe, it } from 'node:test';
import { strict as assert } from 'node:assert';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { atLeast, fingerprintOf, type Finding } from '../src/modules/security/findings.ts';
import { compileCustomRules, isPlaceholder, scanDirectory, scanFile, scanText, shannonEntropy } from '../src/modules/security/secrets.ts';
import { DEFAULT_POLICY, loadPolicy, parsePolicy, PolicyError } from '../src/modules/security/policy.ts';
import { applyBaseline, loadBaseline, makeBaseline, parseBaseline, BaselineError } from '../src/modules/security/baseline.ts';
import { toSarif } from '../src/modules/security/sarif.ts';

const AWS_KEY = 'AKIAIOSFODNN7EXAMPLE';
const GITHUB_TOKEN = 'ghp_' + 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8';

describe('security kit: findings primitives', () => {
  it('ranks severities and fingerprints deterministically', () => {
    assert.equal(atLeast('high', 'medium'), true);
    assert.equal(atLeast('low', 'medium'), false);
    const a = fingerprintOf('rule', 'file.txt', 's3cr3tvalue');
    const b = fingerprintOf('rule', 'file.txt', 's3cr3tvalue');
    const c = fingerprintOf('rule', 'other.txt', 's3cr3tvalue');
    assert.equal(a, b);
    assert.notEqual(a, c);
    assert.match(a, /^[0-9a-f]{32}$/);
  });
});

describe('security kit: entropy and placeholders', () => {
  it('scores entropy and rejects placeholders, not secrets', () => {
    assert.equal(shannonEntropy(''), 0);
    assert.ok(shannonEntropy('aaaaaaaaaaaaaaaa') < 0.1);
    assert.ok(shannonEntropy('Kx9$mQ2vLp7#Rt4z') > 3.4);
    for (const p of ['${DB_PASSWORD}', '$MY_SECRET', 'changeme', 'your-password-here', 'EXAMPLE_KEY', 'xxxxREDACTEDxxxx', 'redacted-value-goes-here', 'process.env.SIGNING_KEY']) {
      assert.equal(isPlaceholder(p), true, p);
    }
    assert.equal(isPlaceholder('Kx9$mQ2vLp7#Rt4zAb'), false);
  });
});

describe('security kit: scanText', () => {
  it('finds high-severity credentials and reports redacted hints only', () => {
    const findings = scanText(`token = "${AWS_KEY}"\nconst t = "${GITHUB_TOKEN}";\n`, 'src/a.ts');
    const rules = findings.map((f) => f.ruleId);
    assert.ok(rules.includes('aws-access-key'), JSON.stringify(rules));
    assert.ok(rules.includes('github-token'), JSON.stringify(rules));
    for (const f of findings) {
      assert.equal(f.check, 'secret');
      assert.equal(f.severity, 'high');
      assert.match(f.detail ?? '', /redacted/);
      assert.ok(!JSON.stringify(f).includes(AWS_KEY));
      assert.ok(!JSON.stringify(f).includes(GITHUB_TOKEN));
      assert.equal(f.line >= 1 && f.line <= 2, true);
      assert.ok(f.fix.length > 20);
    }
  });

  it('finds a private key, a JWT (medium) and a database URL with a password', () => {
    const pem = '-----BEGIN RSA PRIVATE KEY-----\nabc\n-----END RSA PRIVATE KEY-----';
    const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c';
    const dbUrl = 'postgres://admin:Sup3rS3cretPass@db.internal.example:5432/forge';
    const findings = scanText(`${pem}\nBearer ${jwt}\nurl=${dbUrl}\n`, 'mixed.txt');
    const byRule = new Map<string, Finding>(findings.map((f): [string, Finding] => [f.ruleId, f]));
    assert.equal(byRule.get('private-key')?.severity, 'high');
    assert.equal(byRule.get('json-web-token')?.severity, 'medium');
    assert.ok(byRule.get('database-url-password'), 'db url password expected');
    assert.ok(!JSON.stringify(findings).includes('Sup3rS3cretPass'));
    assert.ok(!JSON.stringify(findings).includes('-----BEGIN'));
  });

  it('skips allow-marked lines and placeholder assignments', () => {
    assert.deepEqual(scanText(`key = "${AWS_KEY}" // forge:allow-secret\n`, 'allowed.txt'), []);
    assert.deepEqual(scanText(`password = "changeme-or-example-value"\n`, 'placeholder.txt'), []);
  });

  it('honours custom rules from a policy', () => {
    const custom = compileCustomRules([{ id: 'acme-key', description: 'An ACME internal key', pattern: 'acme_[A-Za-z0-9]{20,}', severity: 'high' }]);
    const findings = scanText('k = acme_0123456789abcdefghij\n', 'c.ts', custom);
    assert.equal(findings.length, 1);
    assert.equal(findings[0]?.ruleId, 'acme-key');
  });

  it('never reports two rules for one covered span', () => {
    const line = `const k = "${AWS_KEY}";\n`;
    const findings = scanText(line, 'dup.ts');
    assert.equal(findings.filter((f) => f.line === 1).length, 1);
  });
});

describe('security kit: scanDirectory', () => {
  it('walks a tree, skips ignored paths and build dirs, applies custom rules', () => {
    const root = mkdtempSync(join(tmpdir(), 'forge-sec-'));
    try {
      writeFileSync(join(root, 'app.ts'), `export const k = "${AWS_KEY}";\n`);
      writeFileSync(join(root, 'clean.txt'), 'nothing here\n');
      mkdirSync(join(root, 'node_modules'));
      writeFileSync(join(root, 'node_modules', 'dep.js'), `const k = "${AWS_KEY}";\n`);
      mkdirSync(join(root, 'vendor'));
      writeFileSync(join(root, 'vendor', 'leak.ts'), `const k = "${AWS_KEY}";\n`);
      const policy = parsePolicy({ secrets: { ignorePaths: ['vendor/'] } });
      const scan = scanDirectory(root, policy);
      assert.deepEqual(scan.findings.map((f) => f.file), ['app.ts']);
      assert.ok(scan.filesScanned >= 2);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('skips binary files via scanFile', () => {
    const root = mkdtempSync(join(tmpdir(), 'forge-sec-bin-'));
    try {
      const bin = join(root, 'blob.bin');
      writeFileSync(bin, Buffer.from([0x00, 0x01, 0x02, ...Buffer.from(AWS_KEY)]));
      assert.deepEqual(scanFile(bin, 'blob.bin'), []);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe('security kit: policy parsing (SC-044)', () => {
  it('defaults missing settings and keeps secrets out of reach', () => {
    const p = parsePolicy({});
    assert.deepEqual(p.secrets, DEFAULT_POLICY.secrets);
    assert.deepEqual(p.dependencies.requireLockfile, true);
  });

  it('rejects unknown keys, bad severities, non-https registries and bad custom rules', () => {
    assert.throws(() => parsePolicy({ mischief: true }), PolicyError);
    assert.throws(() => parsePolicy({ secrets: { failOn: 'extreme' } }), PolicyError);
    assert.throws(() => parsePolicy({ dependencies: { allowedRegistries: ['http://insecure/'] } }), PolicyError);
    assert.throws(() => parsePolicy({ secrets: { customRules: [{ id: 'aws-access-key', description: 'x', pattern: 'abc+', severity: 'low' }] } }), PolicyError);
    assert.throws(() => parsePolicy({ secrets: { customRules: [{ id: 'ok-id', description: 'fine', pattern: '[', severity: 'low' }] } }), PolicyError);
    assert.throws(() => parsePolicy({ version: 2 }), PolicyError);
  });

  it('loads the default policy when no file exists', () => {
    const p = loadPolicy(join(tmpdir(), `forge-no-policy-${Date.now()}.json`));
    assert.deepEqual(p, DEFAULT_POLICY);
  });
});

describe('security kit: baseline', () => {
  const finding = (file: string): Finding => ({
    check: 'secret', ruleId: 'aws-access-key', severity: 'high', message: 'found', file, line: 1,
    detail: 'AKIA… (20 characters, redacted)', fingerprint: fingerprintOf('aws-access-key', file, AWS_KEY), fix: 'revoke',
  });

  it('suppresses accepted findings and keeps the rest', () => {
    const f1 = finding('a.ts');
    const f2 = finding('b.ts');
    const baseline = makeBaseline([f1], 'owner reviewed this old test fixture');
    const { remaining, suppressed } = applyBaseline([f1, f2], baseline);
    assert.deepEqual(remaining.map((f) => f.file), ['b.ts']);
    assert.deepEqual(suppressed.map((f) => f.file), ['a.ts']);
    assert.throws(() => makeBaseline([f1], 'no'), BaselineError);
  });

  it('validates strictly and round-trips through parseBaseline', () => {
    const baseline = makeBaseline([finding('c.ts')], 'accepted for the demo corpus');
    assert.deepEqual(parseBaseline(baseline), baseline);
    assert.throws(() => parseBaseline([]), BaselineError);
    assert.throws(() => parseBaseline({ version: 1, accepted: [{ fingerprint: 'short', ruleId: 'r', file: 'f', note: 'reason here' }] }), BaselineError);
    assert.throws(() => parseBaseline({ version: 1, accepted: [{ fingerprint: 'a'.repeat(32), ruleId: 'r', file: 'f', note: 'tiny' }] }), BaselineError);
    assert.equal(loadBaseline(join(tmpdir(), `forge-no-baseline-${Date.now()}.json`)), null);
    assert.throws(() => parseBaseline({ version: 1, accepted: 'all of it' }), BaselineError);
  });
});

describe('security kit: SARIF output (CG-088)', () => {
  it('emits valid SARIF 2.1.0 with redacted messages and stable fingerprints', () => {
    const findings = scanText(`token = "${AWS_KEY}"\n`, 'src/x.ts');
    const sarif = toSarif(findings);
    assert.equal(sarif.version, '2.1.0');
    const runs = sarif.runs as Array<{ tool: { driver: { name: string; rules: Array<{ id: string; defaultConfiguration: { level: string } }> } }; results: Array<{ ruleId: string; level: string; partialFingerprints: Record<string, string>; locations: Array<{ physicalLocation: { artifactLocation: { uri: string }; region: { startLine: number } } }> }> }>;
    assert.equal(runs[0]?.tool.driver.name, 'FORGE safety kit');
    assert.equal(runs[0]?.results[0]?.level, 'error');
    assert.equal(runs[0]?.results[0]?.partialFingerprints['forge/v1'], findings[0]?.fingerprint);
    assert.equal(runs[0]?.results[0]?.locations[0]?.physicalLocation.artifactLocation.uri, 'src/x.ts');
    assert.ok(!JSON.stringify(sarif).includes(AWS_KEY));
  });
});
