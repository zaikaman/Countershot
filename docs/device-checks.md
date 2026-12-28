# Phase 5 device checks

**T118 is open for a physical phone.** The laptop and emulated phone runs passed on 2026-12-28 UTC. No handset was connected. The touch profile uses the Windows browser and decoder. Phone hardware, native mobile playback, background handling, mobile screen readers and sensors remain unmeasured.

## Environment

Tested on Windows 11 Pro build 26300, `main` at `4c19b08` plus Phase 5 changes. Node 24.11.1, npm 11.6.2, FFmpeg and ffprobe 8.0, Playwright 1.66.1. The staged services used three separate local listeners and databases, two isolated owner profiles and disposable test data. No production accounts or live storage were used.

| Staged browser | Laptop | Simulated touch | Additional checks |
| --- | --- | --- | --- |
| Chrome 159.0.8154.113 | 1280 × 800 | 390 × 844 | Native Chrome with Narrator and 200% zoom, independent recordings at 1366 × 768 |
| Edge 159.0.4402.78 | 1280 × 800 | 390 × 844 | Same Playwright controls, faults and layout checks as Chrome |

Both browser projects also exercised 320 × 640, 640 × 400 and 844 × 390 CSS pixels, reduced motion and forced colors. The generated 12 s H.264/AAC pair has a landscape front view (160 × 120, 25 fps) and a side view rotated 90° by display metadata (120 × 160 on screen).

## Staged path and observations

1. Sign in separately, agree to sound comparison in each profile and upload labelled recordings. Add a private front caption at 3.5–7.5 s. Select 3–11 s with a chosen moment of 7 s. Request another view. Only Jo can inspect the waiting proposal.
2. Trim Jo’s view to 4–10 s. Play the preview with sound, complete both confirmations and share six seconds. Refresh Alex’s status and use **Show both sides**. Alex · Front and Jo · Side open paused at shared time 3 s. The review tests also covered a lost approval reply, decline, wrong moment, fractional frame rates, edits and sign-out.
3. Mute, select Jo and toggle captions. The front caption remains available in this angle. Open **How we found this**, check the two markers, recording labels, timing explanation and separate confirmation. Escape returns focus to the evidence button. Return to Both and unmute. Play, pause, seek with Home and Right, then play and change angles. The two views retain one clock. At the exclusive end the button changes to Replay and retains focus.
4. Reopen a previously approved pair with Alex at exactly 10 s. Playback opens at shared 0 s. Tap or activate the controls, rotate to landscape while playing, return to Both, seek to the end, replay and return to the original. Time advanced through rotation and the original retained its mute setting. The opener regained focus.
5. Revoke during active playback and after buffering the cut. Repeat with suspended-page events, a missing renewal and a browser offline transition. Jo’s source clears and Alex’s original remains available. See [timing and permission results](results.md#t119-synchronized-playback) for actual samples, elapsed times and simulated fault boundaries.

## Layout, keyboard and hearing checks

- The desktop views share one row. At narrow widths they stack or switch by name. The landscape and rotated portrait pictures use contain sizing. Captions have a separate line. The common position stayed at 3 s through paused resizes. No horizontal overflow appeared in the player or evidence panel. At 200% browser zoom the controls remained reachable by vertical scrolling. Zoom was restored to 100%.
- The near-black surround, light text, 44 px player controls, high-contrast focus outline, names, underlines and pressed states preserve the project design. The seek control remained visible with forced colors. Reduced motion required no animation to follow playback. The existing amber token `#FFBD72` remains in use pending a cleared opening frame for color sampling.
- In native Chrome, opening from 11.041 s selected the start. With Jo alone visible, keyboard seeking advanced the shared position from 2,124 to 2,224 ms. Windows Narrator announced “Both sides dialog”, “Shared time” and “2.2 seconds of 6.0 seconds. Paused.” This was a keyboard check. The workstation reported no touch input.
- The generated marker tones sounded once with Jo alone visible. No echo was audible. Only Alex supplied sound. Both tracks were muted when mute was selected. The last visible test frame stayed blue at displayed 6.0 s. Returning to the original showed 9.999 s.
- Earlier checks exposed Escape closing both dialogs and focus disappearing at playback end. The inner dialog now handles Escape independently and the same transport button becomes Replay. Both regressions passed on repeat. At 320 px width the initial evidence spacing left part of Close below the fold. Reduced padding and paragraph gaps preserve the text size. The browser test checks the entire focused button is visible.

## Remaining hardware pass

Use an authorized physical handset and a separate owner session. Record the OS, browser versions, CSS viewport, recording orientation and device orientation. Repeat steps 1–5 with a handheld portrait recording and an independent recording of the same moment. Try real rotation, locking and waking, actual connectivity loss, muted playback, reduced motion, the phone screen reader and keyboard navigation where available. Record both clocks at entry, play, seek, switch and end, plus elapsed removal times. Check for echo, crop, stale playback and obscured controls. Repeat any repaired case before closing T118. Keep device identifiers, credentials, recordings and private URLs out of the ledger.
