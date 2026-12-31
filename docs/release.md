# Sample release review

**Public sample approved · 2026-12-29 UTC · T166 complete.** The project owner authorized public release and hosting of this sample within the USD 10 event budget. Approval covers the five listed excerpts, English captions, credits, staging and role labels for public visitors. Private recordings, accounts, credentials and contest submissions are outside this release.

## Scope of the later private build

The earlier approval above applies only to the isolated sample. It does not cover the new code, combined film, account changes or live visitor service. See the [current release decision](release-audit.md) and [operations guide](operations.md).

**Quiet reactions package checked on December 30 at 13:12 UTC.** All 155 archive members passed a streaming check against the independently pinned inventory, with two approved web MP4s and no matches for the tested credential and private path patterns. The inventory digest is `5ce2d5b9d69dd98c386d84a6ca67b36ab0abf667c1d714f368fbbcd81aee72a9`. The archive digest is `ea8b328b10de2fedfa4ddd22764de289767c0e5439bb02563ea449346cc663e8`. The runtime, query archive, query inventory and cleared media manifest retain the digests below. All 150 common files matched the clean build. The package also contains three regenerated versioned evidence files, one query inventory and the manifest. The standard offline Linux rehearsal passed. Keep this build private.

**Earlier private build checked on December 30 at 12:51 UTC.** Verified all 155 entries of the gzip archive by streaming each member, checking its name and type and comparing its SHA-256 with the release inventory or the independent inventory pin. Both web MP4s matched the approved room-01 and seat-01 digests. Checks of text assets found none of the credential or private workstation path patterns tested. The release files shared with the clean verification build matched it byte for byte. Three prepared evidence files and one query inventory were checked separately from that build. The Linux rehearsal used the same package with real local inference and simulated providers.

| Artifact | SHA-256 |
| --- | --- |
| Package inventory | `acc636dfc70ad37619460828075c9345794ced68279e278b4c6aaf7334d4f1c6` |
| Packaged archive | `deb0c3562ed0f3761d749aed38553c9c707d43c772f1eb71251868582d803c52` |
| Linux runtime | `26ab9d40c445e61d910ca573180ec76f1d944a12b113d86fff4306196498fd37` |
| Query archive | `bb3b3c6898b0b2d110672f67bdc759ea36f1cc25b8d31ac2e4f9e8063b8a23e7` |
| Query inventory | `84c10283a0f0cc53572f8a77e40caf0047bc84aba6594c2723eacdd644339234` |

The demo web identifier was `local-8dd37885f02c`. Keep the package private. The earlier live Sprite trial, the local package and the older public sample each have a different identity.

Checks on 30 December covered the local visitor package with SHA-256 `4acd5fef704c2db2d69e8a3e84b33af7a3ea3dd10d72dcdf61945501b93ede05`. Its 147 listed files matched their digests. The manifest itself makes 148 entries in the package. The two MP4s in the web assets matched approved fixture hashes. FFprobe showed only container and encoder details, handler, language and vendor tags on the five inputs. The seven photographic assets and font licenses remain separate from the meeting footage.

The lockfile declares 265 dependency entries. The root alone is UNLICENSED. Preserve notices, including caniuse-lite under CC BY 4.0, Lightning CSS and platform distributions under MPL 2.0 and the separate font notices. Redistribution rights for the image and third-party models still need review.

The tracked history filename check for common private stores, key files, archives, environment files and videos returned only the example environment and five cleared clips. New untracked files were source, styles, documentation and model requirements. A limited credential-pattern check over 368 text files returned no matches. These checks cannot rule out other sensitive data. Keep raw logs, operator paths, user media and the evidence bundle outside publication. Repeat the complete diff, history contents, licenses, image layer and screenshot review on the exact proposed public revision.

## What to review

Build `cs-3aa1eea19b310a21` uses the [five MP4s and caption tracks](../fixtures/cleared/manifest.json) identified by their SHA-256 digests. The reviewed Linux image is `sha256:152cb93f35b4cb947709ad0515065215e05c7fe9d55a4f44ca1c4510c8780ee3`. The manifest digest is `ebc1bbc091329495cc60b302d48a5a25bafbf208a46550bbab01a41185b5ba94`. Recheck the exact release ID, image digest, labels, staging disclosure, caption text, audio, faces and visible background before publishing. Reopen review if these inputs change.

Source `AMI-ES2011a-CC-BY-4.0` is the [AMI Meeting Corpus](https://groups.inf.ed.ac.uk/ami/corpus/) from the University of Edinburgh, Idiap and TNO. See the [corpus download and licensing notice](https://groups.inf.ed.ac.uk/ami/download/), [ES2011a recordings](https://groups.inf.ed.ac.uk/ami/AMICorpusMirror/amicorpus/ES2011a/) and [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). This is a staged design meeting. Alex and Jo are fictional camera roles. Faces and voices remain recognizable. Do not imply participant endorsement.

| Alias | Camera | Separate microphone | Start in ES2011a |
| --- | --- | --- | ---: |
| room-01 | Corner | Array1-01 | 258 s |
| room-02 | Corner | Array1-01 | 300 s |
| room-03 | Corner | Array1-01 | 278 s |
| seat-01 | Closeup4 | Array2-01 | 256 s |
| seat-02 | Closeup3 | Array2-01 | 298 s |

Each excerpt lasts 20 seconds. Changes include trimming, H.264 encoding at 352 × 288, matching the separate audio capture to each camera, +10 dB gain, 48 kHz AAC, removal of source metadata and timed English captions adapted from the AMI transcript. Reserve this meeting exclusively for the sample. Exclude it from evaluation.

## Reproduce on loopback

From the repository root with Node 24.11.1, npm 11, FFmpeg and FFprobe on PATH, use a clean PowerShell session without private settings. Free port 4104 first. No owner services are needed.

```powershell
npm ci
npm run build
npm run sample
```

1. Open [the exercise](http://127.0.0.1:4104/sample/) in two separate browser profiles. A second tab in the same profile intentionally shares the session. Check the role, staging notice, source, license, captions and local sound ranking disclosure. Check that no upload, sign-in, provider or save action appears.
2. In each profile keep **The drawing** at 10 s. Choose **Find another view**. Alex must wait. Switch to Jo and inspect privately. Decline in one profile. In the other trim both ends, preview the full cut, confirm both statements and share. Return to Alex in both. Only the approved profile should offer **Show both sides**.
3. Play the cut, confirm captions and switch views. Try the media URL in the declined profile. It must fail. Reset the approved profile in another tab while playing. Both tabs should drop the old cut. The declined profile should still show a closed request.
4. **The question** at 5 s should ask for a different moment (`needs_input`). **Another laugh** at 11 s has plausible sound and the wrong picture. As Jo choose **Subject absent**. Alex must receive no clip and the current request should report `miss`. Repeat with keyboard controls and a narrow viewport.

## Publication decision

- [x] Local inspection of manifest, container files and layers, browser assets, API response scope, captions and simulated roles. See [results](results.md#9-phases-1-through-7-local-verification).
- [x] At the owner's request, a separate AI agent reviewed the UI, code, browser tests, labels, captions, sampled frames, audio tracks, bundle, container history and all ten hashes before publication. The reviewer flagged the older release reference above, now corrected. The review was independent of the publishing agent and did not involve a human reviewer.
- [x] Owner approval in the 2026-12-29 Countershot conversation is bound to this reviewed image and manifest in the private release record `public-approval.json`.
- [x] The authorized deployment uses one Machine on a dedicated network. The operator chose a hosting window through January 8, 2027 at 08:00 UTC to cover judging. The project owner controls shutdown and the USD 10 total. See [operations](deployment.md#isolated-sample-app).

The reviewer understood that one visitor simulates both roles. Jo can inspect and approve a trim. Alex can play the approved pair in the same visitor session. Another visitor cannot use that grant. Same-profile tabs share the session. Choices, shared labels, timing and playback requests go to the sample server, which ranks the five recordings locally. Source and license links are optional external destinations. Reset invalidates that visitor’s session, cuts, decisions and requests across tabs. Shared fixtures and other visitors remain. Reset cannot retract copies already saved outside the exercise. All 24 application files outside dependencies matched local SHA-256 values in the eight inspected Docker layers.
