# Gilligan release, 2026-12-02 to 2026-12-12

The second Gilligan release: the data-skepticism fix, report omission and the flagging rework (`dev` `8f9842b`), with the server relay for `omit` and `report_retried` (server PR #14, merged into `develop` 2026-12-02 as `bc13f66`).
It went live on 2026-12-11 when Michael moved cer-api traffic, and the routing was tidied to the normal setup on 2026-12-12.
Verification before it: [`RELEASE_VERIFICATION_2026-11-27.md`](RELEASE_VERIFICATION_2026-11-27.md).

## What is live (read 2026-12-12 04:52 UTC)

| Service | Revision | Build and settings |
|---|---|---|
| cer-gilligan | `00005-lit`, 100%, tag `rc3` | Image built from `8f9842b` |
| cer-api | `00094-zis`, 100%, tag `rc4` | Image `sha256:509e7f32d75b` (server `task/gilligan-report-omit` merged with `develop`); `CER_RAG_BASE_URL=https://cer-gilligan-98242557946.us-central1.run.app`; `NODEMAILER_APP_PASSWORD` from `nodemailer-password:latest` |
| cer-ui | `00075-xiq` | Unchanged by this release (dashboard `fc13d16`) |

Check with `gcloud run services describe <service> --project=conductive-fold-343604 --region=us-central1 --format=json | jq '.status.traffic[] | select(.percent>0)'`.

**Rollback:** cer-gilligan `--to-revisions=cer-gilligan-00004-r5q=100`; cer-api `--to-revisions=cer-api-00073-vnb=100` (the same build, reaching Gilligan through the `rc3` tag, so keep that tag while it is a rollback target).
Do not roll cer-api back to `00088-zem` or older: they read `nodemailer-password:3`, which Gmail no longer accepts.

## Sequence (UTC)

| When | What |
|---|---|
| 12-02 12:03 | cer-gilligan `00005-lit` deployed with `--no-traffic`, tag `rc3`; cer-api `00090-kib` with tag `rc3` (release image, normal Gilligan address) |
| 12-04 03:03 | cer-api `00091-nuj`, tag `rc3-pair`: the release image with `CER_RAG_BASE_URL` set to Gilligan's `rc3` tag, so the staged pair could be tested together |
| 12-05 04:30-12:35 | Staged pair check through a local copy of the live dashboard (`cer-ui-l6-local:fc13d16`, `API_PROXY_TARGET` = the `rc3-pair` address): setup and superadmin steps passed; the member steps were blocked by the email outage |
| 12-09 | Adding a member failed with Gmail `535-5.7.8 Username and Password not accepted`; investigation below |
| 12-11 18:10-18:14 | Michael added a version of `nodemailer-password`, made cer-api `00073-vnb` from the service template (still `00091-nuj`'s, so it kept the `rc3` link) with `:latest`, and moved cer-api to it: the release went live |
| 12-12 02:00 | The alert job returned 200 after 12.5 s (sending again) |
| 12-12 03:20-03:45 | Live release check on the live site (below) |
| 12-12 04:34-04:37 | Tidy-up, run by the user: cer-gilligan 100% to `00005-lit`; cer-api `00094-zis` (`00073-vnb` plus the main Gilligan address) with `--no-traffic --tag=rc4`, compared setting by setting, then moved to 100% |
| 12-12 04:38 | A live question went live site → `00094-zis` → Gilligan `00005-lit` through the main address (Gilligan request logs), no errors |

## Test results

**Staged pair check, 12-05** (sheet: claude.ai artifact "Staged Pair Check"): S1-S2 and P1-P8 passed, P4 skipped (P3 already made the reports).
Server side: `00091-nuj` 62 x 200 and `00005-lit` 22 x 200, no ERROR entries; the only refusals were 2 mistyped logins before the run.
On the Mirror the same release code reproduced P3's which-pod reply and one-report-per-pod behaviour (backlog §3 items 17-19).

**Live release check, 12-12** (sheet: claude.ai artifact "Live Release Check"): L1, G1, G2, G4, U1-U3, M1-M4 and M6 passed; G3 skipped (made in G2).
M5, the privacy fix, passes: the saved answer is "I don't see a pod named "Old Woman Creek 2026" on your account. The only pod I can see is Algalita Pod ... Did you mean that one?", with no readings for either pod (the user had marked it "sorta").
Server side, 03:20-03:45: cer-api 158 x 200, 6 x 400, 1 x 504; Gilligan 28 x 200, 1 x 504.
The 400s were the dashboard asking for other organizations' latest readings after the member logged in, refused by cer-api (backlog item 23).
The 504 was a report download whose device fetch missed `DEVICE_API_TIMEOUT_MS=10000`; the retry worked (backlog item 20).
The test member `winsyu475+certest@gmail.com` was created 03:30, set its password from the invitation, and was deleted 03:39:56; no `winsyu475+` user remains (Firestore `users` query, 12-12).

Spend: about $0.20 for the staged check, $0.15 for the live check and $0.05 for the Mirror comparison, on CER's Fireworks key except the Mirror (cer-demo key).

## Email outage, 2026-12-01 to 2026-12-11

Gmail rejected cer-api's sending login (`535-5.7.8`), so member invitations and alert emails failed.
The alert job's last sending run was 11-28 21:01 and its first 500 was 12-01 00:00 (cer-api request logs).
Nothing in Google Cloud changed between 11-06 and 12-02 (admin audit log), and the Mirror only ever used placeholder mail settings, so the cause lies in the Gmail account (app password revoked or account password changed), outside what the user can see.
Michael's new secret version fixed it; cer-api now reads `:latest`, so a future password change only needs a new version and a revision restart.

## Found after go-live

- **Slow reports on coastal pods** (backlog §3 item 20): Algalita's report downloads take 15-21 s against 1.7-4 s on a non-coastal pod, because the release's servicing check (`src/devices/readingQc.ts:280`) is quadratic in the fetched history; it blocks Gilligan's single instance meanwhile and grows daily. Fix planned, not started.
- "Customer not found" on the Account page for accounts without billing (item 22), citation chips on a refusal (item 21), and the email outage note (§4 item 11).

## Left to do

- Remove the test tags no longer needed: cer-gilligan `rc1`; cer-api `rc1`, `rc3`, `rc3-pair` (`rc3` on cer-gilligan stays while `00073-vnb` is a rollback target).
- Move cer-demo `main` to `8f9842b` (currently `fcf6343`).
- Tell Michael the tidy-up is done and the routing is back to normal.
