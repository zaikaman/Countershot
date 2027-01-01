# Optional private search and guest access

Both features run in the owner workspace. A demo can search only its cleared sample catalog. Guest sign-in never runs in the demo. The new Linux account image includes word search. It is deployed on the public account service.

## Linux account image

Use the [build and offline rehearsal](deployment.md#hosted-workspace) on Linux x86-64 with cgroup v2. The build fetches eleven pinned model files into the ignored workspace and checks each twice, once during acquisition and once before installation. Only those assets and the allowlisted runtime inputs enter the image. Keep the image private pending redistribution review.

The owner chooses sources in Discoveries. The account service rotates across owners after each recording. It runs one model process at a time, separating speech and sound from image processing. A waiting question can run between passes. A failed pass cannot publish a partial index. At most four requests wait for a process, each for up to 15 seconds. During heavy processing a question can return a busy message and must be retried.

The worker checks that socket creation is denied before reading input. It runs as the unprivileged service user and inherits the process filter into child decoders. This limits network access. Owners still share one service and volume. The LLM planner is a separate mandatory startup dependency and receives no word searches, videos or generated transcripts.

## Local word search

Use a private directory outside the web roots and a Python 3.12 virtual environment. Install dependencies and model files only on the operator's machine. The setup script pins the model revisions and checks all eleven files. It refuses to replace a mismatched file.

```powershell
$root = Join-Path $HOME '.countershot-search'
python -m venv (Join-Path $root 'venv')
$env:COUNTERSHOT_MEMORY_PYTHON = Join-Path $root 'venv/Scripts/python.exe'
& $env:COUNTERSHOT_MEMORY_PYTHON -m pip install -r scripts/memory-requirements.txt
$env:COUNTERSHOT_MEMORY_MODELS = Join-Path $root 'models'
& ./scripts/memory-setup.ps1 -Directory $env:COUNTERSHOT_MEMORY_MODELS
& ./scripts/memory-setup.ps1 -Directory $env:COUNTERSHOT_MEMORY_MODELS -VerifyOnly
& $env:COUNTERSHOT_MEMORY_PYTHON -I -B tests/unit/reaction_audio.py $env:COUNTERSHOT_MEMORY_MODELS
npm run build
node dist/scripts/evaluate-memory.js --prepare
npm start
```

A CPU-only child process receives the request on standard input. No credential is needed. [MiniLM](https://huggingface.co/Xenova/all-MiniLM-L6-v2) embeds questions, caption phrases, [Whisper](https://huggingface.co/Systran/faster-whisper-base.en) transcripts and [YAMNet](https://huggingface.co/audiomagic/yamnet-onnx) labels. [CLIP](https://huggingface.co/Xenova/clip-vit-base-patch32) compares visual descriptions to adjacent sampled frames. Labels and words can be wrong. Only audio alignment can support synchronized playback. Search data lives in the owner's local SQLite database. Questions for this search are transient. Saving a wish separately stores its title. Changing consent deletes the previous evidence and cancels outstanding jobs. Removing the original also deletes its rows. Prior backups require their own retention controls.

Choose **Discoveries → Find a moment with words**, select sources and save. Ask a question, inspect the candidates, choose a recording and adjust the marker. The private discovery button separately enables audio matching. **Search settings** lets you withdraw. Keep the model directory read-only. Removing the two environment settings disables inference on restart. Owners can still erase the index. Do not deploy the worker without testing memory limits and isolating it from outbound network access. A missing or failed model must leave manual timing usable.

Preparation is required when [building the visitor package](private-demo-setup.md). It reads only the five pinned AMI clips. It stores version-bound evidence under the ignored `dist/prepared-memory` directory. The package admits only the three sample library versions. Keep the generated files private. Open development prompts in the script are unsuitable for any blind release claim.

### Quiet reactions

Sound analysis in `local-en-v3` retains the original detector pass. In memory only, it estimates background noise per frequency over each block of up to 24 seconds. A second copy with steady noise reduced can support extra human reaction labels. Four 120 ms offsets reduce sensitivity to the start of a recording. The original audio, speech transcript input, alignment fingerprints, playback and exports are unchanged.

Each extra reaction requires two adjacent 480 ms steps in the same pass, both in the top two cleaned predictions with a score of at least 0.25. The original predictions must rank the same class among the top eight in both steps and score at least 0.01 in one. The extra pass only considers the reaction classes listed in `scripts/memory-models.py`. Results from nearby offsets cannot count twice for the same class. Original detections take priority under the existing 500-label limit. A proposed time remains a suggestion. Audio alignment and sharing have separate checks.

On upgrade, existing v2 caption, speech and frame indexes without the sound option keep their rows. Owners who already enabled sound get refreshed evidence with their existing choices. During rebuild, incomplete word searches cannot return a completed miss. No one is opted into a new source. Opt-out erases derived evidence. Rolling back to a v2 worker requires rebuilding its incompatible index from authorized originals. Verify coverage and installation cost before any rollout.

The Python test is separate from `npm run verify` and requires the pinned local model files. It covers nonvocal controls, timing, duplicate prevention, adjacent evidence and trims from two views of a single cleared AMI event. The [desktop and touch trials](device-checks.md#quiet-reactions-in-owner-uploads) cover new uploads without captions. Independent recordings are still needed to establish accuracy.

Each search embeds the new question. The Linux sample starts a separate process on the first question in a visit. Later questions reuse that visit’s models until 60 seconds of inactivity, cancellation, failure, timeout or retirement. Only the question and a flag for visual search enter this pipe. The process has no operation to load a recording. Personal libraries continue to use one process per request. Looking for another camera still requires separate permission and a successful planner decision.

## Find a spoken phrase

On an account with [Deepgram enabled](operations.md#002-t084--account-partners-only), open **Discoveries → Search spoken words by language**. Select one permitted recording and its spoken language (English, Spanish, French or German). Review the [audio disclosure](privacy.md#private-speech-drafts) and choose **Send audio to Deepgram**. Each new version needs a separate choice.

Enter words in the original language, such as “hola mundo”, and choose **Search draft**. Leave the field empty to review the whole draft. Choose a time to jump to that phrase and play muted. Check the words and timing against the original. Searches match consecutive words across caption lines, ignoring case and accents. There is no translation. Drafts never replace authored captions. Choose **Withdraw and erase speech** to remove a draft or stop processing.

An unavailable service or invalid timing leaves no partial result. Retry explicitly or use the existing local controls. A recording whose speech cannot fit in 200 lines of 240 characters needs a shorter source. Box access must remain current. Only the sound matcher can confirm a second camera. Preview the actual cut and audience before sharing. Saving to Box still needs a separate choice.

## Return with a WorkOS code

Choose **Continue with WorkOS** on Sign in or Sign up. In WorkOS, choose **Continue with email code** when signing up or **Email sign-in code** when signing in. Enter the code in the same browser. Complete the flow within ten minutes. If your account is connected, you’ll return to your library.

On first use, check the verified address. To keep your existing library, choose **Link existing account** and confirm your Countershot username and password once. Your password and recovery code still work. You can also connect from **Account** while signed in.

To start a separate library, enter your name and a new username and choose **Create account**. This account uses WorkOS only. Keep access to that inbox. There is no local password or password recovery code.

A new guest starts with a valid invitation and supplies a name. Check the invitation and decide separately whether to join. Returning guests can use their existing guest link or connected WorkOS address. If the return expires, reopen the invitation and start again. Signing out ends the Countershot session.

After reviewing and sharing an event cut, open **Events → Your sharing history** to check the last 100 decisions across your events. A pending or unconfirmed audit delivery cannot delay withdrawal. Decisions saved locally while delivery was disabled stay local. See [operator setup](operations.md#002-t084--account-partners-only) for separate switches, verification and rollback. Both sample experiences stay independent of these services.

## Guest delivery

Production uses Gmail SMTP on port 465. The operator confirmed receipt and sign-in for both an invitation and a fresh return link on December 30 UTC. Set `COUNTERSHOT_GUEST_MAIL=enabled` and supply `COUNTERSHOT_SMTP_HOST`, `COUNTERSHOT_SMTP_USER`, `COUNTERSHOT_SMTP_PASSWORD` and `COUNTERSHOT_MAIL_FROM` through private server configuration. Use implicit TLS with a valid certificate. Port 465 is the default. Set `COUNTERSHOT_SMTP_PORT` only for a different implicit TLS port. Never put these settings in frontend code. The sender address is visible to recipients.

For this Gmail sender, `node infra/stage-guest-mail.mjs` checks the ignored root `.env` values `SMTP_URL` and `MAIL_FROM` without sending an email. Use a Gmail app password over `smtps` at `smtp.gmail.com` on port 465, with the Gmail address as username and the same sender address. Percent-encode URL credentials. The explicit `--stage` option pipes only the six required settings to Fly for the countershot app. Apply them with the approved image, then check `guestAccess` on `/health` and test delivery. Never upload the entire environment file. Keep guest emails and sign-in URLs out of logs. Review [Google's sending limits](https://support.google.com/mail/answer/22839?hl=en) before increasing traffic.

An invitation request waits for SMTP acceptance before showing the inbox step. A refused delivery removes only that link and leaves the form available to retry. A newer request supersedes the old one. The invitation and link are checked again after delivery. Mail server acceptance does not guarantee inbox placement. The returning guest form always uses a neutral response for valid addresses, including unknown recipients. In this flow a failed delivery invalidates the link without disclosing whether a guest exists. Only a generic error appears in the server log.

The [local check](device-checks.md#returning-by-email) uses the ordinary application mail transport and a loopback test mailbox. It generates a temporary certificate in memory with PowerShell 7, restricts trust to the test process and restores its prior trust settings on close. It accepts only a disposable recipient under `example.test`. Run `npm run build` and `npm run test:browser -- --grep "guest can retry"` from the repository root. Before enabling guest enrollment on a host, verify actual receipt and return links in an approved controlled mailbox and test a provider failure. Never use a real guest’s address for this check.

An event invitation lets a new guest submit a name and email. A single-use sign-in link expires after ten minutes. New links supersede earlier ones. The link opens a page that asks for the same address. Verification creates a separate guest identity or returns to that identity. It never combines the identity with a password account. Joining is a second step. Members see the name and guest ID. Email stays private. Closing the browser does not stop discovery. Return via `/guest`. The host can revoke invitations, and each contributor can leave the event.

Event notices are off by default. Account settings enable future generic notices for private reviews and newly shared angles. The worker checks opted-in membership and the current audience before delivery. It retries failures up to three attempts. The email provider can see recipient addresses and the contents of sent mail. A notice grants no access. Removing mail configuration disables new guest links and notices, so arrange a return path before maintenance. Never use production addresses for a rehearsal.

Both migrations are additive. Before upgrading, stop the service and back up the entire private workspace, including SQLite journals, role stores and media. For rollback restore the pre-upgrade build and snapshot together in a separate protected location. Verify account ownership and outstanding revocations before switching traffic. Do not run an older password migration against a directory containing guests.
