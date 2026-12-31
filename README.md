# Countershot

Find the same moment in two private videos. One person chooses an instant. The person with the other camera reviews the match and decides which seconds to share.

## What the personal agent does

Mark the moment you want to see from another camera. With your permission the agent asks a language model which part of the sound to check first. Countershot measures the timing, compares alternative matches and asks the owner to review the proposed cut. If no recording matches yet, save the request. The agent can check again when a new recording arrives, even with the browser closed.

The private competition build runs the agent on a Fly Sprite. It uses Sprites connectors for Box, Pinecone and the planning provider. Fly holds the provider keys. A model outage stops a new search. Only the owner can approve footage. The [combined trial](docs/release-audit.md#two-live-visitors-on-30-december) exercised all three connectors with two visitors. The listener has since been stopped. The public workspace and isolated sample still serve earlier builds.

## Three ways to try the story

1. **See the other angle.** Open the [isolated sample](https://countershot-sample.fly.dev/sample/). Alex and Jo are simulated roles. Choose The drawing at ten seconds, request another view and switch to Jo. Preview and approve the cut. Switch back and play both sides.
2. **Say no.** Repeat in another browser profile. Decline the proposal. Only the first profile can play the approved cut. The exercise uses local ranking and has no live provider access.
3. **Wait for a new recording.** In the [private visitor workflow](docs/entry-draft.md#judge-instructions-for-the-combined-build), save the wish before the other angle arrives. Add Beside the board and then Across the table. Only the matching recording should trigger a new private review. This workflow needs an authorized visitor service. See the [timed walkthrough](docs/demo.md) for what was tested.

The December 26–30, 2026 work uses the [AMI Meeting Corpus and caption credits](docs/release.md) for the staged workshop. See [architecture](docs/architecture.md), [permissions](docs/privacy.md), [costs and recovery](docs/operations.md), [reproducible setup and proof](specs/001-find-another-view/quickstart.md), [scoring](docs/evaluation.md) and [results and limitations](docs/release-audit.md#functional-and-measured-gates).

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

Use Node 24.11.1, npm 11 and FFmpeg 8 with ffprobe on PATH. Account servers require the [private planning Sprite](docs/deployment.md#private-planning-service). The operator supplies `COUNTERSHOT_PLANNER_URL` and `COUNTERSHOT_PLANNER_TOKEN` through the server's environment. A missing or unreachable planner stops startup. People using the app never need credentials for the model. Run these commands from the repository root in PowerShell.

```powershell
npm ci
npm run build
npm start
```

Open [Countershot](http://127.0.0.1:4100/). The landing page includes a captioned, two-camera example. You can watch it without creating an account.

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

