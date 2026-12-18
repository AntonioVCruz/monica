// SPDX-FileCopyrightText: 2026 Monica contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Loaded only in the pinned CLI process. One additive start; never cancel an existing run.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { profile, guardSubmission, write } = require('./ci-lib.cjs');
const directory = process.env.MONICA_E2E_PRIVATE;
const scope = JSON.parse(fs.readFileSync(path.join(directory, 'scope.json')));
const token = process.env.TESTRIGOR_API_KEY;
const original = globalThis.fetch;
let dispatched = false;
let actualRunId;

globalThis.fetch = async (input, init = {}) => {
  const url = new URL(String(input));
  const method = init.method || 'GET';
  const headers = new Headers(init.headers);
  if (url.origin === 'https://testrigor-storage.s3.amazonaws.com') {
    assert.equal(method, 'GET');
    assert(!headers.has('auth-token') && !headers.has('personal-access-token'));
    return original(input, { ...init, redirect: 'error' });
  }
  assert(['https://app.testrigor.com', 'https://api2.testrigor.com'].includes(url.origin), 'Unexpected CLI origin');
  const prefix = '/api/v1/apps/' + profile.suiteId;
  assert(url.pathname.startsWith(prefix + '/'), 'Wrong suite endpoint');
  assert.equal(headers.get('auth-token'), token);
  assert(!headers.has('personal-access-token'));
  if (method === 'POST') {
    assert.equal(url.origin, 'https://app.testrigor.com');
    assert.equal(url.pathname, prefix + '/retest');
    assert(!dispatched, 'Second cloud start blocked');
    const body = guardSubmission(JSON.parse(init.body), scope);
    write(path.join(directory, 'dispatch-state.json'), { reserved: false, postSent: false, stage: 'idle-check' });
    const status = await original(url.origin + prefix + '/status', { headers: { Accept: 'application/json', 'auth-token': token }, redirect: 'error' });
    assert(status.ok && (await status.json()).status === 'Finished', 'Suite is busy or unavailable');
    // Reserve before transmission. An ambiguous response must never cause another start.
    fs.writeFileSync(path.join(directory, 'reserved'), new Date().toISOString(), { flag: 'wx', mode: 0o600 });
    write(path.join(directory, 'dispatch-state.json'), { reserved: true, postSent: true, stage: 'dispatch' });
    dispatched = true;
    const response = await original(input, { ...init, body: JSON.stringify(body), redirect: 'error' });
    const result = await response.clone().json();
    actualRunId = result.taskId || result.data?.taskId;
    assert(/^[a-zA-Z0-9-]+$/.test(actualRunId || ''), 'Dispatch returned no run identity');
    write(path.join(directory, 'dispatch.json'), { runId: actualRunId, at: new Date().toISOString() });
    write(path.join(directory, 'dispatch-state.json'), { reserved: true, postSent: true, runId: actualRunId, stage: 'response-received' });
    return response;
  }
  assert.equal(method, 'GET');
  assert(url.pathname === prefix + '/status' || actualRunId && url.pathname === prefix + '/runs/' + actualRunId + '/junit_report', 'Unexpected CLI read');
  return original(input, { ...init, redirect: 'error' });
};
