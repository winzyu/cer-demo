# Release verification, 2026-11-21 to 2026-11-27

The second check of the combined `dev` before the next release, after [`RELEASE_VERIFICATION_2026-10-30.md`](RELEASE_VERIFICATION_2026-10-30.md): the user's browser run of the Mirror checklist, and Claude's scripted runs of the same steps and extra cases, compared against each other.
The user approved spend of up to $1.20 for Claude's runs; Claude used about $0.90 (about 45 questions), and the user's browser run about $0.60 more (estimated; the Mirror logs no usage).
Nothing read or wrote production except the user's deliberate look at the live `/plans` page (below); the model provider was the only other outside call (N1).

## Setup

| part | code |
|---|---|
| Mirror ([`runbooks/MIRROR_RUNBOOK.md`](../runbooks/MIRROR_RUNBOOK.md) §4-§6), reseeded 2026-11-21 11:25 UTC (with the monotonic-clock preload for the emulator's token-refill error) | emulator `demo-cer-mirror`; cer-api from `mirror/release-rc1` with the three report-omit patches including report-retried; dashboard `fc13d16` (the live cer-ui build) |
| Gilligan | `84d6331` (dev) until 2026-11-26, then the fix commits `f12701c` and `4c6d592`, landed as `8f9842b` |
| Checklist | the "Mirror Release Check" artifact: the user's marks and Claude's results side by side |

Route checks ([`runbooks/REPORT_OMIT_MIRROR_RUNBOOK.md`](../runbooks/REPORT_OMIT_MIRROR_RUNBOOK.md) §6.2): 53 of 53 PASS.

## Results

The user marked 41 steps: 38 pass and 3 skipped, all three resolved below.
Claude ran 20 items (A1-A5, B1, C1, E1, G6, G13, H2, K0-K2, X1-X5, N1); all pass after the two fixes.
Where both ran a step the results agree, and the server's record of each chat (`scripts/mirror/reportOmitLastChat.mjs`) matches what the user saw.

| step | user | resolution |
|---|---|---|
| A1-A4 | pass (A1's "last line" unclear) | Server record of the redo as `user-super-2`: A1 full report, A2 `turbidity_notes`, A3 all four groups, A4 no report and "No new PDF was made in this reply." The "last line" is that server-written delivery line. |
| C1 "Make me a shorter report" | pass, but no list of groups | A full report with nothing omitted, which the step allows; the spec's list of groups was missing (1 of 1). |
| G3 "Which of my pods are online?" | pass, but a pod named by device id | Backlog item 11 (with item 6, a hidden device id named in an answer). |
| L2, L3 | skipped: the previous account's pods until a hard refresh | Known: the pod list survives logout and login in the same tab (`plans/POST_LAUNCH_BACKLOG.md` §2, landing doc item 19). Otherwise pass. |
| L3 | a third pod, Lakeside Inlet Buoy | Correct: the seed gives the Lake organization a third displayed pod (a dissolved-oxygen fixture); the checklist omitted it. |
| L6 | skipped: every pod | The expected known server finding for an organization-less user. |
| L8 | pass; requests to `localhost:5101` too | Expected: the Mirror dashboard's `NEXT_PUBLIC_API_BASE_URL` sends some page calls straight to the local cer-api; none left the machine. |
| N1 | Network log not kept | Resolved server-side by Claude: every address setting is local, the dashboard's only production URL is an unused fallback (`src/lib/apiProxy.ts:5`), and about 3,000 log lines name no production host. |
| Q2 | pass; See plans crashes | Live too (user, 2026-11-27): backlog item 10. |

## Found and fixed (`8f9842b`)

- **G13, a pod the user named swapped for their own.** With Harbor Pier Buoy selected, a Harbor customer asking for Demo Public Dock Buoy (not on their account) got Harbor Pier's report: 2 of 3 script runs, 1 of 1 with no pod selected, and the user's browser run; the deployed `ddd6292` does the same (K2).
  No other organization's data appeared.
  A prompt rule alone still failed 2 of 2.
  Fixed by naming the selected pod beside its id in the prompt, and by refusing, in code, a device call for a pod the question does not name once a named pod has matched nothing (`SPECS.md` §10.6).
  After: 3 of 3 asked which pod was meant with no report, a request naming no pod still reported on the selected one, and the user's browser recheck passed.
- **X5, offers read as claimed PDFs.** Found in the user's own testing: "If you tell me which group ..., I'll regenerate", "let me know and I'll regenerate" and then "Only four groups of notes can be left out of a report" each forced an unrequested copy, one with every note restored.
  Any sentence with a modal verb now reads as possible, not done (`SPECS.md` §10.7).
  After: the replayed five-turn chat and the user's six-turn browser chat made PDFs only for their edit requests, with no retry.

## Seen, not blocking (all in `plans/POST_LAUNCH_BACKLOG.md` §3, items 1-11)

- Omission on Harbor Pier "did nothing": that pod has no turbidity sensor, so the turbidity row, caveats and suffixes the groups remove were never printed; the Omitted row still named them, and the stuck-sensor Summary line belongs to no group (items 2-4).
- Gilligan cannot say where each omit group sits in the PDF (item 1); with the report allowance spent, the chat still says "New PDF in this reply" (X4, item 5).
- "Not assessed" for ORP, conductivity and temperature on Harbor Pier is expected: its thresholds are min-equals-max placeholders and v2 has no coastal ranges for those three; the release cuts that pod's "Not assessed" rows from 5 to 3.
- The probe datasheets have no source link, and the model id shows under Sources (items 7-8, live since launch).
- **Live and customer-facing:** See plans crashes in production because live cer-api sets no Standard or Pro Stripe ids (item 10).

## Not run

- The full `npm test` on `8f9842b` (the user runs it); Claude ran the 21 suites the fixes touch, 605 tests, all passing, with typecheck and lint clean.
- Staging and the post-staging smoke on real pods.
