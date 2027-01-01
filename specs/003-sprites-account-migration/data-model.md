# State and recovery

No new production schema or bulk import planned. Reuse the records described in [002](../002-restore-discovery/data-model.md). Any discovered schema need requires an upgrade and backward-read test before activation.

| State and owner | Identity and invariant | Transition and failure behavior |
|---|---|---|
| Installation and writer, storage worker | Existing bucket, schema `cs_account`, installation version, one PostgreSQL session lock | Offline → locked → rebuilt → serving → draining → offline. Any ambiguous commit, lock loss or invalid installation closes service. Never advance from cache alone |
| Projection, storage worker | `stores`, `records`, `materials`, `media`, manifest digest and `.projection` namespace | Build in sibling staging directory, verify all active objects, swap only on success. Quarantine unrecognized directories. Delete abandoned verified scratch under approved cleanup |
| Media and approval, domain owners | Owner, source, version, revision, event scope, viewer list and excerpt | Pending → active on acknowledged transaction → retired on deletion → swept. Refuse expired or revoked access immediately. No playable pending object |
| Session and login, account service | Directory token hash, corresponding home session, origin, CSRF, credential version, expiry | Retire directory and linked sessions on origin switch in either direction. Preserve accounts and invitations. Pending login state expires or is consumed once |
| Box binding, owner client | Original bound origin, client ID, username, account and generation | Change callback origin independently. Refresh under the original binding. Withdrawal or wrong generation denies |
| Work, reconciliation | Work key, run UUID, due time, owner lease, scope revision, receipt | Due → leased → completed or deferred. Reclaim expired work only after checking effects and outstanding costs |
| Release, operator | Git SHA, artifact and runtime digests, exact origin, visitor hash, config revision, previous compatible pair | Staged → checked → active → superseded or fenced. Store private receipt separately. Record no customer identifiers in Git |

A release reversal moves executable code only. It never rewinds permissions, OAuth refreshes, audit state, media or usage. Compare private inventory at quiescence and after activation, accounting for expected session revocation and housekeeping. Only counts and discrepancies leave the controlled environment.
