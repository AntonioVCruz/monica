// SPDX-FileCopyrightText: 2026 Monica contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const profile = require('./ci-profile.json');

function configuration(env) {
  return Boolean(env.TESTRIGOR_API_KEY?.trim() && env.TESTRIGOR_SUITE_ID?.trim());
}

function context(env) {
  const event = JSON.parse(fs.readFileSync(env.GITHUB_EVENT_PATH, 'utf8'));
  assert.equal(env.GITHUB_EVENT_NAME, 'workflow_dispatch', 'Only manual dispatch is supported');
  assert.equal(env.GITHUB_REF, 'refs/heads/' + event.repository.default_branch, 'Untrusted ref');
  assert(/^[0-9]+$/.test(env.GITHUB_RUN_ID || ''), 'Invalid run ID');
  assert(/^[0-9]+$/.test(env.GITHUB_RUN_ATTEMPT || ''), 'Invalid run attempt');
  assert(/^[a-f0-9]{40}$/.test(env.GITHUB_SHA || ''), 'Invalid source SHA');
  const owner = `monica-e2e-ci-${env.GITHUB_RUN_ID}-${env.GITHUB_RUN_ATTEMPT}`;
  return {
    owner,
    branch: env.GITHUB_REF_NAME || event.repository.default_branch,
    sha: env.GITHUB_SHA,
    workspace: path.resolve(env.GITHUB_WORKSPACE || process.cwd()),
    privateDir: path.join(env.RUNNER_TEMP, owner),
    artifacts: path.resolve(env.GITHUB_WORKSPACE || process.cwd(), 'build/e2e-ci-artifacts', owner),
  };
}

function redact(text, secrets) {
  let result = String(text);
  for (const secret of secrets.filter(Boolean)) {
    for (const representation of [secret, JSON.stringify(secret).slice(1, -1), encodeURIComponent(secret)]) {
      result = result.split(representation).join('[REDACTED]');
    }
  }
  return result;
}

function hash(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function write(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value, null, 2) + '\n', { mode: 0o600 });
}

function command(program, args, options = {}) {
  const result = spawnSync(program, args, { encoding: 'utf8', windowsHide: true, ...options });
  if (result.error || result.status !== 0) {
    throw new Error(`${path.basename(program)} failed with exit ${result.status ?? 'unknown'}`);
  }
  return result.stdout?.trim() || '';
}

function cliRoot() {
  const root = process.platform === 'win32'
    ? path.join(process.env.APPDATA, 'npm/node_modules')
    : command('npm', ['root', '--global']);
  return path.join(root, '@testrigor/testrigor-cli');
}

function ownedState(state, job) {
  assert.equal(state.owner, job.owner, 'Fixture state belongs to another job');
  assert.equal(state.container, job.owner, 'Unexpected container');
  assert.equal(state.volume, job.owner + '-storage', 'Unexpected volume');
  assert.equal(state.network, job.owner + '-network', 'Unexpected network');
}

function fixtureCounts(state, owner) {
  assert.equal(state.owner, owner);
  assert.equal(state.accounts, 1);
  assert.equal(state.users, 1);
  assert.equal(state.vaults, 1);
  assert.equal(state.vaultName, profile.vaultName);
  assert.equal(state.locale, 'en');
  assert.equal(state.timezone, 'UTC');
  assert.equal(state.welcomed, true);
  assert.deepEqual(state.counts, { Contact: 1, Relationship: 0, LifeEvent: 0, Reminder: 0 }, 'Fixture has residue');
}

function fixtureValues(items, now = new Date()) {
  assert.deepEqual(items.map(item => item.key).sort(), ['futureDate', 'password', 'username', 'vaultName']);
  const values = Object.fromEntries(items.map(item => [item.key, item.value]));
  for (const item of items) {
    assert.equal(item.type, item.key === 'password' ? 'PROTECTED' : 'TEXT', 'Unexpected global type');
    assert.equal(typeof item.value, 'string', 'Suite variable value is unavailable');
  }
  assert(values.username.endsWith('@example.test'), 'Synthetic email required');
  assert(values.password.length >= 16, 'Protected fixture password is invalid');
  assert.equal(values.vaultName, profile.vaultName);
  assert(/^\d{2}\/\d{2}\/\d{4}$/.test(values.futureDate), 'Invalid future control date');
  const [day, month, year] = values.futureDate.split('/').map(Number);
  assert(Date.UTC(year, month - 1, day) > now.getTime(), 'Future control date expired');
  return values;
}

function normalized(steps) {
  return steps.replace(/\r\n/g, '\n').trim();
}

function inventoryMatches(remote, expected, kind) {
  const name = item => item.description || item.name;
  assert.equal(remote.length, expected.length, `Unexpected ${kind} count`);
  assert.equal(new Set(remote.map(name)).size, expected.length, `Duplicate ${kind}`);
  for (const item of remote) {
    const local = expected.find(candidate => name(candidate) === name(item));
    assert(local, `Unexpected saved ${kind}`);
    assert.equal(normalized(item.customSteps ?? item.steps ?? item.custom_steps), normalized(local.customSteps ?? local.steps), `Saved ${kind} differs`);
    if (kind === 'cases') {
      assert.equal(item.disabled, false, 'Saved case is disabled');
      assert(local.labels.includes(profile.caseLabel) && item.labels.includes(profile.caseLabel), 'Full-scope label is missing');
    }
    if (kind === 'rules') assert.equal(item.autoApplyRule, false, 'Automatic rule scope is unsupported');
  }
}

function inputFingerprint(cases, rules) {
  const project = (items, name, steps) => items.map(item => ({ name: item[name], steps: normalized(item[steps]),
    labels: [...(item.labels || [])].sort() })).sort((a, b) => a.name.localeCompare(b.name));
  return hash(JSON.stringify({ cases: project(cases, 'description', 'customSteps'), rules: project(rules, 'name', 'steps') }));
}

function guardSubmission(body, scope) {
  assert.equal(body.url, scope.target);
  assert(!body.explicitMutations, 'Root replacement is forbidden in CI');
  assert(!body.storedValues, 'Runtime credential overrides are forbidden');
  assert(!body.testCaseUuids && !body.excludedLabels && !body.isAutoCreateAIBasedRulesEnabled);
  assert.deepEqual(body.branch, { name: scope.branch, commit: scope.sha });
  assert.deepEqual(body.labels, [scope.label || profile.caseLabel]);
  assert.deepEqual(body.baselineMutations.map(c => c.description).sort(), scope.cases.map(c => c.description).sort());
  assert.deepEqual(body.ruleMutations.map(r => r.name).sort(), scope.rules.map(r => r.name).sort());
  assert.deepEqual(Object.keys(body.settings), ['httpProxyString']);
  assert(/^tunnel\.testrigor\.com:\d+$/.test(body.settings.httpProxyString));
  for (const item of body.baselineMutations) {
    const expected = scope.cases.find(c => c.description === item.description);
    assert.equal(item.customSteps, expected.customSteps);
    assert(!item.datasetName && !item.dataSetName);
    item.testCaseUuid = scope.ids[item.description];
    assert(item.testCaseUuid, 'Saved identity is missing');
  }
  for (const item of body.ruleMutations) assert.equal(item.steps, scope.rules.find(r => r.name === item.name).steps);
  return { ...body, forceCancelPreviousTesting: false };
}

function reconcile(run, cases, scope, runId, cliExit) {
  assert.equal(cliExit, 0, 'CLI returned a failure');
  assert.equal(run.id, runId);
  assert.equal(run.applicationId, profile.suiteId);
  assert.equal(run.url, scope.target);
  assert.equal(run.status, 'Finished');
  assert.deepEqual(run.errorStats, []);
  assert.equal(run.testStats.total, scope.cases.length);
  assert.equal(run.testStats.passed, scope.cases.length);
  for (const [key, value] of Object.entries(run.testStats)) {
    if (!['total', 'passed'].includes(key)) assert.equal(value, 0, 'Incomplete or failed execution');
  }
  assert.equal(cases.length, scope.cases.length);
  assert.deepEqual(cases.map(c => c.name).sort(), scope.cases.map(c => c.description).sort());
  for (const item of cases) {
    assert.equal(item.testCaseUuid, scope.ids[item.name], 'Wrong case identity');
    assert.equal(item.status, 'Passed');
    assert.equal(item.executions.length, 1, 'Repeated or missing flow');
    assert.equal(item.executions[0].status, 'Passed');
  }
}

function executionScopes(scope, qualify) {
  const full = { ...scope, phase: 'full', label: profile.caseLabel, casePath: 'tests/E2E/test-cases/*.yaml' };
  if (!qualify) return [full];
  const first = scope.cases.find(item => item.description === 'TC-01-contact-name-persists');
  assert(first, 'The first qualification case is missing');
  const label = 'monica-tc01-probe-20261216';
  assert(first.labels.includes(label), 'Qualification label is missing');
  return [{ ...scope, phase: 'probe', cases: [first], ids: { [first.description]: scope.ids[first.description] },
    label, casePath: 'tests/E2E/test-cases/TC-01-contact-name-persists.yaml' }, full];
}

module.exports = { profile, configuration, context, redact, hash, write, command, cliRoot, ownedState, fixtureCounts, fixtureValues, inventoryMatches, inputFingerprint, guardSubmission, reconcile, executionScopes };
