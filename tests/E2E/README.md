<!--
SPDX-FileCopyrightText: 2026 Monica contributors
SPDX-License-Identifier: AGPL-3.0-or-later
-->

# Exploratory browser cases

The current frozen five-case set passed three consecutive complete testRigor runs on 17 December 2026 UTC: `F8ni9d4LmsH6mnjeC`, `qc9MeHd9ct6xXvBrA` and `DEBhEHXWMQd9pfn9J`. Each returned CLI exit 0, fresh JUnit with five tests and zero failures, and five matching remote case and flow passes. Submitted execution content, image and profile matched across the three runs. Independent database counts verified cleanup after each run. All five current cases have matching strict server syntax validation. This establishes reliability for the pinned checkout and verified localhost profile.

Five testRigor cases cover contact persistence, reciprocal parentage, a life event on multiple timelines, reminder date validation and persistence, and contact restoration. Each case creates unique synthetic records and removes its own records. Three fixed-name rules provide login, contact creation and scoped cleanup.

Root synchronization run `3Z2neyWcTzAtzBDW5` subsequently passed all five cases with CLI exit 0, matching fresh JUnit and verified cleanup. A separate persisted-content read confirmed exactly five enabled cases and three matching rules, with no extra or missing content and unchanged global names and types.

Hosted [Actions run 50094152124](https://github.com/AntonioVCruz/monica/actions/runs/50094152124) passed on 17 December 2026 at commit [`cc421665`](https://github.com/AntonioVCruz/monica/commit/cc4216653b9f5965ba857bc623b5b223d7ae0ec1). TC-01 qualification `qXEH8ywYBan7jHkdC` passed 1/1, followed by complete run `dWJBfuwtKZRT4K9Ts` passing 5/5. Both returned CLI exit 0, matching fresh JUnit and verified cleanup. A subsequent read confirmed unchanged root case and rule content and case UUIDs. This establishes one clean hosted full pass. The earlier three-run local reliability result applies to its own image and profile. See the [opt-in CI guide](CI.md) for the two configured values, execution controls and limitations.

The passing versions use explicit input-value assertions, adjacent name-and-role checks for reciprocal relationships, a hover step for the event Delete control, and the unique reminder Add button after scrolling. Earlier attempts exposed numeric-loopback HTTP 502s, field and role assertion ambiguity, and hidden or positional control lookups. The private handoff preserves every failed attempt and its original inputs.

## Local setup

The app image was built from fork commit `4ac6feb0736663b9ca781658f055b97670e6356b`, using its supported Apache Dockerfile, PHP 8.5.13, Composer lock and Bun 1.4.5. It is a checkout build. The verified source is the pinned checkout. Compatibility with newer upstream commits and releases requires separate execution.

Use Linux Bash for these commands. Build the clean commit even when the working directory contains unrelated changes:

```bash
git archive 4ac6feb0736663b9ca781658f055b97670e6356b |
  docker build -f resources/docker/apache/Dockerfile \
    -t monica-e2e:4ac6feb0736663b9ca781658f055b97670e6356b -
mkdir -p build/e2e
umask 077
if ! test -s build/e2e/app.env; then
  docker run --rm --entrypoint php \
    monica-e2e:4ac6feb0736663b9ca781658f055b97670e6356b \
    -r 'echo "APP_KEY=base64:".base64_encode(random_bytes(32)).PHP_EOL;' \
    > build/e2e/app.env
fi
docker compose -f tests/E2E/compose.yaml up -d
docker cp tests/E2E/prepare-account.php monica-e2e-exploration-app-1:/tmp/prepare-e2e-account.php
docker exec monica-e2e-exploration-app-1 php /tmp/prepare-e2e-account.php
docker cp monica-e2e-exploration-app-1:/var/www/html/storage/e2e-variables.json \
  build/e2e/variables.private.json
```

Keep the existing app key with the storage volume. `build/` is ignored by Git and excluded from Docker build contexts. Never print or commit the generated credentials. `variables.example.json` contains placeholders only.

The compose profile binds only `127.0.0.1:13840`, uses its own network and storage volume, SQLite, database cache and sessions, synchronous jobs, database search, local log mail and disabled Nightwatch. The dedicated bridge network permits outbound traffic. No external notification channel is configured. A Docker internal network suppressed the published port on this machine, so the final profile uses a bridge. No scheduler is started. The reminder case verifies persisted scheduling, not delivery.

The small startup script uses Monica's `monica:setup` command and omits the large development example account. The account script calls Monica's account action once on this local profile, creates a synthetic user and vault, verifies the local email, and stores a random password inside the private volume. Finish its one-time **Let me in** onboarding in the browser before automation.

## Execution prerequisites

For the testRigor tunnel, set the start URL to `http://localhost:13840/vaults/e2e-exploration`. This is the hostname that reached the app in the cloud diagnostic. The Docker listener remains bound to IPv4 loopback. The start URL must redirect an unauthenticated browser to login and return to this vault after login. Each case needs a fresh unauthenticated browser session. Guest and account interface language must be English, the account time zone UTC, and displayed dates day first (`dd/mm/yyyy`). Select English through the login footer if the browser chooses another language. Complete onboarding once. The owned vault must use the supplied Basic contact template and default relationship and life-event types.

If the cloud browser returns HTTP 502 before login, use the [localhost tunnel troubleshooting guide](troubleshooting-localhost-502.md).

The control reminder date is `15/01/2030`. Replace it before that date is no longer in the future and repeat the affected validation. All date entry and assertions use the visible day-first format.

Load the matching credential privately into the CLI child environment only. Select the primary suite explicitly from the private handoff. Run strict syntax validation with all dependencies after authority is granted:

```bash
testrigor test-suite validate-syntax "$TESTRIGOR_SUITE_ID" \
  --test-cases-path 'tests/E2E/test-cases/*.yaml' \
  --rules-path 'tests/E2E/rules/*.txt' --explicit-mutations
```

Here `--explicit-mutations` applies to syntax validation only. Do not use it on a run. Server validation transmits content and requires separate authority under the selected playbook.

Before any cloud run, reconcile suite identity, visibility, saved inventory, exact selection, active-run ownership, persistence effects and a bounded start allocation. The operator confirmed sequential execution, zero automatic failed-case reruns, disabled previous-click retries and no scope expansion through inheritance on 17 December 2026, and will report changes. Reuse that confirmation unless a change is reported or contrary execution evidence appears. This is operator-supplied configuration evidence, not an independently captured API profile. The unique full-scope label is `monica-exploration-20261216`. Only TC-01 carries `monica-tc01-probe-20261216`. Labels do not prove selection without fresh inventory. Before submission, compare the current saved case identities and bodies, preserve matching UUIDs, and resolve any extras or naming collisions. The initially empty inventory is historical evidence.

## Public suite inputs and evidence

The operator confirmed on 17 December 2026 that all provided suites are public. Treat case text, rules and run evidence as publicly visible. Use only the owned synthetic account and generated fictional records. The case files contain stored-value references, and the example variables contain a password placeholder.

The operator confirmed that public results hide the synthetic login password. Reuse that confirmation without another browser inspection unless drift is reported or observed. The four synthetic globals were created under the bounded execution grant, with password verified as PROTECTED before and after the probe. The retrieved text trace showed `*****`; screenshots were not fetched, so this is limited masking evidence. Never send the complete `variables.private.json` through the CLI variables option if that would create a plain TEXT password. Keep testRigor tokens in the private child environment, never in steps, variables, settings or evidence.

A public suite and confirmed profile do not authorize a run, tunnel or saved-content change. Those effects need the separate bounded execution grant. Before retaining a public run link, verify its logged-out route as required by the selected playbook.

## Cleanup and failure handling

Normal case cleanup deletes only the generated names, verifies absence from People, then deletes their named trash rows for good and verifies absence again. The event and reminder cases purge their own child record before removing contacts. Never use **Empty the trash**, account deletion, volume removal, authoritative synchronization or a broad search-based deletion.

If a case stops before cleanup, retain its generated `contactName`, `otherName`, `eventTitle` and `reminderTitle` from the private trace. Stop affected runs. Through the UI, inspect each exact owned object, remove it, inspect its named trash row, delete that row for good and reload to prove absence. Remove an event or reminder before its contacts. Inspect both sides of a relationship. Record any residue if cleanup cannot be proven. testRigor steps have no assumed finally hook, so a failed case needs this explicit operator cleanup before another affected run.

The clean baseline retains the prepared account, its vault and the one self-contact. After each complete run, an independent database count must confirm one contact including trash, zero relationships, zero life events and zero reminders. Account audit history and the working instance remain for handoff. Private snapshots, diagnostics, exact file hashes and authority dependencies are in the project handoff; they do not belong in a contribution.
