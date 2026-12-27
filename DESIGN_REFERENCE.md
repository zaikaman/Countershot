# Countershot design reference

**[Retro](https://retro.app/) × [1 Second Everyday](https://help.1se.co/en/articles/4706046-how-to-create-a-snippet#h_3c8cd73a5e) × [Golden Angle](https://goldenangle.co/sample)**

Dad filmed the present opening. You can hear him laugh. Someone across the room might have caught his face.

This is the visual and interaction brief for Countershot. Read it alongside the [original story](IDEA.md#1-what-it-does), [feature specification](specs/001-find-another-view/spec.md) and [implementation plan](specs/001-find-another-view/plan.md). The [media contract](specs/001-find-another-view/contracts/agent-media.md) and [access rules](specs/001-find-another-view/contracts/http.md) govern what each person can see and when. Layouts, colors and sample copy below are proposals. Use Taste (`design-taste-frontend`) for design, implementation and responsive review.

**The first impression** — “I can ask about this exact laugh.”

**The payoff** — “There he is, still holding the phone.”

## 1. The three references

| Website | Where to look | What to take into Countershot |
|---|---|---|
| [Retro](https://retro.app/) | Watch the solitary photograph open out into a strip on desktop. Then read [the thinking behind it](https://retro.app/ethos). | An ordinary moment large enough to care about. A change in composition when another view becomes available. |
| [1 Second Everyday](https://help.1se.co/en/articles/4706046-how-to-create-a-snippet#h_3c8cd73a5e) | Compare the two phone screens under **Customizing your snippet**. Follow the selected frames down to Preview. | A short, editable interval under a full picture. A clear separation between inspecting a cut and agreeing to share it. |
| [Golden Angle](https://goldenangle.co/sample) | In the sample replay, choose **First dance** in the chapter row. Watch the available phones change as the playhead crosses their tracks. | One clock across several cameras, a readable source label and a way to explain the overlap after playback. |

I reviewed the public pages at desktop and phone widths. For 1 Second Everyday, I used the published iOS and Android examples. Golden Angle labels the wedding as staged. The observations below concern the references. Countershot still needs its own footage, device checks and consent tests.

### Retro — let the picture change the page

The [desktop opening](https://retro.app/) leaves a great deal of space around one tall photograph. More pictures appear beside it. Narrow seams join them into one strip with rounded outer ends. The words above stay still. It feels like someone taking out a second photograph to show you who else was there.

- Keep the first shot on its own. A torn corner of paper, hands in the foreground and a glance toward the lens are enough. Place the short question next to the picture or just above it. Give the subject the best-lit part of the screen.
- Save the widening composition for **Show both sides**. Keep the first view on the left and introduce the other on the right. The scene, caption and sound connect the two images. A small gap keeps their edges legible.
- Keep the human scale of the photos. Leave Retro’s opening animation, large type, social interactions and add-photo tile behind. A visitor should be able to press Play as soon as the first frame is ready.
- Apply the same restraint to a saved wish. Use one still from Alex’s own film, the moment in Alex’s words and the next check. A wall of thumbnails would suggest access to Jo’s library.

**Review cue** — Cover the wordmark. Can a visitor still tell whose reaction is missing? Uncover the second image. Can they point to the phone that made the first one?

### 1 Second Everyday — make a few seconds easy to hold

In the [snippet selector examples](https://help.1se.co/en/articles/4706046-how-to-create-a-snippet#h_3c8cd73a5e), the portrait image takes most of the height. A short yellow selection sits on a row of neighboring frames. The arrows outside the strip offer finer movement. At the bottom, the outlined Preview action has its own place beside the filled action. The [length guide](https://help.1se.co/en/articles/4615210-how-to-create-longer-snippets) shows another way to change duration.

- Give Alex a fine vertical mark for the chosen instant and two broad brackets for the searchable interval. Moving a bracket leaves the mark in place. Changing the moment is a separate, explicit action.
- Reuse that vocabulary for Jo. The brackets now mean **what Alex could receive**. Label the change in meaning. Jo sees only the proposed range in this editor and can shorten it from either end.
- Put Start, End and the resulting duration immediately below the strip. Each endpoint has a labelled time field and step buttons. Keep those usable when the handles would overlap under a fingertip.
- Put **Preview cut** before the decision. A change clears the previous confirmation. The new duration belongs on the share button as soon as the exact cut is ready. Keep **Decline request** in the same reading path.

**Review cue** — Have Jo shorten eight seconds to six with the keyboard. Before sharing, Jo should be able to say who receives it, hear where it ends and explain what remains private.

### Golden Angle — make simultaneous views legible

The [sample replay](https://goldenangle.co/sample) puts a phone label on the picture, an event clock by the transport controls and a row of available angles below. In **First dance**, the tracks have staggered starts. A single upright line crosses them. Scrub from the beginning into the overlap and compare the number of available angles. The [replay overview](https://goldenangle.co/) also explains the layout with a drawing.

- Borrow the common clock. Make both views large enough to read a face. Put one transport beneath them. Switching attention between the two should take no more work than looking across the seam.
- Keep the most useful part of the timeline for **How we found this**. Two short, aligned rows and one marker can explain why independently started recordings land on the same laugh.
- On the narrow sample page the camera names shortened to almost identical fragments and the angle and chapter rows scrolled separately. Countershot has two names. Show both in full, allow wrapping and keep a single horizontal seek control.
- Leave out the venue map, chapter browser and automatic angle changes. A six-second clip needs a reliable replay. The next view always opens by choice, after permission.

**Review cue** — Pause on the laugh, switch angles, then resume. The caption should finish once. Nobody should hear a second laugh until they press Replay.

## 2. A recognizable visual idea

### One laugh, two frames

Make the first screen and the final screen rhyme. The opening shows the gift from Dad’s phone. The ending shows that same gift from that same phone, with Dad now visible in the adjoining recording. The visual identity comes from this change in the frame. Keep **Countershot** as a simple wordmark in the interface typeface.

Use one small amber mark throughout. It begins as the instant Alex picks on the timeline. It sits between the trim handles in Jo’s review. In the explanation it crosses both approved tracks. Give it a small diamond head and the accessible name **Chosen moment**. The moving playhead is white with a round head. When they coincide, let the diamond remain visible above the line.

### Footage brief

- Film one event simultaneously on two independent devices with consenting participants. In the first picture, keep the person opening the gift and the wrapping paper in frame. In the second, keep the first camera, the filmer’s expression and a recognizable piece of the same scene visible together.
- Let one detail connect the pictures, such as a honey-colored ribbon crossing the box. Check that the paper tears before the laugh and that the reaction can be read with sound off. Preserve the room sound. Skip music, added laughter, simulated camera movement and artificial film damage.
- Choose an opening still from the first recording just before the tear. Caption the paper and the off-camera laugh when each occurs. Write cues from the recording. Use family names only when supplied and permitted. A matching sound cannot identify a person.
- Preserve orientation, original framing and exposure. Use `object-fit: contain` on a flat dark matte. Never mirror a recording to make people face inward. Avoid blurred duplicates filling the sides of portrait footage.
- Use cleared recordings and record publication rights separately. Label staging and time cuts. Keep the reference sites’ imagery, branding and code out of the build. If the second shot is unavailable, the first shot stands alone.

### Palette

Start with a warm near-black room around the film. The proposed amber stands in for the ribbon or a lamp in the approved opening frame. Sample the actual footage when available and check contrast again. Keep UI colors fixed while the film plays.

| Token | Value | Use |
|---|---|---|
| `surround` | `#11100F` | Page, player controls and dark text on filled actions |
| `matte` | `#080808` | Letterboxing, gap between images and opaque caption backing |
| `panel` | `#201E1C` | Review form, time inputs, dialogs and evidence |
| `text` | `#FFF9F0` | Titles, captions, playhead, playback icons and active labels |
| `muted` | `#C4BFB8` | Secondary copy, dates and units |
| `accent` | `#FFBD72` | Primary action, selected instant, trim brackets and underlined links |
| `hover` | `#FFCF99` | Hover on the filled action |
| `boundary` | `#938B82` | Input edges and unfilled seek track on an opaque surface |
| `focus` | `#9ADFFF` | Keyboard outline with a dark separation from its control |
| `danger` | `#FFAC9D` | Error text and explicit revocation warning |
| `success` | `#A8DFC1` | Small confirmation with a written outcome |

### Type, space and surfaces

Start with the native system sans stack, including Segoe UI on Windows. Use sentence case, medium weights and tabular numerals for clocks. Set fluid sizes in rem. Save monospace for technical details that genuinely need it.

| Role | Laptop | Phone | Treatment |
|---|---|---|---|
| Opening question | 36–44 px | 26–32 px | Weight 600, line height 1.12, two short lines at most at default size |
| Review or status heading | 24–30 px | 21–25 px | Lead with the decision or outcome |
| Captions | 20–24 px | 17–20 px | Weight 500, line height 1.35, solid backing, allow user enlargement |
| Body, inputs and controls | 16–18 px | 16–18 px | Line height 1.5 for prose, no shrinking to fit long names |
| Perspective labels and elapsed time | 15–16 px | 14–16 px | Tabular digits, reserve the width of the longest value |

- Cap the paired viewer near 1320 px and the single landscape film near 960 px. Limit the height of the media at ordinary laptop sizes to leave captions and primary controls visible. Allow scrolling at enlarged text sizes.
- Use 16 px gutters on phones, 24 px on tablets and 40–64 px on wide screens. Use 8 px between related values, 16 px between controls and 32 px between decisions. Give prose a measure around 58 characters.
- Keep the film edges square at the inner seam, with a 4–8 px gap. Try an 8 px outer radius where it leaves the image intact. Use 10 px control corners and a 48 px primary action height. Avoid stacking containers around the film.
- Use consistent 20–24 px playback icons with accessible names. Use words for finding, sharing, declining and switching. The only filled action in a decision should name its consequence.

## 3. Information architecture and opening

The public example opens directly into a playable film. Private sessions belong to a single owner. Only the example lets a visitor switch roles. Use the existing origins and the [planned UI files](specs/001-find-another-view/plan.md#owner-and-visitor-ui) to keep those boundaries clear.

| Surface | First thing visible | Primary action |
|---|---|---|
| Public example | Staged example, simulated role, captioned film | Play, then **Find another view** |
| Owner setup | Named partner, chosen collection, access and expiry | Review and agree to comparison |
| Alex’s library | Alex’s recordings and saved wishes | Open a recording or resume a wish |
| Alex’s request | Chosen instant, search interval and partner | Confirm a one-time search |
| Jo’s reviews | Who is asking and the permitted question | Preview and decide |
| Jo’s shared clips | Recipient, approved duration, expiry and current access | Revoke access |
| Alex’s approved clip | What Jo shared and when access ends | **Show both sides** |
| Jo’s collection | Folder, last complete check and next action | Check now or restore access |

### Laptop opening

Use the header for the wordmark, example disclosure and reset. Put the question directly over the player on the page, outside the image. Here is the sample paused at the laugh. On first load, start early enough to see the gift open. Do not autoplay sound.

```text
Countershot                      Staged example · Playing Alex          Reset example

                         Can I see Dad when he laughs?
                      Dad filmed this. Jo was across the room.

          Dad’s phone
          ┌───────────────────────────────────────────────────────────┐
          │                                                           │
          │            Alex looks up from the torn wrapping           │
          │                                                           │
          └───────────────────────────────────────────────────────────┘
                            [Dad laughs behind his phone]

          Play    00:08.2  ━━━━━━━━━●─────────────────    Sound    Captions
                                                [ Find another view ]
```

The line inside the frame describes the shot. Only the caption is set as text. Make the poster itself operable and keep a visible Play control beside the time. Keep **Find another view** close to the seek bar without covering it. Pressing it pauses and opens the selection for review. Sending anything requires confirmation.

### Phone opening

Keep the wordmark and **Reset** on the first row, the example and role on the second. Then show the question, perspective label, film, caption, seek bar, transport and full-width action. For portrait media, use available height to keep the whole face visible above the action. For landscape media, spend the extra space on the selection once opened. Reduce empty margins before reducing the controls.

At 320 px let the question wrap and the controls flow onto two rows. Place fields below the picture in document order. When the keyboard opens, scroll the focused field and its error into view. Keep the selection when the phone rotates.

## 4. Alex chooses a moment · FR-001–006

### Pair and prepare

Each owner signs in separately. Show who is linking, the selected collection, the scope of comparison, who can access data, expiry, removal terms and **Disconnect**. Explain that timed patterns can reveal similarities, that the comparison service receives those patterns and pair-specific references, and that the operator retains administrative access. Each owner keeps their original. A partner cannot browse it. Both must opt in.

Before a private import, show **Normal-speed MP4 · H.264 video and AAC audio · Under 30 MiB**. Give progress and cancellation. Keep unreadable, unsupported, too large, missing audio and quiet audio distinct. Offer a correction beside the affected file. Let owners add and check timed captions. Never derive a public label from a filename.

### Pick, adjust and ask

1. Pause on the chosen frame. **Find another view** starts an editable eight-second selection within the source. Show the actual length near either end of a short recording.
2. Keep the moment readable as **Chosen moment 00:08.2** while Start and End change. Offer **Use current frame** to move it deliberately. If the range excludes the chosen instant, explain which edge needs to move before continuing.
3. Show **Ask Jo** with the exact optional wording Jo may read. For the example, try “Can you see Dad laughing while he films?” Let Alex edit or remove it. Explain that Jo can review their own footage privately. This request gives Jo no access to Alex’s video.
4. Show the one-time scope beside **Search once**. If a configured provider can help choose a sound window, present a separate unchecked option naming the provider and the limited summary it receives. Keep the question and media out of that summary. The search remains usable without the option.
5. Return to the paused frame with a short status beneath it. Keep the selected interval available for correction. During private review Alex sees only **Waiting for a reply**. Omit candidate counts, silhouettes, blurred frames, guesses about people and private reasons.

### Use the right words for the result

| Actual condition | Suggested copy | Next action |
|---|---|---|
| Comparison in progress | Checking the sounds around this moment. | Offer cancellation. Announce a change once. |
| No audio track | This video has no sound. | Choose a recording with original sound. |
| Quiet interval | This part is too quiet to compare. | Choose a louder part. |
| Weak or competing matches after allowed retries | We couldn’t line up the sounds reliably. | Adjust the interval. Ask before searching beyond it. |
| Permission missing | Both people need to agree before we can look. | Review access. |
| Interrupted check | We couldn’t finish checking. | Show the safe retry or recovery action for this owner. |
| Completed miss | We didn’t find another view this time. | Finish or choose to keep looking. |
| Private refusal | This view isn't available. | Return to the original. Close the request. |
| Approved and deliverable | Jo shared 6 seconds with you. | Show expiry and **Show both sides**. |

Use the recipient-safe states in the [HTTP contract](specs/001-find-another-view/contracts/http.md). A disconnection on Jo’s side can warrant detailed repair instructions for Jo while Alex sees an incomplete check.

## 5. Jo decides what leaves the room · FR-007–012

### Private review

Give the film roughly two thirds of a wide layout and a 320–380 px reading column to the decision. Align the top of the question with the top of the preview. On phones, put the recipient and permitted question first, then the preview and trim, followed by confirmation and choices. Never float a share button above information Jo has yet to read.

```text
Review Alex’s request
“Can you see Dad laughing while he films?”

Across the room                                  Alex can play this cut
┌─────────────────────────────────────────┐      6 seconds · Playback only
│                                         │      Until [local date, time and zone]
│      Jo’s private preview with sound    │
│                                         │      [ ] I checked the picture and sound.
└─────────────────────────────────────────┘      [ ] I can see Dad laughing.
         [━━━━━━━━━◆━━━━━━━━━━━━━━]
Start 00:11.400       End 00:17.400              [ Share 6 seconds with Alex ]
6 seconds                 [ Preview cut ]          Decline request

Wrong moment       Dad isn’t visible
```

This is an illustrative review after trimming. Adapt the subject wording to the permitted request. With no named subject, ask Jo to confirm the requested view in their own judgment.

- **Preview the exact cut.** Rebuild after an edit. Clear the previous checkboxes immediately. During processing, show **Preparing preview** and keep sharing unavailable. Play the actual file with its own sound. Show verified endpoints if encoding moved either edge inward. Explain why a trim that removes the chosen moment cannot be shared.
- **Make the grant concrete.** Show the approved perspective label, recipient, purpose, playback right and earliest applicable expiry. Explain before sharing that stopping future playback cannot recall copies already buffered or recorded elsewhere. Keep this action playback only. Offer a lasting copy separately after the reveal.
- **Require a fresh decision.** Confirm the current picture and sound after preview and get Jo’s separate visual confirmation. Any change to the source, cut, recipient, label, purpose, rights or expiry invalidates the old review. Keep the duration and name on the action accurate, including fractional seconds. Prevent duplicate submission.
- **Keep refusal easy.** Group **Wrong moment** and **Dad isn’t visible** with this candidate. Explain that either dismisses only this clip privately. **Decline request** ends the whole wish. It gets equal reading contrast and a full touch target. Never ask Jo to justify a decline.

### After a decision

Give Jo a persistent **Shared clips** list outside the review inbox. Each row pairs the perspective with the recipient, duration, expiry and **Revoke access**. Explain which access will stop before confirming. On revocation, block further access immediately. Report file removal separately as **Removal pending**, **Removed** or **Removal overdue**. The cleanup target is 15 minutes. Confirm removal only on evidence and preserve the original recordings.

## 6. Show both sides · FR-013–015

### The reveal

After approval, keep Alex’s picture in place until Alex chooses **Show both sides**. Verify permission and align both players before presenting the pair. Keep a paused frame paused. Preserve the current instant if it falls inside the approved overlap. Otherwise begin at the shared start.

```text
Dad’s phone                              Across the room
┌─────────────────────────────────────┐  ┌─────────────────────────────────────┐
│                                     │  │                                     │
│      Alex looks toward the lens     │  │      Dad laughs, phone in hand      │
│                                     │  │                                     │
└─────────────────────────────────────┘  └─────────────────────────────────────┘
                          [Dad laughs behind his phone]
Pause     00:02.2  ━━━━━━━━━━━━━━━━━●────────────────────────  00:06.0    Captions
Sound from Dad’s phone         Mute    Volume             Replay    How we found this
```

On laptops give both views a common height, a small seam and equal visual importance. Put labels on the matte above each picture. Fit mixed orientations independently. On tall phones stack two landscape shots when faces and controls remain readable. For two portraits or a short viewport, show one large view with two labelled choices. Mark the selected one with a shape and a programmatic state. Switching preserves time, captions, sound and play state.

Use one seek bar for the overlap. Alex’s recording supplies the only audible track, even when Jo’s image fills the screen. Clip and remap Alex’s cues to the shared interval. Word the original cue so it still makes sense when both views are visible, for example **[Dad laughs behind his phone]**. Keep captions clear of hands and faces. End on the last permitted frame while access remains valid. Offer **Replay** and **Back to my video**. Never play into the rest of either recording in the paired view.

### How we found this

Open a disclosure below the paused film, or a full-width dialog on a small phone. Start with the human explanation. “The same sounds occurred in both recordings. Jo watched the clip and confirmed the view.” Use a separate sentence for any later timing adjustment. Include the two approved source labels, measured difference and the portion played. Keep filenames, locations, unrelated moments and private review details out.

Use the [worked timing example](specs/001-find-another-view/contracts/agent-media.md#wire-coordinates) to check all three screens. These numbers are design fixtures. Each owner sees only their permitted values.

| Screen | Range in that screen’s clock | Laugh | What the person learns |
|---|---|---|---|
| Alex chooses a moment | 5.0 to 13.0 s | 8.2 s | Eight seconds may be compared. |
| Jo reviews privately | 11.4 to 17.4 s | 13.6 s | Jo has shortened the proposal to six seconds. |
| Alex’s part of the overlap | 6.0 to 12.0 s | 8.2 s | The approved part starts one second into the request. |
| Shared player | 0.0 to 6.0 s | 2.2 s | Both pictures arrive at the laugh together. |

Here the laugh occurs **5.4 seconds later on Jo’s recording clock**. It occurs **2.2 seconds into the shared clip**. The first number explains the difference between starts. Only the second belongs on the player. Start is included and end is excluded.

```text
                    Chosen moment · 2.2 s
                             │
Dad’s phone        ━━━━━━━━━━◆━━━━━━━━━━━━━━━━━━
Across the room    ━━━━━━━━━━◆━━━━━━━━━━━━━━━━━━
                   0 s                        6 s
```

Draw these lines from the approved placement. Provide the same information as text. Keep the two lines the length of the permitted playback, with no faded tails suggesting more footage. Never present a confidence percentage or infer identity from sound.

### When the picture stops

Pause both views on seeks and stalls. Wait for both to align and for the current action to be authorized. Resume only if the latest intent was to play. If sync cannot be restored, say **We couldn’t keep these views together** and offer a return to Alex’s video.

Follow the [live playback checks](specs/001-find-another-view/contracts/http.md#playback-authorization) even with fully buffered video. On lost permission, missed renewal, offline playback or suspension, stop and clear Jo’s media and related evidence. Recheck before any return. If permission has ended, remove the old replay action and show a neutral explanation. Never leave a frozen private frame behind an error or a loading overlay.

## 7. A wish that can wait · FR-016–018

### Alex’s saved moment

Only a completed miss leads to **Keep looking for 7 days**. Also offer **Finish here**. Open an editable local deadline before saving. Change the action label if the duration changes. Say when searching will stop and wait for confirmed enrollment before describing the wish as active.

When Alex returns, lead with the original still, question and next check. A single compact history below the film answers “Has anything happened since I left?” Put the date, local time and zone on meaningful events. Distinguish **Checked by you** from **Scheduled check**. Keep the last completed check separate from the latest attempt. Show **Check now** and **Cancel wish** together.

| State | Example on Alex’s screen | What changes |
|---|---|---|
| Saved and waiting | We’ll check again at [local time]. | A static time replaces the busy indicator. |
| Interrupted | The last check didn’t finish. | Keep earlier progress and show the next safe step. |
| Review pending | Waiting for a reply. | Keep the same wish and remove any prompt to ask again. |
| Ready | Jo shared 6 seconds with you. | Replace the next check with the playback deadline and **Show both sides**. |
| Cancelled or expired | This search has ended. | Remove the next check and stop accepting late results. |

### Jo’s collection

Separate **What Countershot will check** from **What the Box connection allows**. Show the selected folder and the actual broader read/write account scope side by side before consent. Explain that scheduled checks look at current files directly in that folder. A version added and removed between checks can go unseen. Only Jo sees the folder, file errors and account recovery controls.

Show the normal 15-minute schedule, last complete scan, next planned check and any outstanding errors. After bounded retries, show **Checks paused** with the relevant recovery action. Make **Reconnect**, **Check now** and **Disconnect** easy to distinguish. After recovery reopen the existing work. A repeated check should never look like a new request.

### What leaves the collection · FR-021–023

Before pairing, let each person read the scope on their own screen. Tell Alex “We send a pattern from these seconds to Pinecone to look for a match.” Tell Jo “We keep sound patterns from your chosen videos in Pinecone while you allow this search.” Explain who operates the service and how to stop it. Give equal access to **Allow sound search** and **Cancel**. Changing scope requires fresh agreement.

Keep provider details in the permission view and evidence drawer. In the player use simple states such as **Preparing the new video**, **The search could not finish** or **Some sounds were too similar**. Show only Jo which files need attention. Never display a confidence percentage. On withdrawal, distinguish **Access stopped**, **Removing sound patterns**, **Removal overdue** and confirmed removal.

### A copy to keep · FR-024–026

Keep **Show both sides** as the main action. After the reveal, give Jo a quiet **Keep a copy** action beside the player. Reuse the existing panel surface, perspective labels, captions, trim brackets and duration display. On phones stack the choices below the paused film. On desktop keep the film visible beside the decision. See the [save contract](specs/001-find-another-view/contracts/discovery-export.md#save-a-keepsake).

1. Jo chooses **My clip** or **Both sides** and a verified private output folder. Show a still from the approved interval and who can hear which sound. “This file stays in your Box even if playback ends.” A shared or unverified folder blocks saving. Never expose its path to Alex.
2. For both sides, Jo chooses **Ask Alex to share both sides**. Alex reviews the actual film. “Jo will see these 6 seconds with your sound and can keep them in Box.” Offer **Send to Jo for saving** and **No thanks**. Use the real duration. No automatic send.
3. Jo previews the exact file, sees the folder and chooses **Save to my Box** or **Cancel**. For Jo's clip alone go straight to this review. Show **Checking Box** during an uncertain upload. Remove the repeat action. Confirm **Saved to your Box** only after verification.
4. Keep focus in the active review, restore it on close, announce state changes once, and allow keyboard and touch operation. Test a narrow portrait phone and laptop with reduced motion. A refusal returns to valid playback without another prompt. If a transfer may already have begun, say “There may already be a copy in Box.”

## 8. The public example and evidence · FR-019–020

The visitor plays both parts in an isolated example. Keep **Staged example · Playing Alex** or **Staged example · Playing Jo** visible through selection, review, denial, playback and evidence. Use **Review as Jo** and **Return to Alex** as explicit transitions. Clear the old view, audio, captions and outstanding responses before rendering the new role. Never put a role switch in either real owner session.

### What to try

| Path | Visitor action | Visible result |
|---|---|---|
| The laugh | Pick a moment, search, review as Jo, trim, preview, confirm and return to Alex. | Only the approved overlap opens. Try pausing at the laugh and switching views. |
| The refusal | Reset and decline the entire request as Jo. | Alex can still play the original. No explanation from Jo or second image appears. |
| The close decoy | Choose the similar take and check what the evidence supports. | Withhold an ambiguous result. If a candidate reaches Jo, Jo can dismiss a wrong moment privately. |
| The miss | Select a recording with no counterpart. | A completed miss ends with the first view intact. Offer another example or reset. |
| A fresh start | Reset one of two visitor sessions while the other is active. | Only that visitor starts over. A lost session offers a fresh start. |

Use the same matching, preview, decision and playback checks for the cleared fixtures. Keep the controls for choosing examples secondary to the current film. No public uploads, accounts, archive connections, external model calls or scheduled work. A scripted success on a timer would defeat the exercise.

### Show the late discovery separately

Use a dated walkthrough of an authorized private run when available. Show the initial miss, saved deadline, session closing, arrival in the chosen folder, scheduled wake, one private review and final decision. Label elapsed-time cuts where they occur. Identify a manual check as manual. A visitor should be able to tell which operation they just performed and which event happened in a recorded run.

Keep evidence of actual service access, denied access, cleanup and wake in the release materials. Link only redacted, cleared records that exist. Keep unmeasured results explicit. The everyday **How we found this** disclosure stays about the two recordings.

In the public exercise label the local sound search and disabled save. Offer a redacted record of the live connector run beside the walkthrough. Keep the public player free of real account controls.

## 9. Components, motion and review

### Component handoff

Follow the [implementation tasks](specs/001-find-another-view/tasks.md) under `web/src/`. Keep each screen’s controls next to the consequence they change.

| Planned files | Design responsibility |
|---|---|
| `Pairing.tsx`, `Library.tsx`, `Collection.tsx` | Explain access before consent. Show only the owner’s material and recovery actions. |
| `Keepsake.tsx` | Separate film review, destination and permanence, send decision, final save and uncertain upload. |
| `RequestMoment.tsx`, `WishStatus.tsx`, `FollowUp.tsx` | Keep the same moment recognizable from a one-time request through a saved search and reply. |
| `ReviewInbox.tsx`, `ReviewCut.tsx`, `ReviewActions.tsx` | Keep recipient, exact preview, duration, rights, refusal and approval together. |
| `SharedViews.tsx`, `BothSides.tsx`, `PlayerControls.tsx`, `Captions.tsx` | Render owner-specific access, two labelled pictures, one set of controls and one caption stream. |
| `playback.ts`, `usePlayback.ts`, `Evidence.tsx` | Keep the authorized player clock, active action and approved placement consistent across views. |
| `Sample.tsx`, `styles.css` | Keep the example unmistakable while reusing the real interactions and visual system. |

### Motion

- Make Play, Pause, trim feedback and keyboard focus immediate. Let the actual frames supply the movement during seeking. Avoid animated counters, fabricated waveforms and progress that advances independently of work.
- For **Show both sides**, try a 160–220 ms change in the surrounding layout once the pair is ready. Keep the images undistorted. If the transition competes with the expression, cut directly to the pair. Never delay playback to finish a flourish.
- At reduced motion, swap layouts immediately and keep native scrolling. On a role change, denial or revocation, remove private pixels immediately in every mode. No fading out protected media.

### Contrast and access

Calculated contrast for the proposed opaque colors, rounded to two decimals. Check actual controls after compositing, including hover, disabled, pressed, focus and forced-color states.

| Foreground | On surround | On panel |
|---|---|---|
| Main text | 18.16:1 | 15.87:1 |
| Supporting text | 10.40:1 | 9.09:1 |
| Amber | 11.56:1 | 10.11:1 |
| Control boundary | 5.66:1 | 4.95:1 |
| Focus | 13.01:1 | 11.37:1 |

Use dark text on amber. Caption text on the opaque matte is 19.13:1. Keep a dark gap around the 3 px focus outline so it survives on filled buttons. Put a dark keyline behind trim handles that cross bright thumbnails. Target 4.5:1 for body copy and 3:1 for meaningful control edges and large type. Aim for 44 × 44 px interactive targets, including the transparent hit area around a thin timeline.

Use native buttons, labelled inputs and an accessible seek slider with elapsed and total time spoken in words. Support keyboard play, seek, replay, volume, captions and angle selection. Keep shortcuts out of time and question fields. Announce important state changes once, never every clock tick. Return focus to the opener when a dialog closes or the nearest remaining action when permission ends.

### Device and interaction review

| Pass | Check |
|---|---|
| 1366 × 768 laptop and wide desktop | Film, captions and action visible on entry. Both expressions readable on reveal. No second transport. |
| 320 px width and 200% text | No page-level horizontal scroll. Complete names, deadlines, trim fields and refusal remain reachable. |
| 360–430 px physical phone, both orientations | Try two portraits, two landscapes and one of each. Rotate during review and playback. Inspect framing, keyboard, safe areas and the selected instant. |
| Keyboard, screen reader and forced colors | Pick a moment, trim both ends, reject, approve a fresh request, switch and replay. Identify the chosen instant, interval and current time independently. |
| Muted and reduced motion | After 30 seconds, ask two new viewers who filmed each side, why another camera was needed and who allowed sharing. Check that neither thinks the reaction was generated. |
| Slow network, sleep and stale access | Seek twice, stall one view, restore a tab and revoke a buffered cut. Check for echo, single-view drift, stale frames and unauthorized replay. |
| Two visitors and two real owners | Reach opposite decisions in the two examples. Confirm that real owners cannot switch roles and Alex cannot inspect a pending review. |

### Build and review order

1. Prove the two-camera timing and the refusal cases with cleared recordings as specified in the [quickstart](specs/001-find-another-view/quickstart.md). Keep observed results separate from this brief.
2. Build the single film, Jo’s exact preview and the paired reveal as one journey. Test the refusal alongside the successful cut. Compare the first and last paused screens at thumbnail size, then inspect controls and captions at full size.
3. Add the saved wish and late arrival. Exercise a failed check and recovery. Reuse the journey for isolated visitors and record the [specified acceptance checks](specs/001-find-another-view/spec.md#success-criteria-mandatory) on the actual devices and build.

The most useful design review is a muted replay of the same six seconds. Watch the paper tear on the left. Look across and see Dad holding the phone. If a viewer can follow that exchange and explain why Jo had the final say, the design has done its job.
