# Countershot

You filmed the balloon pop. Who caught the family’s reaction? **[Try Countershot](https://countershot.fly.dev/)** to find the other camera. No account or upload needed.

## Try it in two minutes

1. Play the countdown. Move the mark, edit the question and review the planning permission. Choose **Search my library → Show both sides**. Watch the room erupt. Try **After the pop** in Library for a different moment that should miss.
2. Open **Wishes → The first look**. Alex wants to see the groom’s face as he turns. **Switch to Jo**, add **Before the countdown** to Box and wait for the miss. Add **Garden camera** and close the tab. Come back in the same browser within the hour. Check **Events → The first look** for both outcomes.
3. In Jo’s **Inbox**, choose **Inspect privately**. Trim to 4–10 seconds, play the preview and decide whether to share. Switch to Alex and open **Wishes → Show both sides**. Return to Jo’s Inbox to **Revoke access**. Alex keeps the history and loses playback.

Alex and Jo are fictional roles inside one private visit. Five visits can run at once. If full, use the displayed retry time. The [older exercise](https://countershot-sample.fly.dev/sample/) runs separately with local ranking. It has no live connectors.

## What the personal agent does

A Fly Sprite keeps the question and checks new recordings even after the tab closes. A custom AI planning connector sends a small set of timing and sound categories for planning. A planning outage stops a new search. Countershot compares sound patterns and competing offsets before proposing a cut. Only the owner can share it.

| Service | Where it helps | Boundary |
| --- | --- | --- |
| Box | Jo adds a recording to the drawing challenge through the Sprite’s Box connector. | Only the two offered party and wedding clips can arrive. Cleanup uses a separate grant. Owners use their own OAuth for imports and separate permission for exports. |
| Pinecone | A custom Sprite connector retrieves candidate sound windows from the demo index. | Candidate retrieval cannot establish timing or permission. Each visit has a separate scope. |
| Deepgram | An account owner can opt in to find a spoken phrase and preview timed captions. | The account server sends stripped mono audio directly. Words never align the cameras. |
| WorkOS | A returning member can sign in with AuthKit. Owners can check delivery of approval and withdrawal records. | Direct account calls. Sign-in grants no event access. Each invitation and cut requires a decision. |

Neither sample calls Deepgram or WorkOS. See the [hosted checks](specs/002-restore-discovery/evidence.md#production-visitor-and-connector-checks), [release audit](docs/release-audit.md), [privacy notes](docs/privacy.md), [operating limits](docs/operations.md) and [active feature plan](specs/002-restore-discovery/plan.md).

The public demo uses excerpts with permission. **Baby Vazquez Gender Reveal** by The Raging Yoni-Hawk supplies the [parents](https://www.youtube.com/watch?v=fi6G7q2lTP0) and [family](https://www.youtube.com/watch?v=r5eKwq94piI) angles. **First Look** by Xuanami supplies the [first](https://www.youtube.com/watch?v=fNvoJVP3lb4) and [garden](https://www.youtube.com/watch?v=viaZDZv3dcU) cameras. Edits include trimming, scaling, volume adjustment, short muted intervals and timed captions. See the [opening credits](fixtures/reveal/manifest.json) and [party and wedding credits](fixtures/party/manifest.json). These permissions do not grant downstream reuse.

The earlier AMI workshop and Christmas clue remain separate fixtures with their [meeting credits](docs/release.md) and [game credits](fixtures/visitor/manifest.json).

## Use the hosted workspace

Anyone can [create an account](https://countershot.fly.dev/signup). Choose a username and a password of at least 15 characters. Generate a single-use recovery code in **Account** and save it privately. There is no email reset. Local accounts and recordings stay on your computer.

Choose **Partners → Create invite link** and send it privately to one friend. They can register or sign in and accept it. Each link works once and expires in seven days. Replace or cancel a pending link if it reached the wrong person. Choose **Invite another friend** to create a separate connection. People you invite can invite their own friends.

**Library** holds your videos once across all friendships. New uploads start private. Choose friends during upload or use **Manage access** on a video later. Selected friends can request a matching clip by sound. Only you can browse your originals and private captions. Removing someone from a video ends their pending matches and playback from it. Deleting a video ends requests and playback that use it for everyone.

Open a video in **Library**, choose a moment, then pick one or more friends. Each friend gets the same timing and question in a private request. **Inbox** brings everyone together. Filter by **To review**, **Sent** or **Shared**, or search by friend or question. Each friend approves or declines separately. For an older connection, both people can choose **Partners → Allow requests both ways**. Uploads are limited to 128 MiB per account.

Open **Inbox → Sent** to see replies grouped by recording and exact moment. Once two friends have shared clips, choose **Watch 3 angles** to play both with your original. Countershot uses the time they have in common and plays sound from your original. Tap a camera to focus on it, **All angles** to see everyone again, or the diamond above the timeline to jump to the instant you picked. Expand a friend’s row to play their full approved cut separately. If someone revokes access, playback stops and you can reopen the remaining angles privately.

Choose **Share moment** on a ready request to invite the people whose clips are included. Preview the exact excerpt of your own recording, check the names and handles and select **Ask for permission**. The invitation identifies everyone in the group. Friends open **Inbox → To review → Review sharing** to preview their own excerpt and approve or decline. Once everyone agrees, open **Inbox → Shared → Watch together**. The angles play in sync on each viewer’s device, with sound from the requester. Each viewer controls their own timeline.

**Stop group sharing** ends group access for everyone and keeps the private exchanges intact. If someone withdraws a source clip or its permission expires, access to the entire shared moment ends. A new reply never joins an existing group automatically. To include it, end the current share and request permission again.

Both people agree to sound comparison in **Partners** and each choose an H.264/AAC MP4 under 30 MiB. Allow each other in the friend picker to try both directions. Either of you can open a video from **Library**, pick a time and choose **Find another view**. Your friend can trim, preview, approve or decline in **Reviews**. Watch approved footage in **Requests → Show both sides**. Each connection lasts up to seven days and can be renewed.

The server operator has access to stored files. Volume snapshots may retain deleted files for seven days. Read the [hosting and recovery notes](docs/deployment.md#hosted-workspace) before updating the service.

## Run the personal workspace locally

Use Node 24.11.1, npm 11 and FFmpeg 8 with ffprobe on PATH. For offline development, add `COUNTERSHOT_DEV_PLANNER=local` to the ignored `.env.local` in the repository root. Run these commands there in PowerShell.

```powershell
npm ci
npm run build
npm run dev
```

Local mode uses rules to choose the first authorized audio interval. Matching and approval still run normally. Accounts persist separately under `$HOME\.countershot\dev-workspaces`. Leave planner credentials and storage overrides unset. Rebuild after source changes.

`npm start` and the default `npm run dev` without local opt-in require the [private planning Sprite](docs/deployment.md#private-planning-service). Supply `COUNTERSHOT_PLANNER_URL` and `COUNTERSHOT_PLANNER_TOKEN` through the server environment. Hosted planning failures never switch to local rules.

Open [Countershot](http://127.0.0.1:4100/) and choose **Try Countershot** to rehearse the judge visit without an account or uploads. `npm run dev` starts this demo on a separate loopback address with cleared recordings, simulated Box and Pinecone, and local planning. **Watch example** plays the shorter captioned preview.

1. Choose **Create account**. Keep your username and password. Generate a single-use recovery code in **Account** and store it privately. There’s no email reset.
2. Open **Partners**, create a link and give it only to the person with the other recording. This installation runs on your computer. Use a second browser profile on the same computer to open the link and create your friend’s account. The first registration using the link fills the second seat. An unused link expires in seven days. Creating a replacement invalidates the previous one.
3. Each person reviews the comparison permissions in **Partners**. Both must agree. Disconnecting ends access. The same two people can agree again.
4. Each person adds their own recording to **Library** and chooses the other friend under **Who can request clips?**. Use a normal-speed H.264/AAC MP4 under 30 MiB. To try this with the cleared meeting excerpts, add [room-01.mp4](fixtures/cleared/room-01.mp4) to the requester’s library and [seat-01.mp4](fixtures/cleared/seat-01.mp4) to the contributor’s.
5. Either friend opens a video from **Library**, pauses at the desired instant and chooses **Find another view**. For the cleared pair, try ten seconds. Adjust the highlighted interval if needed.
6. The contributor opens **Reviews**, inspects a match, adjusts the cut and previews it with sound. They can decline or share it. The requester opens **Requests** and chooses **Show both sides**. The contributor can revoke playback in **Reviews**.

## Storage and boundaries

The local service binds to 127.0.0.1 on port 4100. It keeps accounts, uploads, comparison data and service credentials under `$HOME\.countershot\workspaces` across restarts. Set `COUNTERSHOT_WORKSPACES` to a dedicated private directory outside the checkout to change it. Protect the entire directory. Anyone with filesystem access can read the stored media. Use one service process per directory.

Each direction has independent requester, contributor and matcher stores. Every connection references the owner’s personal library and applies that video’s friend list before searching. A local index handles sound comparison. Scheduled cleanup and checks run while the process is running. The [account service](docs/deployment.md#account-library) can use separate Box discovery and export grants when configured. The paired installation uses different controls and provider credentials.

`npm run dev` additionally runs the operator-managed local pair and isolated sample described in the [quickstart](specs/001-find-another-view/quickstart.md). The [public sample](docs/release.md) is a separate build with disposable visitor state, no account registration and no private uploads.

## Verification

On main, run `npm run verify` for a clean, isolated install and all local suites. The [deployed latency protocol](docs/benchmark.md) requires separately authorized test data and spending.

Run `npm run typecheck`, `npm run lint` and `npm run test:browser` after building. The Chrome suite includes desktop and phone layouts. The [workspace tests](tests/browser/workspaces.spec.ts) use disposable accounts, separate browser contexts and real video processing. Read the [design notes](web/DESIGN.md) for visual review and asset attribution.

