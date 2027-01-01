# Public entry and identity contract

Use the exact HTTPS address returned by the approved installation. Keep local loopback separate. Pin one active account origin per runtime, validated against independent approved deployment configuration. Reject wrong Host, secondary service alias, lookalikes, untrusted forwarded headers and wrong write Origin. Preserve CSP, HSTS, same-origin resource policy, CSRF and host-only Secure HttpOnly Lax cookies. Confirm trustworthy client IP handling and distinct rate limits behind the Sprite proxy before public access.

**Sign-in.** Retire old directory tokens and corresponding session records during each host transfer. Require fresh sign-in. No cookie transfer, shared domain or resurrection on reversal. Preserve login throttles through restarts. WorkOS pending and verified maps are process-local. First test an idle interval exceeding the 600-second flow with margin if budget permits. Otherwise require scoped, single-use, protected expiring state with migration tests or defer release. Do not extend token validity. Restart interrupted flows safely.

| Registered callback path | Required behavior |
|---|---|
| `/auth/workos/callback` | Exact redirect and origin, PKCE, browser binding, state, intended linking session, verified Magic Auth and one-time finish |
| `/api/box/callback` | Owner discovery client, same initiating session and state. Bind encrypted grants to the installation's original `https://countershot.fly.dev` value independently of callback origin. Preserve key, client ID, username, Box account and generation for old and newly refreshed values |
| `/api/box/films/callback` | Separate writer client, current owner, exact film, current approval and explicit export consent |

Register new callbacks and logout/return URLs in the correct environment. Keep both exact addresses temporarily if supported, otherwise record a reversible maintenance switch. Test both directions. No dynamic origin guessing or secondary decryption attempts.

**Legacy bridge.** Serve only allowlisted GET/HEAD navigation with a fixed destination and no credentials or account storage. Use a minimal same-origin script with restrictive CSP, no third parties, no-store and no-referrer. Fragments never reach the server. Validate path and fragment together, scrub and use replace navigation. Preserve valid `/signup#invite=…`, `/signup#event=…`, `/guest#verify=…&event=…` (event optional), and `/app#events/<id>/moment/<id>` through fresh login. Reuse existing parsers, expiry and user confirmation. Allow ordinary home, sign-in, guest and validated app sections. Never reflect arbitrary URLs, retain secrets in telemetry or consume a token on GET. Reject malformed inputs, unsafe queries and unknown routes. Code callbacks show a clean restart path. Never forward callback codes, authenticated APIs, scheduler requests or mutations. Explicitly test for redirect loops on reversal.

**Try.** Homepage checks pinned visitor health then readiness through `/demo-status`. Only user action navigates to the existing visitor. Update the visitor's account return and deployment verification target together with the pin. Keep working legacy returns during transition. Do not change the visitor cookie, register visitors or send customer inputs.
