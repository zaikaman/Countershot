# Countershot Real-World Footage Research Report

**Date:** 2026-12-29\
**Working branch:** `main`\
**Matcher tested:** Countershot `spec-v3` (`cal-a4-s1500-r2` thresholds: `minAnchors=4`, `minSpreadMs=1500`, `minBins=2`, `minWinnerRunnerRatio=2`, `competingSeparationMs=100`)\
**Workspace quarantine:** All downloaded candidate clips, audio tracks, scripts, and timestamped contact sheets are stored **outside** the Git repository in a private research directory. No candidate footage has been committed to the project tree.

---

## 1. Executive Recommendation

**Honest finding on the ideal Christmas morning / family scenario:**\
After investigating **45+ distinct sources** across Zenodo, Figshare, Hugging Face, GitHub, NASA, DVIDS, Wikimedia Commons, Internet Archive, OSF, Harvard Dataverse, academic multiview/egocentric benchmarks, and open-media hubs, **no publicly licensed (`CC0`, Public Domain, or `CC BY 4.0`) recording of a real family Christmas morning, gift opening, wedding, or proposal captured simultaneously by two independent cameras with independent audio and clear publication rights was found.** Open-archive hits matching those event words were either YouTube-scraped copyrighted compilations (`Video Storytelling Dataset`), non-commercial research corpora (`Seamless Interaction`), single-camera clips (`Wikimedia Commons`, `Internet Archive`), or private/undisclosed client shoots.

**Strongest verified public-archive candidates:**

1. **Best emotional & visual reveal (Public Domain, with shared-audio caveat):** **NASA Artemis II Launch — April 1, 2026 (`KSC-20260401`)**.\
   - **Sub-pair 1A (`VAB Roof` ↔ `Banana Creek Crowd Reaction Shots`):** Shows the first crewed lunar mission in over 50 years erupting off Launch Pad 39B beside a 1080p crowd shot of spectators lit by the rocket flare—including a father-aged man holding up his phone filming the sky, a grinning woman beside him, and another spectator clasping her hands over her heart. Countershot `spec-v3` matches cleanly (`246` anchors, `16` bins, `competing=4`, `61.5:1` ratio). **Crucial honesty caveat:** 48 kHz waveform correlation (`r = +0.99461`, residual ratio `0.1037`) proves NASA laid the **same master live countdown/program audio mix** onto both `AJN01` ISO feeds rather than independent field microphones.
   - **Sub-pair 1B (`Banana Creek Launch, CSH01` ↔ `Firing Room 1, GEB01`):** **Genuinely independent NASA photographers and independent microphones** (`16 kHz raw r = +0.0110`). `spec-v3` finds the **same visual ignition alignment (`+366,700 ms`)** on mobile 22 kHz audio (`matched`, `5` anchors, `15.55 s` spread, `2.5:1` ratio) and peaks identically at `+366,700 ms` across all three tested 1080p 48 kHz windows (`3` anchors, `weak` — 1 anchor shy of `minAnchors=4`).
2. **Best `CC BY 4.0` strictly independent-microphone pair (cleanest rights & matcher proof):** **The Balance Corpus — `108_208_38_birthday_board` (Zenodo `19853626`)**.\
   - **Explicit `CC BY 4.0`**, with the JASA 2026 open-access paper confirming consenting adults agreed to online public release. **Four 1920×1080 30 fps cameras** capture two players facing each other playing *Taboo* on a wobble board (target word `"birthday"`): `clueGiver` cameras completely hide the guesser and `guesser` cameras completely hide the clue-giver. Separate `L`/`R` lapel mics from `audios.zip` show a real **`-20.11 ms` acoustic lag** (`r = -0.3551`), and `spec-v3` matches cleanly (**`48` anchors, `9` bins, `competing=1`, `48:1` ratio, `shift=-20 ms` — `0.11 ms` error**). Its same-room decoy (`108_208_40_christmas_board`, 18 seconds later) is **refused** (`2` anchors, `weak`). **Caveats:** clinical lab setting (helmets, checkerboards, crash mats), raw MP4s have no embedded audio (must mux `L`/`R` from `audios.zip`), and trial `38` is `10.9 s` (longer `18–35 s` trials exist in `videos1.zip`, e.g., `128_228_42_balloon_board` and `116_216_52_christmas_board`).
3. **Best proactive-discovery / multi-camera concert pair (`CC BY 4.0`, independent mics):** **William Westney at the fourMs Lab (2010) — Haydn Public Concert (`cam2` ↔ `face`, Zenodo `22134130`)**.\
   - Public-domain composition (Haydn — avoid Gershwin and *Over the Rainbow* in the same archive), five cameras, genuinely independent mics (`RMS 0.0634` vs `0.2416`, `env r = 0.3707`), matched across all 4 tested `spec-v3` windows (`16–32` anchors), even revealing real **`~1 ms/s` camera clock drift** (`-475 ms` at 30 s → `-740 ms` at 285 s). **Caveats:** `720×576` PAL and a documented internal audio-vs-video lag on `face` that must be accounted for before synced playback.

**Strategic recommendation for the Grand Prize:**\
Use **The Balance Corpus** (`CC BY 4.0`, zero shared-audio caveat, 1080p) as the bulletproof technical/licensing pair, **or** **NASA Artemis II** (`Public Domain`, non-endorsing competition use) if maximizing sheer emotional scale — **and seriously consider shooting one 30-second real two-phone consenting-adult living-room take** (per [IDEA.md](../IDEA.md) §4) if the team wants the exact *"Dad laughing behind the camera"* warmth with zero lab aesthetic, zero publicity uncertainty, and genuinely independent consumer smartphones. None of the public archives beats a real handheld two-phone family moment on emotional intimacy.

---

## 2. Ranked Shortlist

Scoring rubric (100 points total; **Licensing is a mandatory gate regardless of score**):
- **Emotional impact:** 30
- **Complementary perspectives:** 20
- **Audio matching suitability:** 20
- **Licensing and publication confidence:** 20
- **Visual quality:** 10

### Summary Scorecard

| Rank | Candidate | License Gate | Emotional (30) | Complementary (20) | Audio Match (20) | Licensing (20) | Visual (10) | **Total** |
| ---: | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| **1A** | **NASA Artemis II — `VAB Roof` ↔ `Banana Creek Crowd` (`AJN01`)** | Pass (PD, w/ publicity/logo caveats) | 28 | 19 | 11 | 15 | 10 | **83** |
| **1B** | **NASA Artemis II — `Banana Creek` (`CSH01`) ↔ `Firing Room 1` (`GEB01`)** | Pass (PD, w/ publicity/logo caveats) | 24 | 19 | 12 | 15 | 9 | **79** |
| **2** | **The Balance Corpus — `108_208_38_birthday_board` (`Zenodo 19853626`)** | **Pass (`CC BY 4.0`, consent verified)** | 14 | 18 | 19 | 19 | 9 | **79** |
| **3** | **William Westney at fourMs — Haydn Concert (`Zenodo 22134130`)** | **Pass (`CC BY 4.0`, PD composition)** | 17 | 17 | 15 | 18 | 5 | **72** |
| **4** | NASA Artemis II Splashdown MER (`jsc2026m000354` / `jsc2026m000414`) | Pass (PD, single-room package only) | 27 | 6 | 4 | 15 | 9 | **61** |
| — | *CoMind (ETH Zurich, `arxiv:2607.06691`)* | *Reported `CC BY 4.0` — unverified* | — | — | — | — | — | **Unscored** |
| — | *EgoHumans (CMU/Meta)* | *Reported `CC BY 4.0` — unverified* | — | — | — | — | — | **Unscored** |

---

### #1A — NASA Artemis II Launch: `VAB Roof` ↔ `Banana Creek Crowd Reaction Shots` (`83 / 100`)

- **Source & direct links:**
  - NASA Image and Video Library — `KSC-20260401-MH-AJN01-0001-Artemis_II_Launch_ISO_VAB_Roof_4K` (Photographer: NASA Jim Zunt)\
    API: `https://images-api.nasa.gov/search?nasa_id=KSC-20260401-MH-AJN01-0001-Artemis_II_Launch_ISO_VAB_Roof_4K`\
    1080p stream (`~large.mp4`, 149.2 MiB full): `http://images-assets.nasa.gov/video/KSC-20260401-MH-AJN01-0001-Artemis_II_Launch_ISO_VAB_Roof_4K/KSC-20260401-MH-AJN01-0001-Artemis_II_Launch_ISO_VAB_Roof_4K~large.mp4`
  - NASA Image and Video Library — `KSC-20260401-MH-AJN01-0001-Artemis_II_Launch_ISO_Banana_Creek_Reaction_Shots_4K` (Credit: NASA)\
    API: `https://images-api.nasa.gov/search?nasa_id=KSC-20260401-MH-AJN01-0001-Artemis_II_Launch_ISO_Banana_Creek_Reaction_Shots_4K`\
    1080p stream (`~large.mp4`, 198.0 MiB full): `http://images-assets.nasa.gov/video/KSC-20260401-MH-AJN01-0001-Artemis_II_Launch_ISO_Banana_Creek_Reaction_Shots_4K/KSC-20260401-MH-AJN01-0001-Artemis_II_Launch_ISO_Banana_Creek_Reaction_Shots_4K~large.mp4`
- **License & supporting evidence:** U.S. Government work generally **not subject to copyright in the United States** (public domain under 17 U.S.C. § 105) per [NASA Image and Media Usage Guidelines](https://www.nasa.gov/nasa-brand-center/images-and-media/). NASA explicitly permits factual, non-endorsing use with credit to NASA. Both items have `secondary_creator: None` and no third-party copyright marker in API metadata.
- **Camera perspectives:**
  - **Camera A (`VAB Roof`):** Telephoto shot of SLS/Orion on Launch Pad 39B erupting off the pad and climbing into twilight sky. Zero spectators visible.
  - **Camera B (`Banana Creek Crowd`):** Handheld panning crowd shot at the Banana Creek viewing site. Zero rocket visible — only the golden flare lighting up faces, raised smartphones, cheering, and clapping.
- **The emotional reveal:** You watch the first humans head around the Moon since Apollo 17 and hear cheering behind the countdown. Countershot reveals the crowd across the lagoon: a man in glasses filming on his phone, a woman in a pink shirt grinning wide, and the woman next to her clasping her hands over her heart in pure awe. Completely legible **with sound muted**.
- **Relevant timestamps (original full-file clocks):**
  - `VAB Roof`: steam eruption `~60 s`, SRB ignition `~62 s`, liftoff `~64 s`, climbing `~69–80 s` (excerpt `art2_vab_1080_38s.mp4` starts at `47.88 s`).
  - `Banana Creek Crowd`: raising phones `~60–65 s`, glowing close-up faces smiling & filming `~70–115 s` (excerpt `art2_bcr_1080_48_90.mp4` starts at `48.00 s`). Notice `bcr` is a continuous shot from `00:00` to `294.5 s` (only cuts at `294.53 s` and `294.93 s` at scene threshold `0.35`).
- **Technical specifications (verified 1080p excerpts):** Both `1920×1080`, `30 fps`, H.264, AAC `48 kHz` stereo, `< 30 MiB` (`26.21 MiB` and `27.57 MiB`). Original `~orig.mp4` masters are 4K (`1.84 GiB` and `1.37 GiB`).
- **Audio synchronization feasibility:** `spec-v3` **MATCHED** decisively (`anchors=246`, `spread=15,720 ms`, `bins=16`, `competing=4`, `61.5:1`, `orig_shift=-120 ms` on raw streams; `0 ms` after `-ss 47.88` trim). **Critical limitation:** 48 kHz raw waveform correlation is **`r = +0.99461`** (`residual_ratio = 0.1037`), and `L–R` channel correlation is `0.9985` / `0.9984`, proving both `AJN01` feeds carry the **same master live launch audio mix** (not independent microphones).
- **Actual verification performed:** API metadata, HTTP `HEAD` size check, full `mobile` overview & scene-cut detection, 1080p excerpt download via FFmpeg HTTP seek, FFprobe, SHA-256, 48 kHz raw & residual correlation, `spec-v3` matcher run, and visual inspection of `CONTACT_ARTEMIS_II_1080p.png` and `art2_pair_1080_smile.png`.
- **Attribution requirement:** Credit `"NASA / Jim Zunt"` (VAB Roof) and `"NASA"` (Banana Creek Reaction Shots), stating edits (trimming, excerpting) and noting no NASA endorsement.
- **Remaining uncertainties:**
  1. **Right of publicity / privacy** for recognizable private citizens (including spectators and possibly minors visible in the background) — NASA's own guidelines explicitly warn that using identifiable persons *for commercial purposes* may infringe privacy/publicity rights.
  2. **NASA Insignia / Logotype** appears on spectators' shirts/badges/caps — guidelines forbid implying endorsement or prominent commercial branding reuse.
  3. **Audio listening QA** required end-to-end before release to verify zero incidental copyrighted music played at the bleachers (none seen/indicated in VTT `[Ambient sounds]` or metadata, but not human-listened in this session).
  4. **Shared audio track** — must be transparently disclosed; does **not** prove cross-microphone acoustic robustness by itself.

---

### #1B — NASA Artemis II Launch: `Banana Creek Launch (CSH01)` ↔ `Firing Room 1 (GEB01)` (`79 / 100`)

- **Source & direct links:**
  - `KSC-20260401-MH-CSH01-0002-Artemis_II_Launch_Banana_Creek-M19183.mp4` (Photographer: NASA / Cory S Huston; `~large.mp4` = **27.2 MiB full**)\
    `http://images-assets.nasa.gov/video/KSC-20260401-MH-CSH01-0002-Artemis_II_Launch_Banana_Creek-M19183.mp4/KSC-20260401-MH-CSH01-0002-Artemis_II_Launch_Banana_Creek-M19183.mp4~large.mp4`
  - `KSC-20260401-MH-GEB01-0002-Artemis_II_Launch_Firing_Room_1_LCC_Rover-M19183` (Photographer: NASA / Glenn Benson; secondary: Amber Jean Notvest)\
    `http://images-assets.nasa.gov/video/KSC-20260401-MH-GEB01-0002-Artemis_II_Launch_Firing_Room_1_LCC_Rover-M19183/KSC-20260401-MH-GEB01-0002-Artemis_II_Launch_Firing_Room_1_LCC_Rover-M19183~large.mp4`
- **License & supporting evidence:** Same U.S. Government public domain status & NASA media guidelines as #1A. (Note metadata date quirk: `CSH01` lists `date_created: 2026-03-20` in the API even though its description states `Wednesday, April 1, 2026` — a real-world example of why timestamp-based matching fails!)
- **Camera perspectives:**
  - **Camera A (`CSH01`):** Wide stationary shot across Banana Creek lagoon showing pad ignition, plume, and liftoff (`1` cut after 13 s slate).
  - **Camera B (`GEB01`):** Handheld rover camera inside Firing Room 1 (Launch Control Center) capturing Launch Director Charlie Blackwell-Thompson standing up, gesturing, watching the rocket rise past the giant angled windows (`388–392 s`), and later applauding/hugging (`455–475 s`).
- **The emotional reveal:** From a calm lagoon view of liftoff, Countershot reveals the human nerve center inside Launch Control watching their crew depart for the Moon right outside the window.
- **Relevant timestamps (original full-file clocks):**
  - `CSH01`: slate `0–13 s`, steam `~16 s`, ignition `~19 s`, liftoff `~22 s`, tower clear `~23–25 s` (excerpt `art2_bcc_1080_13_43.mp4` starts at `13.0 s`).
  - `GEB01`: ignition/stand-up `~384–386 s`, rocket rising past window `~388–392 s`, hugging/cheering `~455–475 s`, post-launch speech `~500–690 s` (excerpt `art2_fr_1080_370_418.mp4` starts at `370.0 s`).
- **Technical specifications (verified 1080p excerpts):** Both `1920×1080`, `30 fps`, H.264, AAC `48 kHz` stereo, `19.98 MiB` and `29.48 MiB`.
- **Audio synchronization feasibility:** **Truly independent cameras & microphones** (`16 kHz raw r = +0.0110`). On `~mobile.mp4` (22 kHz), `spec-v3` returned **`status=matched`, `orig_shift=+366,700 ms`, `anchors=5`, `spread=15,550 ms`, `bins=3`, `competing=2`**. On 1080p 48 kHz excerpts, **all three windows consistently peaked at the exact same `orig_shift=+366,700 ms`** (`bcc[2..22]`, `bcc[5..25]`, `bcc[0..29]`), but with only `2–3` anchors (`weak`/`ambiguous`, 1 anchor shy of `minAnchors=4`) because broadband rocket roar + reverberant room acoustics degrade constellation peak repeatability. Also tested `bcr` ↔ `fr` (`orig_shift=+329,060 ms`, `anchors=4`, `competing=3`, `ambiguous`).
- **Actual verification performed:** API metadata, scene-cut detection (`CSH01`: 1 cut; `GEB01`: **71 cuts — edited B-roll reel**), 1080p excerpt download, FFprobe, SHA-256, raw cross-correlation, `spec-v3` on both mobile and 1080p, visual ignition contact sheet (`artemis2_ignition_4cam.png`).
- **Attribution requirement:** Credit `"NASA / Cory S Huston"` and `"NASA / Glenn Benson"` / `"Amber Jean Notvest"`.
- **Remaining uncertainties:** Same NASA publicity/insignia/audio-listening caveats as #1A, **plus** `GEB01` is an edited B-roll montage (`71` cuts), so continuous alignment only holds inside individual unedited segments (such as `~375–392 s` around liftoff).

*(Note: `KSC-20260401-MH-GEB01-0001-Artemis_II_Charlie_Blackwell_Thompson_Post_Launch_Speech-M19183` also matches `GEB01` `art2_fr_360_580.mp4` with `267` anchors at `orig=+499,850 ms`, **but** raw waveform `r = 0.9943` proves it shares the same podium microphone feed and similar frontal framing — useful as a technical reference, weak as a reveal.)*

---

### #2 — The Balance Corpus: `108_208_38_birthday_board` (`79 / 100`)

- **Source & direct links:**
  - Zenodo Record `19853626`: `https://zenodo.org/records/19853626` (DOI: `10.5281/zenodo.19853626`)
  - Creators: Jiahao Eric Yang, Mingtong Li, Susanne Fuchs, Suzanne Aussems (2026)
  - Companion open-access paper (*JASA*, June 2026): *"Perturbing postural stability affects acoustic properties but not fluency of adult speech production during face-to-face interaction"* — [PubMed Central / NIH summary](https://pubmed.ncbi.nlm.nih.gov/) & [Bath Research Portal](https://researchportal.bath.ac.uk/) (also OSF `https://osf.io/68uxv/`).
  - Archive files (individually extractable via HTTP Range without downloading 120 GB):
    - `videos1.zip` (`43.29 GB`, 1,872 MP4s = **468 complete 4-camera trials**)
    - `audios.zip` (`1.99 GB`, stereo WAV per trial)
    - `metadata.csv` (`0.53 MB`, 1,200 trials across 30 adult pairs)
    - `demographics.csv` (`0.01 MB`), `explorer.zip` (`0.21 MB`), `gyroscope.csv` (`70.43 MB`)
- **License & supporting evidence:** Verified **`cc-by-4.0`** directly from Zenodo API (`access_right: open`, `license: {id: "cc-by-4.0"}`). Companion *JASA* 2026 article is also **CC BY 4.0** and explicitly confirms data come from **60 consenting adults (30 pairs) who provided consent for their data to be made publicly available online**. Zero copyrighted music, zero minors.
- **Camera perspectives (all 4 extracted for trials `38` and `40`):**
  - `clueGiver_cam01` (front) & `clueGiver_cam02` (side): Adult clue-giver standing on a wobble board wearing a safety helmet, gesturing expressively with both hands to describe the *Taboo* word `"birthday"`. **Guesser is completely out of frame.**
  - `guesser_cam01` (side) & `guesser_cam02` (front): Adult guesser standing across the lab beside a wooden cabinet, watching, tilting her head, and guessing aloud. **Clue-giver is completely out of frame.**
- **The emotional reveal:** Playful, genuine adult interaction: hearing someone give clues or call out guesses while only seeing one player balancing on a wobble board — then revealing the partner's reaction across the room. Lower emotional warmth than a home celebration because of helmets, gray walls, crash mats, and checkerboard calibration sheets.
- **Relevant timestamps:** Trial `108_208_38_birthday_board` spans `0.00–10.87 s` (expressive gesturing peaks around `2.8 s` and `6.0 s`). Note: `videos1.zip` also holds **25 fun-word 4-cam trials** estimated at `18–35 s` (`15–30 MB/cam`), including:
  - `128_228_42_1_20250121_104534_balloon_board` (`26.4 MB` max cam)
  - `116_216_52_1_20250116_104050_christmas_board` (`24.1 MB` max cam)
  - `111_211_51_1_20250115_122659_birthday_board` (`21.2 MB` max cam)
  - `110_210_29_1_20250115_113033_birthday_ground` (`24.2 MB` max cam)
  - `109_209_47_1_20250115_104044_puppy_board` (`24.7 MB` max cam)
- **Technical specifications (verified):**
  - Raw MP4s: `1920×1080`, `30 fps`, H.264, **no embedded audio stream**.
  - Raw WAV (`108_208_38`): `44.1 kHz`, **2-channel stereo `pcm_s16le`**, `10.913 s`.
  - Muxed test files (`bal38_cg_L.mp4`, `bal38_g_R.mp4`): `1920×1080`, `30 fps`, H.264, AAC `48 kHz` mono (`10.26 MiB` and `9.23 MiB`).
- **Audio synchronization feasibility:** **Confirmed independent lapel microphones!**\
  - `108_208_38_birthday_board.wav`: `L_rms = 0.0011`, `R_rms = 0.0059`, zero-lag `r = -0.0354`, best lag within ±200 ms = **`-20.11 ms` (`r = -0.3551`)** — genuine physical cross-talk delay between separate microphones.
  - `108_208_40_christmas_board.wav`: `L_rms = 0.0009`, `R_rms = 0.0048`, zero-lag `r = +0.0191`, best lag = **`-16.15 ms` (`r = +0.3338`)**.
  - Countershot `spec-v3`: **`matched`** on `[0..10 s]` (`anchors=48`, `spread=8,090 ms`, `bins=9`, `comp=1`, `shift=-20 ms` — **`0.11 ms` error!**) and `[1..9 s]` (`anchors=46`, `shift=-20 ms`). Trial `40` also **`matched`** (`anchors=15`, `comp=1`, `shift=-10 ms`). Cross-trial decoy (`38 L` → `40 R`) **refused** (`anchors=2`, `weak`).
- **Actual verification performed:** Zenodo API + full description + JASA 2026 consent check, `metadata.csv` & `explorer.zip` inspection, remote Zip64 HTTP Range extraction of 8 MP4s + 2 WAVs, FFprobe, SHA-256, `L/R` acoustic lag verification, mono-channel muxing, `spec-v3` positive + decoy tests, visual inspection of `balance_108_208_40_4cam.png`, `balance_108_208_38_4cam.png`, and `CONTACT_BALANCE_38_1080p.png`.
- **Attribution requirement:** Cite Yang, Li, Fuchs & Aussems (2026), *The Balance Corpus*, Zenodo `10.5281/zenodo.19853626`, `CC BY 4.0`, and **explicitly note modifications** (trimming, muxing individual stereo lapel channels onto separate camera streams, AAC transcoding).
- **Remaining uncertainties:**
  1. Check `demographics.csv` / ethics protocol for any restriction on commercial promotion or identifiable face display beyond `CC BY 4.0` (note: `demographics.csv` returned 0 bytes on initial fetch — retry before release).
  2. Notice `L` (`clueGiver`?) has much lower RMS (`0.0011`) than `R` (`0.0059`) — confirm via manual listen which stereo channel belongs to which speaker before assigning `L` vs `R`, and check whether longer `20–30 s` trials contain big spontaneous laughter.
  3. Because raw videos lack camera audio, Countershot must disclose that audio was sourced from the corpus's paired per-speaker lapel microphones (not built-in camera mics).

---

### #3 — William Westney at the fourMs Lab (2010): Haydn Public Concert (`72 / 100`)

- **Source & direct links:**
  - Zenodo Record `22134130`: `https://zenodo.org/records/22134130` (DOI: `10.5281/zenodo.22134130`)
  - `concert.zip` (`3.16 GB`, stored uncompressed `method=0`, HTTP-Range sliceable directly!) containing 5 angles × 4 works (`haydn`, `liszt`, `gershwin`, `overtherainbow`).
  - Extracted files: `concert/haydn/haydn_concert_cam2.mp4` (`23.99 MiB`) and `concert/haydn/haydn_concert_face.mp4` (`27.56 MiB`).
- **License & supporting evidence:** Verified **`cc-by-4.0`** from Zenodo API and included `LICENSE.txt`. **Composition copyright check:** **Haydn** (d. 1809) and **Liszt** (d. 1886) are public domain musical works. **Do NOT use `gershwin` or `overtherainbow`**, as those 20th-century compositions may remain protected by third-party publishing copyright in the US/EU.
- **Camera perspectives:**
  - `haydn_concert_cam2`: Wide rear-hall audience perspective showing spectators' backs and a small distant silhouette of the pianist.
  - `haydn_concert_face`: Tight frontal close-up of pianist William Westney's expressive face framed between the open grand piano lid and microphones.
- **The emotional reveal:** A peaceful, human recital reveal — going from the back of the room to seeing the pianist's intense concentration and bow right behind the lid. Less visceral than cheering or laughter.
- **Relevant timestamps:** Full piece `0.00–305.36 s` (tested at `30–46 s`, `120–136 s`, `270–290 s`, `285–305 s`). Applause tail appears near the end (`~295–305 s`; verify visually/aurally before trimming).
- **Technical specifications (verified):** Both `720×576` PAL, `25 fps`, H.264, AAC `48 kHz` stereo, `< 28 MiB`.
- **Audio synchronization feasibility:** **Truly independent microphones** (`cam2 rms=0.0634`, `face rms=0.2416`, envelope `r=0.3707`). Countershot `spec-v3` **MATCHED across all 4 tested windows**:
  - `cam2[30..46 s] → face`: `shift=-475 ms`, `anchors=24`, `comp=4` (`6.0:1`)
  - `cam2[120..136 s] → face`: `shift=-580 ms`, `anchors=32`, `comp=5` (`6.4:1`)
  - `cam2[270..290 s] → face`: `shift=-720 ms`, `anchors=20`, `comp=7` (`2.86:1`)
  - `cam2[285..305 s] → face`: `shift=-740 ms`, `anchors=16`, `comp=7` (`2.29:1`)
  - Reveals real **`~1.0 ms/s` crystal oscillator clock drift** over 4.5 minutes! Decoy (`westney → art2_bcr`) refused (`anchors=3`, `weak`).
- **Actual verification performed:** Zenodo API, full `README.md` + `LICENSE.txt` read, remote ZIP directory listing, byte-slice extraction, FFprobe, SHA-256, raw/envelope correlation, 4-window `spec-v3` + decoy tests, visual inspection of `westney_haydn_concert_face.jpg`, `westney_haydn_concert_cam2.jpg`, and `CONTACT_WESTNEY_HAYDN.png`.
- **Attribution requirement:** Cite Alexander Refsum Jensenius, Rolf Inge Godøy, William Westney, Josué Moreno Prieto, Kristian Nymoen & Cynthia M. Grund (University of Oslo fourMs Lab, 2010/2026), Zenodo `10.5281/zenodo.22134130`, `CC BY 4.0`.
- **Remaining uncertainties:**
  1. **Internal A/V offset caveat (documented in `README.md`):** On `haydn_concert_face.mp4`, the *audio* lags the *video* by ~`0.5–0.7 s` while the *video* streams themselves are aligned (`0.00 s`). Using raw `face` audio to shift `face` video would introduce a ~`0.6 s` visual error unless `face`'s muxed A/V offset is corrected first.
  2. **Audience consent:** Confirm in `documentation.zip` / fourMs ethics notes that seated audience members (mostly backs of heads in `cam2`) have public-display clearance.
  3. **Resolution:** `720×576` PAL is below the preferred 720p target.

---

### #4 — NASA Artemis II Splashdown MER (`jsc2026m000354` / `jsc2026m000414`) — *Incomplete Lead* (`61 / 100`)

- Verified **emotional powerhouse** (`nasa_art2_splashdown_mer_overview.jpg`, `01:46–02:40`): Orion Mission Evaluation Room engineers crying, covering their mouths, applauding, and hugging on April 10, 2026.
- **Why ranked #4 / incomplete:** Both files are single-team edited B-roll packages (`6` cuts in `jsc2026m000354`). No second camera recording the same room audio was verified yet (Orion capsule chute camera `GP011149` has no shared room audio). `jsc2026m000354` **did** serve as an effective unrelated decoy (`ambiguous`, refused vs `art2_bcr`).

### Unverified `CC BY 4.0` Leads (Flagged for Optional Follow-Up)

- **CoMind (ETH Zurich, `arxiv:2607.06691`, ECCV)** — Dual egocentric + exocentric real-world cooking collaboration with gaze and high-quality audio. Project page (`comind.ethz.ch`) and Hugging Face snippets report `CC BY 4.0`, **but `comind.ethz.ch` timed out during direct verification** and no mirror was found on Zenodo/HF/GitHub. **Not verified — do not rely on it until direct download script, audio tracks, and exact license text are inspected.**
- **EgoHumans (CMU / Meta, ICCV 2023, `rawalkhirodkar.github.io/egohumans/`)** — Repo is `Apache-2.0`; paper/site report `CC BY 4.0` for multi-view sports/activities (volleyball, fencing, basketball, soccer, LEGO) using Aria glasses + static cameras. **Audio stream availability and raw clip redistribution terms inside downloaded archives were not verified.**

---

## 3. Visual Evidence (Stored Outside Repository)

All timestamped contact sheets remain outside the project tree until publication clearance:

- **Artemis II 4-camera 1080p contact sheet** (`VAB Roof`, `Banana Creek Crowd`, `Banana Creek CSH01`, `Firing Room 1`):\
  `CONTACT_ARTEMIS_II_1080p.png`\
  *(Note: bottom row shows `VAB Roof` `74 s` and `Banana Creek Crowd` `74 s` aligned at `0.00 s` offset; top row places `VAB Roof 64 s`, `Crowd 60 s`, `CSH01 19 s`, and `Firing Room 1 388 s` side by side for visual event comparison.)*
- **Artemis II 1080p side-by-side smiling reaction reveal (`VAB Roof 74 s` vs `Banana Creek Crowd 74 s`):**\
  `art2_pair_1080_smile.png`
- **Artemis II 4-camera ignition progression strip (`vab 56–70 s`, `bcr 56–70 s`, `bcc 15–29 s`, `fr 378–392 s`):**\
  `artemis2_ignition_4cam.png`
- **Artemis II overview & fine strips:**\
  `nasa_art2_firingroom_overview.jpg` · `nasa_art2_bananacreek_overview.jpg` · `nasa_art2_splashdown_mer_overview.jpg` · `nasa_art1_firingroom_overview.jpg` · `art2_bcr_50_150.png` · `art2_fr_360_480.png` · `art2_bcc_14_42.png`
- **The Balance Corpus `108_208_38_birthday_board` 1080p synchronized pair (`t=2.8 s` & `t=6.0 s`):**\
  `CONTACT_BALANCE_38_1080p.png` · `balance_108_208_38_4cam.png` · `balance_108_208_40_4cam.png`
- **William Westney Haydn Concert (`cam2` vs `face` aligned by `spec-v3` audio shift):**\
  `CONTACT_WESTNEY_HAYDN.png` · `westney_haydn_concert_cam2.jpg` · `westney_haydn_concert_face.jpg`

---

## 4. Technical Evidence

### 4.1 FFprobe Inventory & SHA-256 Digests

| Local scratch file | Size | Duration | Video | Audio | SHA-256 |
| --- | ---: | ---: | --- | --- | --- |
| `nasa/art2_bcr_1080_48_90.mp4` | 26.21 MiB | 42.067 s | h264 1920×1080 30 fps | aac 48 kHz 2 ch | `300fd1e877a53c2a0e76a0c3ed8a78c8562d410df63a2a6e3d3e0a6c82f61b01` |
| `nasa/art2_vab_1080_38s.mp4` | 27.57 MiB | 38.133 s | h264 1920×1080 30 fps | aac 48 kHz 2 ch | `ea9881e2d8715fed67d0316aa1bba5b786e26099b0e5a679dc696c67d78d6500` |
| `nasa/art2_bcc_1080_13_43.mp4` | 19.98 MiB | 29.766 s | h264 1920×1080 30 fps | aac 48 kHz 2 ch | `cc150a509a6432a8ec4efecf369038aaf90803fc4c696195fd8cc7a7b338ba5b` |
| `nasa/art2_fr_1080_370_418.mp4` | 29.48 MiB | 48.067 s | h264 1920×1080 30 fps | aac 48 kHz 2 ch | `f8978c9b95eb6fb83605cb3f2c5be9e5be3118fde815a81a7d88a73db934c5f2` |
| `nasa/art2_bananacreek_drone_mobile.mp4` | 2.03 MiB | 49.400 s | h264 320×180 15 fps | aac 22.05 kHz 2 ch (silent, RMS 0.0) | `ad495945fc1707859d5cb2459fd78d9d96ad90614cfb04c2d7493292aaf86185` |
| `nasa/art2_splashdown_mer_mobile.mp4` | 6.90 MiB | 171.200 s | h264 320×134 15 fps | aac 22.05 kHz 2 ch | `1d55b3325c31eb6157f4e76127435073189bc4dab8cfd720e10ea3c0ffd98346` |
| `nasa/art1_firingroom_mobile.mp4` | 16.86 MiB | 413.467 s | h264 320×180 15 fps | aac 22.05 kHz 2 ch | `76a0c29339d02a7f1fe26b1d2e62fe8af2f0c0f063e9b84f3505d5102afc897b` |
| `nasa/art2_speech_geb_mobile.mp4` | 7.68 MiB | 191.000 s | h264 320×180 15 fps | aac 22.05 kHz 2 ch | `9b3a0f6dcccf37fb9835ab6fd434b70d2169b06a38bfa588f120d45543c1c949` |
| `balance/bal38_cg_L.mp4` *(muxed L)* | 10.26 MiB | 10.867 s | h264 1920×1080 30 fps | aac 48 kHz 1 ch | `f9431dbf74c529bda35329009a5f93c780de14d2ddaaeb4618e4040460399b73` |
| `balance/bal38_g_R.mp4` *(muxed R)* | 9.23 MiB | 10.913 s | h264 1920×1080 30 fps | aac 48 kHz 1 ch | `3f139bc11b65fc404ac9907c0882f9b2afca1442c087083df70bb217675cf004` |
| `balance/bal40_cg_L.mp4` *(muxed L)* | 6.64 MiB | 7.337 s | h264 1920×1080 30 fps | aac 48 kHz 1 ch | `6a05234379d29f55c68e524bcc035462cf4bf1dcb663b514ab3fec8405fa8f19` |
| `balance/bal40_g_R.mp4` *(muxed R)* | 6.06 MiB | 7.337 s | h264 1920×1080 30 fps | aac 48 kHz 1 ch | `4e87a90d74b2485fed47526707fd6e4d9d65a153824ca0e60a55a8de6980edd5` |
| `balance/..._38_..._clueGiver_cam02.mp4` | 11.90 MiB | 10.933 s | h264 1920×1080 30 fps | **NONE** | `050bd429fbf0a55183fccf48ba5bafa40c3c16d70aeb298f6d55363c5b318d1a` |
| `balance/..._38_..._guesser_cam02.mp4` | 8.87 MiB | 10.933 s | h264 1920×1080 30 fps | **NONE** | `2c4783978b2eb6b874af83f8ff1e246bc71ba0bd874fa93ae21925b0b8d40eb8` |
| `westney/haydn_concert_cam2.mp4` | 23.99 MiB | 305.360 s | h264 720×576 25 fps | aac 48 kHz 2 ch | `ba618db1ba5f06bc8606b8aed9ec53f77c80e3aac77d1ca99cbb48ce24e55239` |
| `westney/haydn_concert_face.mp4` | 27.56 MiB | 305.360 s | h264 720×576 25 fps | aac 48 kHz 2 ch | `4b055227fd444f066a5f36bce0140b796da7ccb2f286debbbf6ed645cb1c6b13` |

*(All clips in the table satisfy Countershot's H.264/AAC MP4 `< 30 MiB` (`31,457,280 B`) ingestion limit except the two raw silent Balance `cam02` files, which require audio muxing. Note `art2_vab_1080_48_90.mp4` initially hit `31,572,125 B` and was trimmed by 4 s to `art2_vab_1080_38s.mp4`, and `art2_firingroom_mobile.mp4` hit `35,991,902 B` and triggered Countershot's `oversized_media` guard.)*

### 4.2 Countershot `spec-v3` Matcher Results (Exact Pipeline, Unmodified Thresholds)

| Test Case | Independent Audio? | Status | `shift_abs` (orig clock) | Anchors | Spread (ms) | Bins | Competing | Notes |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| `ART2 bcr[10..26] → vab[0..37]` (1080p) | **No** (`r=+0.99461`) | **`matched`** | `-120 ms` (`0 ms` trimmed) | **246** | 15,720 | 16 | 4 | Same master `AJN01` launch audio |
| `ART2 speech[20..40] → fr_trim[150..205]` (mobile) | **No** (`r=+0.9943`) | **`matched`** | `+499,850 ms` | **267** | 19,760 | 20 | 3 | Same podium mic feed |
| `ART2 bcc[15..35] → fr_trim[10..65]` (mobile) | **Yes** (`r=+0.0110`) | **`matched`** | `+366,700 ms` | **5** | 15,550 | 3 | 2 | Matches visual ignition (`19 s` ↔ `385.7 s`) |
| `ART2 bcc[2..22] → fr[0..47]` (1080p) | **Yes** (`r=+0.0110`) | `weak` | `+366,700 ms` | 3 | 450 | 2 | 2 | Same `+366.7 s` lag, 1 anchor shy |
| `ART2 bcc[5..25] → fr[0..47]` (1080p) | **Yes** (`r=+0.0110`) | `ambiguous` | `+366,700 ms` | 2 | 260 | 1 | 2 | Same `+366.7 s` lag |
| `ART2 bcc[0..29] → fr[0..47]` (1080p) | **Yes** (`r=+0.0110`) | `weak` | `+366,700 ms` | 3 | 450 | 2 | 2 | Same `+366.7 s` lag |
| `ART2 bcr[5..25] → fr[0..47]` (1080p) | **Yes** (`r=-0.0330`) | `ambiguous` | `+329,060 ms` | 4 | 10,420 | 3 | 3 | Ratio `1.33:1` < `2.0:1` |
| `BAL38 birthday L → R [0..10 s]` | **Yes** (`-20.11 ms`) | **`matched`** | **`-20 ms`** | **48** | 8,090 | 9 | 1 | `0.11 ms` error vs cross-corr |
| `BAL38 birthday L → R [1..9 s]` | **Yes** (`-20.11 ms`) | **`matched`** | **`-20 ms`** | **46** | 7,700 | 8 | 1 | Consistent sub-ms accuracy |
| `BAL40 christmas L → R [0..7 s]` | **Yes** (`-16.15 ms`) | **`matched`** | **`-10 ms`** | **15** | 4,420 | 5 | 1 | `6.15 ms` error |
| `WESTNEY cam2[30..46] → face` | **Yes** (`env r=0.37`) | **`matched`** | `-475 ms` | **24** | 15,170 | 10 | 4 | Real `~1 ms/s` drift across piece |
| `WESTNEY cam2[120..136] → face` | **Yes** | **`matched`** | `-580 ms` | **32** | 13,430 | 11 | 5 | `6.4:1` ratio |
| `WESTNEY cam2[270..290] → face` | **Yes** | **`matched`** | `-720 ms` | **20** | 19,260 | 11 | 7 | `2.86:1` ratio |
| `WESTNEY cam2[285..305] → face` | **Yes** | **`matched`** | `-740 ms` | **16** | 9,660 | 8 | 7 | `2.29:1` ratio |
| **DECOY:** `ART2 bcr[60..80] → ART1 fr[230..280]` | Decoy (3.5 yrs earlier) | `ambiguous` | — | 5 | 12,760 | 3 | 4 | **Refused** (same room/person!) |
| **DECOY:** `ART2 speech[20..40] → ART1 fr[350..405]` | Decoy | `weak` | — | 3 | 13,500 | 2 | 2 | **Refused** |
| **DECOY:** `ART2 bcr[60..80] → MER[105..160]` | Unrelated (10 d later) | `ambiguous` | — | 4 | 13,880 | 3 | 4 | **Refused** |
| **DECOY:** `BAL38 L → BAL40 R` | Same pair, diff trial | `weak` | — | 2 | 490 | 2 | 1 | **Refused** |
| **DECOY:** `WESTNEY cam2[30..46] → ART2 bcr` | Unrelated | `weak` | — | 3 | 160 | 1 | 2 | **Refused** |

*(Known pipeline limits verified directly: `extractPcmWindow` rejects intervals > `60 s` (`output_limit_exceeded`) and files ≥ `30 MiB` (`oversized_media`), and `spec-v3` shows reduced recall under heavy rocket-roar broadband masking between `CSH01` and `Firing Room 1`. Thresholds were NOT altered.)*

### 4.3 Audio Independence & Scene-Cut Summary

- **Artemis II `bcr` vs `vab` (48 kHz):** `r = +0.99461`, `gain = 1.0463`, `residual_ratio = 0.1037` → shared master broadcast audio mix.
- **Artemis II `bcr` vs `vab` cuts (`scene > 0.35`):** `vab` = 1 cut at end (`240.7 s`), `bcr` = 2 cuts near end (`294.5 s`, `294.9 s`), `bcc` = 1 cut after slate (`13.0 s`), `speech` = 1 cut after slate (`7.0 s`), `fr` = **71 cuts** (B-roll montage), `MER` = **6 cuts**.
- **Artemis II `bcr_drone`:** Audio track RMS = `0.0000` (completely silent — ideal `missing_audio` / `quiet_interval` test!).
- **Balance Corpus `108_208_38`:** Separate stereo lapel channels with `-20.11 ms` lag (`r = -0.3551`, `L_rms = 0.0011`, `R_rms = 0.0059`).
- **Westney Haydn:** Independent mics (`RMS 0.0634` vs `0.2416`), with real `~1 ms/s` drift and documented audio-only lag on `face`.

---

## 5. Rejected Sources (45 Investigated)

| # | Source / Repository | Verified License / Access | Reason Rejected |
| ---: | --- | --- | --- |
| 1 | `Ego-Exo4D` | Custom license | Prohibits raw dataset video redistribution; non-public access agreement. |
| 2 | `Seamless Interaction` (`facebook/seamless-interaction`) | **`cc-by-nc-4.0`** (verified via HF API) | NonCommercial clause excludes public competition/commercial demo (search snippets falsely say CC BY 4.0). |
| 3 | `MUVS` (`zenodo.org/records/20708683` + GCS) | Zenodo `cc-by-4.0`, README **`[TO BE ADDED]`**, GCS **HTTP 403** | Videos blocked (`403 Forbidden` even on GET Range), faces **Gaussian-blurred** (destroys emotional reveal), many events are **youth/kids matches** or ticketed pro sports (WNBA/NBA/NHL/MLS). |
| 4 | `MUVY` (`zenodo.org/records/13883315`) | Zenodo says `cc-by-4.0` | **Copyright trap:** compiled from user-generated **YouTube** sports videos without verified underlying licenses. |
| 5 | `Video Storytelling Dataset` (`zenodo.org/records/2383739`) | Zenodo says `cc-by-4.0` | **Copyright trap:** 105 single-camera **YouTube** birthday/Christmas/wedding videos (Li et al., arXiv:1807.09418); neither multi-camera nor cleared underlying rights. |
| 6 | `ToCaDa` (`zenodo.org/records/3697806`) | `cc-by-4.0` | Already in local test pack; staged outdoor campus surveillance with privacy-blurred faces; emotionally weak. |
| 7 | `AMI Meeting Corpus` (`groups.inf.ed.ac.uk/ami`) | `CC BY 4.0` | Already used for current baseline sample (`ES2011a`); staged meeting room is emotionally weak (`352×288` sample). |
| 8 | `Harmony4D` (`Jyun-Ting/Harmony4D`) | HF says `mit` / site `CC BY 4.0` | 20+ rig cameras for 3D pose/mesh recovery (MMA/wrestling/dance); unverified audio and clinical pose-capture framing; license discrepancy across HF vs paper. |
| 9 | `VisualSync` (`stevenlsw/visualsync`, `arXiv:2512.02017`) | No SPDX license on GH | Framework only (not a new cleared dataset); evaluates on EgoHumans, CMU Panoptic, 3D-POP, synthetic UDBD, and copyrighted YouTube NBA/EFL clips. |
| 10 | `CoSync Dataset v1` (`figshare.com/articles/dataset/34039659`) | **`None` (unlicensed)** | No license attached via Figshare API; video-mediated remote dyads (not co-located multi-camera). |
| 11 | `ConfLab` (`figshare.com/articles/dataset/20017748`) | 4TU Restrictive Licence | Restricted academic license; overhead cameras. |
| 12 | `AMBIENT 360° Camera Comparison` (`zenodo.org/records/21611765`) | `cc-by-4.0` | Emotionally weak lab calibration (walking, clapping, vocal sweeps on 1.3 m circle); proprietary `.360`/`.insv` containers. |
| 13 | `HauntedLamp` (`zenodo.org/records/10221426`) | `cc-by-4.0` | Static light-field/NeRF rig sequence (`1_cam6.mp4` + camera path); no human emotional interaction. |
| 14 | `Wooden Box Assembly` (`zenodo.org/records/4047982`) | `cc-by-4.0` | Repetitive industrial box assembly; low emotional resonance (`156–404 MB` per clip). |
| 15 | `2-real` (`zenodo.org/records/24338805`) | `cc-by-4.0` (metadata only) | **GDPR restricted:** camera frames are withheld from Zenodo and require reasoned DUA. |
| 16 | `PTVD` (`zenodo.org/records/8012075`) | `cc-by-4.0` (annotations) | Copyrighted TV dramas; features/annotations only. |
| 17 | `MERL-MVC` (`zenodo.org/records/7956534`) | `cc-by-sa-4.0` | Linear-array YUV video coding sequences; no audio. |
| 18 | `MCAD` (`zenodo.org/records/884592`) | `cc-by-nc-4.0` | NonCommercial; surveillance action dataset. |
| 19 | `ChokePoint` (`zenodo.org/records/815657`) | `cc-by-nc-4.0` | NonCommercial; doorway surveillance. |
| 20 | `VidTIMIT` (`zenodo.org/records/158963`) | `cc-by-nc-nd-4.0` | NonCommercial-NoDerivatives; single speaker reciting digits. |
| 21 | `MM-Office` (`zenodo.org/records/6088572`) | `other-nc` | NonCommercial; office environment. |
| 22 | `MM-Store` (`zenodo.org/records/17494546`) | `other-nc` | NonCommercial; retail store. |
| 23 | `Cat Royale` (`zenodo.org/records/24133446`) | `cc-by-nc-nd-4.0` | NonCommercial-NoDerivatives; cats, not human moment. |
| 24 | `MammAlps` (`zenodo.org/records/15588220`) | `cc-by-nc-4.0` | NonCommercial; wildlife. |
| 25 | `Digital Commensality` (`zenodo.org/records/6768641`) | `other-nc` | NonCommercial. |
| 26 | `Audio Swarm` (`zenodo.org/records/11319429`) | `cc-by-nc-sa-2.0` | NonCommercial-ShareAlike. |
| 27 | `Concert for harp` (`zenodo.org/records/21411148`) | `cc-by-nc-sa-4.0` | NonCommercial-ShareAlike. |
| 28 | `Multi-Sensor Concert (Joanneum / BBC Philharmonic)` | `CC BY-NC-SA` | NonCommercial; legacy `icosole.eu` link unreliable. |
| 29 | `AIST Dance Video Database` | Research CC BY; **commercial requires separate AIST license** | Not unconditionally cleared for commercial/public demo; identical music playback soundtrack across 9 cameras. |
| 30 | `Jiku Mobile Video Dataset` (NUS) | Academic citation terms | No clear CC0/CC BY commercial redistribution grant; legacy UMass/NUS links. |
| 31 | `Aria Everyday Activities` (Meta) | Custom non-commercial research agreement | Non-commercial research only. |
| 32 | `Nymeria` (Meta) | `CC BY-NC 4.0` | NonCommercial. |
| 33 | `EgoBody` | Custom academic / `CC BY-NC` | NonCommercial. |
| 34 | `CMU Panoptic` | Non-commercial research | Excludes commercial/unrestricted public redistribution. |
| 35 | `Assembly101` | `CC BY-NC 4.0` | NonCommercial. |
| 36 | `EPIC-KITCHENS` / `EPIC-SOUNDS` | `CC BY-NC 4.0` | NonCommercial. |
| 37 | `LEMMA` | Academic agreement | NonCommercial / custom terms. |
| 38 | `YouCook2` | YouTube URLs only | Underlying cooking videos remain copyrighted. |
| 39 | `CANDOR Corpus` | Custom license | Prohibits redistribution of raw audio/video files. |
| 40 | `UDIVA`, `EasyCom`, `ActionSense`, `K-EmoCon` | `CC BY-NC 4.0` / `CC BY-NC-SA 4.0` / restricted Zenodo | NonCommercial / restricted access. |
| 41 | `RECOLA`, `NoXi`, `AVDIAR`, `CCDb`, `URMP` | Custom academic EULAs | NonCommercial / no public redistribution. |
| 42 | `MELD` | Kaggle wrongly tags `CC0` | **Copyright trap:** clips from *Friends* (Warner Bros. Discovery). |
| 43 | `VoxCeleb` / `LRS2` / `LRS3` / `VGGSound` / `AudioSet` | URLs / BBC / `CC BY-NC-ND` | Underlying media copyrighted (YouTube/BBC/TED) or non-commercial; no raw redistribution. |
| 44 | `SynCamVideo` / `SynCamMaster` | `CC BY-NC 4.0` (Unreal Engine 5) | Synthetic/AI-adjacent CG renders + NonCommercial. |
| 45 | `MEVA`, `DiPCo`, `Cinestudy`, `DVIDS`, `Internet Archive` (`kino-chronicle-013/028`), `Wikimedia Commons`, `CaptainCook4D`, `HoloAssist` | Mixed (detailed below) | `MEVA` (`CC BY 4.0`): surveillance without rich emotional audio. `DiPCo` (`CDLA-Permissive-1.0`): **audio-only, no video**. `Cinestudy`: educational practice only, copyrighted by Sonnyboo. `DVIDS`: public domain homecomings exist, but no verified dual-camera simultaneous overlap located without manual account/b-roll curation. `kino-chronicle-013/028`: single-camera edited chronicles (`CC BY 4.0` / `CC BY-SA 4.0`). `Wikimedia Commons`: Artemis II 360° (`425 MB` WebM, single 360° feed); no dual-angle wedding/birthday/Christmas found. `CaptainCook4D` (`Apache-2.0`) & `HoloAssist` (`CDLA-Permissive-2.0`): primarily egocentric procedural tasks (no second-camera emotional reveal verified). |

*(Also checked `William Westney` `gershwin` & `overtherainbow`: excluded due to potential musical composition copyright; `Zenodo 1492227`: digits 1–20; `Zenodo 10256333`: Objaverse `.glb` 3D model, not video; `RAMOS Figshare 14290682`: JPEGs only.)*

---

## 6. Recommended Demo Collection

| Role | Recommended Clip(s) | Status & Caveat |
| --- | --- | --- |
| **Signature recording pair** | **Option A (Emotion max):** Artemis II `VAB Roof` ↔ `Banana Creek Crowd` (`art2_vab_1080_38s.mp4` ↔ `art2_bcr_1080_48_90.mp4`)<br>**Option B (Strict `CC BY 4.0` + independent mics):** Balance Corpus `108_208_38_birthday_board` (`bal38_cg_L.mp4` ↔ `bal38_g_R.mp4`) — upgrade to a `20–30 s` Balance trial (`116_216_52_christmas_board` or `111_211_51_birthday_board`) if laughter confirmed<br>**Option C (Grand Prize ceiling):** New 30 s two-phone consenting-adult living-room recording per `IDEA.md` §4 | Option A has shared `AJN01` master audio (`r=0.99461`); Option B has clinical lab look & muxed WAV; Option C requires 2 consenting adults. |
| **Proactive discovery pair** | William Westney Haydn Concert (`haydn_concert_cam2.mp4` ↔ `haydn_concert_face.mp4`, `CC BY 4.0`) | Verified independent mics & 4-window match; fix `face` internal A/V mux offset before playback. |
| **Three-camera (or 4/5-cam) event** | **Balance Corpus `108_208_38_birthday_board`** (4 cameras: `clueGiver_cam01/02`, `guesser_cam01/02`) **or** **Artemis II** (`VAB Roof`, `Banana Creek Crowd`, `Banana Creek CSH01`, `Firing Room 1`) **or** **Westney Haydn** (5 cameras) | Balance requires muxing WAV; Artemis II `CSH01 ↔ Firing Room 1` needs mobile/roar tolerance review at 1080p. |
| **Convincing audio decoy** | **Artemis I Firing Room 1** (`KSC-20221116-MH-GEB01-0002`, same room + Launch Director 3.5 yrs earlier) **and** **Balance `108_208_40_christmas_board`** (same pair + room 18 s later) | **Both tested & refused** by `spec-v3` (`ambiguous` / `weak`). |
| **Wrong-perspective recording** | Balance `108_208_38_clueGiver_cam02` (duplicate player side-angle instead of missing guesser) or `AMI ES2011a room-03` | Genuine audio match where intended subject is absent — triggers Jo's `"Subject absent"` refusal. |
| **Unrelated recording** | **Westney Haydn `cam2`** (vs Artemis II) or **Artemis II Splashdown MER** (`jsc2026m000354`, 10 days later) — plus silent `art2_bananacreek_drone_mobile.mp4` for `quiet_interval` error test | Tested & refused (`weak` / `ambiguous`). |

---

## 7. Publication Checklist

Complete **every** item before copying any selected candidate into `fixtures/`, the hosted demo, GitHub, competition video, or social posts:

- [ ] **Final human audio-visual QA:** Watch and listen to the exact trimmed seconds end-to-end with sound on. Confirm zero copyrighted background music, zero slurs/private remarks, and readable muted storytelling.
- [ ] **Channel & offset verification (Balance / Westney):**
  - Balance: Confirm which stereo channel (`L` vs `R`) corresponds to `clueGiver` vs `guesser`, re-test a `20–30 s` trial for richer speech/laughter, and record exact mux/transcode edits. Verify `demographics.csv` / ethics sheet contains no extra restriction.
  - Westney: Measure and fix `haydn_concert_face.mp4`'s documented internal audio lag before muxing into a playable demo; confirm audience faces are covered under the fourMs ethics release. Exclude `gershwin` and `overtherainbow`.
- [ ] **NASA policy & publicity compliance (Artemis II):**
  - Confirm non-endorsing educational/competition framing (never imply NASA endorses Countershot or Fly.io Hack-mas).
  - Avoid prominent standalone reuse of the **NASA Insignia / Logotype**.
  - Evaluate identifiable-person privacy/publicity risk for recognizable private spectators in `Banana Creek Crowd` (especially if the demo is promoted commercially after Hack-mas).
- [ ] **Metadata & privacy hygiene:** Re-encode trimmed excerpts strictly to H.264/AAC MP4 `< 30 MiB`, strip original metadata/GPS/filenames, and verify frame/audio cut boundaries contain no leaked pre-/post-trim content.
- [ ] **Independent-audio honesty disclosure:** If using Artemis II `VAB Roof ↔ Banana Creek Crowd`, disclose plainly in UI/README/video that NASA mixed the same master launch audio across both feeds (do **not** claim independent microphone matching for that pair). If using Balance Corpus, disclose that audio comes from paired per-speaker lapel mics in `audios.zip`.
- [ ] **Attribution & license notices:** Add required credit strings, source DOIs/NASA IDs, license links (`CC BY 4.0` / NASA Media Guidelines), and an explicit list of modifications (trim, re-encode, mux, captions) in `fixtures/cleared/manifest.json`, UI credits, README, competition video description, and social posts.
- [ ] **Explicit owner sign-off:** Record written approval (mirroring `docs/release.md` / `public-approval.json`) bound to the exact final file SHA-256 digests, captions, and intended destinations (hosted app, public repo, competition video, social posts) before publishing.

---

## 8. Follow-Up Search: Emotional Real-World Multi-Angle Pairs (YouTube — Permission-Required & `CC BY`)

Following feedback to search beyond strict `CC0`/`CC BY 4.0` research archives for genuine family Christmas mornings, proposals, gender reveals, and weddings, we searched YouTube (`yt-dlp` flat-playlist + license inspection) and Internet Archive directly. Every downloaded candidate and contact sheet remains **outside** the project tree in a private research directory.

> **Licensing Gate (Honest Status):** Five of the six pairs below carry a **Standard YouTube License** (`yt-dlp %(license)s = NA`). They are **NOT cleared for public redistribution** in a hosted web app, public Git repo, competition video, or social post without written permission from the uploader (and consent considerations for recognizable participants/minors and any background music). They **are** verified for **private local technical/product evaluation** — and contacting the uploader via YouTube/DM for a short Hack-mas demo permission is the cleanest path if you want to showcase one publicly. One pair (**Diwali 2025**) explicitly carries YouTube **Creative Commons Attribution (`CC BY`)**, though its angle separation is weak and its stage music must be checked for third-party copyright.

### 8.1 Summary Comparison

| Rank | Event & Uploader | Direct YouTube IDs | Native Res / Date | License | Angle Separation | Audio Independence | `spec-v3` Peak |
| ---: | --- | --- | --- | --- | --- | --- | --- |
| **1** | **Baby Vazquez Gender Reveal** (`The Raging Yoni-Hawk`) | `fi6G7q2lTP0` (Parents) · `r5eKwq94piI` (Family) | `1920×1080` both · 2016-08-01/02 | **Standard YT (`permission required`)** | **180° opposite rooms** (Parents vs 25+ relatives) | **Independent** (`t2-t1=-27.65 s`, `raw \|r\|=0.06–0.13`, `env r=0.6469`) | **`matched` — `52–66` anchors, `+5 ms` err** |
| **2** | **Surprise Proposal** (`scott vista`) | `QaKcgNTFhfI` (Angle 1) · `r-Ki-1HmWnU` (Angle 2) | `1920×1080` both · 2015-09-25 | **Standard YT (`permission required`)** | **180° opposite living room** (each camera films the other filmer!) | **Independent** (`t2-t1=-55.84 s`, `raw r` up to `+0.4567`, `env r=0.5804`) | **`matched` — `10–44` anchors, `-2` to `+8 ms` err** |
| **3** | **Wedding First Look** (`Xuanami`) | `fNvoJVP3lb4` (Part 2.05) · `viaZDZv3dcU` (Part 2.13) | `4K` + `1080p` · 2021-11-12 | **Standard YT (`permission required`)** | Complementary wide/reverse + close-up (bride's face revealed) | **Independent** (`t2-t1=+59.03 s`, `raw r=-0.1994`, quiet mic `rms2=0.0019`) | **`matched` — `22–77` anchors, `-1` to `+9 ms` err** |
| **4** | **Surprising Mom for Christmas (Santa)** (`Bret Hunter`) | `RfY90DK03VY` (Cam 1) · `h646ryRtSs0` (2nd angle) | `568×320` + `1080×1920` · 2015-12-12/16 | **Standard YT (`permission required`)** | Same wall, closer face reaction vs wider portrait room | **Independent** (`t2-t1=+70.90 s`, `raw r=+0.1598` [20–60 s]) | **`matched` — `37–58` anchors, `-10 ms` err** |
| **5** | **Poolside Proposal** (`Kingy TV`) | `t3ono9e7HRk` (Proposal) · `i0imd7GpNQ4` (Angle 2) | `1080p60` + `1080×1920` · 2024-01-15 | **Standard YT (`permission required`)** | ~25–30° separation (his back+friends vs his profile+kid) | **Independent** (`t2-t1=+0.365 s`, `raw r=-0.4017`, `env r=0.7489`) | **`matched` — `78–87` anchors, `-5 ms` err** |
| **6** | **IHS Diwali 2025 Ladies Giddha** (`navee1100`) | `_BAVmmiLBZk` · `g1M_TeA3WVw` (Angle 2) | `3840×2160` both · 2025-10-26 | **`Creative Commons Attribution (CC BY)`** *(check music!)* | Weak (near-identical dead-center auditorium seat, different zoom) | **Independent** (`t2-t1=-4.66 s`, `raw r=+0.2801`, `env r=0.5240`) | **`matched` — `95` anchors, `+12 ms` err** |

### 8.2 Standout Details & Visual Contact Sheets

1. **Baby Vazquez Gender Reveal (`Parents` ↔ `Family`) — Best 180° Family Crowd Reveal**
   - Links: `https://www.youtube.com/watch?v=fi6G7q2lTP0` (`7:21`) · `https://www.youtube.com/watch?v=r5eKwq94piI` (`6:22`)
   - **Emotional reveal:** At `PARENTS t = 127.0 s` (`FAMILY t = 99.3 s`), Mom pops the giant gold balloon and pink confetti bursts. By `PARENTS t = 128.5 s` / `FAMILY t = 100.8 s`, Dad leaps mid-air reaching for Mom while **every single relative across the room simultaneously throws both arms up, screams, claps, and films**. Parents angle shows zero family faces; Family angle shows zero parents. Completely unforgettable even muted.
   - **Contact sheet:** `CONTACT_VAZQUEZ_REVEAL.png`

2. **Scott Vista Proposal (`Angle 1` ↔ `Angle 2`) — Literal Countershot Thesis**
   - Links: `https://www.youtube.com/watch?v=QaKcgNTFhfI` (`6:41`) · `https://www.youtube.com/watch?v=r-Ki-1HmWnU` (`5:42`)
   - **Emotional reveal:** Two handheld phones **180° opposite each other** across a living room for ~5 continuous minutes. At `CAM1 t = 125.0 s` / `CAM2 t = 69.2 s`, `CAM1` shows only the **backs of the couple** watching a surprise video on TV — plus the **woman in black holding up her phone** by the door. `CAM2` flips 180° to show **both faces glowing and holding hands** — plus the **man in the blue shirt holding up his phone** behind them. Later (`CAM1 226.0 s / 355.0 s` ↔ `CAM2 170.2 s / 299.2 s`), he proposes on one knee, puts a ring and necklace on her, and embraces her, with each camera catching the other person filming right between them.
   - **Contact sheet:** `CONTACT_SCOTT_PROPOSAL.png`

3. **Xuanami Wedding First Look (`Part 2.05` ↔ `Part 2.13`) — Best Wedding Cinematography**
   - Links: `https://www.youtube.com/watch?v=fNvoJVP3lb4` (`3:03`, 4K native) · `https://www.youtube.com/watch?v=viaZDZv3dcU` (`2:57`, 1080p native)
   - **Emotional reveal:** Raw conservatory wedding footage (`CAM1` shows the groom's back as the bride approaches at `t=10.0 s`, then tight close-ups of hands & her tearing up at `t=88–108 s`; `CAM2` simultaneously reveals her beaming smile walking up at `t=69.0 s` and holds the continuous two-shot). Notably tests Countershot's quiet-microphone robustness (`rms2=0.0019` vs `rms1=0.0146`).
   - **Contact sheet:** `CONTACT_XUANAMI_FIRSTLOOK.png`

4. **Bret Hunter Christmas Surprise (`Cam 1` ↔ `2nd Angle`) — Closest Christmas Morning Match**
   - Links: `https://www.youtube.com/watch?v=RfY90DK03VY` (`2:29`) · `https://www.youtube.com/watch?v=h646ryRtSs0` (`3:27`)
   - **Story:** Son flew to PA to surprise his mom—whom he had not seen in 4 years—dressed as Santa at the family Christmas party. Mom reads the card (`t=22.0 s`), collapses into Santa's lap hugging him tightly (`t=32.0–48.0 s / 102.9–118.9 s`), and wipes away tears (`t=62.0 s`). **Limitations:** `Cam 1` is low-resolution (`568×320`), and both cameras face the same rear wall (closer reaction vs wider portrait room framing).
   - **Contact sheet:** `CONTACT_BRET_XMAS.png`

5. **Kingy TV Poolside Proposal (`Proposal` ↔ `Angle 2`) — Modern 2024 Smartphone Feel**
   - Links: `https://www.youtube.com/watch?v=t3ono9e7HRk` (`2:26`) · `https://www.youtube.com/watch?v=i0imd7GpNQ4` (`1:22`)
   - **Reveal:** `CAM1` (`1080p60` landscape) sees the proposer's back + two friends crying/cheering on the right (`t=27.0 s`); `CAM2` (`1080×1920` portrait) drops the friends to reveal **his smiling face in profile** and later a **little boy walking into foreground** (`t=56.4 s`). Includes playful jump-in-pool ending after `~01:49`.
   - **Contact sheet:** `CONTACT_KINGY_PROPOSAL.png`

6. **IHS Diwali 2025 Ladies Giddha (`navee1100`) — Only True `CC BY` Celebration Pair Found**
   - Links: `https://www.youtube.com/watch?v=_BAVmmiLBZk` (`8:10`, 4K) · `https://www.youtube.com/watch?v=g1M_TeA3WVw` (`7:48`, 4K) — both explicitly tagged `"Creative Commons Attribution license (reuse allowed)"` on YouTube.
   - **Limitations:** Near-identical auditorium center camera angles (different zoom only, weak perspective reveal) and **unverified stage audio** (must confirm whether music is live traditional singing/dhol or a copyrighted recorded song before reuse). Overviews: `diwali_c1_overview.png` · `diwali_c2_overview.png`

### 8.3 Unmodified `spec-v3` Matcher & `probeMediaFile` Results (Trimmed `< 30 MiB` H.264/AAC MP4s)

Every trimmed clip under `scratch\candidates\social\trimmed\` passed Countershot's `probeMediaFile` (`h264/aac MP4 < 30 MiB`; Diwali source clips downloaded as VP9/AV1 and required H.264 transcode first).

| Test Case | Status | `shift_abs` (ms) | Error vs xcorr | Anchors | Spread (ms) | Bins | Competing |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `VAZQUEZ Reveal Pop P[0..50s] → F[0..55s]` | **`matched`** | 4,350 | `+5 ms` | **52** | 29,430 | 25 | 3 |
| `VAZQUEZ Reveal Pop P[15..45s] → F[0..55s]` | **`matched`** | 4,350 | `+5 ms` | **29** | 14,590 | 13 | 2 |
| `VAZQUEZ Pre-Reveal P[0..50s] → F[0..55s]` | **`matched`** | 5,350 | `+5 ms` | **66** | 28,640 | 26 | 2 |
| `SCOTT Watch TV C1[0..50s] → C2[0..55s]` | **`matched`** | 4,160 | `-2 ms` | **44** | 29,600 | 19 | 8 |
| `SCOTT Ring C1[0..50s] → C2[0..55s]` | **`matched`** | 4,160 | `-2 ms` | **11** | 15,420 | 8 | 4 |
| `SCOTT Ring C1[10..30s] → C2[0..55s]` | **`matched`** | 4,160 | `-2 ms` | **10** | 12,410 | 7 | 4 |
| `SCOTT Kiss C1[0..50s] → C2[0..55s]` | **`matched`** | 4,170 | `+8 ms` | **10** | 29,500 | 6 | 5 |
| `XUANAMI First Look A C1[0..50s] → C2[0..55s]` | **`matched`** | 4,040 | `+9 ms` | **77** | 36,530 | 26 | 8 |
| `XUANAMI First Look B C1[0..50s] → C2[0..55s]` | **`matched`** | 4,030 | `-1 ms` | **22** | 29,470 | 14 | 6 |
| `BRET Mom hug C1[0..50s] → C2[0..55s]` | **`matched`** | 5,890 | `-10 ms` | **58** | 27,200 | 24 | 6 |
| `BRET Mom hug C1[10..40s] → C2[0..55s]` | **`matched`** | 5,890 | `-10 ms` | **37** | 17,090 | 14 | 3 |
| `BRET Lap hug C1[0..45s] → C2[0..50s]` | **`matched`** | 5,890 | `-10 ms` | **48** | 27,440 | 22 | 3 |
| `KINGY Proposal C1[0..45s] → C2[0..55s]` | **`matched`** | 5,360 | `-5 ms` | **78** | 27,800 | 22 | 3 |
| `KINGY Ring/Hug C1[0..45s] → C2[0..50s]` | **`matched`** | 5,360 | `-5 ms` | **87** | 27,260 | 27 | 2 |
| `DIWALI CC BY C1[5..50s] → C2[0..55s]` | **`matched`** | -4,650 | `+12 ms` | **95** | 32,900 | 30 | 14 |
| **DECOY:** `BRET hug → BRET lap` (wrong moment) | `ambiguous` | — | — | 3 | 820 | 2 | 3 |
| **DECOY:** `BRET hug → KINGY proposal` | `ambiguous` | — | — | 2 | 10,120 | 2 | 2 |
| **DECOY:** `BRET → DIWALI` | `ambiguous` | — | — | 2 | — | 2 | 2 |
| **DECOY:** `SCOTT Watch → SCOTT Kiss` (wrong moment) | `ambiguous` | — | — | 3 | 17,340 | 2 | 3 |
| **DECOY:** `SCOTT Ring → BRET Xmas` | `ambiguous` | — | — | 3 | 1,200 | 2 | 3 |
| **DECOY:** `VAZQUEZ Pre → VAZQUEZ Pop` (wrong moment) | `weak` | — | — | 3 | 14,080 | 3 | 2 |
| **DECOY:** `VAZQUEZ Pop → SCOTT Ring` | `ambiguous` | — | — | 3 | 23,550 | 3 | 3 |
| **DECOY:** `XUANAMI FL → BRET Xmas` | `weak` | — | — | 3 | 1,770 | 2 | 2 |

*(All 15 real-window tests matched with **1–12 ms** accuracy; all 8 decoys — including 3 same-event wrong-moment decoys — were cleanly refused.)*

### 8.4 Additional Unchecked Leads & Traps Noted

- **`StuAndKel17` Proposal (`JeB_L3_AQQw` `1080p` + `_PYqKeFeJG8` `480p`, 2011-11-05, Standard YT):** Metadata confirms Angle 2 and Angle 3; not downloaded.
- **`adddrivenmind` Proposal (`1jPuFYNDK5M` + `0dGKQRYqKWQ`, `608×1080`, 2016-10-02, Standard YT):** Metadata confirms two portrait angles; not downloaded.
- **Internet Archive `AyresWedding` (Dec 17, 2005, Rolla MO):** Mixed licenses — `ScottMcReynoldsAyresWeddingCeremony_0` is **`CC BY-SA 2.5`**, whereas `ScottMcReynoldsAyresWeddingCeremony2` and `ScottMcReynoldsAyresWeddingCeremony` are **`CC BY-ND 2.5` (NoDerivatives — cannot trim/stack/remix!)**; `AyresWeddingReception` is `CC BY 2.5`. Not downloaded.
- **Before any public release of Section 8 footage:** (1) Obtain **written creator permission** covering public web app hosting, GitHub/repo fixture, competition video, and social posts (plus confirmation regarding identifiable guests/minors); (2) listen end-to-end to rule out **copyrighted TV/venue/DJ music** (especially TV audio in `scott vista` and performance audio in `navee1100` Diwali 2025); (3) for `CC BY`, include attribution + link + modification notice.

## 002 T003 — Verified meeting excerpts, 31 December 2026 UTC

[Manifest and ten full SHA-256 values](../fixtures/cleared/manifest.json) · [Reviewed release](release.md) · [ES2011a source](https://groups.inf.ed.ac.uk/ami/AMICorpusMirror/amicorpus/ES2011a/)

At 05:46 UTC the manifest SHA-256 was `ebc1bbc091329495cc60b302d48a5a25bafbf208a46550bbab01a41185b5ba94`, matching the release pin and visitor loader. PowerShell Get-FileHash matched **every** MP4 and caption JSON to its full digest. All eleven files matched the Git blobs at 80a83a3 without line-ending filters. FFprobe reported 20 seconds on both streams for each, H.264 352 × 288 and AAC 48 kHz. FFmpeg decoded both streams to null with error exit enabled. All 37 English cues have text, increasing non-overlapping intervals and end by 20 seconds. Reviewed caption text against the staged drawing conversation. This verifies released derivatives, without rehashing original untrimmed masters or independently transcribing the meeting.

| Excerpt | Camera / array channel | Source seconds | Bytes | Cues | MP4 / caption SHA-256 prefixes |
| --- | --- | ---: | ---: | ---: | --- |
| room-01 | Corner / 1-01 | 258–278 | 861650 | 7 | 7b3cd580bf7e / f07e491c4233 |
| room-02 | Corner / 1-01 | 300–320 | 751196 | 8 | 4cfb8becfbd1 / fad282199553 |
| room-03 | Corner / 1-01 | 278–298 | 825993 | 6 | 697b5022934e / 7591a54de50c |
| seat-01 | Closeup4 / 2-01 | 256–276 | 629818 | 7 | 21813e68a0b8 / 1e064a7eb681 |
| seat-02 | Closeup3 / 2-01 | 298–318 | 376734 | 9 | 5f9532e5f7bb / d342d47ec0c3 |

Credit for all five and their captions • [AMI Meeting Corpus, ES2011a](https://groups.inf.ed.ac.uk/ami/corpus/), University of Edinburgh, Idiap and TNO, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Staged design meeting with simulated camera roles Alex and Jo. Trimmed, re-encoded, separate array audio synchronized and amplified by 10 dB, metadata removed and English captions adapted from the transcript. Identify further edits including crops, combining angles and time cuts. Retain supplied notices, source and license links. Avoid endorsement claims or downstream restrictions on the licensed work.

The [AMI license](https://groups.inf.ed.ac.uk/ami/corpus/license.shtml) covers the corpus and annotations. CC BY permits copying, adaptation and redistribution including commercial use subject to its terms. The [ethics record](https://groups.inf.ed.ac.uk/ami/corpus/ethicsandconsent.shtml) describes collection consent. Faces and voices are identifiable. The license alone does not establish all privacy or publicity rights for new uses.

| Context for all five | Project decision |
| --- | --- |
| Local tests and repository | Retain these exact tracked derivatives, credit and captions. Use for demonstration and development only, exclude from held-out scoring. Any new public repository release needs owner authorization and a review of the revision and notices. The application license does not replace CC BY for the excerpts. |
| Hosting | The December 29 approval covers only the isolated sample image and manifest in release.md. Keep the existing account example separate. Recheck credit, staging, roles, captions and privacy with the owner on the exact new visitor or account release before publication. |
| Provider processing | Local matching allowed. Past scoped trials ended. No fresh transfer approved. Require operator confirmation of the purpose, consent, provider terms, isolated account, deletion rights, retention and spend first. Visitor Box choices are seat-01 and seat-02 only. Pinecone receives scoped features. Planning gets categorical signals only. |
| Walkthrough, combined film, contest or social distribution | Keep existing drafts private. Owner must review final edits, captions, attribution, recognizable participants and any additional rights or competition terms before authorizing each distribution. No clearance inferred for family or proposal footage. |
