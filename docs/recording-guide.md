# Recording Guide & Private Fixture Ledger Plan

**2026-12-29 UTC.** Proof, calibration and the unscored reserve use disjoint AMI sessions. The local sample has a separate [release review](release.md). Public release remains pending.

All identifiable private media, raw takes, private truth manifests and participant permission records MUST remain outside this Git repository (for example under `%LOCALAPPDATA%\Countershot\inputs\`). Do not commit raw footage, phone metadata, participant names or expected timing answers.

## 1. Required independent recording sets

Keep every set **disjoint by source event** (do not reuse clips from the same physical recording session across tuning, proof and held-out evaluation).

| Set | Minimum count | Purpose | Manifest location (private, outside Git) |
| --- | --- | --- | --- |
| Initial proof (`T025` / `SC-001`) | 3 true pairs + 3 clear negatives + repeated take + wrong view + unrelated clip | Prove signed timing within 100 ms in both start orders and refusal of negatives before expanding | `%LOCALAPPDATA%\Countershot\inputs\proof.json` |
| Calibration / tuning (`T063`) | 6 true overlaps + 6 hard negatives | Sweep anchor/spread/ratio thresholds in `scripts/calibrate.ts` and freeze `server/media/thresholds.json` | `%LOCALAPPDATA%\Countershot\inputs\tuning.json` |
| Held-out evaluation (`T171` / `SC-002`, `SC-003`, `SC-010`) | 20 usable positives + 20 unrelated or insufficient-evidence negatives | Blinded final scoring after freeze; answers remain sealed until `T176` | `%LOCALAPPDATA%\Countershot\inputs\held-out.json` |
| Cleared public sample (`T156` / `US5`) | 1 clear reaction pair + close decoy + wrong view + unmatched clip | Published fixture set for the isolated visitor experience | `fixtures/cleared/manifest.json` (public-safe references only) |

## 2. Original capture specifications per pair

On 2026-12-29 the project owner accepted the [online examples](#online-examples-for-local-testing) for T005. The following checklist is retained for future recordings. No new staged recording session is required for T005.

- **Format**: Normal-speed phone video, MP4 container, H.264 video, AAC audio, **strictly below 30 MiB (31,457,280 bytes)** per clip.
- **Length**: 20–40 seconds per clip.
- **Start order**: Mix both orders (A starts first and B starts first), plus at least one zero/near-zero offset take and partial overlap takes.
- **Audio and visual cues**:
  - Natural shared sounds across the room: spoken phrase, tearing paper, a laugh, plus a clearly visible motion or cue on camera so human reviewers can independently mark the true offset.
  - Include a brief calibration clap in proof takes, **and** capture at least one search window that excludes the clap so matching cannot rely on a single transient.
- **Framing & orientation**: Include both landscape and portrait phone recordings to verify rotation preservation without cropping.
- **Hard negatives and boundary checks**:
  - A repeated take of the same spoken phrase (different moment / different room take).
  - A wrong view of the same room or moment where the requested subject is absent (for human dismissal testing in US2).
  - Unrelated footage with ambient noise or shared background broadcast.
  - A boundary marker fixture (visible sign and spoken word just outside the intended trim interval) for US2 byte inspection.
- **Stripped / misleading dates**: Record independent truth offsets from the visual/audio cue, not file timestamps. Include misleading creation dates in test cases so nearest-date baselines are fairly evaluated.

## 3. Participant consent & private ledger

Before recording or copying any clip, record permissions separately in a **private ledger outside Git**. A single yes never grants all three scopes.

| Permission class | What it covers | Notes |
| --- | --- | --- |
| `test_only` | Local timing proof, calibration and private evaluation on the builder's workstation | Cannot be uploaded to public repo, sample app, or demo video |
| `processing` | Authorized private Sprite/Box/Pinecone tests with cleared test accounts | Record exact account scope, deletion obligation and retention window |
| `publication` | Public sample fixture (`fixtures/cleared/`), captioned 90-second demo video, social post or screenshots | Requires explicit written confirmation of exact clips, labels and captions |

### Private ledger columns (store outside Git)

- `alias` (opaque ID, e.g. `take-01-a`, never real filenames or legal names)
- `source_event_group` (`proof` | `tuning` | `held-out` | `sample`)
- `device_class` (e.g. `phone-ios`, `phone-android`, `laptop-cam`)
- `orientation` (`landscape` | `portrait`)
- `duration_ms` and `byte_size` (confirm `< 31457280`)
- `sha256` digest
- `start_order` (`a_first` | `b_first` | `simultaneous`)
- `cue_label_method` (how reference timestamp was marked independently of the matcher)
- `permission_class` (`test_only` | `processing` | `publication`)
- `consent_date_utc` and `withdrawal_contact` (kept private only)
- `notes` (e.g. `contains_clap`, `repeated_phrase`, `wrong_view`, `boundary_marker`)

## 4. Current inventory (`T005`)

- **Proof set (`proof.json`, `T025`)**: **Ready & verified (`2026-12-27 UTC`)** using 4 disjoint **AMI Meeting Corpus** (`CC BY 4.0`, `https://groups.inf.ed.ac.uk/ami/corpus/`) dual-camera + dual-far-field-mic-array sessions (`ES2002a`, `ES2003a`, `ES2004a`, `IS1000a`) stored under `%LOCALAPPDATA%\Countershot\inputs\` (outside Git) with private `attribution-ledger.json`. Attribution required whenever publishing derivatives.
  - **Caveat**: Fixed conference-room cameras/array mics, **not** handheld consumer phones. Still verify portrait/VFR handheld phone clips during `T118`/`T181`.
- Calibration / tuning manifest (`tuning.json`, `T063`): **Complete** using ES2005a through ES2010a. See [evaluation](evaluation.md).
- **T005 reserve collected on 2026-12-29 UTC** from 20 other [AMI meetings](https://groups.inf.ed.ac.uk/ami/download/). The private inputs directory contains `reserve-clips`, `reserve-attribution.json`, `prepare-reserve.ps1` and `held-out.json`. The 60 excerpts are 22 s each, H.264 with 48 kHz AAC, under 30 MiB. Two camera positions and separate microphone arrays supply 20 overlapping and 20 nonoverlapping cases. Each has ten shuffled candidates. Both start orders are represented. We checked media properties, file hashes and source separation. Keep these candidates out of development, tuning, uploads and publication. The answers remain separate from the application and unscored. Nominal source times still need independent validation before relying on them.
- The five sample clips in `fixtures/cleared/` come from ES2011a under CC BY 4.0. Exclude ES2011a from all other sets. The [previous release](release.md) and the private provider trials have separate approvals. Neither covers publication of the current build.

### Alternative footage review · December 30

The [Balance Corpus record](https://zenodo.org/records/19853626) lists CC BY 4.0, multiple camera angles and lapel recordings for its guessing game. Before using a particular exchange, check the speaker-to-channel mapping and the exact microphone edits described in [the earlier investigation](footage-research.md). The [CoMind project](https://comind.ethz.ch/) was reachable on recheck. It lists CC BY 4.0, two synchronized head-mounted views and two outside views. Handing an object across a kitchen could supply a clear visual cue. The hardware synchronization would need to be disclosed. No CoMind excerpt has been scored here.

These source listings do not establish rights for a particular person's appearance, incidental music, provider processing or the proposed release. Keep both leads outside the provider trial. Keep the family footage out of trial and publication as well. Only the five specified AMI clips were approved for this private trial.

### Online examples for local testing

The workstation has a private pack at `%LOCALAPPDATA%\Countershot\inputs\online-pairs\Countershot-clips.zip`. Open `START-HERE.txt` for the pairings, timestamps, decisions and source credits. All 12 clips are landscape, about 24 seconds each and under 2 MiB. They use H.264 and 48 kHz AAC. These are selected development examples. Keep them out of tuning and evaluation.

| Pair | A time | B time | What to look for |
| --- | ---: | ---: | --- |
| 02 | 10 s | 13 s | Passenger at a car door, two mobile viewpoints |
| 03 | 11 s | 11 s | Meeting close-up, speech and laughter |
| 04 | 11.5 s | 9.5 s | A listener's reaction as someone leaves the board |
| 01 | 11.5 s | 9.5 s | Difficult outdoor departure. The spectral matcher abstained |

Use `repeat` with 03 for a repeated closing phrase at another time, `other-view` with 02 for a camera pointed away from the passenger and `unrelated` with 03 for a different event. For a separate sound negative compare `other-time` with 01. The wrong view is a visual refusal. Shared sound alone cannot establish that the intended subject is in the frame.

The [Toulouse campus recordings](https://zenodo.org/records/3697806) used [mobile devices and staged actors](https://records.sigmm.org/2020/03/05/dataset-column-tocada-dataset-with-multi-viewpoint-synchronized-videos/). The [AMI recordings](https://groups.inf.ed.ac.uk/ami/download/) use separate cameras and microphone arrays from two existing proof meetings. Both sources carry CC BY 4.0. Private ledgers record source credits, edits and scope. No approval for provider processing or public release of this pack is recorded. The different start orders are excerpt offsets. These sources do not establish native portrait capture, a paper tear, a calibration clap or independent phone start timing.

## 5. Next actions

Use the accepted pack for local development. For T118, follow the [physical phone checks](device-checks.md#remaining-hardware-pass) and record observations in `%LOCALAPPDATA%\Countershot\inputs\phone-observations.csv`. The pack is landscape only. Use a separately cleared portrait pair for the portrait check. Keep the permissions for any new footage in the private ledger.

### Independent visual timing

Give an authorized reviewer only the [offline worksheet](cue-review.html) and two privately cleared, neutrally named excerpts. Keep these instructions, the walkthrough, proposed times, source clocks and prior answers away from the reviewer. During development use only development clips. Keep the evaluation set sealed until the protocol permits access.

1. Open the saved HTML locally in Chrome or Edge. Choose one clip per camera. Both play muted. Look for a unique movement with a clear boundary in both pictures. A facial expression with no distinct start or a repeated gesture may be ambiguous.
2. Pause, move the slider and step around the first visible frame of that boundary. Mark it independently in each picture. The step is 40 ms, so some frame rates may require the slider. If the same boundary is unclear, record the pair as uncertain in the private ledger and leave it unmarked.
3. Describe the exact action without names. Save the JSON locally and clear both recordings. Store the record privately with a reviewer alias and date. Never commit the record. Each record contains the description, two SHA-256 digests in A/B order and two displayed timestamps in milliseconds.
4. An independent custodian checks both digests against the intended files, order and time base before using the marks. Preserve disagreements and any uncertainty in the evidence. A second viewer should mark a difficult pair without seeing the first result. Do not tune a mark to match a prediction. Record the cue difference as B minus A for the mapping from A time to B time. Keep full precision and distinguish frame resolution from clock accuracy.

The worksheet cannot determine that the pictures depict the same event. A control check using arbitrary frame positions verifies the export mechanism only. It does not establish a label, a blind score or a synchronization result.
