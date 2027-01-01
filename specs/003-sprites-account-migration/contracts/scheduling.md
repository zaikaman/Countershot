# Scheduled work contract

Retain the existing bounded scheduler client. Use a UTC quarter-hour Sprite exec automation with normal idle afterward. Execute a fixed program without secret arguments. Wait for the one registered account service, then use authenticated loopback with exact Host. No second account process. Verify the automation user and credential isolation on the chosen image.

| Field | Invariant |
|---|---|
| Request | POST `/internal/reconcile`, exact path, Bearer, no Origin, Cookie, Referer or Sec-Fetch-Site. Limit local mode to the dedicated listener or verified loopback transport. Reject external wake on migrated host |
| Input | Strict JSON ≤256 bytes, UUIDv4 `runId` reused on retries, integer `limit` 1–12. Enforce the configured stop time |
| Bounds | Preserve 900 s interval, existing 120 s work leases, up to three attempts under 165 s deadline and 175 s outer bound. Include readiness time. Never start a batch without enough time |
| Receipt | Scheduled trigger, started, finished, completed, deferred, retired, recovered and nextDue. Validate counts and deadlines. Exit 0 complete, 2 deferred, 1 unconfirmed. Check automation finish, exit, error and application receipt |
| Conflict | Skip concurrent automation, reconcile persisted leases and effects on next eligible wake. No blind retries of uncertain paid calls |

A running background process alone does not hold a Sprite awake. Verify holds for accepted work or durable continuation after sleep. Distinguish immediate work, startup, user refresh and schedule. Do not touch the visitor automation. Pause and drain old cron before enabling the new trigger, and reverse in the opposite order.
