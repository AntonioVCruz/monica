<!--
SPDX-FileCopyrightText: 2026 Monica contributors
SPDX-License-Identifier: AGPL-3.0-or-later
-->

# Troubleshooting HTTP 502 in a testRigor localhost tunnel

If the app works locally but the cloud browser gets HTTP 502 before the login page, check whether the cloud request reached the app. If the failing run used `127.0.0.1`, try `localhost` in a single diagnostic run after verifying that it works locally. Keep the scheme, port, path, app, and test unchanged so the result is easier to interpret.

## Identify where the request stops

Match the failed run's timestamp and first network error against the app's access log. Use the exact start URL and distinguish worker traffic from periodic health checks. The CLI message `Tunnel connected` confirms that the tunnel client registered its proxy. A matching request in the app log and the expected page in the cloud trace confirm that browser traffic made it through.

| Observation | Next check |
| --- | --- |
| The exact URL fails on the machine running the CLI. | Check the listener, published port, and whether the CLI and app run in different network environments. A container or WSL instance can have a different loopback interface from the host. |
| The exact URL works locally, the cloud trace shows 502, and the app log has no corresponding request. | Investigate worker routing, the allocated proxy port, and whether the tunnel stayed alive during the browser request. A later missing login control can be a consequence of the 502 page. |
| The app log shows the worker request. | Check the response code, redirect destination, and assets or API calls needed to render the page. If the worker reaches the expected page and a later assertion fails, record the case failure separately from the transport result. |

## Verify the hostname workaround

1. On the machine and in the environment where the CLI runs, compare the exact route with both hostnames. These Bash commands discard the body, bypass any local proxy for this direct check, and show the status and connected address. Replace the example port and path. In Windows PowerShell, put each command on one line without the backslash, use `curl.exe`, and replace `/dev/null` with `NUL`.

   ```bash
   curl --noproxy '*' -sS --max-time 10 -o /dev/null \
     -w 'HTTP %{http_code}, peer %{remote_ip}\n' http://127.0.0.1:3000/app
   curl --noproxy '*' -sS --max-time 10 -o /dev/null \
     -w 'HTTP %{http_code}, peer %{remote_ip}\n' http://localhost:3000/app
   ```

   An expected redirect to login is a valid initial response. Open the `localhost` URL in a fresh browser session, sign in with a synthetic account, and confirm the expected destination, assets, and reload. Check for redirects or required requests that still use the old hostname. If address resolution is in question, repeat the `localhost` command with `-4` and `-6` separately. An IPv6 failure alone does not explain a 502 on an explicit IPv4 URL.

2. In the approved one-case diagnostic, keep `--localhost` and change only the `--url` value from `http://127.0.0.1:3000/app` to `http://localhost:3000/app`. Keep the listener bound to loopback. Confirm the run targets only the intended case and cannot cancel someone else's run. File-bearing runs can update saved suite content, so check the selection and write effects before dispatch. [testRigor CLI reference](https://testrigor.com/command-line/)

3. Verify the start URL in the actual cloud run. Match the browser trace to an app access log entry and check that the expected page loaded. Record the transport outcome separately from the case verdict. Keep the run ID, UTC timestamps, allocated proxy port, CLI exit, and JUnit result. Verify cleanup of any synthetic data created by the probe.

## What the comparison establishes

In the observed Windows setup, testRigor CLI 3.0.0 registered the tunnel successfully. Three cloud runs using `127.0.0.1` returned 502 before the app received a request. One of those runs had no other local tunnel process at dispatch or in periodic samples. A subsequent run using `localhost` reached the app, signed in, and opened a synthetic record. A later assertion failed, and cleanup was verified. The working run overlapped with another local tunnel, so the evidence establishes a usable `localhost` configuration without isolating the original cause or proving that concurrency was responsible.

Chromium's default proxy bypass rules cover both `localhost` and numeric loopback addresses. A hostname switch does not by itself remove those rules. If both names work locally and both fail in the cloud, use the run ID, timestamps, allocated proxy port, worker/browser details, and matching app log window to ask the tunnel provider whether the worker used the submitted proxy and whether the proxy forwarded the request. Share sanitized excerpts and omit credentials, session data, and signed artifact links. [Chromium proxy documentation](https://chromium.googlesource.com/chromium/src/+/HEAD/net/docs/proxy.md#implicit-bypass-rules)
