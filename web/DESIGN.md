# Countershot interface

[Retro](https://retro.app/) inspired the white space, expressive serif type and image strips. Countershot uses a paired camera mark, a warm paper landing page, a white workspace and dark playback surfaces. [Google Photos](https://support.google.com/photos/answer/7378858?hl=en) informed the invitation and acceptance sequence. [Dropbox Replay](https://help.dropbox.com/installs/dropbox-replay) informed the review queue and playback experience. The same actions work in the private owner build and the isolated sample wherever permissions allow.

## Components

- Reserve underlines for links. Use the filled button for the next step, the neutral button for secondary actions and the outlined `cs-quiet` button for lower priority actions. Keep search decisions and short answers visible.
- Avoid expanding arrow rows. Use `ActivityDialog` for histories, search explanations and member permissions. It opens over the current page on desktop and at the bottom of the screen on phones. Keep controls that affect playback beside the video. Switch between trimming and access settings in place. Speech search has its own view and pauses the previous player when switching.
- Open private captions from the recording’s CC button. Keep the video title, duration, saved lines and timing fields together in the dialog. Closing the editor returns focus to the recording’s button and preserves the draft while the recording stays mounted.
- Use `Choices` for mutually exclusive options. Keep short labels side by side, stack collection names and mark the current option with a check. `RecordingChoices` shows real muted frames, titles and durations for the owner’s recordings. A single recording needs only a summary. Arrow keys change the selection. Keep consent and submission separate.

- `opening.html` and `opening.css` provide the first frame while account access is checked. Three prints fan out around the chrome mark and a sound wave signals activity. The first React view dismisses the frame immediately. Reduced motion keeps it still. The isolated sample omits this markup.
- Shared moments show the participants, duration and permission state. Keep contributor consent separate from private clip approval. Show the exact personal excerpt and the audience before asking for permission. Use the shared player only after every participant agrees. Place group access controls alongside the moment and keep one-to-one revocation on its own row.
- Inbox combines incoming reviews, outgoing requests and active shares. Show direction, name and handle on every row. Put pending reviews first and count them in navigation. The moment editor offers a multi-select list of eligible friends. Partners holds individual connection permissions. Each video shows who can request clips. Use the same friend picker for uploads and Manage access, with no friends selected by default.
- `Identity.tsx` provides the wordmark and one-color icons. Put the action in the button's text or accessible name. Icons are decorative.
- `styles.css` defines the base type, colors, controls, lists and editing layout. Use Fraunces for the question and section titles, Instrument Sans for controls and reading, and tabular figures for the clock. Cobalt marks the current destination and primary actions in the workspace. Black anchors the next step against a pale blue panel. Red marks the chosen instant.
- `welcome.css` and `Welcome.tsx` own the illustrated guide. Decorative images stay outside the recording library and sample build.
- `Entry.tsx` and `entry.css` cover public information, a two-camera example and account access. `LandingStory.tsx` and `landing.css` open with a seaside photo that splits into two views on scroll. Keep the paper and ink surfaces, with yellow for the primary action against the sea. Reduced motion and browsers without scroll timelines show a static pair.
- `Dashboard.tsx`, `Account.tsx` and `dashboard.css` handle navigation, first use, partner links and account settings. Keep the next action aligned with actual consent, library and request state. The sidebar becomes labeled navigation across the top on narrow screens.
- `Demo.tsx` opens the public visit on the playable countdown. Keep **Show me how** and the Home tour optional. Use the personal workspace grouping without account settings, partner administration or uploads. Reuse `AgentPanel` on Home. Label the shared demo and prepared interval, count only completed sample comparisons and reserve “verified” for acknowledged personal Sprite work. Keep Jo’s check details and review decisions in her role. [See the responsive comparison](../docs/demo/README.md).
- `sample.css` keeps the selected video uncropped. Cropped neighbors show other recordings available to Alex. Buttons move below the video on phones. The moment picker shows all three names and marks the current choice.
- `dialogs.css` covers synchronized playback, timing evidence and save decisions. Keep every camera on one clock. In the hosted inbox, group sent requests by source version and selected millisecond. Count each playable moment once in navigation. The grouped player in `moments.css` uses a larger original alongside the two replies on desktop and above them on phones. Focusing a camera keeps every clock running. Use the original for sound and captions. The cut stays private until the contributor has played it with sound, confirmed it and chosen to share it. A permanent save requires its own approval.

## Review

Run `npm run build`, `npm run typecheck`, `npm run lint` and `npm run test:browser` from the repository root. Inspect sign-in and the sample at 320, 390, 768, 1024 and 1440 pixels. Check keyboard return from dialogs, large default text, reduced motion, touch targets, long captions and portrait footage. The initial session check returns 401 for a signed-out owner.

The Docker sample includes only explicitly listed assets. Update `infra/sample.Dockerfile.dockerignore` when adding a new font or image to that build.

## Assets

The landing page uses three separately photographed scenes under the [Unsplash License](https://unsplash.com/license). The WebP copies in `web/src/photos` show [Moriah Bender’s jump](https://unsplash.com/photos/a-man-jumping-off-a-cliff-into-the-ocean-yCipLvkejz8) (`jump.webp`), [Baylee Gramling’s friends laughing](https://unsplash.com/photos/two-women-sitting-on-the-beach-pointing-at-the-camera-aMPjULm0XzI) (`reaction.webp`, cropped) and [set.sj’s water droplets](https://unsplash.com/photos/a-close-up-of-water-splashing-on-the-surface-of-the-ocean-NUSqMlNdY8U) (`splash.webp`). Keep these illustrative photos out of the library, sample and matching results.

The countdown stills `parents.webp` and `family.webp` come from the [cleared family recordings](../fixtures/party/manifest.json) at 13.5 seconds in seat-02 and 11.5 seconds in room-02. Only the example player loads the videos.

The fonts are self-hosted. See the [Fraunces license](public/Fraunces-OFL.txt) and [Instrument Sans license](public/InstrumentSans-OFL.txt).

The landing page and guide use seven local copies of [Unsplash photographs](https://unsplash.com/license). Their filenames retain the source identifiers. In the guide’s source order they show the [coast](https://images.unsplash.com/photo-1516483638261-f4dbaf036963), [dog](https://images.unsplash.com/photo-1530281700549-e82e7bf110d6), [concert](https://images.unsplash.com/photo-1470229722913-7c0e2dbbafd3), [portrait](https://images.unsplash.com/photo-1524250502761-1ac6f2e30d43), [surfer](https://images.unsplash.com/photo-1502680390469-be75c86b636f), [sunset](https://images.unsplash.com/photo-1511632765486-a01980e01a18) and [gathering](https://images.unsplash.com/photo-1517457373958-b7bdd4587205).

The working sample uses the existing cleared [AMI Meeting Corpus](https://groups.inf.ed.ac.uk/ami/corpus/) recordings and displays the source, modifications and license from the fixture manifest.
