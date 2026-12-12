# Coordinator - handoff

Current as of 2026-12-12 at `dev` (`git log -1 origin/dev`; the commit that adds this version); first written 2026-10-15.
A fresh coordinator session reads `docs/STATUS.md`, then this file, then follows "Next step".

## What this is

The coordinator chat lands other chats' branches on `dev` and alone writes `dev`, STATUS, the timeline and the plan; it works from the `dev` worktree (`.claude/worktrees/dev`).
The second release (data skepticism, report omission, flagging rework; `8f9842b`) went live on 2026-12-11; the goal now is its follow-through, then the post-launch backlog.
Other chats report commit IDs by cross-session message (`ListAgents`, `SendMessage`); the coordinator reviews, lands, and tells each owner to merge `dev` back.

## Standing decisions

- The next release ships the data-skepticism fix, report omission and the flagging rework together (user, 2026-10-15 and 2026-10-26; timeline); "learn the normalcies" (item 33) and the alert-email change (backlog §1e) come after it.
- Michael answered the flagging questions on 2026-10-23; his next message carries stakeholder item 36 and the item 26 follow-up.
- Outside-data tools are post-release work, joining the release only if finished and tested in time (user, 2026-10-15).
- `WATER_TYPE` stays `freshwater` (user, 2026-10-15; timeline).
- Land branches on `dev` by squash-merge, one commit per landing; never rewrite pushed history; after each landing the source chat merges `origin/dev` back before its next commit (user, 2026-10-20). If a squash conflicts, check `dev`'s file equals the branch's previous commit before taking the branch's side.
- The user does not review docs landings; the coordinator reviews and lands them (user, 2026-10-21).
- `fix/window-note` is a hotfix cut from the deployed `ddd6292`; never merge `dev` into it (user, 2026-10-21).
- The Mirror runbook is verified at its next real use (report omission or flagging), not by a separate run (user, 2026-10-21).
- Local corpus and cache are rc2's 457-chunk artifacts, pinned in `release/artifacts.sha256` (user, 2026-10-21; timeline).

## State

| Item | State |
|---|---|
| Second release | live 2026-12-11: cer-gilligan `00005-lit`, cer-api `00094-zis`; routing tidied 2026-12-12 (cer-api uses Gilligan's main address); record `records/GILLIGAN_RELEASE_2026-12-11.md` |
| Release follow-through | next: stale test tags, `main` to `8f9842b`, note to Michael (below) |
| Coastal-report slowdown | found 2026-12-12, backlog §3 item 20; fix designed (sliding 24-hour window in `servicingWindows`), not started, needs the user's go-ahead |
| Report-omission server PR | merged into server `develop` 2026-12-02 (PR #14, `bc13f66`) and live in cer-api |
| Mirror stack | all stopped (no listeners on 3100, 5101, 8080, 8010, 2026-12-12); worktree `omit-mirror` on `task/fix-g13-x5` `f13bb9a` (`src` equals `8f9842b`) |
| Corpus pin | `release/artifacts.sha256` holds rc2's hashes (`981c76e`); `LocalVectorAdapter` refuses a cache that differs from the corpus (`79c0f5a`, now live) |
| Slop audit `cloud/slop-audit` `44b0329` | cloud session "AI slop and vibe coding evaluation" (can receive messages, cannot reply); H1, M3, M5 fixed, not reviewed; held findings in `docs/records/2026-10-23-slop-audit-pilot.md` on that branch |
| Outside-data tools `task/tide-tool` `ef044ee` | waiting on the user's station choice and paid replay; handoff `docs/plans/OUTSIDE_DATA_TOOLS_HANDOFF.md` on that branch; merge `dev` in before resuming |
| Reflection course | `reflection` `fad217a`; its own handoff `docs/reflection/HANDOFF.md` |
| Done and recorded elsewhere | docs overhaul (`plans/DOCS_OVERHAUL_HANDOFF.md`), branch propagation, upstream incident (timeline 2026-10-20), flagging rework (`75bbb33`) |

## Waiting on the user

1. **Stale tags**: remove the test tags that no longer serve. The user runs each `gcloud` line with `!`, one at a time, after the coordinator explains it: cer-api `rc1`, `rc3`, `rc3-pair`; cer-gilligan `rc1`. Keep cer-gilligan `rc3` while cer-api `00073-vnb` is a rollback target, and cer-api `rc4` (the live revision's tag). Form: `gcloud run services update-traffic <service> --remove-tags=<tags> --project=conductive-fold-343604 --region=us-central1`.
2. **Coastal-report fix**: "Want me to go ahead with the code change?" (asked 2026-12-12; the user then asked only for the backlog entry). Plan: task branch, sliding window, equality and timing tests, squash to `dev`, deploy cer-gilligan `--no-traffic` with a tag, time one Algalita report, move traffic. Recommended: yes, this week.
3. **`docs/firestore-testing-plan`**: "Keep or archive `docs/firestore-testing-plan`, now at `docs/plans/GILLIGAN_FIRESTORE_AND_TESTING_PLAN.md` on its branch." Options: (a) land it as a plan, (b) archive it with a tag and an `ARCHIVED.md` row. Recommended: archive, after comparing it with `runbooks/MIRROR_RUNBOOK.md`.
4. **Tide tool**: station choice (nearest station or NOAA reference station) and approval of the paid replay (about $0.40-0.55).
5. **`dashboard-rc2` fixes**: uncommitted logout-reload and tide idLabel fixes in `~/code/work/clean-earth-rovers/worktrees/dashboard-rc2` (`git -C ... status --short`). Recommended: commit to a new branch cut from `local`, push only on consent.
6. **Data-skepticism items**: "The misread daily-cycle timing (2) and the skipped conductivity zeros (5a): these can wait until after the release." Now after the release.
7. **Post-launch order**: "the unguarded user-update routes are a live production security hole in the server, and I'd put them first."
8. **Chats to close**: cer-demo-1a and cer-demo-f8 (duplicate reflection chats), `report editing`, the hygiene and propagation (cer-demo-53) chats; `git branch -D task/swell-rule` if the swell rule stays dropped.

## Waiting on Michael

- Nothing blocking. Send when the tags are removed: "Routing is tidied: cer-api now reaches Gilligan through its main address, and Gilligan's main address serves the new revision. No visible change; rollback targets are cer-gilligan 00004-r5q and cer-api 00073-vnb (not 00088-zem, which has the old mail password)."
- His next message carries stakeholder item 36 and the item 26 follow-up.

## Next step

1. Read the background log watch if this session started one, or rerun it: errors and 5xx on `cer-api-00094-zis` and `cer-gilligan-00005-lit` since 2026-12-12T04:35Z, and Gilligan requests whose URL contains `rc3---` (expect none): `gcloud logging read '(resource.labels.service_name="cer-gilligan" OR resource.labels.service_name="cer-api") AND timestamp>="2026-12-12T04:35:00Z" AND (severity>=ERROR OR httpRequest.status>=500)' --project=conductive-fold-343604 --limit=20`.
2. Walk the user through "Waiting on the user" 1 (tags), re-reading traffic after each command.
3. Move cer-demo `main` to `8f9842b` (fast-forward if `git merge-base --is-ancestor fcf6343 8f9842b`; otherwise ask), per `git-plan`; then send Michael the note above.
4. Ask "Waiting on the user" 2; if yes, cut `task/coastal-qc-window` from `dev` and follow its plan (benchmark: `/tmp` scratch script timing `qcReadings` on synthetic coastal rows with `valid: true`; 16,000 rows took 26.7 s on `8f9842b`).
5. Run `ListAgents`, land reported commits by squash after review; next `cloud/slop-audit`.
6. Order the post-launch backlog with the user (item 7 first).

## Facts, with their sources

- Every active branch contains `dev` `feec091`: `git merge-base --is-ancestor feec091 origin/<branch>`; `fix/window-note` does not, on purpose.
- No tracked file under `docs/migration/`: `git ls-files docs/migration` prints nothing; the main checkout keeps the user's three untracked `*_EXPLAINED.html`/`REPORT_EDITING_OPTIONS.html` there.
- Local corpus and cache match the pin: `sha256sum -c release/artifacts.sha256` in the main checkout; 457 chunks (`chunkCount` in `data/embeddings/cache.json`); the pre-rc2 446-chunk pair is backed up in `data/pre-rc2-446/` (ignored).
- Remote branches: `git ls-remote --heads origin` gives `main`, `dev`, `reflection`, `docs/cleanup`, `docs/firestore-testing-plan`, `fix/window-note`, `task/flagging-share-window`, `task/swell-rule`, `task/tide-tool`.
- Mirror ports: `ss -ltnp | grep -E ':(3100|5101|8080|8010) '` (empty 2026-12-12).
- Session spend 2026-11-27 to 2026-12-12 (coordinator): about $0.40 of questions (release record "Test results"); production reads announced each time; production writes only by the user (deploys, traffic, test users) or Michael.
- Live traffic: `gcloud run services describe <service> --project=conductive-fold-343604 --region=us-central1 --format=json | jq '.status.traffic[] | select(.percent>0)'`.

## Do not touch

- Other chats' branches (`task/flagging-share-window`, `task/tide-tool`, `reflection`, `docs/firestore-testing-plan`), except to land them on request; `fix/window-note` never gets `dev` merged in.
- The upstream repositories beyond branch `local`: no merges, every push needs the user's approval of the exact command, and pushed branches are permanent.
- Paid runs and deploys without approval; the device API is production; the user runs every `gcloud` write; never remove cer-gilligan `rc3` while cer-api `00073-vnb` is a rollback target.
- The user's untracked files in the main checkout.
