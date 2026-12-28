# Recording Guide & Private Fixture Ledger Plan

**2026-12-28 UTC.** Proof and calibration used disjoint AMI sessions. The local sample has a separate [release review](release.md). Public release remains pending.

All identifiable private media, raw takes, private truth manifests and participant permission records MUST remain outside this Git repository (for example under `%LOCALAPPDATA%\Countershot\inputs\`). Do not commit raw footage, phone metadata, participant names or expected timing answers.

## 1. Required independent recording sets

Keep every set **disjoint by source event** (do not reuse clips from the same physical recording session across tuning, proof and held-out evaluation).

| Set | Minimum count | Purpose | Manifest location (private, outside Git) |
| --- | --- | --- | --- |
| Initial proof (`T025` / `SC-001`) | 3 true pairs + 3 clear negatives + repeated take + wrong view + unrelated clip | Prove signed timing within 100 ms in both start orders and refusal of negatives before expanding | `%LOCALAPPDATA%\Countershot\inputs\proof.json` |
| Calibration / tuning (`T063`) | 6 true overlaps + 6 hard negatives | Sweep anchor/spread/ratio thresholds in `scripts/calibrate.ts` and freeze `server/media/thresholds.json` | `%LOCALAPPDATA%\Countershot\inputs\tuning.json` |
| Held-out evaluation (`T171` / `SC-002`, `SC-003`, `SC-010`) | 20 usable positives + 20 unrelated or insufficient-evidence negatives | Blinded final scoring after freeze; answers remain sealed until `T176` | `%LOCALAPPDATA%\Countershot\inputs\held-out.json` |
| Cleared public sample (`T156` / `US5`) | 1 clear reaction pair + close decoy + wrong view + unmatched clip | Published fixture set for the isolated visitor experience | `fixtures/cleared/manifest.json` (public-safe references only) |

## 2. Capture specifications per pair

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
- Held-out evaluation manifest (`held-out.json`, `T171`): **Pending** (use 20+ disjoint AMI sessions separate from proof, tuning, and sample).
- Cleared public sample clips (`fixtures/cleared/`, `T156`): **Packaged locally** from ES2011a under CC BY 4.0. Exclude ES2011a from all other sets. Public approval is pending under T166.

## 5. Next actions

1. Arrange consenting participants or a staged two-device scene using the capture checklist above.
2. Record the disjoint proof takes first (3 pairs + 3 negatives + repeated take + wrong view + unrelated clip) and start collecting tuning and held-out takes in separate events.
3. Mark reference timestamps independently and write `proof.json` under `%LOCALAPPDATA%\Countershot\inputs\` (never inside this repo).
4. Once `T018`–`T024` are built, run `npm run fixtures:prepare` and `npm run proof -- --manifest "$env:COUNTERSHOT_TEST_MANIFEST"` (`T025`).
