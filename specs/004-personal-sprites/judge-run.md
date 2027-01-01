# What happened after the tab closed?

**Draft for review · Awaiting publication approval · Historical shared visitor run · 31 December 2026 UTC**

This is a redacted summary of a past run on the shared visitor Sprite (`countershot-demo`, Fly v29). It is **not** a live query and **not** proof of per-owner private Sprites. Do not link it publicly from the demo until publication is approved.

Alex had a prepared wedding wish (*“How did he react when he turned around?”*, marked at 5.2 s in the sample fixture). Jo closed the tab after each submission (`HTTP 202`).

| Step | Recorded outcome (UTC) |
| --- | --- |
| Wrong arrival · **Before the countdown** | Jo queued the clip and closed the tab. Box verified it three seconds later. Several timings fit, so the wish stayed open with no review for Jo and no clip for Alex. |
| Matching arrival · **Garden camera** | Jo queued the clip and closed the tab. Box verified it at 17:03:54. At 17:04:10, the saved wish produced one private review. |
| Jo’s decision | Jo previewed seconds 4–10 with sound, confirmed the content and audience, and approved the six-second cut. |
| Alex’s return | Both angles played together with one audible track and replayed (recorded clocks advanced `2.202 / 0.221` → `2.905 / 0.923` s). |
| Withdrawal | Jo revoked access at 17:05 (`DELETE 204` in 697 ms request time, separate from the active two-account withdrawal measurement). Alex’s check history remained and playback was no longer available on return. |

**Limits and provenance.**

- [Recorded trial and limits](../002-restore-discovery/evidence.md#public-deployment-and-live-trials).
- The worker reacted to arrivals after Jo closed the tab using **immediate worker checks** with live Box and scoped Pinecone on the shared visitor Sprite.
- During the same rollout (`16:55:50 UTC`), a separate phone start’s planning request timed out waiting for a usage receipt. The guard halted new admissions until reconciled at `17:09 UTC` against key-scoped provider logs; the existing desktop session remained able to return.
- A separate earlier trial (`08:45 UTC`, 31 December 2026) exercised a scheduled cold wake via Sprite automation. See [that record](../002-restore-discovery/evidence.md#t023--private-sprite-countershot-demo-with-box-pinecone-planner-and-fly-automation).
- Per-owner private Sprites, independent owner isolation, and self-service enrollment are **not** evidenced by this shared visitor run and require separate verification.
- Reuses only already-cleared public repository facts; no raw logs, internal IDs, customer data, transcripts, or unapproved screenshots are included.

