# Try Countershot in one visit

These are Chrome captures from isolated local visits before and after the refresh. The recordings, sound comparisons and timing decisions are real. Local substitutes handle Box, Pinecone and planning. The times belong to those visits. No private Sprite was assigned.

## Start with a sound

The landing page keeps the seaside photographs and separates the shared demo from personal setup. The first click on the visitor site opens a playable countdown. Choose **Show me how** for help or start listening immediately. The planning checkbox still starts empty.

| Before | After |
| --- | --- |
| ![The old landing page introduces synchronized playback.](before-landing-390.jpg) | ![The new page offers a shared demo and separate signup for a personal Sprite.](after-landing-390.jpg) |

## Discover another moment

**Before** · Home showed a prepared match and recent videos. The replay sent visitors straight to a wedding.

![Earlier Home with three navigation groups and no agent activity.](before-home-1440.jpg)

**After** · The replay leads to Home. The agent automatically checks an earlier, prepared interval against the eligible cameras. The count is the number of completed sound comparisons for that successful scan. Refreshing Home reads the same result. Only dedicated account workers report verified comparisons.

![Alex’s Home with agent activity, the waiting wedding wish and an earlier countdown from two angles.](after-home-1440.jpg)

The family footage connects the two searches. At the pop, you choose the instant. In the second replay, listen for the early shout the automatic check lined up. This reuses the existing scan without importing additional videos or asking the planner another question.

## Let the wish wait

Add **Before the countdown** as Jo. Several timings fit so the agent keeps looking. Jo sees why the check stopped. Alex cannot see Jo’s recording identity, arrival details or comparison count.

| Before | After |
| --- | --- |
| ![The earlier wrong recording result.](before-miss-390.jpg) | ![A waiting wish, an unclear timing and the next suggested camera.](after-miss-390.jpg) |

Add **Garden camera**. Once the server accepts it, the check can finish with every tab closed. Reopen the public site in the same browser before expiry. A match opens a private proposal for Jo. Alex can only replay a cut after Jo has previewed and approved it.

| Before | After |
| --- | --- |
| ![Earlier result with two rows labeled Checked.](before-found-390.jpg) | ![Jo sees a private review for the garden camera and a separate unclear result.](after-found-390.jpg) |

## Keep control after playback

| After the pop | After the turn |
| --- | --- |
| ![Meet Alex’s agent after watching both cameras.](after-replay-390.jpg) | ![Choose personal signup or return to Jo to manage access.](after-end-390.jpg) |

Choose **Manage access as Jo** and **Revoke access**. Switch back to Alex to check history and confirm that playback is gone. **Get my own Sprite** opens [signup](https://countershot.fly.dev/signup). A time-limited assignment requires a separate opt-in and available capacity. No sample recordings or decisions transfer.

[Browser coverage](../../tests/browser/demo-entry.spec.ts) includes the entry gate, capacity, keyboard return, role separation, expiry and revocation. [Recovery tests](../../tests/browser/follow-up.spec.ts) close all tabs before the worker finishes and exercise scheduled checks separately. The responsive review used Chrome viewports at 320, 390, 768, 1024 and 1440 CSS pixels.
