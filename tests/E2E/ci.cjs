// SPDX-FileCopyrightText: 2026 Monica contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const lib = require('./ci-lib.cjs');
const { profile, command, write } = lib;
const label = 'monica.e2e.owner';

function docker(...args) { return command('docker', args, { maxBuffer: 8 * 1024 * 1024 }); }
function inspect(kind, name) {
  const { spawnSync } = require('node:child_process');
  const result = spawnSync('docker', [kind, 'inspect', name], { encoding: 'utf8', windowsHide: true });
  if (result.status !== 0) {
    // A missing resource is expected during interrupted setup; an unavailable daemon is not.
    docker('info', '--format', '{{.ServerVersion}}');
    assert(/No such|not found/i.test(result.stderr), 'Cannot inspect owned fixture');
    return null;
  }
  return JSON.parse(result.stdout)[0];
}

function clean(job, run = docker, read = inspect) {
  const stateFile = path.join(job.privateDir, 'state.json');
  if (!fs.existsSync(stateFile)) return;
  const state = JSON.parse(fs.readFileSync(stateFile));
  lib.ownedState(state, job);
  for (const [kind, name] of [['container', state.container], ['volume', state.volume], ['network', state.network]]) {
    const resource = read(kind, name);
    if (!resource) continue;
    assert.equal((resource.Config?.Labels || resource.Labels || {})[label], job.owner, 'Refusing unowned teardown');
    if (kind === 'container') run('container', 'rm', '--force', name);
    else run(kind, 'rm', name);
  }
  // Keep reservation/identity evidence until the runner disappears; remove only its app key.
  fs.rmSync(path.join(job.privateDir, 'app.env'), { force: true });
  write(path.join(job.artifacts, 'cleanup.json'), { owner: job.owner, removed: true });
}

async function api(suite, token, suffix, origin = 'https://api2.testrigor.com') {
  assert.equal(suite, profile.suiteId, 'Wrong designated suite');
  assert(['https://api2.testrigor.com', 'https://app.testrigor.com'].includes(origin));
  assert(suffix.startsWith('/') && !suffix.includes('..'));
  const result = await fetch(origin + '/api/v1/apps/' + suite + suffix, {
    headers: { Accept: 'application/json', 'auth-token': token },
    redirect: 'error', signal: AbortSignal.timeout(30000),
  });
  assert(result.ok, 'Suite CI credential/read rejected: HTTP ' + result.status);
  return result.json();
}

async function inventory(suite, token, collection) {
  const items = [];
  for (let page = 0; page < 20; page++) {
    const response = await api(suite, token, `/${collection}?page=${page}&size=100`);
    const data = response.data;
    assert(Array.isArray(data?.content), 'Unknown API inventory shape');
    items.push(...data.content);
    if (data.last === true || data.totalPages === 0 || page + 1 >= data.totalPages) return items;
  }
  throw Error('Inventory exceeds twenty-page limit');
}

function fixture(job, mode, values) {
  return JSON.parse(command('docker', ['exec', '-i', job.owner, 'php', '/tmp/ci-fixture.php', mode], {
    input: values ? JSON.stringify(values) : '', maxBuffer: 1024 * 1024,
  }));
}

async function ready(origin) {
  for (let attempt = 0; attempt < 90; attempt++) {
    try {
      const response = await fetch(origin + '/up', { signal: AbortSignal.timeout(2000) });
      if (response.ok) return;
    } catch { /* App setup is still running. */ }
    await new Promise(resolve => setTimeout(resolve, 2000));
  }
  throw Error('Fixture did not become ready');
}

function fixtureOrigin(job) {
  const container = inspect('container', job.owner);
  const port = container.NetworkSettings.Ports['80/tcp'];
  assert.equal(port.length, 1);
  assert.equal(port[0].HostIp, '127.0.0.1');
  assert(/^\d+$/.test(port[0].HostPort));
  return 'http://localhost:' + port[0].HostPort;
}

async function startFixture(job, values, image) {
  const state = { owner: job.owner, container: job.owner, volume: job.owner + '-storage', network: job.owner + '-network' };
  const stateFile = path.join(job.privateDir, 'state.json');
  assert(!fs.existsSync(stateFile), 'This job has already attempted fixture setup');
  for (const [kind, name] of [['container', state.container], ['volume', state.volume], ['network', state.network]]) {
    assert.equal(inspect(kind, name), null, 'Refusing existing fixture resources');
  }
  write(stateFile, state); // Cleanup works even if the next command is interrupted.
  docker('volume', 'create', '--label', label + '=' + job.owner, state.volume);
  docker('network', 'create', '--label', label + '=' + job.owner, state.network);
  const appEnv = {
    APP_KEY: 'base64:' + crypto.randomBytes(32).toString('base64'), APP_ENV: 'local', APP_DEBUG: 'false',
    APP_URL: 'http://localhost', MONICA_SELF_HOSTED: 'true', DB_CONNECTION: 'sqlite',
    DB_DATABASE: '/var/www/html/storage/database.sqlite', CACHE_STORE: 'database',
    QUEUE_CONNECTION: 'sync', SESSION_DRIVER: 'database', MAIL_MAILER: 'log', LOG_CHANNEL: 'single',
    SCOUT_DRIVER: 'database', NIGHTWATCH_ENABLED: 'false', MONICA_E2E_JOB: job.owner,
  };
  const envFile = path.join(job.privateDir, 'app.env');
  fs.writeFileSync(envFile, Object.entries(appEnv).map(([key, value]) => key + '=' + value).join('\n') + '\n', { mode: 0o600 });
  // Copy shell source with LF even on Windows checkouts.
  const startup = path.join(job.privateDir, 'start.sh');
  fs.writeFileSync(startup, fs.readFileSync(path.join(__dirname, 'start-local.sh'), 'utf8').replace(/\r\n/g, '\n'));
  docker('run', '--detach', '--name', state.container, '--label', label + '=' + job.owner,
    '--network', state.network, '--mount', `type=volume,src=${state.volume},dst=/var/www/html/storage`,
    '--mount', `type=bind,src=${startup},dst=/usr/local/bin/start-e2e.sh,readonly`,
    '--mount', `type=bind,src=${path.join(__dirname, 'ci-fixture.php')},dst=/tmp/ci-fixture.php,readonly`,
    '--publish', '127.0.0.1::80', '--env-file', envFile, '--entrypoint', 'bash', image, '/usr/local/bin/start-e2e.sh');
  const container = inspect('container', state.container);
  const origin = fixtureOrigin(job);
  await ready(origin);
  const counts = fixture(job, 'seed', values);
  lib.fixtureCounts(counts, job.owner);
  const login = await fetch(origin + profile.startPath, { headers: { 'Accept-Language': 'en' } });
  assert.equal(new URL(login.url).pathname, '/login');
  const html = await login.text();
  assert(login.ok && html.includes('password') && html.includes('email'), 'Login route unavailable');
  const assets = [...html.matchAll(/(?:src|href)=["']([^"']+\.(?:js|css)(?:\?[^"']*)?)["']/g)].map(match => new URL(match[1], origin));
  assert(assets.length > 0, 'Required assets not found');
  for (const asset of assets) {
    assert.equal(asset.origin, origin, 'Unexpected remote asset');
    const response = await fetch(asset, { signal: AbortSignal.timeout(10000) });
    assert(response.ok, 'Required asset unavailable');
  }
  write(path.join(job.artifacts, 'fixture.json'), { ...counts, origin, imageId: container.Image, assetsChecked: assets.length });
  return origin;
}

async function cli(job, root, scope, token, password) {
  const secrets = [token, password];
  const report = path.join(job.privateDir, 'report.xml');
  assert(!fs.existsSync(report), 'Refusing stale report');
  write(path.join(job.privateDir, 'scope.json'), scope);
  const env = { ...process.env };
  for (const key of Object.keys(env)) if (/^TR_|^TESTRIGOR_|^NODE_OPTIONS$/.test(key)) delete env[key];
  Object.assign(env, {
    TESTRIGOR_API_KEY: token, TESTRIGOR_CLI_HOME: path.join(job.privateDir, 'cli-home'),
    TR_BRANCH: job.branch, TR_COMMIT: job.sha, MONICA_E2E_PRIVATE: job.privateDir,
    NODE_OPTIONS: '--require=' + JSON.stringify(path.join(__dirname, 'ci-guard.cjs')), CI: 'true',
  });
  const args = [path.join(root, 'bin/run'), 'test-suite', 'run', profile.suiteId,
    '--localhost', '--url', scope.target, '--test-cases-path', scope.casePath,
    '--rules-path', 'tests/E2E/rules/*.txt', '--labels', scope.label,
    '--junit-report-save-path', report, '--base-url-web', 'https://app.testrigor.com', '--base-url-api', 'https://api2.testrigor.com'];
  const child = spawn(process.execPath, args, { env, cwd: job.workspace, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  let pending = '';
  const log = path.join(job.artifacts, 'cli.log');
  const flush = chunk => {
    pending += chunk;
    let end;
    while ((end = pending.indexOf('\n')) >= 0) {
      fs.appendFileSync(log, lib.redact(pending.slice(0, end + 1), secrets));
      pending = pending.slice(end + 1);
    }
  };
  child.stdout.on('data', chunk => flush(chunk.toString()));
  child.stderr.on('data', chunk => flush(chunk.toString()));
  const exit = await new Promise(resolve => {
    child.once('error', () => resolve({ exit: null, signal: 'spawn-error' }));
    child.once('close', (code, signal) => resolve({ exit: code, signal }));
  });
  write(path.join(job.artifacts, 'cli-exit.json'), exit); // Preserve before any metadata/report handling.
  const stateFile = path.join(job.privateDir, 'dispatch-state.json');
  if (fs.existsSync(stateFile)) fs.copyFileSync(stateFile, path.join(job.artifacts, 'dispatch-state.json'));
  if (pending) fs.appendFileSync(log, lib.redact(pending, secrets));
  if (fs.existsSync(report)) fs.writeFileSync(path.join(job.artifacts, 'report.xml'), lib.redact(fs.readFileSync(report, 'utf8'), secrets));
  return exit.exit;
}

async function main(mode = process.argv[2], env = process.env, localCheck = {}) {
  if (['run', 'qualify-and-run'].includes(mode) && !lib.configuration(env)) { console.log('Browser tests skipped: opt-in configuration missing'); return; }
  const job = lib.context(env);
  fs.mkdirSync(job.privateDir, { recursive: true, mode: 0o700 });
  fs.mkdirSync(job.artifacts, { recursive: true });
  if (mode === 'cleanup') { clean(job); return; }
  const image = job.owner + ':checkout';
  if (mode === 'build') {
    assert.equal(command('git', ['rev-parse', 'HEAD']), job.sha, 'Checkout differs from workflow SHA');
    // Build occurs in a separate step without the suite credential.
    command('docker', ['build', '--file', 'resources/docker/apache/Dockerfile', '--tag', image,
      '--label', 'org.opencontainers.image.revision=' + job.sha, '.'], { stdio: 'inherit' });
    write(path.join(job.artifacts, 'build.json'), { sha: job.sha, imageId: inspect('image', image).Id });
    return;
  }
  assert(['run', 'qualify-and-run', 'fixture-check'].includes(mode), 'Unsupported CI action');
  assert(lib.configuration(env), 'Matching suite configuration is required');
  const token = env.TESTRIGOR_API_KEY.trim();
  const suite = env.TESTRIGOR_SUITE_ID.trim();
  assert.equal(suite, profile.suiteId, 'Wrong designated suite');
  let values;
  let actualExit;
  try {
    const status = await api(suite, token, '/status', 'https://app.testrigor.com');
    assert.equal(status.status, 'Finished', 'Suite is busy');
    values = lib.fixtureValues(await inventory(suite, token, 'test_data/global_variables'));
    const origin = await startFixture(job, values, mode === 'fixture-check' ? process.argv[3] : image);
    if (mode === 'fixture-check') {
      lib.fixtureCounts(fixture(job, 'seed', values), job.owner);
      docker('restart', job.owner);
      // Docker Desktop may assign a different ephemeral published port on restart.
      const restartedOrigin = fixtureOrigin(job);
      await ready(restartedOrigin);
      lib.fixtureCounts(fixture(job, 'seed', values), job.owner);
      if (localCheck.verifyBrowser) await localCheck.verifyBrowser(restartedOrigin, values);
      write(path.join(job.artifacts, 'fixture-check.json'), { repeatSetup: true, restart: true, credentialsPreserved: true, browserChecked: Boolean(localCheck.verifyBrowser), cloudStarts: 0 });
      console.log('Fixture setup, repeat seed and restart passed; no cloud start');
      return;
    }
    const root = lib.cliRoot();
    assert.equal(JSON.parse(fs.readFileSync(path.join(root, 'package.json'))).version, profile.cliVersion);
    const parser = require(path.join(root, 'dist/util/parser.js'));
    const cases = await parser.parseTestCases('tests/E2E/test-cases/*.yaml');
    const rules = await parser.parseRules('tests/E2E/rules/*.txt');
    assert.equal(cases.length, 5);
    assert.equal(rules.length, 3);
    assert.equal(lib.inputFingerprint(cases, rules), profile.strictSyntaxContentSha256, 'Content differs from the validated frozen set');
    const savedCases = await inventory(suite, token, 'test_cases');
    const savedRules = await inventory(suite, token, 'rules');
    lib.inventoryMatches(savedCases, cases, 'cases');
    lib.inventoryMatches(savedRules, rules, 'rules');
    const ids = Object.fromEntries(savedCases.map(item => [item.description || item.name, item.testCaseUuid || item.uuid || item.id]));
    const scope = { cases, rules, ids, target: origin + profile.startPath, branch: job.branch, sha: job.sha };
    write(path.join(job.artifacts, 'manifest.json'), {
      suite, source: job.sha, branch: job.branch, target: scope.target, cliVersion: profile.cliVersion,
      profileSource: 'Operator confirmation; valid until changed', profile,
      cases: cases.map(item => ({ name: item.description, uuid: ids[item.description], sha256: lib.hash(item.customSteps) })),
      rules: rules.map(item => ({ name: item.name, sha256: lib.hash(item.steps) })),
    });
    for (const selected of lib.executionScopes(scope, mode === 'qualify-and-run')) {
      const phaseJob = { ...job, privateDir: path.join(job.privateDir, selected.phase), artifacts: path.join(job.artifacts, selected.phase) };
      fs.mkdirSync(phaseJob.privateDir, { recursive: true, mode: 0o700 });
      fs.mkdirSync(phaseJob.artifacts, { recursive: true });
      actualExit = await cli(phaseJob, root, selected, token, values.password);
      const dispatchFile = path.join(phaseJob.privateDir, 'dispatch.json');
      assert(fs.existsSync(dispatchFile), 'CLI exited before recording a run ID; inspect the phase cli.log');
      const dispatch = JSON.parse(fs.readFileSync(dispatchFile));
      write(path.join(phaseJob.artifacts, 'run.json'), dispatch);
      console.log('testRigor run ID: ' + dispatch.runId + '; public route remains unverified');
      const run = (await api(suite, token, '/runs/' + dispatch.runId)).data;
      const resultCases = await inventory(suite, token, 'runs/' + dispatch.runId + '/testcases');
      write(path.join(phaseJob.artifacts, 'outcomes.json'), {
        runId: run.id, status: run.status, stats: run.testStats, errorCount: run.errorStats?.length,
        cases: resultCases.map(item => ({ name: item.name, id: item.testCaseUuid, status: item.status,
          flows: item.executions.map(flow => ({ id: flow.uuid, status: flow.status })) })),
      });
      lib.reconcile(run, resultCases, selected, dispatch.runId, actualExit);
      command(process.platform === 'win32' ? 'python' : 'python3', [path.join(__dirname, 'ci-junit.py'),
        path.join(phaseJob.privateDir, 'report.xml'), path.join(phaseJob.privateDir, 'scope.json'), dispatch.runId, suite]);
      const counts = fixture(job, 'check');
      write(path.join(phaseJob.artifacts, 'post-run-counts.json'), counts);
      lib.fixtureCounts(counts, job.owner);
      write(path.join(phaseJob.artifacts, 'result.json'), { phase: selected.phase, clean: true, passed: selected.cases.length, runId: dispatch.runId, cliExit: actualExit });
      console.log(selected.phase + ': ' + selected.cases.length + ' cases passed with matching fresh JUnit and clean owned fixture');
    }
  } catch (error) {
    // Assertions can embed values: retain only a redacted message, never response bodies or headers.
    const safe = lib.redact(error.message, [token, values?.password]);
    write(path.join(job.artifacts, 'failure.json'), { message: safe, cliExit: actualExit ?? null });
    console.error(safe);
    process.exitCode = Number.isInteger(actualExit) && actualExit !== 0 ? actualExit : 1;
  } finally {
    const resource = inspect('container', job.owner);
    if (resource?.Config?.Labels?.[label] === job.owner) {
      try { write(path.join(job.artifacts, 'final-counts.json'), fixture(job, 'check')); } catch { /* Setup may be incomplete. */ }
    }
    clean(job);
  }
}

if (require.main === module) main().catch(() => { console.error('CI runner setup or owned cleanup failed'); process.exitCode = 1; });
module.exports = { main, api, inventory, clean, inspect, startFixture, fixture };
