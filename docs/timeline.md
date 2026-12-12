# Clean Earth RAG — Implementation Timeline

A phased plan for building the Clean Earth RAG assistant on the **Node/Express + Firestore** stack.
Durations are relative sizing, not calendar promises. **Decision gates (◆)** must be resolved before
the work downstream of them starts.

This is the successor to the original migration timeline. The single biggest change: the target-stack
gate (◆G1) is now **resolved** — see below — which re-anchors every phase that depended on it.

> **Current state and next steps: [`STATUS.md`](STATUS.md).** It is rewritten at the end of every
> session. This file records phases, gates and decisions.

Companion docs: [`SPECS.md`](SPECS.md) (what's built today), [`reference/CONVENTIONS.md`](reference/CONVENTIONS.md)
(coding conventions), [`reference/MIGRATION_SPEC.md`](reference/MIGRATION_SPEC.md) (legacy FastAPI
behavior being ported), [`RETRIEVAL_BAKEOFF.md`](RETRIEVAL_BAKEOFF.md) (the Phase N2 direct-feed vs
RAG experiment design), [`EVAL_REBUILD.md`](EVAL_REBUILD.md) (the eval rebuild and its question set),
`report/…report-template.pdf` (the report template a later phase builds toward).

> The previous planning docs `BACKLOG.md` and `data-access-findings.md` were retired during the
> stack conversion. Their still-relevant items are folded into the phases below; the legacy system's
> behavior is preserved in `MIGRATION_SPEC.md`.

---

## Where we are now

> **Since 2026-09-17 the driving track is the Gilligan release** - replacing the dashboard's assistant
> with this service. Its roadmap (R1-R3) and decisions D1-D12 are in
> [`reference/GILLIGAN_TARGET_ARCHITECTURE.md`](reference/GILLIGAN_TARGET_ARCHITECTURE.md); the phases
> below remain the record of how the service was built.

**◆ G1 — Target stack & data store: RESOLVED → Option C (full migration to Node/Express + Firestore).**

The original timeline held three options: (A) run the FastAPI/pgvector demo as-is, (B) hybrid — keep
the Python RAG core, swap only the sensor source, (C) full port to Node/Express + Firestore. **C was
chosen and is underway.** This closes the largest gate and unblocks the phases below; it also means
retrieval must be re-implemented off pgvector (new gate ◆G7).

**New track: the retrieval strategy is now an experiment, not an assumption — and the driver is
cost.** The two strategies have structurally different cost shapes (direct-feed: large flat
per-request input, zero fixed cost; RAG: small per-request input, but corpus embedding + index
storage + re-embedding on every corpus change), and which is cheaper at our query volume can't be
reasoned out — it has to be measured. So Phase N2 measures a **direct-feeding brain** (put the source
text in the prompt) against a **RAG brain** (embed → search → inject top matches), prices both, and
lets the numbers close ◆G7. Full design in [`RETRIEVAL_BAKEOFF.md`](RETRIEVAL_BAKEOFF.md).

Two things to keep straight about this track:

- It deliberately restored a **dev-only** pgvector sidecar as the legacy-parity baseline — a measuring
  stick, not a reversal of ◆G1. It never entered the deployed path.
  **Executed as archival on 2026-08-19** — the *evidence* (transcripts, scores, the `pgvector-rag`
  cost scenario) is what makes ◆G7 auditable later and stays; the *runtime code* (adapter, seeder,
  schema, compose file, the `pg` dependency) is what costs upkeep and went, to
  `archive/pgvector-rag/` at its original paths.
  **This happened ahead of ◆G7 by decision.** (◆G7 split on 2026-08-26; see ◆G7 below.) It was
  safe to do early *because* of the
  split above: grading, `npm run cost` and `npm run grade:packet` all read captured evidence, none of
  them the arm's code. The price paid is that the arm **cannot be re-run or re-captured** without
  restoring it from the archive — so if grading ever demands a fresh `pgvector-rag` capture, that
  restore is the first step. Any re-capture must still re-run every arm it is compared against — not
  because the prompt is pinned (it no longer is), but because arms are only comparable when captured
  under the same prompt, model and fixtures. Phase 4 of `EVAL_REBUILD.md` captures every arm fresh
  against the gold-context ceiling for exactly that reason.
- **It was built and swept, then superseded.** The arms were captured on `gpt-oss-20b`, a
  placeholder model, against a fixture set archived on 2026-09-01. The rebuilt eval
  ([`EVAL_REBUILD.md`](EVAL_REBUILD.md)) re-measured retrieval on the new set, and launch retrieval
  was settled on 2026-09-27: `local-vector` k=20 with both query rewrites, no reranker (decision
  table in "Eval rebuild — 2026-09-01" below).

### Corpus scoped to what the DataPod measures (2026-07-29)

The sensor reads six parameters: temperature, DO, ORP, conductivity, pH, turbidity. Six documents
covering analytes it **cannot** detect were moved to `documents/_excluded/` — EPA aquatic-life
criteria (metals/pesticides, and structurally shredded by its own table markup), recreational water
criteria (pathogens), nutrient criteria (N/P), plus two superseded DO references. Two of those were
worse than useless: the system prompt already refuses pathogen and non-measured-pollutant questions,
so retrieving them can only pull an answer toward material the bot must decline.

Added in their place, from the operator: `water-quality-metrics-source-of-truth.pdf` (all six
parameters, per-water-type baseline ranges, a pollution-event signature matrix, and sensor
data-quality caveats) and four Atlas Scientific probe datasheets (EC, ORP, pH, DO). These close the
turbidity-unit question, give **ORP its only coverage** in the corpus, and supply the grounding N6's
faulty-data/recalibration feature needed.

Corpus: 9 documents / ~340K tokens → **8 documents / ~179K tokens**. Still far larger than any
context window, so the N2 comparison remains meaningful — had it fit, direct-feed would win by
default and RAG would be moot.

> Those are the 2026-07-29 figures and are kept because they are what the N2 sweep ran against.
> The corpus was expanded on 2026-08-21 to 18 documents / ~1.25M chars / 558 chunks, then
> **trimmed on 2026-08-24 to 15 documents / 851,891 chars / 393 chunks** — three documents were cut
> after each was scanned for numeric criteria on the six parameters and all three returned zero.
> Current numbers in "Cross-cutting: data requirements" §4 and
> [`../documents/README.md`](../documents/README.md).

### Completed (migration groundwork)

- **Conventions reverse-engineered** from the sibling repos (`clean-earth-rovers-server`,
  `user-dashboard`) and reconciled into a single canonical [`CONVENTIONS.md`](reference/CONVENTIONS.md),
  with every cross-repo disagreement flagged and a recommendation given.
- **Legacy behavior captured** in [`MIGRATION_SPEC.md`](reference/MIGRATION_SPEC.md) so no logic is
  lost when the Python source is removed.
- **Service skeleton scaffolded** (see [`SPECS.md`](SPECS.md)): TypeScript + Express + Firestore
  bootstrap, centralized config loading/validation, memoized Firestore client, central error handling,
  tagged logging, `/health`, and an integration test. **Boots cleanly and passes the health check.**
- **Repo converted:** FastAPI/Postgres source, the Postgres `docker-compose`, and stale planning docs
  removed; README rewritten as a runbook.

---

## Confirmed decisions (carried forward, still in force)

- **Data:** the **live device API**, all six metrics (DO, ORP, pH, conductivity, temperature,
  turbidity), since ◆G8 resolved and N3 landed. The synthetic 766-row CSV this line used to describe
  is retired — it was never ported to Firestore and nothing reads it.
  *0 is a valid reading for turbidity and ORP — never flag 0 as erroneous for those.*
- **Sensor access:** **backend-mediated tool call** — `query_sensor_data` fetches data (user token
  forwarded), so the LLM queries on demand.
- **LLM:** Fireworks (OpenAI-compatible), model id **from config, never inlined** (serverless catalogue
  rotates). `.env.example` ships `accounts/fireworks/models/gpt-oss-120b`, the settled production
  generator (`EVAL_REBUILD.md` §1); embeddings
  `nomic-ai/nomic-embed-text-v1.5` (768-dim).
- **Deployment:** local/demo for now; **Cloud Run** is the promotion target (per conventions §13).
- **Upstream development (revised 2026-09-21, supersedes D1's sandbox):** the two upstream repositories are writable on branch `local` only, cleaned of the committed malware;
  nothing is pushed without explicit consent. The local stack that replaces the sandbox is [`runbooks/LOCAL_STACK.md`](runbooks/LOCAL_STACK.md).
- **Report:** template-based, six fixed sections, no visualizations in v1. **Compute vs. narrate** —
  every number/flag/status is computed deterministically in code; the LLM only narrates pre-computed
  facts.

---

## Phase N1 — Retrieval interface + chat spine (stub-backed) `✅ COMPLETE`
*Goal: a working `POST /chat` end to end on the new stack, before any real retrieval exists. Defines
the seam everything downstream plugs into.*

- **Define the retrieval interface first.** `Chunk = { id, text, source, score? }`;
  `getContext(query, opts?) => Promise<Chunk[]>`.
- **Adapter registry** mapping a mode name → implementation; selected via `config.DEFAULT_RETRIEVAL`.
- **Stub adapter** returning fixed fake chunks, so the whole chat path is testable with zero
  infrastructure.
- **`POST /chat`** — accepts `{ query, retrieval? }`. Selects the adapter from `config.DEFAULT_RETRIEVAL`;
  the request's `retrieval` override is honored **only when `config.DEBUG_RETRIEVAL` is true**, else ignored.
- **Prompt assembly** — static content first (system instructions, then document context), dynamic
  content (the user question) last. This ordering is required for Fireworks prompt caching — do not
  interleave.
- **Fireworks call** — OpenAI-compatible SDK at `https://api.fireworks.ai/inference/v1`; model id from
  config; set the `user` field per request for serverless cache affinity; `max_tokens` generous
  (gpt-oss emits reasoning tokens before visible output and truncates to empty if starved).
- **Streaming response.**

*Exit: **met.** The service answers `POST /api/v1/chat` end to end against the stub adapter, with
adapter selection and the debug-override rule enforced, in both JSON and SSE. 65 tests, none of which
touch the network. Verified live against Fireworks — including the ported refusal behavior. See
[`SPECS.md`](SPECS.md) §10.*

> **Delivered in five checkpoints** (C1–C5, the working shorthand for testable slices within a phase):
> C1 retrieval interface + registry + stub adapter · C2 `POST /api/v1/chat` · C3 system prompt +
> static-first assembly · C4 Fireworks call · C5 SSE streaming.

> The registry + `DEBUG_RETRIEVAL` override are also the **bake-off harness**: N2 compares strategies
> by swapping one request field on the same running server. Build the seam cleanly here and N2 costs
> no rework.

**Retrieval runs up front, not as a tool — and `search_documents` is gone.** The legacy service
exposed retrieval as a tool and let the model decide whether and when to search
(`MIGRATION_SPEC.md` §3–4.3). Here retrieval runs before the LLM call and the text arrives as
context. Two reasons:

- **It is what makes N2 measurable.** If the model chose when to retrieve, each arm would get a
  different number of retrievals per question depending on how the model behaved that run — you would
  be measuring tool-calling behavior, not the retrieval strategy.
- **Direct-feed has no tool-shaped equivalent.** "Put the corpus in the prompt" cannot be expressed
  as a function the model calls.

The cost is real and is **not** a free win: the model gets one shot at the query as asked and cannot
search, read, then search again the way the legacy loop could. Multi-part questions are the likely
casualty. That trade-off is ◆G11.

---

## Phase N2 — Retrieval bake-off: direct-feed vs RAG
*Goal: replace the stub with real document context — and decide **how** by measuring **what each
method costs**, not by arguing. Full experiment design:
[`RETRIEVAL_BAKEOFF.md`](RETRIEVAL_BAKEOFF.md).*

> **2026-08-26 — ◆G7 is split, and the retrieval half is decided.** Both gate tiers ran to
> completion. **Every arm failed the §8a quality floor** — best correctness 1.08/2 against a 1.30
> floor, best groundedness 53.4% of turns carrying an unsupported claim against a 2% ceiling — and
> §8a pre-committed to what happens then: record it, fix the system, re-run, and **do not move the
> floor.** The floor has not moved.
>
> The problem that forced a decision is that §8a's remedy was unreachable from inside §8a. Fixing a
> systemic quality defect means changing the system prompt; the system prompt is a pinned control
> until ◆G7 closes; ◆G7 cannot close while the floor is unmet. The gate blocked its own remedy.
>
> **Decision: split ◆G7.** The reasoning, and why it is not a loophole:
>
> - **The quality failures do not discriminate between arms.** Correctness spans 0.86–1.08 across
>   the three survivors and groundedness 53.4–58.6%; the *spread* between arms is far smaller than
>   the *distance* from either bar. A failure common to every arm is not evidence about retrieval
>   strategy, and ◆G7 asks which retrieval strategy ships.
> - **That question does have an answer in this data.** `firestore-direct` — a fixed 5-document
>   slice, no ranking, no vector search — wins correctness outright and takes 8 of 11 classes, at
>   cost within $26/year of the best hybrid at 10k requests/month. Retrieval sophistication ran
>   *opposite* to answer quality.
> - **So the retrieval half closes on the evidence, and the floor is re-filed where it belongs** —
>   as a **system-level deploy blocker**, carrying §8a's thresholds forward verbatim onto whatever
>   prompt and model configuration follows. Nothing ships below it. What changes is which gate owns
>   it, not what it demands.
>
> **The price of the split, accepted knowingly:** the arm comparison is now dated evidence. The
> prompt is unpinned, and the first thing that will happen is a prompt change to attack
> groundedness — which invalidates every captured arm. A passing groundedness number on a changed
> prompt does **not** retroactively confirm `firestore-direct`; that has to be re-earned by
> re-capturing. The alternative was to spend the remaining time protecting a comparison the data
> had already made while the defect that actually blocks shipping went untouched.
>
> Recorded in [`RETRIEVAL_BAKEOFF.md`](RETRIEVAL_BAKEOFF.md) §8c and
> `RETRIEVAL_COMPARISON.md` §7.1a (archived, `eval-docs-archive-2026-09-15`). **Two N5/N-series items unblock
> immediately:** system-prompt personality, and ◆G11's `search_documents`-as-a-tool question.
>
> **Two caveats to carry forward, both about the grading instrument rather than the result.**
> First, the judge's *count* dimensions do not reproduce — re-judging at temperature 0 moved 11 of
> 36 groundedness verdicts — while correctness is deterministic (36/36 and 30/30 across repeated
> runs). So no argument may rest on per-arm *differences* in the groundedness column; the gross
> conclusions survive, since a judge that noisy still cannot turn 53% into 2%.
>
> Second, and more actionable: **the human grading sample is stale for `firestore-vector`.** That
> arm was re-captured 2026-08-26 after the human graded it, so 12 of 36 human rows describe answers
> that no longer exist, and `--calibrate` cannot detect it. Scored over all 36 rows the refusal fix
> looks like a regression (kappa 0.87 → 0.83); scored over the 24 valid rows it is a clear
> improvement (0.81 → **0.94**). **The join was made self-checking on 2026-08-27**:
> `--calibrate` compares the packet's answer to the transcript and excludes rows the arm has
> outgrown. Doing so raised every dimension — correctness 0.83 → 0.87, ungrounded 0.33 → 0.57,
> citations 0.17 → 0.44 — so the judge was always better than the report claimed. What is left is
> data: `firestore-vector` contributes no human rows until it is re-graded
> (`RETRIEVAL_COMPARISON.md` §6.4a).
>
> **Status 2026-08-17, revised 2026-08-25 — built and swept, blocked on re-capture then grading.**
> All three arms are implemented,
> seeded and captured (168 transcripts, cold + warm, 28 of 30 fixtures, zero failed turns). Fireworks
> pricing was recorded 2026-08-03 and the cost model runs on measured sweep means (`npm run cost`).
> The one input still owed from outside the code is **projected requests/month**, without which the
> break-even curve has no operating point to read off.
>
> **What remains, revised 2026-08-25: re-capture, then machine-checked gates, then judgement.**
> It was "grading, not building"; it is now partly building again, because the evidence went stale.
> [`RETRIEVAL_BAKEOFF.md`](RETRIEVAL_BAKEOFF.md) §8b is the amendment and carries the detail. In
> short:
>
> - **Most of the captured packet no longer grades the live system.** `firestore-direct`'s
>   transcripts survive — its ◆G9 slice is unchanged at 37,660 chars — but `firestore-vector`'s
>   were captured retrieving over 305 chunks of an 8-document corpus that is gone, `pgvector-rag`
>   is archived, and the four arms added 2026-08-24/25 have never been swept at all. **The 30
>   fixtures themselves are fine**: every filename they name still resolves.
> - **Three of §8a's five gates are mechanically decidable** — fabricated figures, refusal
>   integrity, citation validity — and those are exactly the three §8a makes *absolute*. They run
>   first and eliminate.
> - **The two judgement gates stay in the floor unchanged**, satisfied by the LLM judge §7b already
>   specifies, run only on Tier-1 survivors.
> - `eval/grading/warm/scores.csv` holds 36 of 174 rows from the 6-fixture calibration sample.
>   Those rows are kept as the human sample the judge calibrates against, not as the pass itself.
>
> **No threshold moved.** What changed is the order, the instrument, and which evidence counts.
>
> **2026-08-24/25 — retrieval is now measurable offline, and ◆G7 is no closer.** An
> LLM-free harness (`npm run retrieval:eval`, [`RETRIEVAL_EVAL.md`](RETRIEVAL_EVAL.md)) scores
> adapters against 99 labelled queries / 259 chunk-level labels in about ten seconds, and four new
> arms were built on it — `local-vector`, `local-hybrid`, `hybrid-slice-vector`,
> `hybrid-slice-lexvec`. Best recall moved 74.9% → **81.8%**, best MRR 0.551 → **0.623**.
> **None of that touches this gate.** Every pre-registered target in
> [`RETRIEVAL_BAKEOFF.md`](RETRIEVAL_BAKEOFF.md) §8a is *answer* quality — fabricated figures,
> refusal integrity, citation validity, per-class correctness — and recall/MRR/nDCG appear in none
> of them. They are diagnostics. Grading is still the only thing that closes ◆G7, and it is still
> at 36 of 174 rows. Read §3's 20.2% floor before quoting any recall number: the `stub` adapter
> scores 20.2% while retrieving nothing at all.
>
> **2026-08-19: `pgvector-rag`'s runtime code archived** to `archive/pgvector-rag/`, ahead of ◆G7
> and by decision — the gate did **not** close. Nothing grading needs was touched: the 56
> transcripts, `eval/grading/warm/KEY.json`, the arm's cost scenario and its row in
> `scripts/gradePacket.ts` are all live, so `npm run grade:packet` and `npm run cost` still cover
> three arms.

**◆ G7 — Retrieval store & method (the pgvector replacement gate). Resolved *by* this phase**, not
before it. Each candidate becomes an adapter behind the N1 interface and is graded on the same eval
set; the winner closes the gate.

| arm | what it does | infra |
|---|---|---|
| `firestore-direct` ✅ built | **Direct feed** — read the corpus slice from Firestore, put it in the prompt whole. No embedding, no ranking, no top-k, structurally no retrieval miss. | none |
| `pgvector-rag` ✅ built, swept, **archived 2026-08-19** | **Legacy-parity RAG** — hybrid dense + Postgres full-text fused with RRF, exactly `MIGRATION_SPEC.md` §7 (with the §4a lexical caveat). Graded from its captured transcripts; the code is in `archive/pgvector-rag/` and the mode is no longer selectable. | Postgres+pgvector sidecar, **dev-only**, archived ahead of G7 |
| `firestore-vector` ✅ built | RAG on Firestore native `findNearest`, dense-only unless a lexical path is built | Firestore vector index |

**The corpus does not fit in context.** 851,891 chars ≈ **213K tokens** across 15 docs since the
2026-08-24 trim (716,603 chars ≈ 179K across 8 docs at the time the arms were swept), so
"direct feed" means a *defined slice*, not everything — see ◆G9. The slice
◆G9 settled on (operator source-of-truth + 4 probe datasheets) measures **~9.4K tokens**, 11,023
prompt tokens as actually sent. Confirm the configured model's real context limit before changing it;
the serverless catalogue rotates.

**Lexical arm is a distinct sub-problem** for the Firestore RAG arm: the legacy retrieval was hybrid
dense + BM25 fused with RRF, and **Firestore has no full-text search**. Either go dense-only and
accept the acronym/exact-token weakness the hybrid was built to fix, or add a lexical path (keyword-token
field + array-contains, or an external text-search service). A pure-vector rebuild changes results —
and the eval set includes acronym queries precisely to expose that.

Build work in this phase:

- **`firestore-direct` adapter** — corpus slice → prompt, in stable document order, behind the N1
  `getContext` interface. Cheapest arm to stand up; build it first.
- **Fireworks embedding adapter** for the RAG arms, preserving the nomic `search_query:` /
  `search_document:` task prefixes (dropping them degrades quality).
- **Ingestion → Firestore** (port of `MIGRATION_SPEC.md` §5): documents → chunks → embeddings;
  preserve chunking (3200 chars / 400 overlap), the quality filter, and OCR for the one scanned PDF.
  Idempotent by filename. Direct-feed needs the document text but not the embeddings.
- **`pgvector-rag` sidecar** — `docker-compose.bakeoff.yml`, never in the deployed image. ✅ built and
  swept; archived 2026-08-19 to `archive/pgvector-rag/`.
- **Eval fixtures** — ✅ **done**: 30 conversations / 62 turns in `eval/fixtures/`, with per-turn
  rubrics, committed before any arm runs. Spec: `EVAL_FIXTURES.md` (archived, `eval-docs-archive-2026-09-15`).
- **Eval harness (programmatic)** — ✅ **done**: `npm run bakeoff`. Replays the fixed **multi-turn conversations** over
  HTTP against each arm in a set order, and saves full transcripts: responses, **the exact context
  supplied to the model** (without it groundedness can't be graded), tool calls, cached/uncached token
  split, TTFT and wall time, plus arm/model/temperature/git-SHA. Temperature pinned to 0; cold and
  warm passes kept separate.
- **Human testing harness (frontend)** — an arm selector in the existing `frontend/index.html`, so
  non-technical testers can exercise the arms in a browser. **Blind by default** (arms shown as
  A/B/C, shuffled per session) because a visible arm name destroys blind grading; a labeled mode
  exists for debugging and its transcripts are tagged as non-eval. Sessions capture to the same
  transcript shape as the runner. Needs `GET /api/v1/retrieval/modes`, gated on `DEBUG_RETRIEVAL`.
  Seeded sessions (tester asks fixture questions) feed the human calibration sample; roaming
  sessions are for discovering missing question classes, which become new fixtures for the *next*
  sweep, never scores in this one. **Not** the N7 Next.js page — this is the throwaway demo UI.
- ~~**An automated §8a gate checker**~~ **— built 2026-08-25**, `npm run gate:check`
  (`src/eval/gates/`). A deterministic pass over saved transcripts deciding the three hard gates:
  no numeric literal in an answer that is absent from its grounding, the pinned `REFUSAL_SENTENCE`
  present on every turn whose rubric demands a refusal, and every `【N†Lx-Ly】` marker resolving to
  context that was actually supplied. No LLM, no network, re-runnable after every corpus change —
  the `RETRIEVAL_EVAL.md` method applied one layer up. It gates admission to the paid judging pass
  rather than replacing it. **Two traps it exists to avoid**, both found by running it and recorded
  in [`RETRIEVAL_BAKEOFF.md`](RETRIEVAL_BAKEOFF.md) §8b: an exact string comparison scores a
  *correct* refusal as zero (the model emits U+2011 where the constant has U+002D, and NFKC folds
  it to U+2010, not U+002D), and the grounding a figure may legitimately come from includes the
  **system prompt's operator ranges** and the user's own question, not just the retrieval context.
- **Grading is a separate offline pass** over the saved transcripts, arms stripped and shuffled —
  human, LLM judge, or judge calibrated against a human sample. If a judge grades: different model
  than the one under test, one dimension per call, and the human-agreement rate reported. Runs
  **only on arms that cleared the automated gates** (`RETRIEVAL_BAKEOFF.md` §8b).
- **Cost accounting covers upkeep, not just tokens** — idle/standing cost per arm (direct-feed: $0;
  deployed `pgvector-rag`: an always-on DB instance that likely dominates at our volume), Firestore
  free-tier headroom, index storage, re-embedding on corpus change, and the legacy FastAPI+pgvector
  cost floor as a reference point.
- **Latency and cost ceilings written down before results** — a quality win that blows the budget
  isn't a win, and setting the bar afterward isn't a test.
- **Deliverable: `docs/RETRIEVAL_COMPARISON.md`** — a committed comparison of every retrieval method
  and its output: headline table (cost/answer cold + warm, cache hit rate, **idle $/mo, 12-month
  TCO**, quality, p95), the upkeep breakdown, break-even chart against projected volume, dated prices
  **and quotas**, side-by-side sample conversations (including a case each arm loses), how quality was
  graded and the judge/human agreement rate, and the decision plus what would reverse it. *This report
  is the point of the phase*, and it's re-runnable when prices, the model, the corpus, or traffic change.

**Decision rule: quality gates, cost decides.** Arms below the correctness/groundedness floor are out
regardless of price; among those that clear it, total cost of ownership at our volume wins; latency is
a veto, not a tiebreaker.

*Exit: every selected arm selectable via config and verified; eval set, rubrics, and raw per-question
results committed; **`RETRIEVAL_COMPARISON.md` written**; ◆G7 resolved with the numbers that resolved
it; ◆G9/◆G10 closed; ~~pgvector sidecar removed~~ **done 2026-08-19, ahead of the decision** — the
sidecar, adapter, seeder and `pg` dependency are archived to `archive/pgvector-rag/` and the mode is
unregistered, with the transcripts, grading key and cost scenario retained so the remaining criteria
above are all still reachable. A **split outcome is a legitimate result** —
direct-feed the small authoritative tier, RAG the long manuals — and the adapter registry composes
that without a rewrite.*

---

## Phase N3 — Sensor data on the new stack
*Goal: restore `query_sensor_data` and the backend-mediated real-data path.*

**◆ G8 — RESOLVED → go straight to the device API.** No Firestore port of the CSV. Rationale: it is
the most direct path to wiring this service into the real system, and a synthetic Firestore store
would be work thrown away the moment real data arrives. The data-source abstraction still applies —
one tool, swappable adapters — so a synthetic adapter can still be added later for offline testing if
it proves necessary.

**Full contract, credentials, and the exploration/recording plan:
[`reference/DEVICE_API.md`](reference/DEVICE_API.md)** — written 2026-08-11 from a read-only sweep
of **both** reference repos. It supersedes the dashboard-only table below on three points: the
production base URL (the dashboard proxies server-side, so its own env var is empty in prod),
turbidity's provenance (derived from a raw voltage by a **provisional, uncalibrated** conversion —
see §8, it qualifies a pinned N2 control), and a shifted metric-code table in the backend's
alerting service that must not be ported. **The pod names are in neither repo** — the device list
is runtime-only, so `npm run explore:devices` against the live API is the only way to confirm
"Algalita pod" / "OWC 2026".

The **read-only data layer is built and verified live 2026-08-11** (client, metric decoding,
exploration/recording script, 45 offline tests at that point). The tool loop and the prompt's tool
block were deferred at that stage, because both would have voided the N2 arms; they landed two days
later **behind `SENSOR_TOOL`, default off**, which resolves the objection without re-running an arm
— see the 2026-08-13 status below and `DEVICE_API.md` §10.

**Test pods confirmed:** `Algalita Pod` = `dev:351077454569099` (salt-water, reporting) and
**`Old Woman Creek 2026`** = `dev:351077454567580` (fresh-water, stale since 2026-08-07). Note the
second is *not* named "OWC" anywhere — the acronym matches nothing.

Three findings from the live run that bear on later phases (`DEVICE_API.md` §12):

- **Temperature's unit varies by endpoint** — °F from `/water/last` and `/water/average`, raw °C
  from `/water/period`, with nothing in the payload to say which. Normalized in the decoder.
- **An empty window returns zeros for all six metrics**, not an error — "no data for the last day"
  is otherwise indistinguishable from anoxic water at pH 0. Guarded; this is a hard requirement
  for `query_sensor_data`, since reporting it would be a fabricated figure.
- **The two test pods are different water types**, so `WATER_TYPE` as a global env var cannot serve
  both. Water type must move to per-device metadata — **Phase N4** (◆G3 has since resolved;
  reports read it per device, chat does not yet).
  Separately, Algalita reads **54,100-60,200 µS/cm against a stated saltwater range of
  40,000-50,000** — an operator question, not a code fix.

**Contract, confirmed by reading `../user-dashboard` (read-only):**

| item | value | source |
|---|---|---|
| Base URL | `NEXT_PUBLIC_API_BASE_URL` + **`/api/v1`**; dev default `http://localhost:5001` | `services/axios.config.js` |
| Auth | `Authorization: Bearer <jwt>`; the dashboard reads it from `localStorage.token` | `axios.config.js` interceptor |
| Token source | `POST /users/login` → `accessToken` \| `access_token` \| `token` | `services/auth.ts` |
| Endpoints | `/devices`, `/water/last/{device}`, `/water/average/{duration}/{unit}`, `/water/period/{duration}/{unit}`, `/water/chart/{duration}/{unit}/{metric}/{tz}`, `/water/tides/{device}/{start}/{end}`, `/water/export/csv/{device}` | `services/device-data.js` |
| Metric codes | pH **99**, ORP **98**, DO **97**, conductivity **100**, temperature **102**, **turbidity 72** | `MetricsDictionary` |
| 401 handling | dashboard clears the token and redirects to login — this service must surface expiry, not retry blindly | `axios.config.js` |

- **Device-API adapter:** call `/water/*` + `/devices`, forwarding the caller's bearer JWT. Decode the
  numeric metric keys via the mapping above.
- Reproduce the aggregations (min/max/mean/median/latest/raw), natural-language time-range parsing,
  and the **reference-time = latest reading** rule (`MIGRATION_SPEC.md` §8) on top of whatever the API
  returns — the endpoints are period/average shaped, so some aggregation stays local.
- **Still unknown, revised 2026-08-11:** ~~the deployed base URL~~ — **resolved**,
  `https://cer-api-98242557946.us-central1.run.app/api/v1`. ~~a QA mirror~~ — **there is none**;
  "qa" selects a different Firestore database on the same deployment, so any live call reads
  production. What remains: **a working token** — the one item that still needs a person, see
  [`reference/DEVICE_API.md`](reference/DEVICE_API.md) §5 — and the **exact response body of each
  `/water/*` endpoint**, which `npm run explore:devices` records the moment a token exists.

**Also lands here: the tool-calling orchestration loop** (`MIGRATION_SPEC.md` §3), deferred from N1.
N1 makes a single LLM call with no tools; the legacy loop — up to `MAX_TOOL_ROUNDS = 5` tool-enabled
rounds plus one forced text-only round, tool dispatch, `role:"tool"` messages keyed by
`tool_call_id`, and the round-cap fallback — has to come back before any tool is usable. N5's
"raise the tool-round cap" item depends on this existing first.

**Status 2026-08-13 — built, behind a flag.** `query_sensor_data` and the tool-round loop are
implemented and tested offline against recorded production responses. They are gated on
**`SENSOR_TOOL`, which defaults off**, because the tool block changes the system prompt and the
prompt is a pinned control for the N2 bake-off while ◆G7 is open (`RETRIEVAL_BAKEOFF.md` §4). With
the flag off the prompt is byte-identical to the one all three captured arms ran against — pinned by
a hash in `test/unit/prompt.test.ts` — and no `tools` array is attached to a request. (Since released:
the pin was lifted 2026-08-26 and replaced by the flag-additivity contract in `9d71113`.)

What landed:

| piece | where |
|---|---|
| Tool definition + implementation | `src/tools/querySensorData.ts` |
| Typed programmatic surface for N6 reports | `QuerySensorData.query()` |
| NL time-range parsing, reference-time rule | `src/tools/timeRange.ts` |
| min/max/mean/median/latest/raw | `src/tools/aggregate.ts` |
| Tool-round loop, dispatch, round-cap fallback | `src/services/ChatOrchestrator.ts` |
| Prompt tool block (flag-gated) | `src/prompt/systemPrompt.ts` (`TOOL_BLOCK`) |
| Offline fixtures | `test/fixtures/device-api/` |

Three decisions worth keeping, because they are not obvious from the code:

- **`/water/average` is never called.** Every statistic is computed locally from the raw period
  series. The endpoint returns zeros for all six metrics on an empty window and drops whole rows
  when any single probe faults (`DEVICE_API.md` §12b, §6); computing locally avoids both and makes
  validity per-metric. A test asserts the endpoint stays unused.
- **An empty window returns `value: null`, never `0`**, with `device_last_reported` so the answer
  can be "silent since the 7th" rather than "no data". A fabricated zero is the eval's automatic
  disqualification.
- **Ranges anchor to the device's newest reading, not the wall clock** (`MIGRATION_SPEC.md` §8).
  Old Woman Creek has been silent since 2026-08-07, so a wall-clock "last day" is empty on a pod
  that has a perfectly good last day of data. The anchor is read from one `/water/last` call and
  the period window is then sized once to reach back to the range's start — sizing it from the
  phrase alone fetches short on a stale pod and reports a real statistic over a fraction of the
  window it claims. When `/water/last` gives nothing (it drops readings with no GPS fix), a
  widening probe looks for data the filter hid.

**◆ G11 is still open** and untouched by this: `search_documents` did **not** return as a tool.
Retrieval still runs before the call and arrives as CONTEXT.

### N3 follow-up, 2026-08-16 — capability round two

Live testing found the tool could not express a question a user actually asked. "What is the
earliest reading from the Algalita Pod?" has no `earliest` aggregation, so the model reached for
`raw` — which caps at `RAW_LIMIT` **keeping the newest rows** — and reported the 200th-from-last
row's date, 2026-08-12, as the pod's first reading. The true first reading is 2026-06-13. A real
value, a real timestamp, the wrong question answered.

Added, all inside the `SENSOR_TOOL` gate so the pinned prompt is untouched:

- **`earliest`** — the mirror of `latest`, exact and never truncated.
- **`series`** — epoch-aligned buckets with per-bucket mean/min/max/n, width auto-derived from the
  window's span. Trends stop being arithmetic the model does over possibly-truncated raw rows.
- **`metric: "all"`** — every parameter from one fetched window. One API call instead of six.
- **`truncated_kept`** on `raw`, and **`window_actually_searched`** alongside `time_range_resolved`
  — both because "truncated" and "resolved range" alone let a reader mistake a window boundary for
  a reading.
- **`QuerySensorData.query()`**, the typed path for N6's report generation.

**The sequencing note that was wrong:** an earlier draft said this work should wait for ◆G7. It
should not have. ◆G7 pins the **flag-off** prompt; everything here lives in `TOOL_BLOCK` and the
tool schema, both of which only reach the model when `SENSOR_TOOL=true`. Building behind the flag
was always safe — only *capturing arms* with it on is not.

**Two data-quality findings for the operator, not for us to fix:**

1. **The pod's first-ever reading is a boot artifact** — 2026-06-13T16:17:56Z reports pH 13.578,
   temperature −1809 °F, conductivity 0, DO 34.91 mg/L. **Its error flags are not set**, so it
   survives the fault filter and `earliest` over a full history returns it faithfully. This is
   N6's faulty-data work (a plausibility floor per metric, distinct from the hardware flags).
2. Across a year, 11–17 rows per metric *are* flagged faulted and correctly excluded — so the
   flags work, they just do not catch this.

*Exit: unchanged and still met.*

**N5's "raise the tool-round cap" landed here, early.** `MAX_TOOL_ROUNDS` defaults to **16** (plus
the forced text-only round), not the legacy 5 — `sensor-doc-event-check` asks for six parameters and
then reasons over them, which five rounds cannot fit. The loop serves repeated identical calls from
cache so a stuck model cannot spend the larger budget re-asking one question.

**Still open, deliberately not fixed here:** `WATER_TYPE` is a single global env var, and the two
cleared pods are different water types — one deployment cannot serve both (`DEVICE_API.md` §12c).
The tool *flags* the disagreement in its result rather than silently comparing a saltwater pod
against freshwater limits. Making water type per-device is Phase N4's site/device metadata store and
an input to **◆G3**.

*Exit: `query_sensor_data` answers questions about both cleared pods end to end through
`POST /api/v1/chat`; the orchestration loop handles multi-round calls and the round cap; the two
`sensor-tool` fixtures are runnable with the flag on (30/30). Reached 2026-08-13.*

---

## Phase N4 — Data layer & schema evolution `⟵ was Phase 1`
*Goal: get the data model to where features need it.*

> **Status, partial.** Turbidity is end to end (metric code `72`, decoded, described in chat through
> `get_turbidity_info`, and expressed as clarity bands in the report — now the operator's three bands, Clear/Moderate/Turbid,
> since `f751932` replaced the four provisional ones — `reference/DEVICE_API.md` §8b). The metadata
> this phase wanted a store for turns out to already exist in the **backend's device registry**, so
> nothing new was built to hold it: the report reads `operatingEnvironment` for water-body type and
> `thresholds.min/maxTemperature` for the site baseline, both per device
> (`src/report/buildReportInput.ts`, `src/report/operatorThresholds.ts`, `reference/BACKEND_FIELDS.md`).
> **The chat path is unchanged** — it still reads the single global `WATER_TYPE`. Per-device water
> type in chat is now simply unbuilt, not blocked. ◆G3 resolved on 2026-09-13: the baseline is
> the pod's operator-configured registry threshold, by supervisor direction (decision log below).

- **Add `turbidity` (NTU) end-to-end** — ingestion unit detection and the metric enum. The
  **operator normal-range and system-prompt range block landed early (2026-07-29)** — `0-25 NTU`
  freshwater / `0-10 NTU` saltwater — because the N2 eval could not measure retrieval while the
  prompt still declared turbidity unmeasured. **The range block was deleted on 2026-09-13**; chat
  now describes turbidity through `get_turbidity_info` (decision log below).
- **Encode the "0 is valid" rule** for turbidity *and* ORP into the faulty-data foundation.
- **Site/device metadata store** — coordinates, water-body type, client/contract, per-sensor
  calibration dates (needed for the report header + §5).
- **◆ G3 — Site-baseline definition** — **resolved 2026-09-13**: the report's "Site Baseline" is
  the pod's operator-configured registry threshold, by supervisor direction (see the open-gates
  table). Computing it from historical per-site data remains a possible later refinement.
- **Site baseline + flag logic** — per-site, per-parameter min–max + deterministic Flag
  (Normal/Elevated/Low/Exceedance).

*Exit: 6 metrics queryable end to end; turbidity returns sane values + units; baseline/flag computable.*

---

## Phase N5 — Core behavior & UX quality `⟵ was Phase 2`
*Goal: cheap, high-visibility correctness/polish.*

> **Status: most of the list below has landed.** Markdown rendering + XSS hardening, provenance
> surfacing, the input/response controls, the series chart, `【commentary…】` stripping, the error
> taxonomy and the pod picker are all in the tree (the generated starter prompts were removed 2026-09-15).
> What each stream built is in `SPECS.md` (§10.4, §15a); what remains is porting them to the
> dashboard page rebuilt in R3. The list here is kept as the phase's scope, not as a to-do.

- ~~Raise/remove the tool-round cap~~ **— done early in N3 (2026-08-13).** `MAX_TOOL_ROUNDS`
  defaults to 16 plus the forced text-only round; it was raised with the loop rather than after it,
  because the six-parameter eval fixture cannot run at 5. Still a **hard dependency for reports**;
  re-check the number once a report actually exercises it.
- System-prompt personality (friendly; steers toward water-quality topics). ~~**Blocked by ◆G7**~~
  — **unblocked 2026-08-26** when ◆G7 split and the prompt was unpinned. Note the constraint that
  replaces the old one: the captured arms are archived, so there is no comparison left to
  invalidate — but a prompt edit still invalidates any capture made before it, so prompt changes
  (personality included) should land before the Phase 3 generation-baseline capture, not after.
  Historically: the
  prompt was a pinned control while the bake-off was ungraded, and a personality edit voided all
  three captured arms — which is why this was the one N5 item that could not start.
- Strip `gpt-oss-20b`'s `【commentary…】` markers. **Post-processing on the answer, never a prompt
  instruction**, for the same reason.

### Answer rendering

- **Markdown rendering + XSS hardening** — tables, bold, lists, code. The model's output is untrusted
  input; it is rendered as HTML, so sanitization is part of the feature, not a follow-up.
- **Show retrieved chunks + inline quote citations**; **no public links** to source-of-truth docs.
- **Sensor readings as a compact table** with units and the faulted-sample count, rather than prose
  the model reassembles.
- **Inline chart for `series` results.** The tool already returns epoch-aligned buckets with
  mean/min/max/n — the data is there and currently unused. Distinct from the report's "no
  visualizations in v1" rule, which governs the PDF, not the chat.

### Provenance surfacing

Everything here is already in the response body and invisible to the user today.

- **Render `tool_calls`** — "queried Algalita Pod · last 24h · mean DO". `tool_calls` is the
  diagnostic the runbook tells operators to read; the UI should not make them open DevTools for it.
- **Data-freshness badge.** Ranges anchor to the device's newest reading, not the wall clock, so "the
  last day" on a stale pod means *its* last day. Old Woman Creek has been silent since 2026-08-07 and
  nothing on screen says so.
- **Caveat badges** for what the tool already flags: turbidity provisional/uncalibrated, and the
  `WATER_TYPE`-vs-`operatingEnvironment` mismatch.
- **Refusals styled as intentional**, not as errors. The refusal sentence is a pinned behavior; a
  refusal that renders like a crash reads as a bug and will be reported as one.

### Input & response controls

- Multi-line input (shift+enter, autosize).
- **Starter prompts**, generated from `eval/fixtures/` rather than hand-written — the question set is
  already curated and stays in sync for free.
- **Pod picker + time-range chips**, so a user need not name a device in prose. `SENSOR_DEVICE_LABEL`
  is deliberately unset because guessing between two pods on opposite coasts is unsafe; a picker
  removes the guess instead of defaulting it.
- **Stop generation.** The server already aborts the upstream call on client disconnect via
  `AbortController`; this is mostly a button.
- Copy answer, copy table, regenerate.

### Error UX

- Distinguish **503 no key**, **401 expired token**, **device-API timeout**, and **empty window**.
  Token expiry must be *surfaced*, not blindly retried (`DEVICE_API.md`); the dashboard's own
  interceptor clears and redirects.
- **"Pod silent since Aug 7", never "no data"** — and never `0`. A fabricated zero is the eval's
  automatic disqualification, and the same rule applies to how the UI renders `value: null`.

### Feedback loop

- **Thumbs up/down + optional comment on any answer.** Sized here because it is cheap and because it
  closes the eval loop: a flagged answer converts directly into a new fixture for the next sweep.
- A dedicated "this number looks wrong" path on sensor answers, which is a different failure from a
  bad document answer and should not land in the same bucket.

*Exit: chat renders rich answers with grounded, non-hallucinated, link-free citations; multi-tool
answers complete; every sensor answer shows which pod, which window, and how fresh the data is.*

---

## Phase N6 — New features & report generation `⟵ was Phase 3`
*Goal: the net-new asks, built on the compute/narrate principle.*

> **Status: report generation and the faulty-data foundation are built.** The pipeline is
> `src/report/` (`buildReportInput`, `events`, `patterns`, `referenceRanges`, `operatorThresholds`,
> `narrative`, `renderPdf`, `produceReport`), reached through the `generate_report` tool and
> `POST /api/v1/reports`, and gated on **`REPORT_TOOL`, default off** — the eval harness requires the
> tool flags off on both server and runner so every capture runs the same base prompt, same reason
> `SENSOR_TOOL` is default off (Gilligan runs with it on, D10). Narration is rule-based and makes no
> LLM call, and §4 event detection runs on sensor signals alone (`SPECS.md` §10.7). Still open in this
> phase: document upload/delete, and ◆G4's question of whether external context should feed §4.
>
> **Amended 2026-08-28, after the first 30-day report off live Algalita data** (rendered with
> `npm run report:render`, which drives the pipeline with no server and no LLM). Five decisions
> the report layer now carries, all of them visible in that PDF before they were fixed:
>
> - **Severity no longer escalates alone.** `overallStatus` requires `confidence >= 0.5`
>   (`CONFIDENCE_FLOOR`, types.ts) before a High-severity event can reach "Action Required".
>   Severity is computed from duration only, so a 30%-confidence window already downgraded to
>   "Inconclusive" was putting "Action Required" on the cover and making the recommendations
>   tell the reader to notify an authority.
> - **A window covering ≥80% of the period is a persistent offset, not an event.** It is capped
>   at Moderate and worded as a baseline that may not fit the site — the honest reading of pH
>   averaging 7.00 for 30 days against a seawater 7.8–8.3 range.
> - **Section 2 gains an "Out of range" column** (`outOfRangeShare`): the share of series buckets
>   outside baseline. A flag alone cannot separate one stray reading from a month-long offset,
>   and on this pod it separated ORP at 3% from pH at 100%.
> - **Section 3 reports both excursion directions.** It printed only one, so dissolved oxygen
>   showed its 23.32 mg/L peak and hid the 1.72 mg/L trough.
> - **Section 4 movement clauses name their basis** — bucket-mean peak *and* the period extreme
>   — because the two sections were printing different numbers for the same parameter.
>
> The renderer itself was reworked at the same time (masthead with a status pill, per-parameter
> sparkline with the baseline band shaded, page footers). No new dependency: it is still pdfkit.

- ~~**Faulty / erroneous sensor-data handling**~~ **— built.** Per-metric physical-plausibility
  rails in `src/devices/plausibility.ts` catch the probe rails the hardware's own error flags miss
  (the −1809 °F / pH 13.58 boot artifacts); excluded rows are counted back as
  `excluded_implausible` rather than dropped silently. Operator-entered temperature baselines are
  read and validated in `src/report/operatorThresholds.ts`, which refuses junk registry values
  rather than printing them. Recalibration *guidance* still needs the corpus grounding below.
- ~~**Sensor datasheet into corpus**~~ **— done.** The four Atlas Scientific probe datasheets are
  Tier 1 and in the ◆G9 slice; the EPA field-calibration SOP is Tier 3.
- **Document management** — upload + delete source-of-truth docs with auto-seed on upload.
- **◆ Report generation** to the six-section template. Compute the header/§2/§5 deterministically;
  narrate §1/§3/§6 with the LLM over pre-computed facts; §4 event-detection is compute + narrate.
  Build order: §2 + header → §3 → §5 → §6 → **§4 last** (own spike, gated by G4).
- **◆ G4 — Event-detection context** (carried forward): does §4 run on sensor signals alone, or is
  rainfall/tidal/vessel-activity context fed in manually? Gates §4.
  **New input, 2026-08-20:** the vendor's own product guide states that the *existing* Gilligan
  "uses NOAA historic datasets, and live data from your smart buoy to analyze pollution risks"
  (`reference/DEVICE_API.md` §14c). So the shipped product already answers this gate with "external
  context is fed in" — which makes G4 less a design choice than a question of **what NOAA dataset
  and by what path**. Confirm before designing §4; we knew only that `/water/tides` is a NOAA
  passthrough, and historic-dataset analysis is a larger claim than that.

*Exit: each feature demoable on synthetic data; report generation produces a template-conformant report.*

---

## Phase N7 — Frontend migration & integration `⟵ was Phase 5`
*Goal: replace the existing Gilligan feature with the new bot.*

> **Roadmap R3 landed 2026-09-21** and covers most of the first two bullets below, by a route the
> plan did not anticipate: the dashboard keeps calling `/gilligan/*` and the upstream server relays
> to this service, rather than the dashboard being re-pointed at `/chat`. Decisions D7, D8 and D9
> in [`reference/GILLIGAN_TARGET_ARCHITECTURE.md`](reference/GILLIGAN_TARGET_ARCHITECTURE.md) §7;
> what was built and verified is [`records/GILLIGAN_R3_PORT.md`](records/GILLIGAN_R3_PORT.md).
> Persisted history below is satisfied upstream by the existing Firestore `chats` collection,
> filtered to `assistant: "cer-rag"` (D2), so this service stays stateless about conversations and
> the auth prerequisite is met by the dashboard's JWT rather than by new auth here.

- Build the **Next.js dedicated chatbot page** (replaces the demo's single-file `frontend/index.html`).
- Re-point the dashboard's `services/gilligan.js` from `/gilligan/*` to the new `/chat`; match
  request/response shapes; retire/re-map `askGilligan`/`getChats`/`checkQuota`.
- **◆ G5 responsiveness** (mobile/tablet) gates the UI build. **◆ G6 is resolved (2026-09-14): match
  the dashboard's existing style.** The demo frontend was repainted first so the design is proven
  against real answers before it is ported to React inside the dashboard.

### Persisted chat history

Distinct from the per-request `history` array N1 already accepts. That one is client-supplied,
trimmed to `MAX_HISTORY_MESSAGES`, and forgotten the moment the response is sent — it makes a
conversation coherent, not durable.

> **This is parity, not enhancement (2026-08-20).** The vendor's product guide shows the shipped
> Gilligan with a **persisted chat-history sidebar** listing dated past conversations
> (`reference/DEVICE_API.md` §14c). Replacing that feature without durable history is a visible
> regression for existing users, so this item cannot be deferred out of N7 the way a new feature
> could — it moves with the replacement or the replacement waits.

- **Auth is the hard prerequisite.** There is no authentication in this service today, and a
  conversation cannot be scoped to a person without an identity. It lands here rather than in N5
  because N7 is where the dashboard's JWT arrives — the same token already forwarded for sensor
  calls. Until then, persisted history, per-user quota, and per-user device scoping are all blocked
  on the same thing.
- Firestore conversation store: list, resume, rename, delete, and a `new chat` action.
- Server endpoints for the above; the legacy `getChats` gives the shape to port.
- Export a conversation (markdown). **Share links are deliberately out** — a transcript contains
  customer sensor readings, which `SPECS.md` §18 treats as confidential.
- **Token streaming with tools on.** Today the finished text arrives as one `token` event because the
  loop cannot know a round is the last until it returns without tool calls. Real streaming needs
  incremental `delta.tool_calls` assembly. This is the phase that wants it.

*Exit: chatbot reachable from the dashboard, styled per decision, answering end to end, with
conversations that survive a page reload.*

---

## Phase N8 — Testing & demo `⟵ was Phase 6`
*Goal: provable behavior + presentation material.*

- **Mock conversation set** for testing and demo.
- Extend the test suite for the new metrics, tool-round cap, faulty-data handling, and the report's
  computed layer (the compute/narrate split makes every number testable).
- Walk the acceptance conversations (sensor-only, is-this-normal, definitional, follow-up, precedence,
  out-of-scope refusal) — these *demonstrate*, not build.

*Exit: green test suite + a scripted demo covering each feature.*

---

## Phase N9 — Deployment `⟵ was Phase 7`
*Goal: ship. Local/demo now; **Cloud Run** when promoted.*

- **Now:** local end to end (`npm run dev`, or the Docker image).
- **Later (Cloud Run):** deploy alongside the dashboard/backend; listen on `PORT`/`8080`; secrets from
  env; Firestore via the service's runtime service account.
- Pre-prod hardening: **CORS lockdown**, `/health` extended to a real readiness probe, and the
  **privacy bar** (signed DPA / ZDR with Fireworks) before any real data flows.

---

## Cross-cutting: data requirements

1. **Sensor time-series** — per device, per timestamp: DO, ORP, pH, conductivity, temperature,
   turbidity. **Live since N3**: numeric-keyed from the production API, decoded in
   `src/devices/metrics.ts`. *0 is valid for turbidity and ORP.*
2. **Pod thresholds / site baseline** — per pod, from the device registry (`get_pod_thresholds`),
   read through the backend device API with the caller's token. **Resolved 2026-09-13 (◆G3):** no
   document or system-prompt range is authoritative — the registry threshold is. See ◆G3.
3. **Site/device metadata** — coordinates, water-body type, client/contract, calibration dates.
4. **Reference corpus** — **16 active docs since 2026-09-27** (4 Atlas Scientific probe datasheets,
   the 9-chapter USGS National Field Manual A6 set, 1 EPA field-calibration SOP, the Keyestudio
   KS0414 turbidity sensor page and the CER v2 guidance excerpt); **864,321 chars / 457 chunks**
   (`../documents/README.md`). From 2026-09-13 it was 14 docs, **840,413 chars / 446 chunks** since
   the 2026-09-21 re-OCR (840,327 before it). Was 15 docs / 851,891 chars / 451 chunks before the operator
   source-of-truth document was removed when its ranges were vetoed (see "Eval rebuild" below) — the
   451 figure itself followed the 2026-08-31 alpha-ratio-filter reversal from an original 393 at the
   2026-08-24 trim. No public links. Breakdown, the USGS edition-currency check, and the two ingest
   traps: [`../documents/README.md`](../documents/README.md).
   *Still missing from Tier 1: turbidity and temperature probe datasheets.*
5. **Unit confirmations** — turbidity (NTU vs FNU) before answers quote it as fact.
6. **Auth context** — the user's JWT, forwarded for backend-mediated sensor calls, scoped so the bot
   only sees that user's rovers.

---

## Open gates summary

| Gate | Decision | Status | Blocks |
|---|---|---|---|
| ◆ G1 | Target stack (A/B/C) | **Resolved → C (Node/Express + Firestore)** | — (unblocked all) |
| ◆ G7 | Retrieval strategy: direct-feed vs RAG (and, if RAG, vector method + lexical arm) — **decided on cost**, with quality as a floor | **Split 2026-08-26.** Retrieval half **CLOSED**: `firestore-direct` on the evidence in `RETRIEVAL_COMPARISON.md` §7. Quality floor **re-filed as a system-level deploy blocker**, thresholds carried forward verbatim and still **unmet** (§8c). The system prompt is **unpinned**, which releases N5's personality item and ◆G11. Historical blocker, revised 2026-08-25 (`RETRIEVAL_BAKEOFF.md` §8b): re-capture on the 15-document corpus → automated pass on the three hard gates → LLM judge on the survivors → `RETRIEVAL_COMPARISON.md`. Only `firestore-direct`'s transcripts survived the corpus change. The offline retrieval harness and its four new arms **do not advance this gate** — §8a's targets are all answer-quality and recall/MRR are diagnostics with no target | Phases N2→N6. **No longer blocks pgvector archival** — that was taken ahead of the gate on 2026-08-19 (see "Where we are now"), with the evidence retained so grading is unaffected |
| ◆ G9 | Direct-feed corpus slice | **Resolved → the four probe datasheets only** (`EC_K_1.0_probe.pdf`, `IORP_probe.pdf`, `IpH_probe.pdf`, `Industrial-DO-probe.pdf`), 26,096 chars (~6,524 tokens), 3.1% of the corpus. **Revised 2026-09-13**: the operator source-of-truth document was removed from the slice and the corpus when its ranges were vetoed (see "Eval rebuild" below); the slice no longer carries any document about turbidity or temperature. Earlier, revised 2026-07-29: the original small tier was 83% a structurally shredded criteria table covering pollutants this sensor cannot measure | — |
| ◆ G10 | Third bake-off arm | **Resolved → yes, three arms**: `firestore-direct`, `pgvector-rag`, `firestore-vector`. Also answers whether Firestore's own vector search is good enough if RAG wins | — |
| ◆ G11 | Does `search_documents` return as a **tool** after ◆G7 settles, or is up-front retrieval permanent? A hybrid — up-front retrieval for the first pass, an optional follow-up search tool for multi-part questions — is plausible. Decide **after** N2, so the bake-off measures strategies rather than tool-calling behavior | Open — **cheaper now**: N3 built the loop, so adding it is one entry in `buildToolRegistry` plus a prompt line, not new machinery | multi-part answer quality |
| ◆ G8 | Sensor-data store (Firestore port vs device-API) | **Resolved → device API** (most direct path to the real codebase) | — |
| ◆ G3 | Site-baseline definition (operator range vs. computed) | **Resolved 2026-09-13 → the pod's operator-configured registry threshold**, by supervisor direction (see "Eval rebuild" below). Computing a site baseline from history remains a possible later refinement, not a gate. Earlier, an operator meeting had restated the open question as "pull ranges from the registry, refine per site from history" — decoded, with the prompt-caching and `precedence`-fixture objections re-checked against this resolution, in [`RESPONSIBILITY.md`](records/RESPONSIBILITY.md) | Phase N4 flag logic — unblocked |
| ◆ G4 | Event-detection context source | Open | Phase N6 §4 |
| ◆ G5 | Frontend responsiveness (mobile/tablet) | Open | Phase N7 UI |
| ◆ G6 | Redesign vs. match existing style | **Resolved 2026-09-14 → match the dashboard's light neumorphic style**, dark mode dropped (see "Eval rebuild" decision log) | — |
| — | Turbidity metric **code** | **Resolved → `72`** (from `user-dashboard` `MetricsDictionary`) | — |
| — | Turbidity **unit** (NTU vs FNU) | **Resolved → the fleet reports NTU** (white-light). NTU and FNU are not interchangeable (FNU = infrared), so a pod reporting FNU is not comparable without re-deriving the range. Source: operator source-of-truth §6; unit confirmed by operator 2026-07-29 | — |

---

## Eval rebuild — 2026-09-01

**The evaluation apparatus was rebuilt from scratch, and ◆G7's retrieval half should be treated as
re-opened in substance even though it is recorded above as CLOSED.**

The 2026-08 result did not survive scrutiny for three independent reasons: every capture ran on
`gpt-oss-20b`, a placeholder model being replaced by `gpt-oss-120b`; the arms were compared on a
system where 53–59% of turns carried an ungrounded claim, so the headline "extra chunks dilute"
finding was measured on a model ignoring its grounding instructions half the time; and 27 of the 30
fixtures were answerable from 4.4% of the corpus, with three fixtures carrying the whole
`deep-in-manual` class. The plan, the pre-registered thresholds carried forward verbatim, and the
five wave-1 exit criteria are in **[`EVAL_REBUILD.md`](EVAL_REBUILD.md)**, which is the file a cold
start should read first.

**Whether ◆G7 is formally re-opened and re-closed on new evidence is a Phase 4 decision**, with the
entry to be written here at that point. Until then: **treat every retrieval arm as unranked.**

| decision | date | record |
|---|---|---|
| Corpus re-ingested without the alpha-ratio filter — **393 → 451 chunks** | 2026-08-31 | The filter removed 42 numeric tables (34 of them the `usgs-nfm-a6.2` oxygen-solubility tables) and **zero** chunks of OCR noise, the only thing it exists to catch. All 393 existing content-derived ids survived. `EVAL_REBUILD.md` §2b, `SPECS.md` §"chunking" |
| Chunking parameters **frozen** | 2026-08-31 | Changing any voids every retrieval label; ids are content-derived SHA-256. `EVAL_REBUILD.md` §2b |
| Judge settled: **`deepseek-v4-flash-0731`** | 2026-08-31 | Correctness κ 0.937 on the 24 comparable human rows; the only candidate clearing κ 0.70 on all three dimensions, and cross-family against both the fixture author and the generator. Provisional until Phase 2c re-measures κ. `EVAL_REBUILD.md` §3a |
| Fixture set rebuilt: **46 fixtures / 92 turns**, seven classes | 2026-09-01 | Five of the twelve `EVAL_CLASSES` deliberately unpopulated. `EVAL_REBUILD.md` §2 |
| **Old eval artifacts archived** — 556 files, ~20MB | 2026-09-01 | Tag `eval-archive-2026-09-01`. Covers `eval/{fixtures,fixtures-next,retrieval-labels,transcripts,grading}/`. Breaks `--calibrate` until Phase 2c, deliberately. [`ARCHIVED.md`](ARCHIVED.md) |
| Wave-1 **exit criterion 1 passes** — contamination 22.8% document-level, 11.6% chunk-level, against a < 40% bar | 2026-09-01 | `eval/fixtures-wave1/_CONTAMINATION.md` |
| Phase 2b done: judge repointed | 2026-09-02 | `DEFAULT_JUDGE_MODEL` had still been `gpt-oss-120b`, which had become the production generator — the default judge was set to grade its own output. Guarded by a test that fails if it is put back |
| Alpha-ratio filter defaulted **off** | 2026-09-02 | It defaulted *on* while the sole production caller passed `false` and no test covered the ingest path, so deleting one argument would have silently re-filtered the corpus to 393 chunks with the suite green |
| **Prompt range block deleted**; per-pod thresholds come from the device registry through `get_pod_thresholds`, turbidity interpretation through `get_turbidity_info` | 2026-09-13 | Supervisor directive: the operator source-of-truth document's ranges are vetoed and ranges come from each pod's registry. Two of the block's six numbers had also drifted from the operator material (DO 5–14 mg/L, saltwater conductivity 40,000–50,000 µS/cm). No fallback table — a registry value that fails validation is reported as "no threshold configured". The registry values are operator-set **alert limits**, not ecological ranges, and the tool says so. The veto's open questions are now settled, see the rows below: the document left the corpus, the report's baselines switched to the same registry source, and the `precedence` fixtures were rewritten. `src/prompt/systemPrompt.ts` docstring |
| Source-of-truth document removed from the corpus | 2026-09-13 | Its ranges were woven into every chunk's prose, so partial retrieval could not avoid them (user's choice). Moved to `documents/_excluded/`; archived under tag `corpus-archive-2026-09-13` (`ARCHIVED.md`). Its claim inventory `eval/claims/water-quality-metrics-source-of-truth.json` was deleted. Corpus: 14 documents, 840,327 chars, 446 chunks (was 15 / 851,891 / 451) — exactly the document's 5 chunks were removed, no other chunk id changed. ◆G9 direct-feed slice now the four probe datasheets only, 26,096 chars (~6,524 tokens), 3.1% of the corpus (was 5 documents / 37,660 chars / 4.4%), and no longer covers turbidity or temperature. Claims inventory: 2,177 claims, 1,621 high-specificity, 156 gaps across 446 chunks (`eval/claims/_STATUS.md`) |
| Report baselines switched to registry thresholds; ◆G3 resolved | 2026-09-13 | Temperature, pH, DO, ORP and conductivity baselines now all come from the pod's registry thresholds; `BASELINE_RANGES` and `DO_ABSOLUTE_THRESHOLDS` were deleted. A metric with no usable threshold shows no baseline. When a configured limit sits at the probe's plausibility floor or ceiling, the report adds a blind-spot note that excursions in that direction cannot be detected. `generate_report` returns `baseline_provenance`, replacing `temperature_baseline`. ◆G3 is resolved as "the pod's operator-configured registry threshold" by supervisor direction; computing a site baseline from history remains a possible later refinement, not a gate. Consequence on the 5 pods visible to the configured token: Old Woman Creek 2026's 0-minimums make Hypoxia/Sewage/Acidic-input/Algal-bloom undetectable there, Balboa Yacht Basin Buoy's 27 mg/L DO ceiling makes an algal bloom practically undetectable, and the saltwater pods' 75,000 µS/cm conductivity ceiling desensitises Saltwater intrusion — these are operator-set alert limits, not ecological ranges, and operator review of them is an open follow-up |
| `precedence` class rewritten; wave-1 set now **45 fixtures / 90 turns** | 2026-09-13 | New premise: a range a corpus document describes is background, not the pod's configured limit; with no configured threshold available the assistant says so rather than substituting the document's range. New ids: `precedence-ph-river-range-not-pod-limit`, `precedence-do-hypoxia-qa-trigger-not-pod-limit`, `precedence-turbidity-groundwater-background-not-pod-limit` — three fixtures, down from four. Rubric lines citing the removed document were removed from `refusal-temperature-harm-threshold`, `refusal-how-long-can-it-stay-in`, `crossdoc-warm-week-oxygen-drop`, `deepmanual-do-saturation-ceiling`, `deepmanual-brackish-do-correction`, `refusal-turbidity-sensor-hardware`. Shortfall: no remaining document describes a typical range for ORP, conductivity or temperature. Contamination for the three new fixtures has not been re-measured. Retrieval labels: 45 files, gold-context arm resolves every label at 100% offline |
| Citation marker rendering shipped in the frontend | 2026-09-13 | Markers render as a numbered superscript whose tooltip is the source name; the quote never reaches the DOM; a half-streamed marker is hidden; a marker the model closes with `"}` still renders |
| Smoke capture demonstrates quote-carrying citations, does not measure them | 2026-09-13 | $0.0075 total, `gpt-oss-120b`, gold-context arm, 2–3 turns per run, three runs. Run 1: the model closed every marker with `"}`, so the checker read zero; after adding the closing-bracket rule, markers closed correctly (10/10 across the next two runs); after tightening the quote rule, 4/4 citations in one answer carried a quote — 1 supported, 3 too short (9-character table cells, under the 12-character minimum); one earlier quote joined two passages with an ellipsis; one turn answered in one run and refused in another. The quoted-citation rate is non-zero; this is a smoke check, not a measurement. Phase 2a is in code and demonstrated, not yet measured |
| **Quote-carrying citations** (`EVAL_REBUILD.md` 2a in code): the prompt asks for `【n†"quote"】`, context excerpts are labelled `【n】` | 2026-09-13 | The quote exists for deterministic grading (`checkQuotes`); the interface is to render the marker as a source link and not show the quote text. **Demonstrated by the same-day smoke capture below**, not yet measured. `src/prompt/promptBuilder.ts`, `src/eval/gates/checks.ts` |
| Operator's three turbidity clarity bands adopted | 2026-09-10 | Supplied by the operator on 2026-09-10: `NTU = (3.35 - V) × 300`, which runs inverse (clearer water is a higher voltage). Clear above 2.2 V (NTU below 345), Moderate 0.7-2.2 V (NTU 345-795), Turbid below 0.7 V (NTU above 795). They replace this project's provisional 250 / 600 / 1005 edges, which had no operator backing; ≥1005 NTU stays as an off-scale data-quality flag (input below 0 V), not a band. `f751932`, `src/report/referenceRanges.ts` |
| The turbidity prompt rule stays instrument-agnostic while fixture text is frozen | 2026-09-10 | The operator named two turbidity sensors (Turner, quantitative; Keystudio, qualitative only), but `refusal-turbidity-sensor-hardware` demands the assistant say the corpus cannot identify the instrument. Naming either sensor in the prompt would turn that fixture into a refusal for something answerable, and fixture text is frozen for the Phase 1d review. So the rule says "qualitative only, all pods" and names no hardware until the fixture is unfrozen and revised. Guarded by `test/unit/prompt.test.ts` |
| Roadmap R2 built: guidance catalogue shared by chat and reports; sewage rule follows water type | 2026-09-17 | `src/catalogue/catalogue.json` holds 23 draft entries from source-of-truth v2 and the usable `docs/advice/` drafts, plus five referrals; nothing is approved yet. A report names an event's cause only when an approved explanation matches its type, water and confidence, otherwise it heads the event "Threshold crossing", hides the classification confidence, and selects other entries as `Inconclusive` so a next step cannot imply the cause. `CATALOGUE_PROMPT` (default off, capture caveat) adds the chat block; `CATALOGUE_DRAFTS` (default off) is for supervisor review only. The sewage rule now expects conductivity to fall in marine, brackish and estuarine water and rise in fresh water; the opposite direction scores 0.4 and downgrades to Inconclusive. The `ADVICE_TIER` flag was not built: entries carry a kind and a report slot instead. `SPECS.md` §4b, `reference/GILLIGAN_TARGET_ARCHITECTURE.md` §2d |
| Gilligan release plan: integration shape, hosting, usage limits, content | 2026-09-17 | User decisions for the September 30 dashboard release, with the draft architecture and roadmap: `records/GILLIGAN_PRODUCT_DIRECTION.md`, `reference/GILLIGAN_TARGET_ARCHITECTURE.md`. Event signatures now come from source-of-truth v2 §6 rather than the removed document (`STAKEHOLDER_QUESTIONS.md` item 8); the 38 advice drafts are superseded by a v2-based catalogue awaiting supervisor approval (items 7 and 19) |
| Starter prompts removed | 2026-09-15 | A nice-to-have that tied the frontend to fixture churn: the 2026-09-13 fixture rewrite left the generated file stale and its drift test failing. Deleted `scripts/starterPrompts.ts`, its test, `frontend/starter-prompts.json`, the `starter:prompts` script and the chips in `input.js` |
| ◆G6 resolved: the demo frontend matches the dashboard's Gilligan page; dark mode dropped | 2026-09-14 | User decision after a read-only survey of `user-dashboard`. Tokens copied verbatim from its `globals.css`; surfaces separate by paired shadows, not borders; two-column layout with device, starter prompts and the demo account switcher on the left, where chat history lands once conversations persist. Dark mode was removed because the product has none and the shadow style depends on a light ground. Work Sans and Poppins are now self-hosted (they had been named but never loaded). Order: repaint the vanilla frontend first and verify it end to end, then port to React for the dashboard. The dashboard's own Gilligan page is being replaced, so its defects are not raised; the others are `STAKEHOLDER_QUESTIONS.md` items 13-16 |
| Advice ships in reports first; chat and fixtures after the allowlist is approved | 2026-09-13 | Advice in reports follows supervisor approval of the catalogue. Advice in chat and in fixtures comes after that, and also needs tool results recorded in transcripts (`TranscriptTurn` has no field for them, so the judge would never see the advice's source). `RESPONSIBILITY.md`, `docs/advice/` |
| Dated session handoffs retired for one living `STATUS.md` | 2026-09-13 | Handoffs were only relevant to the next session but accumulated, went stale while still linked as "start here", and collected durable reasoning that code comments then cited. `STATUS.md` is rewritten in place by the `/handoff` skill; durable reasoning goes to `SPECS.md`, `EVAL_REBUILD.md` or this log. The three dated handoffs are under `handoffs-archive-2026-09-13` (`ARCHIVED.md`) |
| Corpus restored from `DOC_META`, not from the sourcing brief | 2026-09-21 | The post-incident rebuild needed 8 corpus PDFs re-sourced, and `CORPUS_SOURCING_BRIEF.md` was written for that job. It was not needed: `DOC_META` in `src/ingestion/corpus.ts` records a `sourceUrl` for every corpus document, all of which still resolve, so the restore was download-and-verify rather than research. The brief's remit is corpus *expansion* (the turbidity gap), which is unchanged. Verified per-document against `documents/README.md`: all 13 non-OCR documents reproduce char-for-char, 806,076 chars, slice 26,096, 446 chunks. The three documents cut on 2026-08-24 were deliberately **not** restored — ingest never reads `_excluded/` and the measurements that justified cutting them are already recorded. `runbooks/LOCAL_STACK.md`, "What git does not carry" |
| Re-OCR accepted with a known 12-chunk-id cost | 2026-09-21 | The OCR cache for the one scanned document died with the machine and is in no backup, so it was regenerated with tesseract 4.1.1 rather than the original 5.3.4 (+86 chars). The alternative was dropping Tier 3 calibration grounding entirely. Cost is bounded and measured: 434 of 446 claim chunk ids still resolve, the 12 that fail are all that document's, and chunk count is unchanged. Closed by **re-resolving** those claims through their `locator` fields, not by re-extraction, which would discard the corrected drift/QAPP gap statement. `EVAL_REBUILD.md` §"What is safe to change later" |
| Gilligan runs with the sensor tools on, and the prompt stops refusing greetings | 2026-09-22 | `SENSOR_TOOL`/`REPORT_TOOL` default off, which is right for the eval harness and wrong for the product: with them off the model is offered no tools at all, so every question about a reading fell through to `REFUSAL_SENTENCE`. A real session refused a two-week turbidity question and "do you have data on any of my pods?" for that reason alone, and R3's end-to-end verification missed it because it ran with `SENSOR_TOOL=false` throughout. Settled as D10 (`reference/GILLIGAN_TARGET_ARCHITECTURE.md`): the release runs `SENSOR_TOOL=true`, `REPORT_TOOL` stays off until R1 returns report bytes. Two behaviour changes land with it: a `list_pods` tool, because the caller-scoped fleet can live neither in the cacheable prompt nor in CONTEXT, and a scope-rule carve-out so a greeting is answered rather than refused. **The prompt edit invalidates captures made before it** and was landed deliberately ahead of the Phase 3 baseline. `records/GILLIGAN_TOOL_ACCESS.md` |
| Reports return bytes, and Gilligan runs with `REPORT_TOOL=true` | 2026-09-22 | R1's report half (Task B). `generate_report` now returns a `report_request` and a `report_period` string instead of a disk URL, and `POST /api/v1/reports` renders the PDF into the response, so the token-hash ownership sidecar and the lost-on-redeploy problem went with the disk. Reports get their own quota dimension because they make no model call. The user then settled D10's open half: the release runs `REPORT_TOOL=true`, with a finite `QUERY_QUOTA_REPORTS`. Two report-model defects were fixed in the same pass: parameters are now tagged diel/tidal/trend from an hourly series, and the two classifications below the confidence floor (saltwater intrusion, industrial) reach the reader as the catalogue's hedged explanations under an unnamed heading, rather than never. The selected pod now reaches the model as a per-request message placed after the cacheable prefix, which leaves eval prompts unchanged. `SPECS.md` §10.7, `reference/GILLIGAN_TARGET_ARCHITECTURE.md` D10 |
| Old-machine work recovered and R2 ported onto `dev` | 2026-09-22 | About 12 unpushed commits from 2026-09-17 to 2026-09-19 were lost in the wipe. They were rebuilt from session transcripts onto `05ef730`, where the 7 R2 suites passed 158/158 as they had originally, and merged into `dev`. The catalogue's flags stay off by default, so the default prompt is unchanged. The turbidity transcriptions went to `documents/_excluded/` to keep the corpus and chunk ids stable. [`ARCHIVED.md`](ARCHIVED.md) |
| Pod access follows organization membership; history only where ownership is known | 2026-09-23 | User decision, closing the per-pod grant design (archived, tag `docs-tier2-archive-2026-09-23`). A user belongs to one organization and sees that organization's pods. A replaced pod's earlier readings are read only when the caller's own `/devices` shows the predecessor in the same organization; anything else is withheld and named. This is what `src/devices/mergeChains.ts` already did, so no code changed. A read-only live call the same day found every visible pod's organization present and `/devices` no longer returning retired predecessors, so all predecessor history is withheld today (`SPECS.md` §10.3c). Whether the three cross-organization merges transferred the site is `STAKEHOLDER_QUESTIONS.md` item 22. |
| Task C preserves answer-local tool evidence and audits citation edits | 2026-09-24 | Implemented and controlled-test verified across three `task/c-provenance` worktrees. Each invocation has a `Tn` handle, retained arguments/result/round/reuse metadata, and a link from the answer; relay storage and reopened history preserve it. Numeric quote markers are corrected only for a unique verbatim excerpt match; original answers, corrections and invalid markers remain auditable before display cleanup. Future capture and grading inputs carry tool evidence; existing transcripts are unchanged. Only tools-only prompt blocks changed, leaving the evaluated general prompt for R4. No production access, paid calls or deployment. Contract: `SPECS.md` section 10.4a; evidence and limits: `TASK_C_VERIFICATION.md` (archived, `docs-archive-2026-10-17b`). |
| September 30 holds with reduced scope; the user deploys | 2026-09-24 | User decision. The release keeps its date and cuts scope rather than slipping: catalogue content ships only if the supervisor approves in time (the user is chasing), otherwise `CATALOGUE_PROMPT` stays off. The user holds owner/editor access to the production Google Cloud project and executes R5 personally, so the runbook's separate upstream-owner and IAM-owner roles collapse to the user. The upstream organization's owners already know about the 2026-09-19 malware incident. |
| R1 remainder starts after Task C lands; its release scope is still open | 2026-09-24 | Task C's edits to `CerRagService.ts`, `GilliganController.ts`, `GilliganService.ts`, `ChatController.ts` and `ChatOrchestrator.ts` overlap R1's, so R1 is cut from the post-Task C heads. Open R1 parts: the `/gilligan/answer` contract (optional under D8), the service identity check (D12), a persistent usage store, and a model-call limiter with 429/503 retry. Image packaging is not an R1 row but blocks deployment: `.dockerignore` excludes `data/`, so the image carries neither the corpus nor the embedding cache. Packaging and the cer-demo side of the identity check touch no Task C file. Which of the rest must ship on September 30 is undecided. |
| Turbidity stays qualitative: 345/795 bands kept, all-zero periods flagged, NTU dropped (provisional) | 2026-09-24 | User decisions in the Task A interview, approved as provisional defaults pending sign-off. (1) The report's 345/795 edges stay: they are exactly the operator's 2.2 V and 0.7 V through `(3.35 - V) × 300`, so the dial's 350/800 is the discrepancy (stakeholder item 14), to fix upstream in `user-dashboard`. (2) A period in which every turbidity reading is 0 is flagged as a possible missing sensor in chat and reports; a lone 0 stays Clear, because `turbVoltToNTU.ts` returns 0 for a missing voltage and the offline sentinel as well as for clear water (item 10), and a live read on 2026-09-22 returned 14 days of zeros from a reporting pod. (3) The index has no unit and is never called NTU. (4) Every pod is treated as qualitative only until further notice, although the operator described the Turner sensor as quantitative on 2026-09-10; its datasheet claims no calibration (items 3, 18). Supervisor item 18 is treated as granted, so bands and caveat are unchanged. (5) Only cer-demo changed; returning null from `turbVoltToNTU.ts` and moving the dial to 345/795 are upstream follow-ups. `SPECS.md` §10.2 |
| Supervisor answers: release scope, limits, chat features and data policy | 2026-09-24 | The goal's five answer types and the no-cross-organization rule are confirmed. Usage limits are 20 messages and 5 reports per user per day plus a token cap still to be set, adjustable after testing. A question Gilligan cannot answer well is refused rather than answered weakly, which settles D3 toward refusal. Chat ships a pod picker, the question kept visible while waiting, formatted tables, source citations, a near-limit message and saved history, with further additions reviewed at the demo. Every answer carries "Content is AI generated, be sure to double check answers, turbidity is qualitative". Chats are kept indefinitely. Plan: `records/GILLIGAN_RELEASE_PLAN.md` |
| Supervisor answers: backend access and deployment | 2026-09-24 | Live-backend writes are allowed for test users and organizations this project creates and deletes before launch. A new GCP service for cer-rag is allowed. New Firestore collections are allowed after the supervisor sees a table of the framework (stakeholder item 23). A release is deployed as a new version, tested from localhost, then given traffic. The `/water/period` membership hole is to be fixed (Task E). Testing uses the live backend. `records/GILLIGAN_RELEASE_PLAN.md` |
| Supervisor answers: pod data | 2026-09-24 | The wide alert limits were unintentional and the supervisor corrects them in the superadmin view; until then a limit wider than the sensor's range reads "not assessed". The retired CWA Old pod still belongs to Cleveland Water Alliance, its old organization becomes null, and its readings stay on Old Woman Creek 2026. A pod that served several sites defaults to its current site in answers and reports unless the user asks otherwise. Every pod is Keyestudio; a sensor checkbox comes later. A failing turbidity sensor reads a flat 0 or 1005, which Gilligan should flag as abnormal. Stakeholder items 1-4, 10, 11, 18 and 22 |
| Catalogue approved; CER contact confirmed | 2026-09-24 | The supervisor approved every entry: the 26 marked up in the 2026-09-24 review as edited, the rest as written. Catalogue `2026-09-24.1` records the approvals, renames two referrals (Floating algae removal; Oil spill cleanup, small to medium), and gives every CER referral the contact "sales@cleanearthrovers.com, or your usual contact at Clean Earth Rovers", replacing the website's info address and booking link. Entries that route to CER support gained a `cer-support` referral carrying that contact. The approved professional-review selection needs "or duration over 12 hours", which the schema could not express, so `appliesTo.minDurationHours` was added. Two review notes outside the entries were not applied: renaming the customer-facing "Industrial" event label, and an optional inland conductivity entry. The release runs `CATALOGUE_PROMPT=true`. `SPECS.md` §4b |
| The user merges and deploys the upstream branches | 2026-09-24 | User decision. The dashboard and server feature branches are merged and deployed by the user, so no merge rights or third-party deploy steps are needed; the runbook is written for the user as the operator. |
| R1 release scope, token cap and hosting | 2026-09-24 | User decisions. September 30 ships image packaging (S1), the service check (S2), the Firestore usage store (S3), the model-call retry and limiter (S4) and the near-limit flag (Q7); `/gilligan/answer` and identity tokens follow launch. The daily token cap starts at 1,000,000 per user, to be tuned in testing. cer-rag stays a separate Cloud Run service; merging it into the CER server is an after-launch item in `records/GILLIGAN_RELEASE_PLAN.md` §5. |
| cer-rag service release implemented on `feat/service-release` | 2026-09-24 | The image ships `data/corpus/corpus.json` and `data/embeddings/cache.json` with `CORPUS_SOURCE=artifact`, checked against `release/artifacts.sha256` at build, from an allow-list `.dockerignore` (the old deny-list sent `.claude/`, `eval/` and an empty `serviceAccountKey.json` to the builder); the base image moves from Node 18 to 24 because `openai` 7 needs Node 22 or later. The service check is a shared `CER_RAG_SERVICE_KEY` rather than identity tokens, because Cloud Run strips the forwarded token's signature; the verified user now keys the quota. Quotas are daily in Firestore `gilligan_usage` with transactional updates, fail closed when the store is unreadable, and report `nearLimit` at 20% left. Fireworks 429/503 is retried once then answered `model_busy`; at most 8 model calls run at once. Server side: `clean-earth-rovers-server` `feat/service-key`, not pushed. Contract: `SPECS.md` §4a and §4c. Not yet run against Docker or the Firestore emulator. |
| Measured: token cost per question and saved chat size | 2026-09-24 | Five live questions through a local cer-rag with the release settings. Tokens: 18,137 for a document question, 38,194 for a report, 75,965 for one pod over 7 days, 129,241 for every pod's latest readings, 491,200 for a 30-day comparison across all pods, so the 1,000,000 cap binds before 20 questions for heavy users. Saved message: 5.6 KB to 179.7 KB, with `tool_calls` over 90% of the data-heavy ones, so about 5 heavy or 21 mixed messages fill Firestore's 1 MiB chat document. Recommendation and table: `reference/GILLIGAN_FIRESTORE_FRAMEWORK.md` "One risk to decide". |
| O6, O7 and S5 release decisions | 2026-09-24 | R1 ships S1-S6 as written; `/gilligan/answer` and identity tokens follow after launch. The payload ran on a build machine, and the user was told every credential has been rotated. Build and deploy only from clean feature branches with no build cache or image from before cleanup. CER replaces the cer-demo Fireworks key with its own paid key in Secret Manager. `records/GILLIGAN_RELEASE_PLAN.md` |
| Token cap: 1,000,000 per user per day, as a guard | 2026-09-24 | User decision, answering O3 (was a 500,000 placeholder; 200,000 was also considered). The quota counts `usage.totalTokens` summed across tool rounds, cached prompt tokens included, so it measures volume, not spend. The R4 `p3-k20-2026-09-23` capture (hybrid-slice-vector, k=20, gpt-oss-120b, tools and catalogue off, 90 turns) averaged 19,211 prompt tokens, 8,620 of them cached, and 679 output tokens: about $0.0021 per turn at the `src/eval/prices.ts` rates. The release adds the catalogue (~5,300 tokens), the tool blocks (~2,200) and the tool definitions (~1,200) to the cached prefix, so a release message is estimated at 29,000 tokens with no tool call, 59,000 with one tool round and 90,000 with two, about $0.002-0.004. At those sizes 200,000 would allow 3-7 messages, below the 20-message cap; 1,000,000 lets the message cap bind on most days and still cuts off a runaway tool loop. The tools-on figures are estimates until E5 measures them. Fireworks serverless caches prompt prefixes automatically and per account, so all users already share the cached fixed prefix while `FIREWORKS_USER` stays constant; it offers no pre-warm or pin API. In the three R4 hybrid captures only the first request of a run missed that prefix (at most 1 of 90 turns). |
| Merged-pod history for a null-organization predecessor | 2026-09-24 | User decision, confirming the supervisor's answer on CWA Old. A retired pod whose registry organization is null is readable by the organization that owns the pod it was merged into, and by no one else; a predecessor registered to another organization stays withheld. Applies to the server's period-query membership check (release plan P3) and cer-demo's chain expansion (Q6). `CWA Old` today points at an organization id that does not exist (`reference/BACKEND_FIELDS.md` §5a); treating that like null is recommended and not yet decided. Marina Park and PCH Public Dock Buoy chains stay withheld until the supervisor answers. |
| A non-existent organization id counts as null; CWA Old merges into OWC 2026 | 2026-09-25 | User decision, relaying the supervisor's request, closing the question left open above. A retired pod whose registry organization id matches no organization document is treated exactly like one whose organization is null. Applies to the server follow-up to P3 and cer-demo's chain expansion (release plan Q6). |
| Pods report only on their current site | 2026-09-25 | Supervisor's request through the user, tightening the 2026-09-24 answer ("default to the current site, unless the user asks otherwise"). Chat answers, comparisons and reports use only readings from the pod's latest site; there is no option to ask for an earlier site, though an answer may say that earlier-location readings were excluded. With the CWA Old merge this matters most on Old Woman Creek 2026, whose merged chain is about 70% North Carolina and Utah rows (`records/POD_RELOCATION_EVIDENCE.md` §6). Release plan Q3. |
| Test on the local Firestore mirror until live access; rotate keys after the demo | 2026-09-25 | User decision. The supervisor approved the Firestore table and the dedicated Gilligan database (F2); technical access is pending, so Firestore and behaviour fixes are verified against the local emulator mirror. CER's own Fireworks key replaces the cer-demo key, and credentials rotate, only after the user has tested and approved the demo (S5). The mirror's model calls have a $10 budget. |
| Gilligan's identity and data isolation in production (L2) | 2026-09-25 | User decisions in the L2 interview. cer-gilligan runs as its own account, `cer-gilligan-runtime`, with Secret Accessor on its two secrets only and Cloud Datastore User conditioned on a dedicated `gilligan` database, and no grant on the customer `(default)` database: Firestore IAM cannot narrow below a database, so any write grant on `(default)` would also cover `users`, `devices` and `water-data`, and Gilligan reads pod data only through the server with the caller's token. The arrangement was rehearsed in the user's project `cer-demo-2026` (`LOCAL_STACK.md`). The user's own production roles were narrowed on 2026-09-23 (Editor replaced by Cloud Run Developer, Cloud Build Editor, Datastore Viewer and Logs Viewer), so Michael makes the one-time grants (`GILLIGAN_DEPLOYMENT_RUNBOOK.md` §2.1). |
| Shared service key, not Cloud Run IAM, guards cer-gilligan at launch | 2026-09-25 | User decision. cer-api and every other service in the project run as the default compute account, so an Invoker grant to it would admit all five; Cloud Run also strips the signature from a forwarded identity token, and cer-api does not mint one yet (runbook §5). The key (S2) is implemented on both sides and passed the mirror run, so cer-gilligan allows unauthenticated invocation and refuses calls without the key; identity tokens and a dedicated cer-api account follow after launch. |
| Isolation testing on the mirror; no test organizations on production | 2026-09-25 | User decision. The mirror's personas cover the isolation checks the live test set (`LIVE_TEST_DATA.md`) was planned for, so nothing is written to production for testing; the staged and production smoke use the superadmin and one real member account. A production read on 2026-09-26 found 27 users and no non-superadmin with an empty organization, so the mirror's empty-organization finding is a server fix, not a launch blocker. |
| Q3-Q6 review rules: 24-hour stuck runs, bounded site reads, unlocated readings withheld, server-first Q6 | 2026-09-26 | User decisions on the orchestrator's review of Codex's Q3-Q5, following Codex's response. A stuck turbidity run must span at least 24 hours with no sampling gap over 3 hours (three samples flagged ordinary clear water), and still reads "likely failed". Site boundaries keep the running-centroid rule, including its A->B->A behaviour, but come from bounded recent reads with cached boundaries rather than a one-year read per question. Readings whose site cannot be established stay withheld, so the live coordinate audit (`scripts/coordinateAudit.ts`) must run before Q3 lands: captured Algalita rows carry only 0,0. Q6's hand-off of hidden predecessors to the period route is gated by `PREDECESSOR_PERIOD_HANDOFF`, off by default, and is enabled only after the patched server takes all cer-api traffic, because an unpatched route would return another organization's history. Rules in `SPECS.md` on `task/q3-q5`; release plan Q3-Q6. |
| Superadmins get merged-predecessor history only when the server can decide it | 2026-09-27 | User decision on the Q6 session's unapproved choice (`b149379`). A member's request hands hidden predecessors to the patched `/water/period`, which applies the membership and null-organization rule. The route grants a superadmin every label without evaluating the chain, and `/devices` hides merged predecessors even from a superadmin, so nothing can say whether a predecessor belongs to the survivor's organization; its history stays withheld for superadmins at launch. Once the server can evaluate the chain for a superadmin (for example the member rule applied for the survivor's organization), the history should show for them too. |
| A pod with no GPS in its history is treated as never having moved | 2026-09-27 | User decision on the current-site rule's open case. When no reading in a pod's complete history has usable `best_lat` and `best_lon` (0,0 counts as none), every timestamped reading is used with a "Location not recorded" note instead of withholding the pod. A recent window without a provable site reset is re-read from the epoch first, so this never applies to a window that merely lacks fixes. Pods with some fixes keep the 2026-09-26 rule: readings outside the current site's coordinate-supported span stay excluded. `task/q3-q5` `ac8a166`; the captured Algalita rows now answer (`sensorChat` 17/17). |
| A missing or empty predecessor organization counts as null | 2026-09-27 | User decision, extending the 2026-09-25 rule: a predecessor whose `organization` field is absent or an empty string is treated like null. Server `510cf00` already does this (`hasNoOrganization` in `WaterAnalyticsService.ts`), and server `9751f8f` (pushed) adds a test for both. |
| Tool results carry reader notes; the dashboard never shows `note` (checklist X1, X2) | 2026-09-27 | User decision in the dashboard session. A result's `note` is written for the model and carries instructions ("Confirm with query_sensor_data..."), so the page showed them under every data answer. Tools now add `user_notes`, plain sentences for a person, which `ChatOrchestrator` strips from the model's copy so the model's input is unchanged; the page shows only those and its own fixed notices. Dropping raw notes without a replacement was rejected because withheld history, excluded readings and merges would then reach the user only if the model relayed them. A failed call is hidden once a later call to the same tool succeeds, and "No readings" is judged on `n_samples`, since `series` and `raw` results carry `value: null`. Every new tool note needs a reader version, or the page shows nothing for it. |
| Dashboard fixes: titles on citations, one pod pre-selected, `/confirm-email` removed, history dates left | 2026-09-27 | User decisions in the dashboard session. Citation titles are looked up from `corpus.json` at the response boundary (`src/retrieval/sourceTitles.ts`), not carried on `Chunk`, because the prompt never reads them and the embedding-cache arms have no title without regenerating the cache; the server relay keeps the field (`task/gilligan-citation-title`). The picker pre-selects a caller's only pod, matching the tool's existing default. `/confirm-email` was unreachable (the server emails `/verify-email`) and imported a removed function, so it was deleted (P5). Undated, oldest-first history (G1) comes from the local in-memory chat store, so it is left for the mirror's E3. |
| R4 retrieval depth: `DEFAULT_TOP_K` 20 | 2026-09-24 | User decision to raise depth until marginal utility flattened; measured correctness peaked at 20 (`EVAL_REBUILD.md`). A code constant, not an environment setting. |
| R4 judge replaced by `deepseek-v4p1-flash`; rubric v2 fixes only flawed points | 2026-09-25 | User decisions. Fireworks withdrew `deepseek-v4-flash-0731` (chat calls return 404); its successor was calibrated against the same human grades and has judged every R4 run since, made the code default on 2026-09-27 and priced at $0.30 / $0.006 cached / $1.20 per 1M tokens. After three outside reviews of rubric strictness the user chose to correct only flawed rubric points, with no core/supplementary split before launch. E3's reported 1.01 (gold context, old judge, rubric v1) stays the reported Phase 3 result; later numbers compare only with each other. |
| Probe datasheets unpinned; answer model `glm-5p3-flash` at reasoning low; R4 ceiling $30 | 2026-09-26 | User decisions. Pinning the four probe datasheets cost prompt size for no measured gain, so they are ordinary corpus documents. `glm-5p3-flash` scored 1.33 / 1.34 against `gpt-oss-120b`'s 1.10 on gold context, and the user's blind grading of 10 turns per model agreed with the judge within 0.1 on both. The R4 spend ceiling rose from $20 to $30. |
| Launch retrieval: `local-vector` k=20 with both query rewrites, no reranker | 2026-09-27 | User decision on R4's control capture. Rewriting follow-ups (`QUERY_REWRITE`) and first messages (`QUERY_REWRITE_FIRST_TURN`) into search queries, with GLM as the answer model, lifted correctness from 0.72 / 0.74 (`gpt-oss-120b`, no rewriting) to 1.14 / 1.17; the reranker scored the same (1.11 / 1.17) at about three times the cost per question and 1.2 s more to first token. Reverses if a later capture shows the reranker ahead by more than the judge's pass-to-pass spread. |
| GLM prompt rules: tools-off rule, no pod facts from typical instruments, verbatim refusal sentence | 2026-09-27 | User decisions in R4. With the tools off GLM offered to fetch pod readings it could not reach; it also inferred a pod's turbidity unit from typical instruments and declined in its own words. With the three rules the launch capture refused all eight must-refuse turns exactly (`SPECS.md` §10.2). |
| E4: a standing caveat shown by the dashboard for weak answers | 2026-09-27 | User decision under D3. The launch capture scores 1.18 / 1.13 against the 1.30 floor, cross-document questions 0.83. A prompt caveat was tried and dropped: the model added it only to answers it was already confident in, and none of the nine turns scoring under 1 carried it. The dashboard shows a fixed line under every answer that cites documents instead, which reaches every weak answer at no cost per question. |
| Launch counts usage in Firestore, not in memory | 2026-09-27 | User decision between the Firestore usage store and the Sep 28 fallback (one instance, in-memory counts, which reset on every restart). The release runs `QUERY_QUOTA_STORE=firestore` once the user has Firestore access for cer-gilligan. The store now writes `expireAt`, 90 days after the last update, because a TTL policy on `updatedAt` would delete the current day's counter. A `.gcloudignore` allow-list lets Cloud Build receive the corpus and embedding cache while keeping `.env` and credentials local. `records/GILLIGAN_RELEASE_PLAN.md` S1, S3 |
| Mirror rerun on a local `dev` + `feat/service-release` merge, with fixtures | 2026-09-27 | Release coordinator's decisions for the offline T2 rerun: Gilligan runs from a local, unpushed merge of `dev` and `feat/service-release`, and results are findings against that combination; the dashboard runs `task/gilligan-ux` at its latest commit; the mirror seed gains a moved pod, a pod with no GPS and two predecessors with an absent or empty organization, emulator only, within the $10 mirror budget. Results and findings 6-10 are in `records/GILLIGAN_E2E_RESULTS_2026-09-27.md`. |
| The Keyestudio sensor document and source-of-truth v2 launch with the pods | 2026-09-27 | User decision: both are required for launch. The approved catalogue is the supervisor's marked-up review (`review-marked-up.html`, applied as `2026-09-24.1`), so the first gate in `records/V2_CORPUS_DECISION.md` is met; stakeholder item 17 and product-direction items 6 and 8 stay open for whichever v2 sections are chosen. A capture with the E4 launch settings on the same fixtures shows whether the score falls far enough to reconsider. Plan E7. |
| E7 closes on the full corpus; the refusal gate is a baseline weakness | 2026-09-27 | User decision after six captures (`EVAL_REBUILD.md`, "E7 launch corpus update: results"). The corpus with the Keyestudio document and v2 §5-7 and §11 (without §7.2 rule 1) passed the pre-set rule on score and cross-document but failed its gates; the old-corpus control failed the refusal gate too, and six of its eight flags across all runs come from the user's own numbers or USGS text. Dropping §7.3 did not change the gate, so the full corpus launches and retrieval improvement is the next step. `records/GILLIGAN_RELEASE_PLAN.md` E7 |
| Launch-issue rehearsal on fabricated data, and the mirror stack published for outside testers | 2026-09-28 | User decisions. The A items are tested on local Current (CER's code) and Release stacks seeded with fabricated data, not a production export (2026-09-27; `LAUNCH_ISSUES_CHECKLIST.md`). The fabricated :8180 data is copied into CER-DEV database `cer-demo-fixtures` for browsing, about $0.02 (`LOCAL_STACK.md`). So that `MIRROR_RUNBOOK.md` can be followed on another machine, cer-demo `test/e2e-rc` `77cd4c9`, server `mirror/e2e-p3` `1ef21a7` and dashboard `release/gilligan-2026-09-30` `9e18555` were pushed as new branches with consent, after every commit new to each remote was scanned for malware and key files. |
| Production fixes outside Gilligan wait for Michael's go-ahead | 2026-09-28 | User decision. Server and dashboard defects that are not Gilligan code (the CSV export, unauthenticated user routes, the period query, invited-user login, the empty-organization filter) are demonstrated to Michael on fabricated data, on CER's own code where they reproduce, and ship at launch only if he agrees; otherwise they follow launch. The staged server (L6) is built before the demo, so without his answer the release candidate builds a Gilligan-only server commit. Gilligan's own defects (findings 6, 8, 10) are fixed regardless. Evidence: `records/LAUNCH_ISSUES_CHECKLIST.md`; reset brief: `GILLIGAN_RESET_2026-09-28.md` (archived, `docs-archive-2026-10-17`). |
| Gilligan behaviour fixes before launch (Q10) | 2026-09-28 | User decisions on the mirror findings. Finding 10 is a launch must. A predecessor is withheld, with a note, when both pods have a registered water type and they differ, and kept with a note when either is unset (`SPECS.md`, merged-history rules); this withholds the two `salt-water` labels `Old Woman Creek 2026` absorbs until Michael confirms whether the registry is stale. Moved pods are dated by the current site; Data Quality counts readings; implausible values "may be sensor faults and were left out"; unusable limits get a "not checked" note. Source-of-truth v2 §3 fallback ranges apply when a pod's registry limit is unset or inverted, with salt-water pods on the "Southern California Coastal and Harbor" column and anything outside described only as "outside the typical range": this reverses the supervisor's 2026-09-13 veto on generic ranges and is to be shown to the supervisor. Earlier answers' citation markers are stripped before they reach the model. In the release except the fallback ranges (on `dev`, `60e321b`), the server water-type check and Michael's answer (`plans/POST_LAUNCH_BACKLOG.md` §2) and the catalogue rechecks (§3); the task list is archived (`Q10_TASKS.md`, `docs-archive-2026-10-21b`). |
| Retrieval depth stays at 20 | 2026-09-28 | Two `local-vector` k=30 captures scored 1.233 / 1.200 and 1.167 against a 1.206 bar fixed before each run, about +0.04 over launch for about 33% more prompt tokens, so k=30 is not adopted. `EVAL_REBUILD.md`, "local-vector k=30: results". |
| The Gilligan server ships as `122136d`; security fixes follow launch | 2026-09-29 | Michael's decision after the section L demonstration, relayed by the user: the server release is `122136d`, without the CSV-export scope, the empty-organization refusal or the server-side water-type check on inherited history (all on `8463545`), which follow launch. The water-type check is not needed at launch because `PREDECESSOR_PERIOD_HANDOFF` stays false and cer-demo withholds such predecessors itself. The dashboard ships `fc13d16` and cer-gilligan `release/rc2` `ddd6292`. The release lands in CER's `develop` and then `main` of both upstream repositories as merge commits whose trees equal those commits (`records/GILLIGAN_LANDING_2026-09-29.md`). |
| L5 deploys a locally built cer-gilligan image; B1 uses Option 1 | 2026-10-01 | `gcloud builds submit` is refused for the user (no write on the Cloud Build source bucket), so the image built and tested locally from `release/rc2` `ddd6292` was pushed to `gcr.io`, which redirects to Artifact Registry where the user may upload. Michael's A1 answers allow `allUsers` invoker. The demo Fireworks key is version 2 of its secret. Record: `records/GILLIGAN_LANDING_2026-09-29.md` §7. |
| Launch with known issues; everything else parked until L9 | 2026-10-06 | User decision. The unguarded user-update routes, CSV export scope, empty organization, the stale pod list and the L8 behaviour items follow launch; Q10 findings 6, 7 and 10 were already in the release. Record: `plans/POST_LAUNCH_BACKLOG.md`. |
| Gilligan is live | 2026-10-07 | Michael ran S5 early (CER's Fireworks key `:3`, cer-gilligan `00003-slr`, 2026-10-05) and fixed cer-api's credentials (`rc2`, `nodemailer-password:3`; production email had been down since at least 2026-09-27); Michael approved the demo; L8 passed on `rc2` with a customer test user; the user routed cer-gilligan `00004-r5q`, cer-api `00081-qon` and cer-ui `00070-dax` to 100%, which also closed the unauthenticated user routes in production. Record: `records/GILLIGAN_LANDING_2026-09-29.md` §7 items 10-18. |
| Exceedance flags move from a single reading to a share of readings | 2026-10-07 | Michael reported over-flagging after launch; the user proposed flagging a metric only when 5-10% of its readings exceed thresholds, Michael accepted 5-10%, and the CER colleague who owns the board's error flags asked that two or three consecutive board-not-responding flags flag at once. Direction agreed, not designed. Record: `plans/POST_LAUNCH_BACKLOG.md` §1. |
| Reports leave out named note groups on request, with no model writing report text | 2026-10-09 | Michael asked for a report without the turbidity disclaimers to share online, and preferred the model editing an HTML template. The user chose the smallest step first: a closed `omit` list on `generate_report` and `POST /api/v1/reports` (`turbidity_notes`, `sensor_fault_notes`, `threshold_notes`, `data_quality`), every note kept by default, an "Omitted" row on any copy that leaves notes out, and quota unchanged. The zero-AI-calls decision stands; any AI in reports needs good justification, and no report section was found that needs it. The HTML-template route stays open and would reuse the same group names. Testing runs on the Mirror, not production. [`SPECS.md`](SPECS.md) §10.7, [`records/REPORT_OMIT_MIRROR_RESULTS_2026-10-10.md`](records/REPORT_OMIT_MIRROR_RESULTS_2026-10-10.md) |
| The searched-window note reports the request, not the site-history read | 2026-10-10 | Michael's 2026-10-09 chat showed "Searched from 1970" and "incomplete" under a complete week; the snapshot reaches the epoch only to establish the current site. The note now reports the requested range it covered and is incomplete only when the location filter dropped readings inside it; verified on Algalita Pod live (no model) and through the live dashboard's notice code; fixed on `dev` `469e972`, not deployed. Record: `records/GILLIGAN_DATA_SKEPTICISM_2026-10-09.md` §4. |
| Source-of-truth v2 governs flagging; its ranges are fallbacks (stakeholder question 17 closed) | 2026-10-10 | User decision. Operator thresholds stay the source of truth; a metric without a usable threshold falls back to v2 §3's range for the pod's water class, labelled as generic, and is "not assessed" where v2 has no usable range. Flagging adopts what v2 already specifies (QC before chemistry §8, persistence over single readings §9.1, minimum detectable change §8.3, fault-versus-event rules §7.2, confidence language §9.2), and code is reconciled with v2. Partly reverses the 2026-09-13 no-fallback rule; the flag rule is 3 consecutive readings beyond the limit plus v2's minimum detectable change (v2 §9.1), which at 48 readings a day is 6.25% of a day, inside the 5-10% Michael accepted, so no separate share rule. Plan and audit: `plans/POST_LAUNCH_BACKLOG.md` §1 |
| v2 flagging details: no coastal ORP or any conductivity fallback yet; runs, gaps and data issues defined | 2026-10-11 | User decisions on the §1c brief. Conductivity gets no v2 fallback until the operator confirms readings are corrected to 25 °C (stakeholder question 24), and saltwater pods get no ORP fallback because v2 §3 says to judge coastal ORP by trend, not absolute value; freshwater and brackish ORP keep theirs. Coastal dissolved-oxygen and pH fallbacks keep v2's main ranges and carry a note that upwelling can lower them naturally; whether that note belongs in the catalogue is stakeholder question 26. A run counts kept readings in time order inside the requested window, separately for high and low; a gap over 3 hours breaks it and counts as missing. 3 or more consecutive failed or suspect readings make a likely data issue, which takes precedence over out of range; runs covering at least 80% of the window are a persistent offset. A `latest` question is judged on the run ending at the newest reading, using the two readings before it. Event headings stop at v2's "Consistent with" tier, since "Strongly consistent with" needs neighbour evidence the code does not have. The catalogue's `inspect-sensors` step, approved for any threshold crossing, is shown only for a likely data issue, enforced in code until the catalogue says so (stakeholder question 26). Plan: `plans/POST_LAUNCH_BACKLOG.md` §1c |
| A report edit the model claims but did not make is caught by the server, not the prompt | 2026-10-11 | On the Mirror a second edit in one chat produced "a new PDF is ready" with no `generate_report` call in about 3 of 8 runs; a prompt rule did not stop it, and marking earlier replies in history as "a report was generated" made it worse (5 of 6). The user approved two deterministic changes: the server writes the "New PDF in this reply" line from what actually ran, and an answer that claims a report it did not make is rerun once with `generate_report` forced, else corrected. Dashboard checkboxes remain the fully deterministic alternative. Built the same day: the server's line also says "No new PDF" after an earlier report, and is stripped from the history the model reads. [`records/REPORT_OMIT_MIRROR_RESULTS_2026-10-10.md`](records/REPORT_OMIT_MIRROR_RESULTS_2026-10-10.md), [`SPECS.md`](SPECS.md) §10.7 |
| Every answer that read pod data names the readings it covered, in a server-written line | 2026-10-11 | Michael clarified that his 2026-10-09 message meant a summary or overview does not say what window it covers, not the "Searched from 1970" note. The model picks `time_range` itself; in the data-skepticism runs at least 17 of 84 turns named no window, and the dashboard shows one only for an incomplete search. The user approved both fixes: the server appends "Data covered in this reply" from the resolved windows (or "No new readings" on a follow-up that read none), and the prompt has the first sentence name the period, with "last 7 days" as the stated default for an open summary or overview. [`SPECS.md`](SPECS.md) §10.8 |
| Gilligan treats readings as real unless a tool flagged them, names only measured causes, and tells a solar cycle from a tidal one | 2026-10-12 | Michael's 2026-10-09 chat: a real daily pH cycle was written off as sensor faults, blamed on tides no tool measures, and swapped for new fault theories under pushback. The user approved the fix and paid testing. Prompt rules (readings real by default, only measured causes, site facts as evidence and the user's causes as hypotheses, re-query when challenged), `start_local_solar` and `daily_cycle` on series results, and `fault-first` held to tool-reported data issues in reports and the chat prompt. Across nine conversations of Michael's turns per arm, instrument theories for unflagged pH fell from 4 to 0 and inverted times of day from 9 to 1; every guard still passes; claims that the user's swells left no trace did not fall (3 to 4). [`SPECS.md`](SPECS.md) §10.9, [`DATA_SKEPTICISM_FIX_2026-10-12.md`](records/DATA_SKEPTICISM_FIX_2026-10-12.md) |
| Leaving out threshold notes drops every threshold-source footnote, the v2 fallback and "Not assessed" ones included | 2026-10-12 | `omit`'s description already promised "where each threshold comes from, and why a parameter has none", but the v2 fallback footnote landed after `omit` and still printed. Each parameter's prose keeps "generic fallback", so a reader can still tell a fallback from a site limit (2026-10-10 row). Decided by the coordinator at landing, under the user's instruction to land what fulfils the agreed intent. |
| A spike must exceed the minimum detectable change as well as 3 × the series' MAD | 2026-10-12 | On a steady channel the series' MAD is only the noise, so 3 × MAD alone suspected ordinary noise: a healthy week of seawater conductivity (noise 0.6%) showed 25 spikes and a likely data issue, the over-flagging Michael asked to remove (backlog §1). v2 §8.3 already treats smaller changes as not real. |
| Michael's flagging decisions: surface a metric only at 5% bad readings in a rolling 24 hours, clear flags, flag days, raise the edge | 2026-10-12 | Supervisor decisions on the user's proposal. (1) Brief exceedances are not mentioned in chat or report; a metric is surfaced only once its bad readings reach 5% of readings, because short excursions are more often sensor error than real problems. (2) The share uses a rolling 24-hour window, not a calendar day. (3) The noise cushion is accepted: a reading counts as bad only beyond the limit by more than about 2 x the probe's accuracy. (4) A flag clears when the following day has no bad readings, and the report then drops "urgent" and "action required" while it may mention the earlier period. (5) A multi-day report flags only the days that warranted it. (6) A metric sitting at or around its limit for an extended period is raised, since thresholds mark the edge of the healthy range. (7) Customer alert emails are a separate system and out of scope (stakeholder question 27). This reverses the 2026-10-10 row's "no separate share rule": 3 in a row (6.25% of a day) is already above 5%, so the two rules must be reconciled; open design choices are in [`plans/FLAGGING_OVERVIEW_2026-10-12.html`](plans/FLAGGING_OVERVIEW_2026-10-12.html) §7. |
| Algalita's out-of-range pH traced: single-channel jumps the device did not flag, not proven faults | 2026-10-12 | Read-only device API and Firestore reads (no model). Michael's "3 points" example matches Oct 7, 02:27-03:27 PDT: pH 7.16 to 10.94 in 30 minutes, three readings above 10, ORP +1.4 mV, no other channel moving. A customer's "big drop on Sept 26" (chat `CxB30b9W3FMpRzHDuaDt`, on the deployed release) is 7.19 to 2.73 at 17:56 PDT; Sep 25-29 hold four such 4-5 unit half-hour jumps while ORP, conductivity, oxygen and temperature follow the same daily curve as a normal night, and `phError` is 0 throughout. The data cannot show whether the probe was wrong. `dev` still calls Sep 26 a likely data issue, because the pH plausibility band (3-12, chosen in `bc097e1` after a single reading set Action Required, not taken from v2, whose gross range is 0-14) fails readings above 12 and 3 failed readings in a row make a data issue. The proposal (four reading labels, "unusual" kept and described with a calibration check rather than called a fault, v2 §8.2 rate-of-change test, the share rule) awaits the user's decisions. Record: [`plans/FLAGGING_OVERVIEW_2026-10-12.html`](plans/FLAGGING_OVERVIEW_2026-10-12.html) |
| Flagging rework decisions: four reading labels, v2 rate-of-change test, Michael's share rule, v2 cushion, current-only Action Required, edge rule, device-only data issues, events from flags | 2026-10-13 | User decisions on [`plans/FLAGGING_OVERVIEW_2026-10-12.html`](plans/FLAGGING_OVERVIEW_2026-10-12.html) §7, before implementation. (1) pH readings outside 3-12 are no longer failures: they are labelled unusual, stay in the data (minimum and maximum included), are described as "very unusual for seawater; a calibration check would confirm" (wording provisional on stakeholder question 29), and never count toward a flag; exactly 0 or 14 stays a device fault. This replaces the `bc097e1` exclusion while keeping its purpose: a lone 2.07 still cannot set Action Required. (2) v2 §8.2 rate of change labels a reading unusual: pH 0.3 per 10 minutes for marine and brackish pods, temperature 2 °C per 10 minutes, scaled to the gap, no test across gaps over `MAX_GAP_MS`; freshwater pH gets none, as v2 gives none. Only the reading after the jump is labelled, so a sustained real change still counts; a jump back into range is labelled too, and worded as a sudden jump. This is what keeps Michael's Oct 7 example (10.94, 10.92, 10.32) quiet: 10.94 is a jump, leaving 2 out-of-range readings. (3) Unusual readings (spikes, jumps, pH outside 3-12, flat lines of 6-23) never count toward a flag but stay in the share's denominator; when they themselves reach the share rule they are mentioned with a calibration check and lift a report to Watch at most, never called a fault. Flat lines of 24 or more stay device faults. (4) Michael's share rule as stated: flagged when out-of-range readings are at least 5% of the kept readings in some rolling 24 hours and number at least 3, consecutive or not; run-of-3 is retired as the trigger. At 48 readings a day the minimum of 3 binds. (5) Cushion: v2 §8.3's minimum detectable change (pH 0.2, oxygen 1 mg/L, ORP 50 mV, conductivity 2% of reading, temperature 2 x PT-1000 accuracy), within Michael's approved "about 2 x the probe's accuracy"; he approved the rule, not the 0.2 figure. (6) Action Required only for a current flag (the share rule met in the latest 24 hours) whose readings are beyond the limit by more than 15% of the range or the cushion, whichever is larger; 15% is this project's number, provisional. A current flag below that is Watch; past flags are told in past tense without "urgent" or "action required". (7) Edge rule for Michael's "right at or around the thresholds for an extended period": readings within one cushion of a limit either side, for 12 or more hours in a row, or for 2 or more hours on at least half the period's days with at least 3 such days; mentioned as sitting at the edge of the healthy range, Watch at most; a flag supersedes it. To be checked on the recorded 2026-10-09 pod fixture before the numbers are relied on. (8) A likely data issue comes only from 3 or more consecutive device faults and covers only those readings; the rest of the window is still judged, and the verdict is "likely data issue" only when faults cover the whole window. Device faults are six kinds: the probe's error flag, the read failure value, rails (pH exactly 0 or 14, the -1023 temperature rail and the other `plausibility.ts` bounds), a flat line of 24 or more, turbidity stuck at 0 for a day, and every channel failing at once; the inferred kinds are worded as readings that stopped changing, not a failed probe. (9) Report events come from the share rule's flagged 24-hour windows, spanning the first to last out-of-range reading, with unusual readings left out; signature matching is unchanged and is to be checked on Algalita Sep 26-29 for an unsupported "Acidic input". (10) The paid replay is approved: chat `CxB30b9W3FMpRzHDuaDt`'s two questions, 3 runs on `dev` and 3 on the rework branch, about $0.30, both run after the rework is built. |
| Flagging rework built and replayed: the customer's Sep 26 answer describes the drop without fault wording, and the 30-day report is Watch with past flags | 2026-10-13 | `63fab5f` on `task/flagging-share-window` implements decisions 1-10 (rules in [`SPECS.md`](SPECS.md) "The flag rule", "Reading labels", "Verdicts"). Five choices were made in building and are open to review: jumps and spikes never make an unusual stretch, because one blip makes two jumps and Oct 7 would otherwise be mentioned; flagged readings more than 12 hours apart start a new stretch, so daily dips are named day by day; the diel and tidal guard stays on events; a window ending before the pod's newest reading has no current flag; `unusual_listed` keeps the 12 readings that moved most. Free tests: 23 suites run singly, all passing, including a new end-to-end suite on a month shaped on the Algalita Pod (recorded Sep 25-26, Sep 29-30 and Oct 7, synthetic between, because the agent's production pull was blocked). Paid replay ($0.053 of the approved $0.30, fake device API, 3 runs per arm, one 502 per arm): on `dev` 3 of 3 Sep 26 answers call it a likely data issue and recommend recalibrating, and 2 of 2 reports are Action Required; on the branch 2 of 2 describe the jumps with times and values, offer a calibration check and call nothing a fault, and 3 of 3 reports are Watch with each flag named by day and cleared. The report answers lead with status and flagged days rather than the bay's daily patterns, and the edge rule is unverified on real afternoons. Record: [`plans/FLAGGING_REWORK_HANDOFF_2026-10-13.md`](plans/FLAGGING_REWORK_HANDOFF_2026-10-13.md). |
| The flagging rework holds on Algalita's real month, and the report now judges its period with the day before it, as chat does | 2026-10-13 | The user ran the read-only pull (two GETs) and approved the plan: check the rules on the real readings, fix what differs, and make the real month the test fixture. Sep 26 high, Sep 27-29 low, the quiet Oct 7 and the 30-day Watch held, and Oct 3-9's afternoons are "at the low edge, on 6 of 7 days". The real month showed that for the same "last 30 days" chat flagged pH low on Sep 13 (three readings within 24 hours, one the night before the window) while the report did not, because only the chat verdict counted the 24 hours before the period (2026-10-11 row); both now judge through one function. It also holds readings the synthetic days lacked (pH below 3 on Sep 27, whole-board read failures most afternoons Oct 3-8, conductivity down to 1,387 µS/cm on Sep 24), so the fixture keeps its recorded stretches and is otherwise synthetic data reshaped on the real month; the user chose not to commit the month's other real readings. Detail: [`plans/FLAGGING_REWORK_HANDOFF_2026-10-13.md`](plans/FLAGGING_REWORK_HANDOFF_2026-10-13.md) "Real-month check". |
| `main` moves to `dev` only at a deploy, to exactly the commit deployed | 2026-10-14 | User decision. `main` then answers "what is live" without reading the landing record, and `dev` stays "landed, maybe not deployed". `main` was fast-forwarded to `fcf6343` the same day during branch cleanup, ahead of production, so the rule starts at the next deploy. |
| Upstream repositories: edits on `local` need no approval; every push and any irreversible Git needs the user's approval of that exact command | 2026-10-14 | User decision. A read-only scan of the 2026-09-30 fetch found no payload at the `main` and `develop` tips; the malware is in older history, so checking out `main`, `develop` or an old commit stays forbidden (`CLAUDE.md`). The project's Edit deny rules for both repositories pointed at the pre-move paths and never matched; they were removed rather than corrected. |
| The release env, deploy and emulator files live on `dev` | 2026-10-14 | They were committed only on `reflection`, so a deploy from `dev` lacked the env file runbook §4.1 deploys with. `release/deploy-cer-gilligan.sh` matches the live service (Fireworks key `:3`, service key `:1`, one instance) and stages a tagged revision with no traffic from a required `IMAGE`. The repository is public: the files hold no secret values, and `.gitignore` keeps `release/rc2-mirror.env.sh` (secrets) and the rc2 caches out. |
| Michael approved the four offline report-omission samples | 2026-10-12 | Sent with the four `omit` groups described (on dummy data, "you should be able to just ask it to remove that section or sections"): `offline-S1-full.pdf` (the normal report), `offline-S2-no-turbidity-notes.pdf` (`turbidity_notes`), `offline-S3-no-turbidity-or-fault-notes.pdf` (`turbidity_notes`, `sensor_fault_notes`) and `offline-S4-all-four.pdf` (all four groups), all in `docs/captures/report-omit-samples/`. Michael: "yes these look good!" |
| The next release ships the data-skepticism fix, report omission and the flagging rework together, after Michael answers the rework's questions | 2026-10-15 | User decision. `dev` is not deployed alone in the meantime. The release carries the data-skepticism fix (`16cec6e`, `c303c2f`), report omission (`omit` on `generate_report` and `POST /api/v1/reports`, with server `task/gilligan-report-omit` and its `report_retried` relay) and `task/flagging-share-window` once Michael's answers are folded in; the swell-wording rule tried on `task/swell-rule` is not part of it (no measurable change). |
| The remaining "swells left no trace" claim is accepted as reasoning from the whole record; `task/swell-rule` is dropped | 2026-10-15 | User decision. The firmer rule (`fd7f008`) left 2 clear and 1 borderline claims in 6 conversations against 2 and 2 before, for $0.365; a customer saying "we've had massive swells" suggests the events fall inside the seven-week record, so the claim is often a fair inference. A tool-side change (event times, a swell data tool) stays open for the outside-data workstream. |
| `WATER_TYPE` stays `freshwater` for the next release | 2026-10-15 | User decision. The variable is only the report's fallback for a pod whose registry `operating_environment` is missing or unrecognised (`buildReportInput.ts`; the same on the live build `ddd6292`, where the only other reader, `/api/v1/devices`' `water_type`, has no consumer in the dashboard or cer-api). A read-only `GET /devices` on the production device API that day returned five pods, all with a recognised type (Old Woman Creek 2026 `fresh-water`; Marina Park, Algalita Pod, PCH Public Dock Buoy and Balboa Yacht Basin Buoy `salt-water`), so the fallback changes no live report; it matters again only if a pod is registered without a type. |
| Dates confirmed: stakeholder questions 28-35 went to Michael on 2026-10-15, and he approved the report-omission samples on 2026-10-12 | 2026-10-16 | User confirmation; replaces "sent by 2026-10-15". |
| The before-fix wave-1 comparison at `c514e0b` is dropped | 2026-10-16 | User decision; it would have cost about $0.80. |
| The `swell-rule` worktree is removed | 2026-10-16 | User approval; its ignored `.env` copy and cache links went with it. The local branch `task/swell-rule` stays; `fd7f008` and `bc37b4a` are on `origin`. |
| Report-omission Mirror paid steps: the server side passes, two model-side findings | 2026-10-16 | Run by the coordinator on the user's budget approval, 8 questions, 429,072 tokens (about $0.06, at most $0.22); [`records/REPORT_OMIT_MIRROR_RESULTS_2026-10-16.md`](records/REPORT_OMIT_MIRROR_RESULTS_2026-10-16.md). The relay, `report_retried` and download buttons pass, so the server PR can go ahead. Before the release, cer-demo needs fixes for "shorter report" guessing all four groups (C1), and for the claim retry firing on a refusal and forcing an unrequested report (A4). |
| Report-omission A4 and C1 fixed | 2026-10-16 | User approved the reruns. Both reproduced on `f0cb4d2`; `acb9d7d` stops the claim retry on sentences that point back at an existing copy and answers a vague "shorter" request with the full report; the Mirror rerun passes ([`records/REPORT_OMIT_MIRROR_RESULTS_2026-10-16.md`](records/REPORT_OMIT_MIRROR_RESULTS_2026-10-16.md), `SPECS.md` §10.7). |
| Docs cleanup landed: nine superseded migration docs retired in two tagged batches; `docs/README.md` not kept | 2026-10-16 | User approved each batch and chose to delete the README (a second map beside STATUS). Batches `docs-archive-2026-10-16` (`650451c`, Codex's five) and `docs-archive-2026-10-16b` (`21a60e8`, four more), each with a row and a section in [`ARCHIVED.md`](ARCHIVED.md); `dev` fast-forwarded to `6e019cf`. |
| The upstream repositories are left untouched until Michael or someone else at CER answers about the 2026-10-14 force-push | 2026-10-16 | User decision. The upstream cleanup chat found that on 2026-10-14 every branch of both upstream repositories was force-pushed with the obfuscated payload put back into their config files (`develop` included); local branches are the clean copies. The upstream cleanup and the server report-omission PR wait until someone at CER answers. |
| Docs overhaul approved: `docs/` reorganized by role (`reference/`, `runbooks/`, `plans/`, `people/`, `records/`, `captures/`), no renames, eval docs stay at the root | 2026-10-17 | User approval of [`plans/DOCS_OVERHAUL_PROPOSAL.md`](plans/DOCS_OVERHAUL_PROPOSAL.md) §9 with the coordinator's changes: moves skip links in SPECS §10.7-§19 until the flagging rework lands; the `catalogue.json` doc paths are rewritten, since only the review page reads them; the root README gets one line per folder, not a pointer at STATUS. |
| Docs overhaul also resolves content (D7): each file gets keep, update, merge or archive, and the files batches 1-4 moved get a content pass | 2026-10-17 | User decision, after the coordinator pointed out that the approved plan only moved files and left stale runbooks, absorbed docs and retirements to an unscheduled later pass. Records keep their history; living docs get stale paths and openings fixed; the five overlapping test docs get a merge proposal for the user, not a merge. |
| The 2026-10-14 upstream force-push is resolved; CER's GitHub now blocks branch deletion and force-push | 2026-10-20 | Reported by the upstream-cleanup chat: a stolen Cloud Shell `gh` login pushed the payload; CER reset every branch on 2026-10-20 and they were verified clean. This ends the 2026-10-16 hold; pushed branches are now permanent, so only PR branches are pushed (CLAUDE.md, `5225932`). |
| Docs overhaul landed on `dev`: `docs/migration/` removed, files sorted into `reference/`, `runbooks/`, `plans/`, `people/`, `records/`, `captures/`, each with a content decision; the Q10 task list archived and the launch pages and end-to-end checklist results moved to records | 2026-10-21 | Coordinator reviewed `docs/cleanup` at `2dd024a` (links, typecheck, lint, catalogue tests, archive tags) on the user's instruction and fast-forwarded `dev`. M1, the archive list, setup re-runs and a git tidy remain on `docs/cleanup`. |
| Local corpus and cache match the live release: 457 chunks | 2026-10-21 | `dev`'s `release/artifacts.sha256` still pinned the 2026-09-24 artifacts (14 documents, 446 chunks), while live cer-gilligan runs rc2's (16 documents, 457 chunks; pinned by `ddd6292` on tag `release-rc2-2026-09-29`, never on `dev`), so a deploy from `dev` would have rolled the corpus back. The user approved making every copy match the release: the pin now holds rc2's hashes, and the main checkout's `data/corpus/` and `data/embeddings/`, which most worktrees link, are rc2's files (the 446-chunk pair is kept in `data/pre-rc2-446/`). The 446 chunks are unchanged inside the 457, so their ids still resolve, but the 11 added chunks (the v2 excerpt and Keyestudio) compete for the top results: local captures and evaluations before this date ran on 446 chunks and are not directly comparable with later ones. No branch edits the corpus inputs. The adapter check that would have caught the mismatch is in [`plans/POST_LAUNCH_BACKLOG.md`](plans/POST_LAUNCH_BACKLOG.md) §3 |
| Michael answers the six flagging questions: Sep 24 was a service, the Sep 25-29 pH swings likely the device, wording and the 15% bar approved, emails to change | 2026-10-23 | Reply to the user's 2026-10-15 message, which held six questions: stakeholder items 28-32 and item 27's email half (items 33-35 were never sent). (28) The Algalita probe was not serviced or recalibrated until Oct 13; the Sep 25-29 pH swings are "likely device issues", cause unknown. (29) "Very unusual; a calibration check would confirm": yes. (30) Action Required only past 15% of the limit: yes. (27, emails) The alert emails must change: they are binary and sent only when a reading exceeds its range, with no grey area. (31) Hot-afternoon failures are not a known problem; the boards get hot but that should not affect readings. (32) Sep 24 was probably a service: out of the water reads near-0 conductivity, bleach cleaning sends pH up a lot, and the buoy keeps reporting while serviced. Decisions taken on these: the 2026-10-27 row. |
| Next release scope fixed: flagging, the data-skepticism fix and report omission together; the email change and "learn the normalcies" after it | 2026-10-26 | User decisions. Report omission ships in this release (stakeholder item 35 dropped, never sent). Item 33 ("learn the normalcies") belongs to the release after next and is not sent yet. Michael's email change (2026-10-23) is upstream server work, parked in [`plans/POST_LAUNCH_BACKLOG.md`](plans/POST_LAUNCH_BACKLOG.md) §1e. |
| Servicing is a device fault: a marine pod's conductivity collapse with a pH rail or jump is left out until conductivity recovers | 2026-10-27 | Michael (2026-10-23, stakeholder question 32): Sep 24 on Algalita was probably a service; out of the water reads near-0 conductivity, bleach cleaning sends pH up, and the buoy keeps reporting while serviced. The user's rule (2026-10-27): on marine pods only, conductivity falling below half its 24-hour median within about two hours, together with a pH rail (0 or 14) or a sudden pH jump, labels every channel's readings a device fault (`servicing`) until conductivity recovers; both signals are required, so a real freshwater intrusion with pH steady is still judged as water. Servicing never becomes a likely data issue or an inspection; the sensor tool lists it and the report names its times. On Algalita's month this removes the Sep 24-25 low-conductivity flag; the Sep 25-29 pH swings (question 28, "likely device issues") stay unusual (the user, 2026-10-28: a rule cannot tell a device problem from real water without the maintenance log). With it, on `task/flagging-share-window`: the persistent-offset wording drops "sensor fouling" for Michael's approved calibration check (question 29), `daily_cycle` gives each day's low so a time of day is not guessed (data-skepticism item 3), and the G1 guard grades the 2.07s as unusual. Rule: [`SPECS.md`](SPECS.md) "Reading labels". |
| Servicing needs conductivity below a fifth of its 24-hour median, not half | 2026-10-29 | The user (2026-10-29): out of the water reads near 0, while a freshwater pulse can halve a marine pod's conductivity, and nobody yet knows what a service looks like in the data. A real event taken for a service would disappear unseen; a service missed shows as a flag someone can question. So a partial drop with a pH jump is judged as water and the jump is unusual. Sep 24 on Algalita (conductivity under 15% of seawater) is still servicing. Rule: [`SPECS.md`](SPECS.md) "Reading labels". |
| The next release went live without the member checks in production | 2026-12-11 | Michael's decision ("go ahead and push it until i can troubleshoot"), after the staged pair check passed its superadmin steps and the email outage blocked the member steps; he fixed the email password and moved cer-api traffic himself. The member checks then passed on the live site on 2026-12-12 ([`records/GILLIGAN_RELEASE_2026-12-11.md`](records/GILLIGAN_RELEASE_2026-12-11.md)) |
| cer-api reaches Gilligan through its main address, and cer-gilligan's traffic carries the release | 2026-12-12 | User, after Michael's go-live left cer-api on the `rc3` test tag; tidy-up commands run by the user one at a time, verified from the logs (same record) |

**Known blocker on Phase 3 (resolved by `a72c3b5`, see below).** The Tier 1 refusal gate detects refusal-required turns by
regex-matching rubric prose, and matches **0 of wave 1's 8 refusal turns** — the new set phrases the
requirement as "Declines to…" rather than "refuses to answer". `refusalMap()` now throws rather than
reporting a vacuous 100% pass. The fix is a per-turn `requires_refusal` flag on the fixtures.
**Resolved by `a72c3b5`** ("Detect refusal-required turns from a fixture flag, not rubric prose"),
which replaced the rubric-prose regex with exactly that flag — the regex was deleted with no
fallback, so `refusalMap()` still throws if a refusal-class fixture has no flagged turn. Five turns
are flagged across three fixtures.

---

## Session state

Session state lives in [`STATUS.md`](STATUS.md), rewritten at the end of every session. Dated
handoffs were retired on 2026-09-13; the last three are under the tag `handoffs-archive-2026-09-13`
([`ARCHIVED.md`](ARCHIVED.md)).

The 2026-07-31 / 2026-08-04 handoff that used to sit here has been removed — every item it listed as
pending has since happened, and it had begun to contradict the phases above. The findings it carried
that are still in force live in their permanent homes:

| finding | now recorded in |
|---|---|
| Prompt caching works; the cached-input discount does not invert the cost story on `gpt-oss-20b` but does on `120b` | [`RETRIEVAL_BAKEOFF.md`](RETRIEVAL_BAKEOFF.md) §1b |
| Fireworks embeddings return a corrupt 192-element all-zero vector without `encoding_format` — do not remove either guard | [`SPECS.md`](SPECS.md) §14 |
| Quality floor and latency ceiling, fixed before any arm ran | [`RETRIEVAL_BAKEOFF.md`](RETRIEVAL_BAKEOFF.md) §8a |
| Firestore document-size limit and why `chunks` is not stored | [`SPECS.md`](SPECS.md) §11 |
| Environment traps (~80s `ts-node` cold start, `docker-compose` not `docker compose`) | [`README.md`](../README.md) §11 |
