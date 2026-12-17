// SPDX-FileCopyrightText: 2026 Monica contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const lib = require('./ci-lib.cjs');
const runner = require('./ci.cjs');

function temporary(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'monica-ci-check-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  return directory;
}

test('each missing/blank setting skips the actual runner before context or network access', async () => {
  for (const env of [{}, { TESTRIGOR_API_KEY: 'dummy' }, { TESTRIGOR_SUITE_ID: lib.profile.suiteId },
    { TESTRIGOR_API_KEY: ' ', TESTRIGOR_SUITE_ID: lib.profile.suiteId },
    { TESTRIGOR_API_KEY: 'dummy', TESTRIGOR_SUITE_ID: ' ' }]) {
    assert.equal(lib.configuration(env), false);
    await runner.main('run', env);
  }
});

test('untrusted event/ref is rejected before privileged work', t => {
  const directory = temporary(t);
  const event = path.join(directory, 'event.json');
  fs.writeFileSync(event, JSON.stringify({ repository: { default_branch: 'main' } }));
  const env = { GITHUB_EVENT_PATH: event, GITHUB_EVENT_NAME: 'pull_request', GITHUB_REF: 'refs/heads/main' };
  assert.throws(() => lib.context(env), /manual/);
  env.GITHUB_EVENT_NAME = 'workflow_dispatch';
  env.GITHUB_REF = 'refs/heads/feature';
  assert.throws(() => lib.context(env), /Untrusted/);
});

test('mismatched suite and rejected token never fall back to another credential', async t => {
  const original = globalThis.fetch;
  let calls = 0;
  t.after(() => { globalThis.fetch = original; });
  globalThis.fetch = async () => { calls++; return new Response('{}', { status: 403 }); };
  await assert.rejects(runner.api('another-suite', 'dummy', '/status'), /Wrong designated/);
  assert.equal(calls, 0);
  await assert.rejects(runner.api(lib.profile.suiteId, 'dummy', '/status'), /403/);
  assert.equal(calls, 1);
});

test('interrupted setup removes only owned partial resources; foreign labels block deletion', t => {
  const directory = temporary(t);
  const job = { owner: 'monica-e2e-ci-123-1', privateDir: directory, artifacts: path.join(directory, 'artifacts') };
  const state = { owner: job.owner, container: job.owner, network: job.owner + '-network', volume: job.owner + '-storage' };
  lib.write(path.join(directory, 'state.json'), state);
  const removed = [];
  runner.clean(job, (...args) => removed.push(args), kind => kind === 'container' ? null : { Labels: { 'monica.e2e.owner': job.owner } });
  assert.deepEqual(removed.map(args => args[0]), ['volume', 'network']);
  assert.throws(() => runner.clean(job, () => assert.fail('must not delete'), () => ({ Labels: { 'monica.e2e.owner': 'other' } })), /unowned/);
  lib.write(path.join(directory, 'state.json'), { ...state, container: 'someone-else' });
  assert.throws(() => runner.clean(job, () => assert.fail('must not delete')), /Unexpected container/);
});

function scopeFixture() {
  const cases = Array.from({ length: 5 }, (_, i) => ({ description: 'case-' + i, customSteps: 'check that page contains "' + i + '"' }));
  const rules = Array.from({ length: 3 }, (_, i) => ({ name: 'rule-' + i, steps: 'click "' + i + '"' }));
  const scope = { cases, rules, ids: Object.fromEntries(cases.map((c, i) => [c.description, 'uuid-' + i])),
    target: 'http://localhost:12345/vaults/e2e-exploration', branch: 'main', sha: 'a'.repeat(40) };
  const body = { url: scope.target, branch: { name: scope.branch, commit: scope.sha }, labels: [lib.profile.caseLabel],
    baselineMutations: structuredClone(cases), ruleMutations: rules, settings: { httpProxyString: 'tunnel.testrigor.com:40001' }, forceCancelPreviousTesting: true };
  return { scope, body };
}

test('dispatch guard enforces exact five/three, identities and cancellation disabled', () => {
  const { scope, body } = scopeFixture();
  const guarded = lib.guardSubmission(body, scope);
  assert.equal(guarded.forceCancelPreviousTesting, false);
  assert.equal(guarded.baselineMutations[0].testCaseUuid, 'uuid-0');
  for (const change of [b => { b.explicitMutations = true; }, b => { b.storedValues = {}; },
    b => { b.baselineMutations[0].description = 'foreign'; }, b => { b.baselineMutations.push(b.baselineMutations[0]); },
    b => { b.ruleMutations.pop(); }, b => { b.branch.commit = 'wrong'; }, b => { b.settings.retry = 2; }]) {
    const changed = structuredClone(body);
    change(changed);
    assert.throws(() => lib.guardSubmission(changed, scope));
  }
});

test('frozen validation fingerprint rejects changed steps, rules and labels', () => {
  const { scope } = scopeFixture();
  const fingerprint = lib.inputFingerprint(scope.cases, scope.rules);
  assert.equal(lib.inputFingerprint([...scope.cases].reverse(), [...scope.rules].reverse()), fingerprint);
  for (const mutate of [copy => { copy.cases[0].customSteps += '\nclick "new"'; },
    copy => { copy.rules[0].steps += '\nclick "new"'; }, copy => { copy.cases[0].labels = ['new']; }]) {
    const changed = structuredClone(scope);
    mutate(changed);
    assert.notEqual(lib.inputFingerprint(changed.cases, changed.rules), fingerprint);
  }
});

test('hosted qualification selects only TC-01 before the distinct complete five-case phase', () => {
  const { scope } = scopeFixture();
  scope.cases[0].description = 'TC-01-contact-name-persists';
  scope.cases[0].labels = ['monica-tc01-probe-20261216'];
  scope.ids = Object.fromEntries(scope.cases.map((item, index) => [item.description, 'uuid-' + index]));
  const scopes = lib.executionScopes(scope, true);
  assert.deepEqual(scopes.map(item => item.phase), ['probe', 'full']);
  assert.deepEqual(scopes.map(item => item.cases.length), [1, 5]);
  assert.deepEqual(Object.keys(scopes[0].ids), ['TC-01-contact-name-persists']);
  const probe = scopes[0];
  const body = { url: probe.target, branch: { name: probe.branch, commit: probe.sha }, labels: [probe.label],
    baselineMutations: structuredClone(probe.cases), ruleMutations: probe.rules,
    settings: { httpProxyString: 'tunnel.testrigor.com:40001' } };
  assert.equal(lib.guardSubmission(body, probe).forceCancelPreviousTesting, false);
  body.labels = [lib.profile.caseLabel];
  assert.throws(() => lib.guardSubmission(body, probe));
});

test('actual CLI fetch hook reserves one start and blocks busy suites and credential forwarding', async t => {
  const directory = temporary(t);
  const { scope, body } = scopeFixture();
  lib.write(path.join(directory, 'scope.json'), scope);
  const originalFetch = globalThis.fetch;
  const originalDirectory = process.env.MONICA_E2E_PRIVATE;
  const originalToken = process.env.TESTRIGOR_API_KEY;
  const hook = require.resolve('./ci-guard.cjs');
  t.after(() => {
    globalThis.fetch = originalFetch;
    if (originalDirectory === undefined) delete process.env.MONICA_E2E_PRIVATE; else process.env.MONICA_E2E_PRIVATE = originalDirectory;
    if (originalToken === undefined) delete process.env.TESTRIGOR_API_KEY; else process.env.TESTRIGOR_API_KEY = originalToken;
    delete require.cache[hook];
  });
  process.env.MONICA_E2E_PRIVATE = directory;
  process.env.TESTRIGOR_API_KEY = 'fixture-token';
  let busy = true;
  let starts = 0;
  globalThis.fetch = async (url, options) => {
    if (String(url).endsWith('/status')) {
      assert.equal(new Headers(options.headers).get('accept'), 'application/json', 'Idle reads must negotiate JSON');
      return Response.json({ status: busy ? 'Running' : 'Finished' });
    }
    starts++;
    assert.equal(JSON.parse(options.body).forceCancelPreviousTesting, false);
    return Response.json({ taskId: 'owned-run' });
  };
  delete require.cache[hook];
  require(hook);
  const url = 'https://app.testrigor.com/api/v1/apps/' + lib.profile.suiteId + '/retest';
  const options = { method: 'POST', headers: { 'auth-token': 'fixture-token' }, body: JSON.stringify(body) };
  await assert.rejects(fetch(url, options), /busy/);
  assert.equal(starts, 0);
  assert(!fs.existsSync(path.join(directory, 'reserved')));
  busy = false;
  await fetch(url, options);
  assert.equal(starts, 1);
  assert(fs.existsSync(path.join(directory, 'reserved')));
  await assert.rejects(fetch(url, options), /Second/);
  await assert.rejects(fetch('https://example.test/steal', options));
  await assert.rejects(fetch('https://testrigor-storage.s3.amazonaws.com/file', { headers: options.headers }));
  assert.equal(starts, 1);
});

test('nonzero CLI exits, wrong identities and repeated flows cannot produce a clean result', () => {
  const { scope } = scopeFixture();
  const run = { id: 'run', applicationId: lib.profile.suiteId, url: scope.target, status: 'Finished', errorStats: [], testStats: { total: 5, passed: 5, failed: 0 } };
  const cases = scope.cases.map(item => ({ name: item.description, testCaseUuid: scope.ids[item.description], status: 'Passed', executions: [{ status: 'Passed' }] }));
  lib.reconcile(run, cases, scope, 'run', 0);
  for (const code of [1, 2, null, undefined]) assert.throws(() => lib.reconcile(run, cases, scope, 'run', code));
  const wrong = structuredClone(cases);
  wrong[0].testCaseUuid = 'foreign';
  assert.throws(() => lib.reconcile(run, wrong, scope, 'run', 0));
  wrong[0] = structuredClone(cases[0]);
  wrong[0].executions.push({ status: 'Passed' });
  assert.throws(() => lib.reconcile(run, wrong, scope, 'run', 0));
});

test('JUnit verifier rejects stale reports and equal-count wrong identities', t => {
  const directory = temporary(t);
  const { scope } = scopeFixture();
  const report = path.join(directory, 'report.xml');
  const scopeFile = path.join(directory, 'scope.json');
  lib.write(scopeFile, scope);
  const xml = run => `<testsuites><properties><properties name="taskId" value="${run}"/><properties name="testSuiteId" value="${lib.profile.suiteId}"/><properties name="siteUrl" value="${scope.target}"/></properties><testsuite>${Object.values(scope.ids).map(id => `<testcase><properties><properties name="testCaseUuid" value="${id}"/></properties></testcase>`).join('')}</testsuite></testsuites>`;
  const verify = () => spawnSync(process.platform === 'win32' ? 'python' : 'python3', [path.join(__dirname, 'ci-junit.py'), report, scopeFile, 'fresh', lib.profile.suiteId], { encoding: 'utf8' });
  fs.writeFileSync(report, xml('fresh'));
  assert.equal(verify().status, 0);
  fs.writeFileSync(report, xml('stale'));
  assert.notEqual(verify().status, 0);
  fs.writeFileSync(report, xml('fresh').replace('uuid-0', 'foreign'));
  assert.notEqual(verify().status, 0);
  scope.ids = { 'case-0': 'uuid-0' };
  lib.write(scopeFile, scope);
  fs.writeFileSync(report, xml('fresh'));
  assert.equal(verify().status, 0, 'A matching one-case qualification report must reconcile');
});

test('protected values stay typed, date must be future, and logs mask encoded forms', () => {
  const values = { futureDate: '15/01/2030', username: 'ci@example.test', password: 'synthetic-"secret"-value', vaultName: lib.profile.vaultName };
  const globals = Object.entries(values).map(([key, value]) => ({ key, value, type: key === 'password' ? 'PROTECTED' : 'TEXT' }));
  assert.deepEqual(lib.fixtureValues(globals, new Date('2026-12-17')), values);
  assert.throws(() => lib.fixtureValues(globals, new Date('2030-01-16')));
  assert.throws(() => lib.fixtureValues(globals.map(item => ({ ...item, type: 'TEXT' }))));
  for (const representation of [values.password, JSON.stringify(values.password).slice(1, -1), encodeURIComponent(values.password)]) {
    assert.equal(lib.redact(representation, [values.password]), '[REDACTED]');
  }
});
