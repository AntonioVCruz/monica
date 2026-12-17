<!--
SPDX-FileCopyrightText: 2026 Monica contributors
SPDX-License-Identifier: AGPL-3.0-or-later
-->

# Opt-in browser CI

The manual [workflow](../../.github/workflows/e2e-tests.yml) qualifies its tunnel with TC-01, then runs the complete five-case set only after that probe and its cleanup pass. Hosted verification is pending. A separate read after root run `3Z2neyWcTzAtzBDW5` confirmed five enabled cases and three matching rules. That run passed 5/5. Earlier reliability evidence applies to the frozen local profile, not hosted compatibility.

## Configuration

Configure exactly these two repository Actions settings after installation is approved:

| Setting | Name | Value |
| --- | --- | --- |
| Secret | `TESTRIGOR_CI_TOKEN` | The designated primary suite’s CI token. |
| Variable | `TESTRIGOR_SUITE_ID` | The ID of that same suite, matching `ci-profile.json`. |

No PAT, workstation file, additional setting or dispatch input is required. Only manual dispatch on the default branch is supported. Missing or blank configuration skips the browser job without a cloud start. Pull requests and fork events cannot reach the privileged steps. Coordinate suite use with manual clients and other repositories before dispatch. Actions concurrency serializes this repository only; GitHub can supersede a pending job. In-progress cancellation is disabled.

## Protected fixture credential

The CI-token-authenticated v1 Test Data endpoint returns the existing suite globals, including the protected password. This behavior was verified for the designated suite on 17 December 2026. The runner reads values into memory, checks their names and types, and sends them to the disposable app seed through standard input. It does not change suite credentials or submit a plaintext password override. Raw variable responses are never saved or printed. If the protected value becomes unavailable, setup stops before any cloud start without a credential fallback.

## Fixture and execution

The workflow builds the exact checkout using the supported Apache Dockerfile, Node 22.15.0 and testRigor CLI 3.0.0. Actions are pinned by full SHA. The build step has no suite credential. Application base tags follow the repository Dockerfile; evidence retains the resulting image ID. Future builds can therefore resolve different dependency images.

The job derives its owner, image tag, private paths, storage volume and network from GitHub context. Docker publishes an ephemeral port on IPv4 loopback only. The runner discovers the port and uses `http://localhost:PORT/vaults/e2e-exploration` for the tunnel. Numeric-loopback targets previously produced cloud HTTP 502 responses; see [troubleshooting](troubleshooting-localhost-502.md). SQLite, sessions and caches belong to this fixture. Jobs run synchronously, mail uses the local log, Nightwatch is disabled and no scheduler starts.

`ci-fixture.php` uses Monica’s account action and `MarkUserAsWelcomed`. An ownership marker prevents adoption of existing data. Repeat setup checks the same credential. Before dispatch, the runner checks readiness, login routing, required assets, English account locale, UTC and clean baseline counts. Docker Desktop can reassign the ephemeral port on restart; local restart verification rediscovers it. Cloud guest language and reachability still require hosted verification.

The runner authenticates to the explicit suite, requires it to be idle, and compares the five saved case bodies and three rules with the checkout. A tracked fingerprint pins the strictly validated bodies and labels. Drift blocks execution; changed content needs fresh strict validation and an updated fingerprint. The CLI receives GitHub branch and SHA through `TR_BRANCH` and `TR_COMMIT`. Submission is additive, pins existing case UUIDs and selects the full five-case label. A tracked fetch guard checks actual submitted bodies, rechecks idle status, disables the CLI’s default cancellation behavior and reserves one start before transmission. An ambiguous response cannot trigger an automatic second start. CI never performs root replacement.

The suite is public. Use only the existing synthetic globals and generated fictional records. The operator confirmed sequential execution, zero failed-case reruns, disabled previous-click retries, no inherited scope expansion and public password masking on 17 December 2026. That confirmation remains the profile source until the operator reports a change. The runner does not independently attest every server setting; changes require renewed verification before another dispatch.

## Evidence and cleanup

Each dispatch permits at most two sequential cloud starts: TC-01 once, then the full five once. A failed, ambiguous or unverified probe stops the job before the full phase. Each phase has a separate start reservation, private CLI home, report and evidence directory. The five unique case identities remain unchanged; TC-01 executes once in each phase. There are no automatic reruns.

The runner saves each numeric CLI exit before metadata processing. A clean result additionally requires JUnit for the reserved run and suite, the exact expected UUIDs, no failures/errors/skips, matching remote case passes with one passing flow each, no reported run errors and independently clean fixture counts. The probe expects one case; the full phase expects five. It retains run IDs without claiming unverified public routes. CLI logs and JUnit are redacted before upload, with seven-day retention. Permissions are `contents: read` only.

Cases remove their own generated objects and named trash rows. After failure, available final counts record residue before the entire disposable fixture is removed. Teardown verifies exact job names and ownership labels, handles partial setup and never prunes Docker globally. The original exploratory fixture and other projects are separate. An always-run workflow step provides another cleanup opportunity. Forced runner loss can prevent cleanup; inspect exact owner-labeled resources before manual removal.

The initial ceilings are 60 minutes for build, 25 for browser execution and 90 for the whole job. These are not hosted measurements. Repository owners maintain the integration, rotate the suite CI token and replace the one configured secret. Inspect exit, failure message, run identity, JUnit and fixture counts before considering another authorized dispatch. The manual workflow remains advisory until hosted verification and repository policy establish otherwise. Removing the workflow disables future dispatches; preserve existing evidence.

## Verification and deployment

Run `node --test tests/E2E/ci.test.cjs` without credentials or cloud access. Checks cover missing configuration, untrusted refs, rejected credentials, interrupted setup, unsafe fixture reuse, actual dispatch interception, wrong identities, stale JUnit and failure propagation. The runner’s local `fixture-check` mode supports controlled repeat-seed/restart verification with a built image; it is not an additional workflow input.

Local build and fixture evidence is retained in the private project handoff. Hosted execution remains unverified. Push, installation on the default branch, configuration changes and dispatch require authority. A hosted verification grant should cover exactly one manual dispatch, one TC-01 qualification start and, only after a clean probe, one full five-case start. Both use additive branch content and temporary official tunnels, matching suite-token evidence reads and removal of only that job's disposable fixture. No retry, cancellation or root replacement. Keep unrelated image-publishing push workflows outside this installation's effects.
