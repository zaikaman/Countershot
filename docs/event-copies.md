# Private Box copies for event members

The public service has Countershot Exports enabled. It remains off in the sample. A production export still needs a separate consent and a verified destination. Only a signed-in, non-guest contributor with a connected Box account can initiate a copy. The other person can review a request without connecting Box. On 30 December 2026 two disposable members used the local account service with a test planner and real Box on an empty demo account. They verified both formats, revoked the grants and retired the files. On the public service, a separate approved four-second **My clip only** export passed delivery verification and played in Box after the event closed. See the [release audit](release-audit.md#guest-access-and-box--30-december-2026-utc). Fault tests use a simulator.

## Before enabling saves

1. Follow the [discovery grant instructions](deployment.md#account-library). The reader never writes files, even when Box requires broader permission for downloads. Set up a different Box OAuth application for exports with redirect URI `<account origin>/api/box/films/callback`. Keep both applications and the encryption key in the account server's secret store. Never use the family or demo connector credentials.
2. In addition to the discovery settings, supply `COUNTERSHOT_BOX_EXPORT_CLIENT_ID` and `COUNTERSHOT_BOX_EXPORT_CLIENT_SECRET` together. The workspace refuses an incomplete pair or reuse of discovery credentials. Configure access only with the operator’s approval. No writer credentials belong on a visitor Sprite.
3. In the recipient's Box account create a private top-level folder named **Countershot exports**. It must be owned by this account, with no collaborators or shared link. There is no folder creation or change of sharing by Countershot.
4. Restart with the verified build. Check the account service's health response for `boxFilms`. Verify discovery can identify the folder, while the folder and reserved output names are excluded from search.

## Try the two decisions

In **Events**, open an event and approve playback of a reviewed excerpt for the original requester. Select **My clip only**. Check the destination and allow preparation, watch the resulting cut in full and confirm that the rights allow permanent storage. Approve the export in Box using the account already connected to the library.

For **Both angles**, the requester also needs to offer their angle and share it back. The contributor authorizes preparation for review. Only the overlapping complete frames of these two approved cuts enter the film, with sound from the original requester's approved angle. The requester previews and consents to sending the film to the named contributor. The contributor then previews those exact bytes and chooses whether to keep them. Decisions expire after at most one hour, sooner if the event request expires. Cancelling an unsent save leaves playback permissions alone.

The [Box approval](https://developer.box.com/reference/get-authorize) asks for account-wide read/write access. The export client uses the grant in memory, checks the same account and private folder, attempts one [new file upload](https://developer.box.com/reference/post-files-content), then requests [revocation](https://developer.box.com/reference/post-oauth2-revoke). A rejected revocation or process interruption can leave a grant active. Check connected apps in Box and remove the export app if needed. The export client never updates an existing file or deletes a Box file.

## Verify and recover

Open **Library → Box save history** for the recipient's last 50 deliveries and unresolved warnings. A verified receipt records delivery at that time. It makes no promise about later edits, moving the file or deleting it. Revoking playback cannot retrieve copies already delivered.

Before dispatch, SQLite records the intent, approved inputs, intervals, destination, digest and decisions. The server commits the checking state before sending bytes. If Box does not reply, use **Check without resending**. The service looks for the reserved file in the same account and folder, reads the exact version and verifies the SHA-256 digest, length, ownership, privacy and version again. If verification fails, keep the delivery uncertain. Never resubmit an uncertain operation as a new decision.

The temporary directory is private. Expiry, cancellation, permission loss, startup and periodic maintenance retire staged copies. Removing the export settings and restarting cancels pending decisions on this version. Keep the private database and grant records together on rollback. Never restore a pre-dispatch backup over an unresolved transfer. Confirm grant revocation independently after a crash. A file ID and the approved digest also exclude moved originals and byte-identical copies in the recipient's Box inventory. Edited exports with new identifiers and changed bytes need separate duplicate checks.

## Reproduce without a provider

Run `npm run build`, `node --test dist/tests/integration/event-films.test.js` and `npm run test:browser -- --grep "private event survives"`. The local double handles OAuth, file metadata, upload and read-back. It can change folder sharing, return a different identity, drop an upload response, corrupt a download, move files, or fail grant revocation. These checks do not require credentials or provider spending.
