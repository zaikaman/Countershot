# Sample release review

**Local candidate only · 2026-12-28 UTC · T166 open.** No approval for public distribution, hosting spend or deployment is recorded. The manifest's `publication` class identifies the source license. It does not record project approval. Keep the candidate on loopback pending review.

## What to review

Build `local-846f2f91065f6203` uses the [five MP4s and caption tracks](../fixtures/cleared/manifest.json) identified by their SHA-256 digests. The [test record](results.md#8-phase-7-local-rehearsal) covers the matching Linux image. Recheck the exact release ID, image digest, labels, staging disclosure, caption text, audio, faces and visible background before publishing. Reopen review if these inputs change.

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
4. **The question** at 5 s should produce no proposal. **Another laugh** at 11 s has plausible sound and the wrong picture. As Jo choose **Subject absent**. Alex must receive no clip. Repeat with keyboard controls and a narrow viewport.

## Publication decision

- [x] Local inspection of manifest, container files and layers, browser assets, API response scope, captions and simulated roles. See [results](results.md#8-phase-7-local-rehearsal).
- [ ] Independent reviewer confirms what the switch does, who can play a cut, what data leaves this exercise and what reset erases. Record observed answers and any corrections.
- [ ] Project owner explicitly approves the five exact video and caption digests, credits, labels, intended public audience and final release. Record dated approval and a private evidence reference.
- [ ] Hosting owner confirms isolated Fly organization/network, one Machine, spend ceiling, duration and shutdown owner. Follow the [deployment procedure](deployment.md#isolated-sample-app).

Keep private reviewer identities, authorization records and operator settings outside Git. A local pass does not close T166–T168.
