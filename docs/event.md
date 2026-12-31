# Hack-mas 2026 Event Confirmation

Last checked **2026-12-31 UTC** against the [official event page](https://fly.io/hackmas/) and [entry form](https://docs.google.com/forms/d/e/1FAIpQLSfyfa0GMCBakU0rt54H54aFKYaVroS7R0yL96fNtbItREuRxg/viewform).

> Recheck this page **daily through submission (January 1, 2027)** because partner challenges and judging announcements update during the event.

The [two-visitor trial](release-audit.md#two-live-visitors-on-30-december) verified the Sprite and connector requirements in private. The [entry draft](entry-draft.md) lists the remaining links and approvals. No public change or submission was made for that trial.

## Confirmed rules and schedule

| Item | Confirmed status from `fly.io/hackmas/` | Local planning note |
| --- | --- | --- |
| Build dates | December 26, 2026 – January 1, 2027 | Single build on `main` started 2026-12-26 |
| Submission deadline | Before **midnight PST on Friday, January 1, 2027** (`2027-01-02 07:59 UTC` / `2027-01-02 14:59 +07:00`) | Target internal cutoff: **16:00 PST on January 1, 2027** (`2027-01-02 00:00 UTC` / `2027-01-02 07:00 +07:00`) |
| Winner announcements | Daily via email, January 4–7, 2027 | Keep demo/sample alive through judging window |
| Core build requirements | Run a personal agent on a Sprite and use at least one Sprites connector. | Tested the full account agent on the private demo Sprite with a live LLM connector. The hosted account image also called a private production planner Sprite via authenticated HTTP. See the [trial record](implementation-checklist.md#december-29-hosted-account-and-connector-checks-utc). |
| Compute / account | Fly.io account required; hackathon compute covered under Fly's Free plan | Private capacity and monthly controls verified in [deployment](deployment.md#cost-and-budget-limits). Public capacity requires a fresh check. |
| Multiple projects FAQ | **Confirmed**: "Yes. You can submit multiple projects to Hack-mas. Send a separate submission for each one." | Countershot follows a **single-entry plan** uniting Box and Pinecone on one journey |
| Demo & post requirement | Post on X, Bluesky, LinkedIn, or Reddit with a short demo tagging `@flydotio`. Page notes video demos earn "bonus points" that do not affect score. | Prepare a captioned 90-second demo; posting requires explicit user authorization (`T194`) |
| Required submission fields | Name, contact email, agent name, short description, connector names, public GitHub repository, public demo and tagged social post link. | Enter the Fly account email separately if different. Additional judge notes are optional. Keep contact details out of this repository. |
| Submission form | [Fly entry form](https://docs.google.com/forms/d/e/1FAIpQLSfyfa0GMCBakU0rt54H54aFKYaVroS7R0yL96fNtbItREuRxg/viewform) | Form text inspected. No answers entered or submitted. Recheck signed-out links on the authorized release. |
| Jurisdiction eligibility | Excludes U.S. export-control/sanctions jurisdictions listed on the page FAQ | Confirm entrant eligibility before submission (`T192`) |

## Listed prizes vs. partner challenges

- **Fly.io prizes**: Grand Prize `$2,500`, Second Place `$1,500`, Ugliest Sweater Award `$1,000`. Top 100 entries receive limited-edition stickers.
- **Partner prizes listed on the page**:
  - Box: `$1,500`
  - Pinecone: Apple AirPods Pro 3
  - WorkOS: M5Stack StopWatch
  - Deepgram: Startup Program acceptance
  - ("More prizes from our judging partners coming soon.")
- **Daily partner tasks**: The main page states *"Meet a new partner every day of Hack-mas, starting December 26. We'll introduce new challenges every day, with a featured partner."* Specific per-day task text was **not present** in the fetched main page body on 2026-12-27 UTC. **Do not infer a Box or Pinecone task prompt from the prize listing alone.**

## Daily recheck log

| Date (UTC) | Source checked | Findings | Action |
| --- | --- | --- | --- |
| 2026-12-27 | `https://fly.io/hackmas/` | Dates, midnight PST Jan 1 deadline, Sprite + ≥1 connector rule, multiple-project FAQ, prize list, Google Form link and `@flydotio` social requirement confirmed. Inline daily challenge prompts not present. | Check official announcements / X feed daily for featured partner challenges through 2027-01-01 |
| 2026-12-29 | [Official event page](https://fly.io/hackmas/) | January 1 deadline and requirement for a Sprite and at least one connector still listed. A separate daily Box prompt remains unconfirmed. | No December 28 check is recorded. |
| 2026-12-30 | Official event page and linked form | The form specifies 11:59 PM Pacific on January 1. Repository creation and first local commit both date to December 26. A public repository already exists, but it lacks the current work. | Check the final release and entrant eligibility independently. No submission or post. Rechecked both sources at 09:59 UTC. The same two build conditions and three public link fields remain. The [second private run](release-audit.md#repeat-with-cold-playback-and-reset) verified the working agent and connectors. |
| 2026-12-31 | Official page and linked form, signed out | Both returned 200. Sprite plus one connector, event dates, 11:59 PM Pacific deadline and three public links unchanged. Four partners named. No individual daily prompt on the page. | Recheck eligibility and rules before sending. No post or submission. |
