# Next Gilligan release: before and after, 2026-11-27

For Michael's approval before the release is staged.
"Before" is the live build (`ddd6292`, deployed 2026-10-07); "after" is `dev` `8f9842b`.
Everything below was tested on the Mirror, a local copy of the system with invented customers, pods and readings, by the user in the browser and by Claude with scripts ([`RELEASE_VERIFICATION_2026-11-27.md`](RELEASE_VERIFICATION_2026-11-27.md), and [`RELEASE_VERIFICATION_2026-10-30.md`](RELEASE_VERIFICATION_2026-10-30.md) for the flagging and data-skepticism replays).
Nothing in this release changes the dashboard, cer-api's data, or what any customer can see of another organization.

## 1. Gilligan trusts the readings (your feedback of 2026-10-07 and 2026-10-09)

**Before.** Gilligan treated readings as suspect by default.
In your 2026-10-09 chat about Algalita Pod it called a week of real pH, temperature, conductivity and oxygen readings "almost certainly not real", blamed low-tide exposure it had never measured, then changed its story four times under pushback without looking at the data again ([`GILLIGAN_DATA_SKEPTICISM_2026-10-09.md`](GILLIGAN_DATA_SKEPTICISM_2026-10-09.md)).
It also repeated the turbidity caveat in almost every message.

**After.** Readings are treated as real unless a check on the readings themselves says otherwise (stuck values, values outside physical limits, the probe's own fault flag).
Gilligan names only causes the data shows, says when it has no tide or weather data rather than guessing, and tells a daily solar rhythm from a tidal one.
The turbidity caveat appears once.
Each answer about readings ends with a server-written line naming exactly which dates it covered.

## 2. Fewer, better-founded flags (your feedback of 2026-10-07: "throws the baby out with the bathwater")

**Before.** One stray reading outside a threshold could flag a parameter and prompt a maintenance recommendation.

**After.** Flagging follows the source-of-truth v2 document (decided 2026-10-10): each pod's own thresholds stay the source of truth, and v2 fills the gaps.
A parameter is flagged only when out-of-range readings, beyond the threshold by more than the sensor's minimum detectable change, reach 5% of some 24-hour window and at least three readings; a single reading never sets one.
Pods with placeholder thresholds (minimum equal to maximum) now get the v2 general range for their water type where one exists (freshwater and brackish pH, dissolved oxygen and ORP; coastal pH 7.8-8.3 and dissolved oxygen 6-8.5), labelled as a generic range, not a site limit.
Coastal temperature, conductivity and ORP deliberately have no generic range and stay "Not assessed" until the pod's own thresholds are set.
A marine pod's servicing (conductivity collapsing to below a fifth of its 24-hour median, with a pH rail or sudden pH jump, as you described on 2026-10-23) is recognised as servicing: those readings are set aside and never suggest pollution or an inspection.
On the Mirror's Harbor Pier Buoy this took "Not assessed" from 5 parameters to 3, and the replay of your Algalita data found the servicing window in 3 of 3 runs with no false fault verdict.

## 3. Reports without the disclaimers (your request of 2026-10-07)

**Before.** A report always carried every caveat, so it could not be shared publicly without the turbidity disclaimers.

**After.** A user can ask Gilligan to leave out any of four groups of notes: turbidity notes, sensor fault notes, threshold notes, and the Data Quality section.
Numbers, flags, status, events and recommendations can never be removed, and a copy with notes left out says so in an "Omitted" row, so it is not mistaken for the full assessment.
The server, not the AI, writes the last line of each reply ("New PDF in this reply ..." or "No new PDF was made in this reply."), so a user always knows which copy is current.
A vague request ("make it shorter") gets the full report rather than a guess at what to cut; it should also list the four choices, which it did not do in our one test.

## 4. Fixed during this round of testing

- **A named pod is never swapped for the user's own.** Asked about a pod not on their account, Gilligan sometimes answered about the pod they had selected without saying so; the live build does this too. No other organization's data was ever shown. It now says the pod is not on their account and asks.
- **No unrequested PDFs.** Gilligan's offers ("if you tell me which notes, I'll regenerate it") were sometimes taken as finished copies, producing extra PDFs, one with every note restored. Fixed; it now makes a PDF only when asked to.

## 5. Known and parked, not in this release

These were found during testing and are in the backlog; none is made worse by the release.

- **Live now and customer-facing:** the "See plans" link a customer gets at their question limit opens a page that crashes, because cer-api has no Stripe ids for the Standard and Pro plans. Needs your call: add the ids, or hide the link until plans are sold.
- A pod with no turbidity sensor reads as a failed sensor, so its report asks the customer to inspect a sensor it does not have.
- After logging out and in as someone else in the same tab, the previous account's pod list can show until a hard refresh (known since launch).
- The probe datasheets have no clickable source link, and the AI model's id is shown under Sources.

## What approval allows

Deploying this build as a new revision that receives no customer traffic, a short check on real pods through it, then moving traffic to it, with the live revision kept for an immediate rollback.
