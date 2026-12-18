# Hatoove master plan — a working multi-exam preparation SaaS, local first

**Automatic writing retention expiry — 18 December 2026.** Following Ron's explicit approval of the retention policy (90d unsubmitted drafts since last save, 365d submitted writing & assessments, skipping mock-bound/active-job/revision-parent rows, hard-deleting via the restricted deletion role while keeping entitlements/payments intact), `WRITING-RETENTION-01` delivers migration `0065-writing-retention.sql` (`drafts.updated_at` + owner-only `find_expired_writing_owners`), pure leaf-to-root planner (`server/writing-retention.mjs`), restricted PostgreSQL expiry engine and hosted scheduler (`server/owned-postgres/writing-retention.mjs`, wired in `server/accounts.mjs` with zero extra DB connections), CLI runner (`server/expire-writing.mjs`), `/datenschutz` Section 5 disclosure, and pure + real PostgreSQL CI checks. See [WRITING-RETENTION-01](work/implementation/WRITING-RETENTION-01.md) and [contract](docs/contracts/WRITING-RETENTION-01.md).

**Independent engineering delivery — 3 December 2026.** [PR227](https://github.com/ronslink/hatoove/pull/227) delivers reviewed and locally verified pool coverage, a bounded synthetic HTTP soak harness, a read-only retention inventory and two truthful-disclosure/help corrections. Its required hosted checks are tracked on the PR. The [goal record](work/implementation/PLAN-CODE-COMPLETION-20261203.md) separates completed engineering from human/input/operational gates and unselected proposals. Actual automatic expiry and conditional legacy import remain outstanding for the stated inputs; the whole pilot is not declared complete. No new goal change has merged or deployed; the accepted pool release d81558c remains production.

**Current reconciliation — 3 December 2026.** The accepted pool release (PR225/226) is merged and deployed at `d81558c3e6a92fc3a973a6d8190a0c4214862846`; actual rollout47099185072 completed with pre-deploy backup, fresh migration, restricted worker and public readiness200. The telc B1 inventory is58stored sets/432items and48usable exam-format sets/360items under the accepted all-rights fixture policy, six usable sets in each objective family. Current catalogue eligibility supports six exam packages; older telc-only planning is historical. Subsequent implementation records supersede the old planned/defect statuses below, including account lifecycle, credit ownership, saved explanations, reviewed listening/mocks, canonical migration digests, beta tooling and the protected restore rehearsal. This does not turn synthetic evidence into human product acceptance.

Ron requested a new goal to implement and test remaining independently actionable work while leaving human-review tasks aside. The [goal reconciliation](work/implementation/PLAN-CODE-COMPLETION-20261203.md) records evidence and pending gates. Read-only pool coverage/deficit tooling and a bounded disposable load/soak harness are the first engineering slices. Production pool targets/fill policy, further content/native/device/beta/legal/commercial decisions and external operational approvals remain separate. Existing exact approvals stand; newly prepared goal changes stay off main while production authorization is pending, because main automatically deploys. Earlier release/hosting snapshots below are historical and renew no lease.

**Current reconciliation — 9 October 2026, 17:49 UTC.** REDESIGN-01 B/H/C/D/E/F/G PRs 161–167 and the final continuation/copy corrections 169/170 are delivered, independently R1 CLEAR, green in all five required jobs per final head and merged. Final code main is `5049e3a541cba651f1e898352de6e4690befd44a`. The paired implementation plan/board and [full receipt](work/implementation/REDESIGN-01-20261009.md) identify actual reviewed/merge hashes and distinct standalone, synthetic browser, ownership and migration evidence. Ron approved the actual public captures. Legal operator details are unavailable, so legal pages/sitemap additions remain blocked. Physical devices, native copy, qualified content/audio, 3–5 learner trials and before/after product acceptance remain human gates. No new deployment, live model/payment call or learner-data mutation occurred; production remains the previously authorized `40779ce` / image `a2626f83` rollout. Ron must explicitly approve a new deployment after reviewing before/after. Older reconciliation headings below are historical and renew no lease.

**Current reconciliation — 8 October 2026, 17:26 UTC.** [PILOT-STABILIZE-01](work/implementation/PILOT-STABILIZE-01.md), issue 155/[PR 156](https://github.com/ronslink/hatoove/pull/156), is delivered, independently reviewed READY (R2/R3/R4), green in all five required hosted checks on `61e8eaa`, and merged at `40779ce`. Ron separately authorized Stage 2 deployment and restricted operator access; execution `PILOT-STAGE2-DEPLOY-20261008-P1` upgraded production to reviewed source `40779ce` / immutable image `a2626f839cf330f0896d99a4195e8a0239e3d84de376bc141bc2c6b6472a2f10`, with migration 0051 and 49 ledger entries. Independent operational preparation reviews, actual protected backup/isolated restore, public readiness, worker/operator checks and five bounded synthetic HTTPS smoke groups pass. Database/certificate volumes and existing credentials are retained; the synthetic account/report/image are removed. Product acceptance remains separate. No survey round, live payment or model call was enabled. Issues 157/158 remain unassigned; physical iPhone/Android and native review of new uk/ar/tr survey copy remain open. Existing human closures stand, and earlier snapshots are historical.

## Hosting engineering verified; live launch gates remain — 4 October 2026, 01:31 UTC

[Issue135](https://github.com/ronslink/hatoove/issues/135) has reviewed production database TLS/credentials/pool limits, trusted-origin Secure cookies and separate Compose/Caddy configurations under [PILOT-HOSTING-01](docs/contracts/PILOT-HOSTING-01.md). Source `9b968ac0dd6a3b9aa1632b0e1d3a78313ff66474` passed both complete disposable hosting variants (26 outer groups, containing20 HTTPS checks), all seven local baseline commands and focused TLS/cookie/configuration checks. Independent cleanup verified all59 recorded/recovery identities absent. Final hosted CI, pull-request review and merge remain pending; the paired implementation plan and board contain detailed evidence.

The approved London4GB/$24-month Droplet is active, its dedicated key is held in1Password, and read-only SSH succeeded. No app deployment, apex DNS cutover, production database mutation or live payment occurred. Cloudflare's saved www alias requires an accepted canonical redirect/hostname route before launch. Full (Strict) remains; the HTTP-01 profile keeps Always Use HTTPS off for bootstrap and renewal. The production connection allocation is12, not proof of spare shared capacity; Paykey/Typeforge and database placement remain protected.

Next engineering evidence is disposable backup/media restore and compatible rollback, followed by bounded load/soak checks. Evaluated grader/provider wiring, real approved exam content, public legal inputs, human security/privacy/commercial/native-device acceptance and production operating policies remain gates. The worker's deterministic grader still blocks deployment. Earlier preparation/pending descriptions below are historical and superseded by this section.

## Exact explanation review merged; production preparation — 4 October 2026

[PR134](https://github.com/ronslink/hatoove/pull/134) merged as `5435f40ef8e98578cfc695b637ef9740a438043d` on 3 October at 23:38:51 UTC after all seven required hosted checks succeeded on final head `cb6f86529f08a9ab07400b403110302835a19f44`. The independent reviews and disposable evidence in [PILOT-C06-RESULT](work/implementation/PILOT-C06-RESULT.md) remain the acceptance record; delivery, independent source review, hosted CI and merge are complete. This does not approve actual content, appoint human reviewers or establish full product acceptance. Earlier publication/merge-pending entries are historical.

Ron selected DigitalOcean Basic Regular 2 vCPU / 4 GiB / 80 GiB in London at $24/month. Its project and Droplet form are prepared; the requested dedicated SSH key must be generated directly in 1Password after desktop authorization. No key or server has been created. Cloudflare's proxied www alias, Full (Strict), minimum TLS 1.2 with TLS 1.3 retained, and private-response cache bypass are saved. Apex DNS and HTTPS redirects await an origin with working TLS. No application deployment, shared database mutation, live payment key or real charge has occurred.

[Issue135](https://github.com/ronslink/hatoove/issues/135) prepares production database TLS, mounted credentials, bounded connection pools, trusted HTTPS Secure cookies and a separate Compose/ingress configuration under [PILOT-HOSTING-01](docs/contracts/PILOT-HOSTING-01.md). The contract is under independent review before implementation leases. Current app pools have a ceiling of 23 including readiness; one app, worker and deployment overlap total 29. The existing shared 1 GiB managed PostgreSQL cluster has 22 available connections across its applications, so database placement and allocated capacity remain unresolved. Preserve Paykey/Typeforge; no automatic resize or role widening.

Remaining product gates are unchanged: reviewed real listening content/package assembly, evaluated provider wiring after D10 prerequisites, legal/public information after policy inputs, security/privacy/content/native/device/commercial acceptance and backup/restore/rollback/load evidence. Functional checks do not prove capacity for 50–200 simultaneous learners. Use this section and the paired current implementation/board entries over older status inventories.

## Current delivery and remaining pilot scope — 3 October 2026, 23:27 UTC

All seven safe offline baseline commands passed once on94590c9, whose tree exactly matches reviewed integrationaf5fb48. The design checker retains two existing warnings; other pending integration checks below remain separate.

PR114/116/118/120/123/125/126/128/130/131 merged in order after all seven required hosted checks passed on their final heads. Selected-language PR130 merged asdf8f0d6328362967f8df89d25dbfa1660e8b9e24; C06 contract and worker-fixture PR131 merged asb767a733cf7100b2f71ef322c749fb29452b4844. The independently reviewed worker fixture now waits for observable grader entry before advancing its clock; its actual PostgreSQL suite passed14/14 with independently verified cleanup. Current CI executes; the earlier billing restriction is historical. Reviewed corrections preserve owner, review, immutable-result and export privacy contracts. Focused consumers11, history10 and S2 14 pass; corrected P07 and language runtimes each pass all11 source-only Docker HTTP journeys with independently verified cleanup. Five exact language forward-migration fixtures additionally passed80 real PostgreSQL cases with exact cleanup.

The [language result](work/implementation/PILOT-I18N-RESULT.md) records final public/auth95/0 and 13 substantive signed-in browser groups plus setup/four cleanups (18/0 records),116 screenshots, and actual BFCache recovery on runtime4c921180. Independent review closed the remaining labels and narrow-title clipping. German assessed material stays original; the selected language covers public/app controls and bilingual operational directions. Human translation, tablet coverage, physical-device and assistive-technology acceptance remain separate.

Read-only completion audit PILOT-COMPLETION-AUDIT-20261003-C confirms accounts, saved work, deterministic adaptive selection and library imports exist; older missing-library and German-only rows below are superseded. The full pilot is not complete. C06 exact-representation review underissue132 is delivered and independently source-reviewed ataf5fb48; its [local result](work/implementation/PILOT-C06-RESULT.md) records core PostgreSQL21, consumers17 and retained review33, general classifier23 with105 mutations, explanation classifier158 mutations, and17 actual browser behavior groups plus3 setup/cleanup records with60 screenshots. Pure11/13/28 and cleanup-fault9 checks also pass. Exact disposable database and browser cleanup was independently verified. Publication, final hosted checks and merge remain pending; no real content approval or personal-reviewer access was created. Remaining product work includes reviewed real listening corpus/package assembly, evaluated provider wiring after D10 prerequisites and legal/public information after policy inputs. Monitoring/refill remain proposals with their own prerequisites. Human content/audio/native/security/privacy/legal reviews, payment commercial inputs, backup/rollback rehearsal and live-operation approval cannot be inferred from synthetic checks.

The previously unmeasured large erasure path now has bounded synthetic evidence: diagnostic295875e deleted100001 distinct invocation intents for one submission with zero observations, committed, preserved a foreign owner and passed mandatory rollback/cancel controls. Intent deletion took5427.016ms, commit0.753ms and instrumented erasure5667.438ms; exact fixture cleanup was independently verified. Earlier runs timed out during seeding and snapshot construction before large deletion; the harness now batches setup and fingerprints complete rows without a giant JSON array. No runtime/index/trigger/timeout changes were made. This closes that diagnostic for its stated shape, not production-scale capacity, other account shapes or the cause of the earlier historical timeout.

Ron requested DigitalOcean-versus-Hetzner cost/load comparison for50–200 simultaneous learners, both existing-managed and separate PostgreSQL options, and Cloudflare configuration. A4vCPU/8GiB x86-64 host is an initial benchmark candidate, not proven capacity. Existing shared managed PostgreSQL needs measured spare resources, explicit connection budgets and verified TLS/role provisioning before reuse; a separate logical database does not isolate capacity. Cloudflare's proxied www alias and Full (Strict) TLS are configured under that authorization. Final host selection, apex origin, HTTPS/cache completion, reviewed production Compose and restore/load rehearsal remain pending. No server purchase, production deployment, live payment key or real charge has occurred.

Earlier dated entries below retain delivery history; use this status and the latest paired implementation/board entries for current work.

## Actual CI resumed and selected-language implementation began — 3 October 2026

PR114 and PR116 passed all seven repository-policy hosted checks and merged in order as dc3b3ca2/bbf82da5. Remaining PRs are unmerged. [O01 PR128](https://github.com/ronslink/hatoove/pull/128) exposed actual cross-platform registry and retained-fixture defects; reviewed b2dccd5/36892cb corrections await new-head hosted validation. The earlier billing restriction is no longer the active blocker for these runs. [Language issue129](https://github.com/ronslink/hatoove/issues/129) has a separately frozen, independently reviewed contract83e0331; bounded public/auth and shell implementation began, preserving German assessed material and bilingual operational directions. Human/native/device/security/legal/provider and live-operation gates remain open.

## Invocation accounting locally delivered; full interface languages next — 3 October 2026

[O01 issue127](https://github.com/ronslink/hatoove/issues/127) delivers independently reviewed private invocation receipts, safe synthetic reporting and bounded recovery with [local evidence](work/implementation/PILOT-O01-RESULT.md): pure15, PostgreSQL32, classifier173, Compose40/OpenAPI51 and retained regression suites pass. PR publication follows final staged verification. Required hosted CI, ordered integration and product acceptance remain outstanding under the predecessor account restriction; no actual provider spend, production erasure performance or live-operation approval is claimed.

Ron explicitly changed the language requirement: the public landing page, pre-signup screens, navigation, account screens and app guidance follow the selected de/en/uk/ar/tr language. Original exam-language content and instructions remain visible; operational directions also show the selected-language translation. German-only interface preservation is superseded. Tested passages, audio, questions/options, writing scenario and Leitpunkte remain in the exam language; package, language and market stay independent. Read-only discovery precedes bounded implementation and desktop/mobile verification. Native translation review remains a separate acceptance gate.

## Saved explanations PR126; invocation-accounting contract ready — 3 October 2026

PILOT07 is published as [PR126](https://github.com/ronslink/hatoove/pull/126), independently reviewed and locally verified, with actual required hosted jobs stopped before any test by the unchanged account billing/spending restriction. The stack remains unmerged. [O01 issue127](https://github.com/ronslink/hatoove/issues/127) now has a [reviewed contract](docs/contracts/PILOT-O01-USAGE.md) for private per-claim usage facts, unknown-aware synthetic estimates, bounded recovery and safe aggregate reporting. This is a contract freeze before separately leased implementation; actual provider prices/calls, invoices, production monitoring, retention and human/live-operation acceptance remain open.

## Saved explanation mechanics locally delivered — 3 October 2026

PILOT07 [issue124](https://github.com/ronslink/hatoove/issues/124) has independently reviewed storage, worker, API/export/deletion and client delivery with [local evidence](work/implementation/PILOT-07-RESULT.md): final clean browser15/15,45 screenshots, actual disposable PostgreSQL checks and verified cleanup. Simulation variants cover five languages; real native/educational review and translated-content acceptance remain open. Publication follows final record review and staged scan, stacked onC03PR125. Required hosted CI is still account-blocked and this stack remains unmerged. O01 next has a bounded corrected-contract drafting lease only; human/device/provider/privacy/legal/live gates remain separate.

## C-03 delivered and saved explanations active — 3 October 2026

[PR125](https://github.com/ronslink/hatoove/pull/125) delivers independently reviewed attributable review/withdrawal behavior with [local evidence](work/implementation/PILOT-C03-RESULT.md); Q01 accessibility is PR123 and S6 admission is PR120. The required hosted jobs still cannot start under the GitHub account billing/spending restriction, so none of this stack is merged. [Issue124](https://github.com/ronslink/hatoove/issues/124) implements immutable saved explanation representations and read-only language switching under the [reviewed contract](docs/contracts/PILOT-07-EXPLANATIONS.md), using bounded separate authors and stubs. O01 usage/reporting follows its corrected design after worker/adapter ownership releases. Actual educational/native/audio, device, privacy/security/legal, provider and live-operation gates remain distinct; full pilot completion is not claimed.

## EXAM-S6 locally verified; remaining pilot engineering — 3 October 2026

Complete public DTZ admission is independently reviewed at `7b3438a`: core16, canonical parity81, wrapper9, admission12, payments16 and browser7 pass. [S6 evidence](work/implementation/EXAM-S6-RESULT.md) records the exact boundaries. Hosted CI and integration remain blocked separately. The next engineering contracts address named exact-version content review and versioned saved-assessment explanations/language switching. The older milestone matrix below is historical and must be reconciled against implemented source/evidence, not treated as the current backlog. Human content/device/privacy/security and live-operation gates remain open; the full pilot goal is not complete.

## EXAM-S6 independent review corrections — 3 October 2026

Learner admission and payments are independently reviewed; the reproduced owner/exam lock inversion is corrected in `4464b21` with twelve admission checks. The remaining SQL/canonical-reader parity correction has Ron's explicit approval for code and disposable tests. Public browser acceptance has preliminary7/7 evidence, with final combined verification pending the correction. [Issue119](https://github.com/ronslink/hatoove/issues/119) remains active. This is delivered engineering under review, not green hosted CI, integration or product acceptance. The GitHub account block and human content/device/live-operation gates remain unchanged.

## EXAM-S6 admission gates active — 3 October 2026

**EXAM-S6-20261003-A, [issue119](https://github.com/ronslink/hatoove/issues/119), contract b001985.** Three acknowledged authors own separate core SQL, learner admission and payment paths from reviewed S5 d31a763. [S5 PR118](https://github.com/ronslink/hatoove/pull/118) is open and independently reviewed; local default browser199, full-mock browser8 and Compose37 pass. Its seven required hosted jobs stopped before any test step because of the account billing/spending block (runs37132454660/37132454653). No green CI or merge is claimed. S6 adds one current complete DTZ predicate across discovery, new learner work and offers, with restricted SQL backstops and preserved pinned continuations. Synthetic approval exists only in disposable fixtures. Default telc-only configuration, original learner records and all human/live-operation gates remain unchanged.


## EXAM-S5 engineering delivered; integration pending — 3 October 2026

**EXAM-S5-20261003-A / EXAM-S5B-20261003-A, issue117.** The isolated candidate implements private fixed audio, durable playback recovery, assigned telc writing and complete written mocks with immutable ordered time windows. Exact telc60/DTZ45 objective coverage remains separate from writing feedback. All author slices and review corrections have independent source approval, including rights-withdrawal/assessment serialization and unknown audio receipts at group boundaries. S5A browser12, S5B browser8, focused S5B package9/backend8/client19 and PostgreSQL package13/backend16/worker13 pass; Compose37/OpenAPI51 and forward S3/S4/media/payment checks pass. [Evidence](work/implementation/EXAM-S5-RESULT.md) distinguishes technical signals from approved spoken content and physical-device acceptance. Retained default browser199, classifier11 and deletion20 also pass; final closeout review precedes the stacked PR. Hosted CI remains account-blocked; no merge is claimed. Order stays S4PR114, paymentsPR116, S5, then S6. S6 atomic public DTZ admission is being inventoried separately. Canonical draft/data and human/live-operation gates remain preserved.


**EXAM-S4 delivered and independently reviewed, 3 October 2026:** [PR #114](https://github.com/ronslink/hatoove/pull/114) contains internal DTZ writing with immutable A/B choice, criterion-specific simulation feedback, preserved writing/revisions and exam-bound credit. S4 browser 14/14, PostgreSQL 17/17, retained telc browser 199/199 and Compose 37/37 pass; [evidence](work/implementation/EXAM-S4-RESULT.md) records review and recovery checks. **Integration is blocked by GitHub Actions account billing/spending limits; no CI test steps started and the PR remains unmerged.** Restore Actions and rerun CI before merge. Default availability is telc-only; complete DTZ release and human content/device/product acceptance remain separate. Existing learner runtime/data and unrelated canonical payment work are preserved. S5 requires a new bounded lease after S4 integration. Earlier next-slice statements below are historical.

**EXAM-S3 merged, 3 October 2026:** [PR #111](https://github.com/ronslink/hatoove/pull/111) merged internal DTZ reading as `4eab9a9` after independent approval and seven green CI jobs on `693f4ac`. The original five-part/25-item form, grouped passages, cloze, saved review and two-exam recovery pass S3 browser14/14, PostgreSQL10/10, retained telc browser199/199 and Compose37/37. [S3 evidence](work/implementation/EXAM-S3-RESULT.md) records scopes and limitations. Default availability remains telc-only, content is generated/unreviewed/internal, task fixtures are disposed, and canonical main is updated. Existing learner runtime/data and paused work are preserved. **Next: S4 internal DTZ writing under a new bounded lease.** Human content/device/product acceptance and complete DTZ release remain separate. Earlier next-slice statements below are historical.

**EXAM-S2 merged, 3 October 2026:** [PR #108](https://github.com/ronslink/hatoove/pull/108) merged the minimal release/importer and saved telc reading section as `7960c61`, after independent review and seven green CI jobs at `d05dbb8`. Browser 199/199, Compose 37/37 and package/run PostgreSQL suites 15/15 and 14/14 pass. [S2 evidence](work/implementation/EXAM-S2-RESULT.md) records immutable imports, saved answers, finalisation, resume and review repairs. The first form is untimed 20-item section practice. Canonical main is updated; existing learner runtime/data and paused work are preserved, task fixtures disposed. **Next: S3 internal DTZ reading under a new lease.** Complete DTZ release and human acceptance remain separate.

**Prior S1 delivery update, 3 October 2026:** EXAM-S0 and EXAM-S1 are merged. [S1 evidence](work/implementation/EXAM-S1-RESULT.md) records stable preparations, exam-bound credits, atomic registration, save-safe switching and current review fixes. [PR #105](https://github.com/ronslink/hatoove/pull/105) merged as `bcd69b7` after independent review and seven green CI jobs. Browser 184/184 and Compose 36/36 pass. The existing local database is backed up and preserved, migration 0023 is applied, and the refreshed app is healthy. **Next: EXAM-S2, minimal release/importer and saved telc section mock**, continuing in the requested new implementation chat. Complete DTZ and product/content/device/provider/security acceptance remain separate; older delivery paragraphs below retain their historical dates.

**Adopted direction, 2 October 2026 — EXAM-ADOPT-20261002-A:** Ron confirmed that the product delivers **mock exams for preparation, not official examinations**, and adopted Claude's recommendations. [The revised architecture](work/implementation/MULTI-EXAM-ARCHITECTURE-20261002.md) now governs the next delivery order: S0 hardening → S1 telc preparation journey → S2 minimal package/release and saved telc section mock → S3 DTZ reading → S4 DTZ writing → S5 listening and complete written mocks → S6 integrated acceptance. This supersedes earlier next-slice and second-package order below, without changing recorded implementation history. Preparations bind stable exam identities; mock runs retain exact versions. Use one minimal release manifest, skip single-option selection and autosave before exam switching. Partial practice stays labelled as such; complete written mocks require every target written section including reviewed audio. No official results, certification, proctoring or overall pass prediction. **Plan adopted; new runtime work and product acceptance remain pending.** [Implementation plan](IMPLEMENTATION_PLAN.md), [board](work/BOARD.md) and [D9](work/implementation/D9-EXAM-PACKAGES.md) record the same decision.

**Release defaults fixed by Ron:** DTZ reading/writing slices are internal milestones; **release the complete supported DTZ written package together**, including listening. Each DTZ recording plays **once in practice and once in mock-exam mode per respective attempt**, with no extra play from reload or device return. **Credit is for one selected exam package only**: no shared pool, transfer or refill when changing preparations. S1 establishes exam-scoped balances/debits, and S6 verifies all DTZ release gates together. Current telc playback remains defined by its own reviewed blueprint. No production deployment or payment activation follows from this plan.

**Integration reconciliation, 2 October 2026:** INTEGRATE-20261002-A combines completion head79a1659 with main4f76b94 through a normal merge. Main's only divergent change,61f7845, records historical #54/#56/#57 merges and the earlier multi-user transition. That history remains in Git and the board; the later pilot plan, Docker-only runtime, orange design and completed learner contracts govern current behavior. No retired single-user surface or older unimplemented-state claim is restored by this documentation merge.

**Current delivery update, 2 October 2026:** [INTEGRATE-20261002-A](work/implementation/INTEGRATE-20261002-RESULT.md) merged the completed learner stack through [PR #98](https://github.com/ronslink/hatoove/pull/98), main `04e52dc`, after independent review and seven green applicable CI jobs. Saved-writing history/revisions/export, recovery, German entry, readable guides, mobile navigation and sentence practice are now on canonical main. Integration also closes stale-tab account actions and submitted-draft discard, restores writing close/reopen, and delivers **D8 optional local-voice read-aloud** for examples and saved comments. Complete browser132/132 and real PostgreSQL race/export9/9 pass. Docker4300 is refreshed from `D:\Hatoove`, its existing volume preserved and backed up; the board and implementation plan match. Older absence claims below describe their inspected base. Qualified content, physical devices, listening recordings and live-model security/privacy/cost gates remain open; no full product acceptance is claimed.

**Regenerated:** 1 October 2026, after the workspace relocation to `D:\Hatoove` and Ron's direction change.
**Base inspected:** `59b1929` (`codex/workspace-relocation`, pushed to `origin/codex/workspace-relocation`), working tree clean.
**Governing product requirement:** [PILOT_BUILD_PLAN.md](PILOT_BUILD_PLAN.md). This document is its delivery order and progress record.
**Supersedes:** `work/implementation/FUNCTIONAL-ROADMAP.md` — the writing-first minimum functional product. The removal is recorded in §10.

---

## 0. The direction in force

Ron, 1 October 2026, verbatim:

> "we also need to frame this as a saas project that allows students to prepare for different exams online b1 german will be one of the languages but there will be others probably next will be english tests that are recognized and standardized. The feature we are trying to introduce explanations in users language to make understanding concepts easier as our differentiator and perhaps speech synthesis"

> "our goal is to have a saas working application locally"

> "lets stick to the pilot plan and remove the other"

> "we need to remove the local run version of the app completely as we are running the docker server based version only there are no two version of the app"

Five consequences:

1. **The pilot plan governs.** `PILOT_BUILD_PLAN.md` is the product requirement again, and the writing-first minimum functional product is withdrawn as a plan. This matters beyond bookkeeping: the MFP deferred objective practice, listening, a study plan and the full written mock to *after* its own end, and it narrowed the client to about seven screens. The pilot plan treats reading, language elements, listening and writing as one written-section product (`PILOT_BUILD_PLAN.md:21`).
2. **The product is multi-exam, not a German app.** telc Deutsch B1 is the **first exam package**, not the product. The pilot plan already states the rule: *"Keep the exam package, exam language, instruction language and purchasing market independent"* (`:58`), and *"Similar proficiency levels do not make telc, DTZ, Goethe and IELTS interchangeable"* (`:35`).
3. **First-language explanation is the differentiator**, and it is a core-offer requirement, not an upsell: *"Native-language instruction belongs in the core offer; it is not a premium surcharge"* (`:62`).
4. **"Working locally" is the acceptance target** — a complete SaaS running on this machine, ahead of any hosting question.
5. **There is ONE version of the application, and it is the Docker server.** The host/local run is removed entirely, not deprecated or kept as a fallback. This is the answer to the question the relocation PR left open, and it settles decision D11.

**The D11 question is closed.** The relocation PR recorded it unresolved: *"Clarification is pending whether that means the complete local application, on-device AI or both"* (`handoff/ron-agent/WORKSPACE-RELOCATION-PR.md:11`). The answer arrived as the runtime direction in consequence 5 above: **the complete application, served by Docker Compose, with provider stubs** — and **no on-device AI**, which is not in scope. Built by DOCKER-ONLY-01; see §1 "Architecture: DECIDED".

---

## 1. The product

An online preparation service with original mock exams and supporting section practice structured for the learner's chosen standardised exam. It saves attempts, marks objective responses on the server and gives formative writing feedback, explaining requirements, criteria and mistakes **in the learner's own language**. It does not supply an examination board's item bank or administer official exams.

Four axes stay independent (`PILOT_BUILD_PLAN.md:58`):

| Axis | Meaning | First instance |
|---|---|---|
| Exam package | task types, item counts, timing, keys, weights, rubric, thresholds | telc Deutsch B1 written |
| Exam language | the language the learner answers in | German |
| Instruction language | the language explanations are written in | de/en/uk/ar/tr (`:62`) |
| Purchasing market | currency, price, allowance, term | unvalidated (`:74`) |

The commercial hypothesis on record is a direct-to-learner, fixed-duration exam pass initially tested as an eight-week term (`:31`), with a regional price catalogue by market, exam package, pass duration and allowance (`:64`). **None of that is in the local milestone.**

### Architecture: DECIDED, and running

**Docker-only execution (Ron, 1 October 2026):** the server stack is started with Docker Compose. The separate host Node setup and local installer are retired by DOCKER-ONLY-01. This does not delete existing database volumes or authorize deployment. See [DOCKER-ONLY-01.md](work/implementation/DOCKER-ONLY-01.md).

**The API is the product and the whole stack runs in containers.** The client is thin: it holds no
state, no provider key and no grading logic, and it submits a reference and receives a result.

**There are no two versions of the application.** There is one runtime, it is the containerised
server, and nothing starts a host process alongside it by accident (`npm start` delegates to
Compose). This is a settled decision, not a transition state.

Four things are decided, built and verified rather than proposed:

1. **One runtime, and it is Docker Compose** — no host launcher, no installer, no parallel local app.
2. **The page surface is auth-gated.** Only `/signin`, `/assets/design/**`, `/api/auth/**` and
   liveness are public; everything else needs a verified session. Before this, `data/seed.json`
   served all 180 answer keys to anyone.
3. **The supplied design is the driver and it is tracked** — byte-pinned in `public/assets/design/`
   with its licences, and `/` serves the Hatoove shell built from it.
4. **Interface German, explanations per learner** (§4 rule 6).

### Architecture: PROPOSED, and awaiting a decision

Neither of these is in force, and neither may be cited as settled. They are recorded so the options
are visible, and each names the decision it waits on.

- **The multi-user integration layer** — inference, speech, email, payments and object storage behind
  one port each, owner-attributed, allowance-bounded and ledger-debited. The *principle* follows from
  being multi-user rather than single-user and is not really optional; the *implementation and its
  providers* are unbuilt and unauthorized. [INTEGRATIONS-01.md](work/implementation/INTEGRATIONS-01.md), **D5/D6/D8/D10**.
- **The generated-content pool** — generate once into a shared, reviewable pool instead of per
  learner, with explanations cached per `(item, language)`. The economics are compelling; the fill
  policy, the target size and the reviewer are Ron's. [CONTENT-POOL-01.md](work/implementation/CONTENT-POOL-01.md), **D12/D13**.

---

## 2. The immediate objective: a working multi-exam SaaS application locally

There are two local milestones, and the objective needs both. LM-1 makes the **product** work locally; LM-2 makes the **platform** work locally. A single-exam local app would satisfy neither the multi-exam framing nor the claim that a second exam is additive.

**LM-1 — the product works locally.** On this machine, with PostgreSQL available, one documented sequence brings the product up — disposable database, migrations applied by the migration command only, the telc B1 written package seeded, API and worker running, provider/email/payment as stubs — and a learner can:

> register with email and password → sign in → set exam date and explanation language → see the servable task list → answer reading and language-element items marked **on the server** → write and submit a response → leave → return **on a fresh browser profile** to the exact saved text and saved feedback **with a first-language explanation** → revise → see factual history → export → delete the account.

**LM-2 — the platform works locally.** DTZ completes the same journey through the shared application, with no exam-specific fork or rewriting of existing learner history. Content using supported capabilities is additive; a genuinely new task interaction needs a reviewed renderer and validator. Required safe forward schema changes are permitted. The adopted EXAM-S sequence replaces the earlier PILOT-11 English-first assignment; English remains a later candidate.

**Evidence standard for LM-1 and LM-2** (executed output, never a claim):

1. `node tools/journey-api-check.mjs` reports **0 failed**, and every leg that is not yet implemented prints `PENDING <slice>` and **does not count as a pass** — the counter already behaves this way, which is why it is the programme's measure of "functional".
2. A browser run of the same journey on a fresh profile, on desktop and a 390 px viewport, with the old client retired from `/`.
   > **Progress, 2 October 2026 — PARTLY MET, and the part that is met is the part that was missing.**
   > `node tools/app-browser-check.mjs` (56 legs, 56 passing) now executes a browser run of this journey on
   > a disposable Compose stack, on a fresh profile, at **1440×900 and 390×844, in light and dark**, with
   > screenshots. The old client's page IS retired from `/`: `/` serves the brand site and the learner
   > application is `/app/`. **What is NOT yet in that run:** the writing half of the journey
   > (write → submit → saved feedback → revise → export → delete) is not built in the client at all, so it
   > cannot be in the browser evidence. The run is also headless Chromium on a desktop OS: it does not
   > discharge the real-device gate. Both limits are asserted in the check's own output, not just here.
   > The old client's remaining files (`public/js/**`, `public/styles.css`) are PILOT-17 and are still
   > served-or-load-bearing; "retired from `/`" is true of the route, not yet of the tree.
3. The bring-up sequence executed from a clean state, including a deliberate failure leg: missing configuration exits non-zero **before** `listen()`.
4. **LM-2 only:** the second exam's legs run the same assertions against the same runtime, and a check proves the first exam's learner records are untouched by the second exam's presence — the pairing that fails if exam identity leaks into global keys (§6).

Both are *functional* milestones on stubs. They close no human gate and establish no exam validity, model quality or production readiness.

---

## 3. What exists today, verified at `59b1929`

The platform substrate is real, and it is why a local milestone is reachable at all.

| Capability | Where | State |
|---|---|---|
| Owned auth: `scrypt:<salt>:<hash>` passwords, `timingSafeEqual`, server-side sessions, cookie | `server/owned-postgres/sessions.mjs:26-39,77-82` | Works. Cookie is `HttpOnly; SameSite=Lax` with **no `Secure`**; no rotation, expiry sweep, verification or recovery (`accounts.mjs:20-22`) |
| Six restricted PostgreSQL roles, `NOINHERIT NOSUPERUSER NOBYPASSRLS`, connection limit 10 | `server/owned-postgres/provision.mjs:88,203` | Works |
| `ENABLE`+`FORCE ROW LEVEL SECURITY` and owner policies on all seven owned tables | `server/migrations/0003-isolation.sql:25-76` | Works |
| Migrations applied only by `server/migrate.mjs`, sha256 ledger, tamper refusal, runtime never migrates | `migrate.mjs:10-12,29-42`; `provision.mjs:216-222,267-305` | Works |
| Worker: `FOR UPDATE SKIP LOCKED` claim with `lease_token`/`lease_until`, lease-fenced completion, expired-lease reclaim, one debit, `tries < 3` | `server/owned-postgres/worker.mjs:107-120,153-191,205-232` | Works. A real child-process worker was proven end to end (journey leg J7) |
| Versioned, immutable, shared-content tables carrying rights/review status | `server/migrations/0006-content-and-catalogue.sql:2-37,86-103` | Exists — **writing-only and not exam-scoped** |
| Journey harness as the functional counter | `tools/journey-api-check.mjs` | **5 passed, 5 pending, 1 failed** — J4 is a REAL defect, see below |
| Offline regression baseline | `tools/check.js`, `writing-check.js`, `feedback-check.js` | 101 / 9 / 14 |
| Table-class guard: an unclassified table fails | `tools/table-class-check.mjs` + `tools/lib/catalogue.mjs:20,23,30` | Works: 18 tables, 0 failures |

**Why J4 fails, measured 2 October 2026 — it is the product, not the check.** The leg asks for the writing task list with `family=SA1`, the exam model's own writing part id (`public/js/blueprint.js:76-77`, listed in `SUBTEST_ORDER`). `GET /api/v1/tasks` validates `family` as `/^[a-z][a-z0-9_-]{0,31}$/` (`server/owned-api.mjs:405`) and refuses it; its sibling `GET /api/v1/objective-sets` requires exactly those UPPERCASE ids and refuses lowercase. Two routes, one query parameter, opposite conventions, neither matching the blueprint. PILOT-04 turned this leg from PENDING into FAIL when it implemented the route, and nobody saw it because the CI job SKIPS `journey-api-check` (the session-boundary step fails first). One convention is needed — the evidence favours the blueprint — and until it is chosen the counter cannot be green.

**Content on hand:** 24 objective sets / 180 keyed slots / 6 writing prompts, each slot carrying an inline German `why`; **0 tracked audio files**, so the 9 listening sets are unservable (`docs/content/DISCOVERY.md:89`). No `data/*.json` file carries `rights_status` or `review_status` — governance exists only as database columns, and every seeded row is `unreviewed` / `unknown`.

**What does not exist yet — each of these is on the path to LM-1 and LM-2:**

| Missing | Consequence |
|---|---|
| `server/runtime.mjs` — runtime composition. **PR #89 is unmerged** and its last commit is `ARCHIVED UNVERIFIED` | The server still builds its API through the fixture path |
| ~~Family naming: the writing family is `writing` while objectives are `LV1`/`HV3`~~ **CLOSED 2 October 2026** | One parser (`parseFamily` in `owned-api.mjs`) now serves both catalogue routes: a **PART ID** (`LV1`–`LV3`, `SB1`–`SB2`, `HV1`–`HV3`, `SA1`) or a **KIND** (`writing`, `lv`, `sb`, `hv`), both case-significant, everything else `422 invalid_family`. No stored row was rewritten: `objective_set.family` really is the part id and `task_version.family` really is the kind, which is why the parser maps one vocabulary onto both. A part id **narrows to that part**, a kind **narrows to the group**. `journey-api-check` J4 — the only red leg in the only red CI job — now passes, and the red was *visible* because retiring `session-boundary-check` removed the step that used to mask it |
| ~~Removal of local single-user mode; the legacy routes are still live when accounts/SaaS are off~~ **CLOSED 2 October 2026 (SPA-RETIRE 6)** | The legacy API is **deleted, not gated**: `/api/config` (GET/POST), `/api/ai` and `/api/ai/test` have no handler in `server.js`, and the provider client they used is gone with them, so no HTTP route in this file can reach the provider at all. The learner's exam date is `GET/PUT /api/v1/settings`, per account. Absence is asserted by `retired-surface-check` R8/R9, by an **authenticated 404** in `docker-stack-check`, and by `S-absent`/`S-recorded` in `api-spec-check` |
| `GET /api/v1/tasks` | No learner can discover a servable task; the seeded catalogue is unreachable from a client |
| A server-side objective marking route | Reading/language-element answers cannot be marked authoritatively |
| Any audio asset model, and any audio file | Listening cannot be served at all |
| `public/app/` | No new client; the old SPA is still the entry point |
| `SETTINGS_LANGUAGES` is `Object.freeze([])` (`settings.mjs:41`) | Any ≤16-character string is accepted as an explanation language — the "supported enum" the design record assumes does not exist |
| Email port | Later, and gated |
| Pricing/entitlements, checkout | **In scope** — `PAYMENTS-SLICE-01`; **Stripe** (D15). Live keys and real charges stay owner-gated |

**Known landmines** — verified, and each could waste a slice:

1. **A CRLF checksum trap.** `server/migrations/MANIFEST.json` digests match **LF-normalised** bytes, but `provision.mjs:120-121` hashes **raw** bytes and every file in this checkout is CRLF. A checksum comparison against the manifest therefore differs for **all six** migrations. `MANIFEST.json` currently has no code reader at all. This is the defect class that once let a discrimination leg silently no-op.
2. **`0004`'s owner policy is missing its `TO` clause** (`0004-account-settings.sql:14-17`), so unlike `0003`/`0005` it applies to `PUBLIC`.
3. **The fixture worker has no lease fence** (`fixture.mjs:110-133`) while the real runner does. A lease leg run against the fixture proves nothing about the runner.
4. **`verification` is touched by no code** (`0001:7`; comments only).
5. **The fixture does not execute the real migration files.** It applies the two spike SQL files, then `0003` rendered, then generated SQL (`bootstrap.mjs:110-121`). A green fixture run is not evidence that `0001`–`0006` apply as written.
6. **A mixed-case `OWNAPI_PG_SCHEMA` silently breaks every pool** (found by independent review; pre-existing, not introduced by a recent slice). `persistentRolePool` passes `-c search_path=<schema>,pg_catalog`, and the GUC parser folds a mixed-case name to lowercase, so the pool lands on `pg_catalog` and DDL fails with *permission denied for schema pg_catalog*. Lowercase works; the default `hatoove` is lowercase, which is the only reason this has not bitten.

---

## 4. The differentiator: explanations in the learner's language

This is the feature Ron named: native-language explanations support understanding while task evidence remains in the exam language. Translate saved assessment explanations without silently regrading an attempt. Record assisted and timed modes distinctly in factual history; do not report readiness or an overall pass prediction.

**Rules that make it honest and affordable:**

1. **Explanations are derived from the saved assessment, never a second grading pass.** Reopening a result or switching language must not produce a new grade (`:58`).
2. **The language is snapshotted on the job at submit.** Changing the setting later re-renders explanations from stored evidence; it never regrades.
3. **Each explanation is versioned content keyed by (task/rubric version, criterion or item, language)** — not a per-request model call. This is the load-bearing design decision: it makes quality reviewable once per language instead of once per view, makes cost one-time instead of per-render, makes results deterministic, and lets speech synthesis reuse the same bytes.
4. **Review status is per (item, language) and visible.** The ladder is `unreviewed` → natively reviewed, surfaced as a plain label; the MFP's `Übungsfeedback – keine telc-Bewertung` treatment generalises to a "not natively reviewed" label for any language. C-06 stays open until a native speaker signs a language.
5. **A missing or failed explanation is not a grade.** A pending or failed assessment stays explicitly unassessed, with the learner's text preserved.
6. **Exam material is never translated, and the interface stays German.** Only the explanation layer moves. The retired plan's "German chrome" invariant was superseded by the pilot plan's four-axis rule, which left the interface language open — but the decision has since been made **and built**: `public/app/` is German chrome (Heute, Üben, Fortschritt, Einstellungen), and the only per-learner language is the explanation setting. So of the four independent axes, three are settled here: exam package (telc B1 first), exam language (the exam's own), instruction language (German chrome, per-learner explanations). Only the purchasing market is still open.

**Where it plugs in:** the worker already carries `task_version`/`rubric_version` on the job and stores `model_version`/`prompt_version`/`rubric_version` on the assessment (`worker.mjs:124,138-139,166-168`). The explanation entity is a sibling of `assessments`, not a rewrite of it.

---

## 5. Speech synthesis — the permitted roles, and the one that is forbidden

The repository's rule, stated twice, and both are correct:

- `IMPLEMENTATION_PLAN.md:227` — *"Reading a transcript or playing browser-generated speech is not a substitute for a listening assessment."*
- `IMPLEMENTATION_PLAN.md:148` (gate C-04) — *"no browser-TTS substitution"*, for fixed versioned listening recordings.

**That is an exam-fidelity rule, not a ban on synthesis.** A scored listening item must present native pronunciation, exam pacing and the published play counts (`PILOT_BUILD_PLAN.md:46`); synthetic speech cannot supply those, and pretending otherwise is precisely the dishonesty this programme refuses.

| Use | Verdict |
|---|---|
| Reading an explanation, hint or feedback aloud | **Permitted** — accessibility for the differentiator itself |
| Pronouncing an exam-language word, phrase or example | **Permitted**, as a study aid |
| Guided-practice hints | **Permitted**, labelled as assistance |
| Any scored listening item, diagnostic or mock listening section | **Forbidden** — needs fixed reviewed recordings and C-04 |
| A "generated examiner voice" | **Out of budget** (`PILOT_BUILD_PLAN.md:72`) |

**Implementation: synthesis is two different jobs, and they need different answers.** This record
previously said "browser first" while `INTEGRATIONS-01.md` said "server-side". Both were right about
a different job, and neither generalises to the other:

| Job | Mechanism | Why |
|---|---|---|
| Reading a learner's **own on-screen text** aloud — an explanation being read, a word pronounced | **Browser synthesis**, with an honest "no voice for this language yet" state | Free, private, instant, never leaves the device. Its weaknesses — per-device inconsistency and absent uk/ar/tr voices — do not matter for a one-learner, one-view rendering |
| Anything **pooled, reviewed, shared or scored** | **Server-side synthesis**, cached per `(text, language, voice)` | The bytes must be identical for every learner, reviewable once and reproducible. A browser voice cannot be reviewed, cannot be cached for anyone else, and varies by device |

So **D8 is not "browser versus server"**. It is: which provider gives the *pooled* role its voice,
and whether a server-side voice for uk/ar/tr is worth its per-play cost (P-03, a data processor) at
all. The browser role needs no decision — it is the cheap default for on-screen text.

`public/js/speech.js` already drives the Web Speech API (`:14,175-190`) with a German-only voice
filter (`:23`) and a German-only picker (`ui.js:892-916`). Whatever is chosen, **there is never a
silent fallback to German**: a learner who asked for Ukrainian and hears German has been told
something false about their own product.

---

## 6. Exam packages: lock the seams now, build the second exam later

**Do not build the second exam yet. Do make identity exam-scoped, so adding one is additive rather than a migration of learner data.**

The codebase has **no exam entity at all** — a repo-wide search for `exam_id|examId|exam_slug|examSlug|exam_code` returns **0 matches**, and `learner_settings` carries only a free-text `exam_date` (`0004:4`). The concrete couplings:

1. **Content/rubric/task primary keys are global.** `content_version_id`, `(task_id, version)` and `(rubric_id, version)` cannot hold two exams' `writing.formative@v1` (`0006:2-37`). The `family` column (`:5,15,25`) is unconstrained text that nothing reads as an exam key.
2. **The blueprint is a module singleton** (`public/js/blueprint.js:15-105`): `TOTAL_POINTS`, `WRITTEN`, `ORAL`, `GROUPS`, `PARTS`, `SUBTEST_ORDER` and `NODE_WEIGHTS` are constants consumed directly by `engine.js:16` and `exam.js:22`. Part ids are **global and persisted** in progress keys, so `LV1` in two exams collides.
3. **Scales are hardcoded to telc's**: pass `written ≥ 135 AND oral ≥ 45` (`engine.js:262-266`), grade bands 90/80/70/60 (`:270-276`), `objectiveMax = 180` (`mock-outcome.js:118`).
4. **Client state is exam-branded**: `b1prep.state.v1`, `b1prep.scope.v1`, `X-B1Prep-Account` (`store.js:18,25,30`).
5. **Static identity is not data**: `index.html:6,7,44`; `dashboard.js:94`.

**Minimum additive change for PILOT-04:** an `exam_package` row with a stable id; `exam_id` + `level` + `exam_language` columns on `content_version`, `rubric_version` and `task_version`, with slugs prefixed by exam; the blueprint loaded per exam rather than imported as a singleton; and per-exam namespacing of persisted progress keys. The pilot plan's own target records already name `exam_packages`, `rubric_versions`, `content_versions`, `content_assets`, `products`, `market_prices`, `orders` and `entitlements` (`PILOT_BUILD_PLAN.md:172-177`) — that list plus an audio asset model is the target schema.

**A rights and trademark constraint that is easy to get wrong.** Exam boards own their item banks and their marks. *"Use public or licensed material to understand the blueprint and create original reviewed practice; a public download is not blanket permission to republish a question bank"* (`:54`). Naming a third-party exam and teaching its format is normal; reproducing its items is not. Every exam package needs its own `rights_status` provenance from the first row, and an `unknown` default must keep serving nothing.

### The next seam, before it is needed: purchases are per exam

Ron, 2 October 2026: *"right now we have only one exam prep however in future we will have several users can purchase so we need to keep this in mind in our design"* and *"and data model"*.

Measured today, against the running schema [EXECUTED]:

| | |
|---|---|
| `entitlements` | **`PRIMARY KEY (owner_id)`** — one GLOBAL allowance per learner |
| `exam_id` present on | `content_version`, `exam_package`, `rubric_version`, `task_version` |
| `exam_id` absent from | `entitlements`, `submissions`, `assessments`, `usage_ledger` — the entire purchase and debit path |
| the debit lock | `SELECT * FROM entitlements WHERE owner_id = $1 FOR UPDATE` (`adapter.mjs:188,233,252`) — **exam-agnostic** |

**That is a design defect waiting for the second exam.** Buying exam A would grant an allowance spendable on exam B, and `used` could not be attributed to what was actually bought. It is invisible with one exam and wrong with two — which is exactly the class of seam this section exists to lock.

**The change, when it is made:** key `entitlements` by `(owner_id, exam_id, term)` rather than by `owner_id`; attribute usage through `submissions → task_version.exam_id`; and record what was sold as a product per (exam package, market, term) — the pilot plan already names `products`, `market_prices`, `orders` and `entitlements` (`PILOT_BUILD_PLAN.md:172-177`).

**Why it is NOT done now:** it changes the row the one-debit transaction locks, and one-debit is a proven property (journey leg J7). That needs its own slice with its own discrimination leg, not a hurried edit. It is **PILOT-20**.
---

## 7. Delivery order

Ordered to **LM-1 and LM-2**. The state column records what was true at `812408c` (the docker-only head) unless a row says otherwise; the stack has moved on since `59b1929`, and the delivered rows below were each re-verified when their PR was opened.

| Slice | Purpose | State | Depends on |
|---|---|---|---|
| **PILOT-01** | Historical host bring-up; launcher and checker retired by DOCKER-ONLY-01 | **Retired** — earlier 10/10 is historical only | — |
| **PILOT-01b / DOCKER-ONLY-01** | Docker Compose is the supported server launcher: db → migrate → app + worker; persistent volume; explicit runtime build context | **Under review** — see DOCKER-ONLY-01 for executed evidence | — |
| **PILOT-01c** | **The page surface is auth-gated.** Before it, `GET /` served the app and `GET /data/seed.json` served **180 answer keys** to anyone. Public is only `/signin`, `/assets/design/**`, `/api/auth/**` and liveness | **Delivered** — 8/8 legs, not reviewed, not merged | PILOT-01b |
| **PILOT-02** | **Runtime composition**: the API is built from `server/runtime.mjs` over restricted pools only, and sign-up provisions through the `SECURITY DEFINER` `provision_learner`. **Independently re-verified 1 October 2026 [EXECUTED]:** the checker is 6/6 at `74fb158` and 4/6 red at the base, so it discriminates; `provision_learner` is SECURITY DEFINER, migration-owned, `search_path`-pinned, EXECUTE to the auth role only; and the base runtime was **observed in `pg_stat_activity` connecting as the `provisioner` pool**. **No merge conflicts.** Two gaps remain: the checker gates **nothing** — no CI job invokes it — and no `MFP-02a.md` record exists, because step 4 never happened. **Before any merge, run the migration**: the head moves to `0008` and the live install's ledger is at `0006`, so sign-up answers 500 `schema_behind` until it runs | **Verified, not merged** — CI gate missing. **Also outstanding from the slice:** the `provisioner` role, its `INSERT` grant on `entitlements` and its two policies **still exist** — the runtime no longer uses them, but removing them is a later slice's job | PILOT-01 |
| **PILOT-03** | **One runtime**: either removed flag present → refuse to start; required config missing → exit non-zero before `listen()`; `createServer()` defaults to not-ready; `/api/config`, `/api/progress`, `/api/ai`, `/api/ai/test` answer **404**; bind host from config | **PARTLY DONE, 2 October 2026** — `retired-surface-check` R8/R9 + `docker-stack-check` assert the four paths are ABSENT (401 anonymously, 404 with a session); the remaining parts are unverified | PILOT-02 |
| **PILOT-04** | **Exam-scoped identity** (§6) + `GET /api/v1/tasks?exam=&family=` honouring a serving policy (`approved` fail-closed, or `approved+unreviewed`). Every seeded row is `unreviewed`, so serving under `approved` must return an **empty** list — a check that always returned six rows would be wrong | Planned | PILOT-03 |
| **PILOT-05** | **Objective package served and marked on the server**: LV1–3 and SB1–2 (15 sets, 180 keyed slots) as task versions; keys in a table granted to **no** runtime role; marking through `SECURITY DEFINER`; answer and `why` revealed only after submission | Planned | PILOT-04 |
**AUDIT FINDING, 2 October 2026 [EXECUTED]:** `task_version` holds **6 rows, family=`writing` only** (`SELECT family, count(*)` -> `writing = 6`). `data/seed.json` holds the eight objective families (LV1-3, SB1-2, HV1-3) as 24 sets with 180 keys, and **none of them is in the database**: `0006` seeds only the writing prompts. So `/api/v1/tasks` can list writing today and CANNOT list reading or language elements until that corpus is migrated into `task_version` (or regenerated). This decides whether `data/**` and the old SPA fetches of it can be deleted at all.
| **PILOT-06** | **Writing → worker → validated feedback**: task binding, server-owned prompt and rubric, structured-output validation, one debit, honest unassessed failure. The substrate already works (leg J7); it needs the catalogue binding and **R11** resolved before the result schema is fixed | Partly built | PILOT-04 |
| **PILOT-07** | **First-language explanations** (§4): the explanation entity, generation from the saved assessment, versioning by (task/rubric, criterion, language), review labels, and the snapshot rule | Mechanics locally delivered and independently reviewed ([evidence](work/implementation/PILOT-07-RESULT.md)); hosted CI/merge and real native-content acceptance open | PILOT-06 |
| **PILOT-08a** | **The design foundation**: the supplied design curated into the repository — `public/assets/design/` (tokens, fonts, logos, OFL notices) and `work/design-reference/` for reading. `.gitattributes` keeps the pinned bytes intact through a clone. See [PILOT-08A.md](work/implementation/PILOT-08A.md) | **Delivered** — 6/6 legs, not reviewed, not merged | PILOT-01c |
| **PILOT-08** | **The new client** under `public/app/`. **Shell delivered** — it replaces Certa at `/`, on the curated design system, with settings and honest empty states. Still missing: task list, objective runner, writing, result with explanation, history, each blocked on PILOT-04/05/06/07. See [PILOT-08.md](work/implementation/PILOT-08.md) | **Partly delivered** — 5/5 legs, not reviewed, not merged | PILOT-05, 06, 07 |
| **PILOT-09** | **Speech synthesis** for explanations and pronunciation (§5), with a real per-language availability state | Planned | PILOT-07, 08 |
| **PILOT-10** | **Listening package**: audio asset model with rights/checksum/duration, plus fixed reviewed recordings, play counts and failure recovery. **Gated on C-04**; TTS is not a substitute | Blocked | C-04 |
| **PILOT-11** | **Second exam package** — historical English-first proposal replaced by DTZ reading/writing/listening through EXAM-S3–S5. Shared runtime and supported content capabilities; no exam-specific fork or rewriting learner history | Superseded by adopted EXAM-S sequence | EXAM-S0–S2 |
| **PILOT-12** | **Account lifecycle**: export, hard delete, retention, late-job-after-deletion. Largely built (`DELETE /api/v1/account`; `ACCOUNT_DELETION_STEPS` at `adapter.mjs:228-240`) | Mostly built | PILOT-08 |
| **PILOT-13** | **LM-1 + LM-2 acceptance run**: two learners, fresh browser, stale writes, duplicate clicks, account switching, slow/failed/malformed provider output, and a late job after deletion | Planned | PILOT-12 |
| **PILOT-14** | **Canonical, platform-independent migration digests.** `applyMigrations` hashes the working tree's **raw bytes**, so the ledger is a function of the checkout's line endings: a database migrated from a Windows checkout refuses to advance from a Linux clone with *"refusing to apply a migration that is not the one that was reviewed"* — a false tamper alarm. A fix must accept the legacy digest for rows already applied, never rewrite them | **Defect, measured, not fixed** | — |
| **PILOT-15** | **The content pool** ([CONTENT-POOL-01.md](work/implementation/CONTENT-POOL-01.md)): `pool_spec` + the deficit loop, batched generation off the request path, dedup by `content_sha256`, explanations cached per `(item_version, language)`, and generation provenance. Provable against a **stub generator** under R10 | **Proposal — needs two decisions** | PILOT-04 |
| **PILOT-16** | **The multi-user integration layer** ([INTEGRATIONS-01.md](work/implementation/INTEGRATIONS-01.md)): inference, speech, email, payments and object storage behind one port each, owner-attributed, allowance-bounded, ledger-debited, stubbed for development. The data ports already prove the pattern; this is the external half | **Proposal — needs R5/R10 and owner authorization** | PILOT-06 |
| **PILOT-17** | **Retire the old SPA and its consumers**: delete `public/index.html`, `public/js/**`, the `data/**` route they use and the checks that exist only to serve them, each with a `RETIRED-CHECKS.md` row, once the shell covers the journey. **This is what the earlier text called "PILOT-11a" — that label collided with PILOT-11, the second exam, which is a different slice entirely** | Planned | PILOT-08 complete |
| **PILOT-19** | **The content approval process.** A review workflow that moves `review_status` from `unreviewed` to `approved` with a named reviewer, a recorded decision and an audit trail — plus the serving policy that consumes it. Ron, 2 October 2026: *"the approval process needs to be an item."* Until it exists, the default policy serves unreviewed content and tells the learner so; **nothing may be relabelled approved in bulk before this exists**, because a pool makes one bad item reach every learner at once | **New — Ron's instruction** | D2, D1 |
| **PILOT-20** | **Purchases and per-exam entitlements.** Key `entitlements` by `(owner_id, exam_id, term)` instead of `owner_id`, attribute usage through `submissions → task_version.exam_id`, and add the product/price record a purchase needs. **Today one global allowance per learner means buying exam A grants credits spendable on exam B** — invisible with one exam, wrong with two. Touches the one-debit transaction, so it needs its own discrimination leg | **New — Ron''s direction** | D14 |
| **PILOT-18** | **Email/password account lifecycle, on the database.** The four auth tables **already exist and are in use** [EXECUTED]: migration `0001` creates `user` (7 cols), `account` (13), `session` (8) and `verification` (6), all deliberately without RLS; registration writes the `user` row plus `account(providerId='credential', password='scrypt:…')`, and login joins them and retrieves the account. **What is missing is the lifecycle around them:** `verification` is created and **written by nothing** (no email verification, no password-reset token), `session` has no rotation, expiry sweep or revocation on password change, and there are no throttle counters. Build those tables/columns and the flows that use them — registration stays email + password with **no invite** (Ron, 1 October 2026). **Measured 1 October 2026 [EXECUTED]:** 12 rapid registrations **all accepted** (no throttle); 12 rapid failed sign-ins **all 401, no 429** (no lockout); `/api/auth/forget-password`, `/reset-password`, `/verify-email` and `/send-verification-email` all **404**; and `verification` holds **0** rows. Those four numbers are the acceptance legs | **Gap — the tables exist, the lifecycle does not** | D5 (R4), D6 (R5) |

**Not yet, and each has a named blocker:** **market pricing and the legal/commercial terms** (P-01/P-03: real price and market contracts, tax and withdrawal terms — the payment *path* itself is in scope, see D15); any hosting, DNS, TLS or email provider configuration; **live payment keys and real charges** (D15); live model calls (R10); on-device or embedded AI; speaking and STT (outside the pilot); a full written mock (needs reviewed content, timing and playback rules for every included section); institutional or teacher features.

**Next integration order.** Review DOCKER-ONLY-01 and the current shell/auth findings, then re-verify PILOT-02 runtime composition. Complete PILOT-03 before dependent PILOT-04 implementation; exam contract design may proceed independently. The retired host launcher is no longer an acceptance path.

**Conventions carried forward from the retired plan, because they earned their place:** one writer per shared file; a check that fails on the base before the fix; push after every step and commit the checker **early even while it is failing**; a check that never completes is not evidence; when a check fails, suspect the check first; record the discrimination leg and not just the pass; set a record's status to what is true.

---

## 8. Decisions needed

| # | Decision | Blocks | Default if unanswered |
|---|---|---|---|
| **D1** | ~~**Content rights (R1):** who wrote the 6 writing prompts and the 15 Lesen/Sprachbausteine sets, and does Hatoove own them?~~ **ANSWERED, 2 October 2026: the content is AI-generated.** The per-source record — what the tree establishes, and what it cannot — is [CONTENT-RIGHTS-D1.md](work/implementation/CONTENT-RIGHTS-D1.md). Note the count: `data/seed.json` holds **24** sets (15 servable + 9 held back for missing audio), not 15. The recorded basis becomes `rights_status='generated'`, which shrinks the gate to hand-authored material rather than opening it | The `generated` migration + serving-policy value; production serving is no longer blocked by this | **Generated**; hand-authored material still fails closed |
| **D2** | ~~may learners see content labelled `unreviewed`?~~ **ANSWERED FOR NOW, 2 October 2026:** *"we will assume for now all are approved until we have built the approval process that needs to be an item."* So the **default serving policy is `approved+unreviewed`** and unreviewed content IS served, with every listing carrying its true `review_status`. The rows are **not** relabelled `approved`: that would record a qualified review that has not happened, and `AGENTS.md` forbids marking content approved. The approval process is **PILOT-19** | PILOT-19 | Serve unreviewed, labelled |
| **D3** | **Is objective practice in the first product (R3)?** The pilot plan says yes and puts reading and language elements in the written offer; the retired plan made them conditional | PILOT-05's priority | In scope, per the pilot plan |
| **D4** | **Rubric contract (R11):** a separately versioned three-criterion contract (Aufgabenbewältigung, Kommunikative Gestaltung, Formale Richtigkeit — bands 5/3/1/0, ×3) or honestly labelled provisional four-criterion internal feedback (15/10/12/8)? Never renormalise between them | PILOT-06's result schema | Blocks the final schema |
| **D5** | **Auth library (R4):** adopt Better Auth (measured workable; ends "the root app is dependency-free" **for the server scope**) or harden the existing session port? The spike recommends adopting; the current port has no rotation, expiry sweep, revocation or recovery | Production auth. Not needed for LM-1 | Hardening only || **D6** | **Email provider (R5)** for reset and verification, or operator-assisted resets for the pilot? It is a data processor for P-03 | Recovery flows | Build against the stub |
| **D7** | ~~Invite-only, how many invites, how many feedbacks each?~~ **ANSWERED, 1 October 2026: there is no invite.** *"we are not using an invite rather email password logic"*. Registration is email + password. What remains open is the abuse control an open service needs — throttling and email verification (PILOT-18) — and the per-account feedback allowance | PILOT-18 | Email/password; throttle and allowance sized when the pilot is defined |
| **D8** | **Speech-synthesis scope (§5):** browser-only with honest unavailability, or server-side TTS (paid processor, per-play cost)? | PILOT-09 | Browser-first |
| **D9** | **First English exam target**, and confirmation that we teach its *format* with original items rather than reproducing any board's bank | PILOT-11 | telc first only |
| **D10** | **Live model calls (R10):** when may the worker call a live provider for real learners? | Real feedback quality | **AMENDED 5 Oct 2026:** AI is no longer forbidden — *"be careful; in this case it’s fine"*. Offline AI-generated **content assets** (TTS recordings) are authorized with provenance and human review; a live learner-facing call remains a per-feature decision |
| **D10b** | ~~Where does the model provider key live?~~ **ANSWERED, 2 October 2026:** *"we will use the .env file or variables on vercel to hold the api key"* — the key is **operator configuration**: `.env` for the local Docker runtime, the platform's environment variables in a deployment. It is never settable or readable from a browser, no route exposes it, and no route writes it. Two consequences worth recording before anyone plans a deployment: **(a)** the file-writing config path (`POST /api/config` → `saveEnv`) cannot work where the filesystem is ephemeral, which is a second reason the retired file store and that path must not come back; **(b)** the current supported runtime is Docker Compose with a **long-running worker and PostgreSQL**, neither of which a serverless platform provides, so a Vercel deployment of the *learner-facing* site is not the same shape as this stack. No deployment is authorized by this answer | Nothing in the pilot; a future deployment target | `.env` locally, platform variables in deployment |
| **D11** | ~~"Working local model": the complete local application with stubs, or also on-device AI?~~ **ANSWERED, 1 October 2026.** The answer arrived as a runtime direction rather than a label: **the Docker server is the only version of the application** — the host/local run is removed entirely — and on-device AI is not in scope. Recorded in §1 "Architecture: DECIDED", built by DOCKER-ONLY-01, and verified at 10/10 | — | **Resolved** |
| **D12** | **Content-pool fill policy** ([CONTENT-POOL-01](work/implementation/CONTENT-POOL-01.md) §7): batch-to-target with starvation jumping the queue, or fill-on-demand? | PILOT-15 | Batch-to-target |
| **D13** | **Pool target size, and who reviews a batch.** Pooling means a bad item reaches every learner at once, so this is the gate that matters — distinct from D2, which is whether the pilot may see `unreviewed` content | PILOT-15, and the review policy in D2 | Unset — blocks filling |
| **D14** | **What is actually sold:** a per-exam pass with a term, a bundle of exams, or an allowance? And is it priced per market? This decides the shape of `products`/`market_prices`/`orders` and the key of `entitlements` | PILOT-20, and any checkout | Per-exam pass with a term; ~~pilot stays invite-free with a configured allowance~~ **superseded by D15** |
| **D15** | **Payment provider and activation.** **Stripe** is the method (Ron, 3 October 2026): Stripe-hosted Checkout, one-time payment, webhook-first activation, and an exam-scoped entitlement **with a term**. This **removes the earlier "no purchase UI / no live payments" stipulation** from AGENTS.md, PILOT_BUILD_PLAN.md, IMPLEMENTATION_PLAN.md and this plan. Dated dispatches, spikes and slice records in `work/dispatches/` and `work/implementation/` keep their historical wording — they were true when written and are superseded here, not amended | `PAYMENTS-01-20261003-A` / issue 115, governed by `docs/contracts/PAYMENTS-01.md`: test-only checkout, migration `0028-payments`, owned orders and transactional activation in progress; original prototype preserved | **Stripe**; build and test in the provider's **test mode**; live keys and real charges only on Ron's explicit go-ahead |

D14 and the remaining rows above were **answered by Ron on 2 October 2026**; the answers, each with what it
unblocks and the work it creates, are recorded in
[DECISIONS-ANSWERED-20261002.md](work/implementation/DECISIONS-ANSWERED-20261002.md) — read that rather than
this table's "recommendation" column, which is now historical. In one line each: **D5** harden the existing
port (done, 6 legs); **D6** operator-assisted reset with honest pilot wording (token path done, UI pending);
**D8** browser voice, listening waits for commissioned (AI) recordings; **D9** telc B1 only, original items,
telc English B1 as the second candidate; **D10** no live calls until cost cap + human comparison + privacy/DPA
review; **D12** batch refill below threshold with a budget cap; **D13** a licensed B1 examiner/DaF teacher will
be engaged (name to follow), pool sizes as recommended, filling waits for D10; **D14** per-exam prep with a
term, priced per market (its "pilot free with a configured allowance" half is superseded by **D15**: the pilot
sells through Stripe); **R15** grades only, no total; **E-01** the
reviewer above; tab bar **five plus "Mehr"**; landing page **German**; the single-user file handlers are to be
**deleted**; sentence building comes from the **recovered** `satzbau.js` (as a server check) and
`generators.js` (drill banks as content).

---

## 9. Release gates still open

Content rights and qualified exam/native-language review, security/privacy/legal review, real iPhone/Android keyboard/touch/recovery evidence, operations and explicit production authorization. Audio-device evidence becomes relevant when listening enters scope (PILOT-10). **No sample design, green CI run or passing stubbed journey approves any of these gates.**

---

## 10. Supersession record

`work/implementation/FUNCTIONAL-ROADMAP.md` — the writing-first minimum functional product — was **removed** in this change at Ron's instruction. It is fully recoverable:

```
git show 626c126:work/implementation/FUNCTIONAL-ROADMAP.md
```

**Removed:** the MFP-00…MFP-14 slice order, and with it the deferral of objective practice, listening, the study plan and the broader client to "after MFP-12".

**Kept, because it is evidence for code still in the tree rather than a plan:**

- `work/implementation/MFP-*.md` — the per-slice records: what was built, its counters, its limits.
- `work/implementation/RETIRED-CHECKS.md` — the retirement ledger.
- `work/implementation/MFP-DESIGN-DECISIONS.md` — the design/state acceptance matrix, R11/R13–R16, the font-coverage and RTL findings, and the 22 verified design hashes. Its findings remain valid; its slice IDs no longer order the work.
- `tools/journey-api-check.mjs`, `table-class-check.mjs`, `migrate-check.mjs`, `worker-wire-check.mjs` — the checks, which measure the product rather than the plan.

**Governing references corrected in this change:** `AGENTS.md`, `PILOT_BUILD_PLAN.md`, `IMPLEMENTATION_PLAN.md`, `docs/AGENT_WORKFLOW.md`, `work/implementation/MFP-DESIGN-DECISIONS.md` and `work/implementation/DESIGN-WIRE-01.md`. Two factually stale lines in `PILOT_BUILD_PLAN.md` were corrected in the same pass: the OneDrive development-checkout path (`:80`) and the claim that the repository has no commits (`:90`).

**Deliberately left alone:** historical records that cite the removed file — slice records, the auth spike, tool comments. They record what governed at the time, and rewriting them would falsify the history.

---

## 11. Boundaries that do not move

No deployment, DNS, live email (verification and recovery stay stubbed), OAuth, new production access, live AI, or **live payment keys and real charges**. Payment code and the provider's **test mode** are in scope (D15); running them against real money is not authorized here. **Synthetic data and provider stubs only.** `D:\B1_Prep` remains a live install: only its `design` folder may be **read**, and nothing in that tree may be modified. No live data migration and **no data deletion**; existing learner records are preserved; obsolete objects go by **forward** migrations after their consumers are mapped. Human gates **E-01, C-04, C-06, P-03/X-01** and real-device evidence stay open. Issue #63 is **not** a production-security approval. A 390 px emulated viewport is not a phone.

Additional rules this plan makes load-bearing, because the new direction needs them:

- **An exam's items are not ours to copy.** Blueprint and format, yes; another board's question bank, no.
- **Similar levels are not interchangeable exams.** One exam's tasks, timing and rubric never stand in for another's.
- **Four internal criteria are never relabelled as telc's three**, and no score is ever renormalised between them.
- **Synthetic speech never substitutes for a listening assessment** (§5).
- **No pass prediction, readiness score or whole-exam claim** while any included section is unassessed.

---

## 12. Coordination and evidence

The appointed coordinator owns live dispatch, integration order and CURRENT updates. Preserve the global active-agent slot cap and single-writer boundaries; this plan creates no new worker allocation and renews no lease. Each dispatched slice still needs one owner, an execution ID, an exact base, allowed paths, acceptance evidence, a checkpoint and an expiry. `Planned`, `delivered`, `reviewed`, `CI green`, `integrated`, `merged to main` and `accepted` remain distinct states. [#63](https://github.com/ronslink/hatoove/issues/63) is the SaaS audit **issue**, not a pull request. Integration continues through pull requests; never force-push `main` or rewrite another worker's branch.

---

## 13. Limits of this document

- **Nothing in this plan was executed against PostgreSQL or a browser while it was written.** The substrate claims in §3 rest on the migration SQL, the modules and the checkers as read, plus counters recorded by the previous session. They remain a reading until PILOT-01 and PILOT-02 re-run them.
- **`59b1929` contains no `node_modules`** at any level and no `server/runtime.mjs`; the tree cannot yet be run as it stands.
- **PR #89 (`74fb158`) is `ARCHIVED UNVERIFIED`.** Four files were rescued by hand from an ended run and **no check has ever been run against that state**. Treat every claim in it as unverified.
- **No effort estimates are given, deliberately.** The retired plan's "15–17 engineer-days" was calibrated on a narrower product than the pilot plan describes, and re-using it would be false precision.
- **The relocation is not fully verified either.** It reports 10,311 copied files size/hash-verified, 22 design hashes preserved and seven archive refs, with **no application, browser or device tests** run for it. `.qa/migration/20261001/` is recovery evidence and must stay out of commits.
- **One stale record was found and not fixed:** `docs/exam/LEGACY-GAP-MAP.md:80-82` cites defects G1/G2 at `exam.js:1484` and `:1497-1498`, which the current tree no longer contains. It should be closed or re-anchored.
- **The folder name is fixed.** The canonical workspace is `D:\Hatoove`, matching the website. The 1 October relocation created `D:\Hatoover` (the correct spelling plus a trailing `r`) because an earlier clone of this repository held the right path; that clone was deleted and the workspace renamed on the same day. `D:\Hatoover` no longer exists, and only untracked historical handoff records still carry the old spelling.

---

## Appendix — historical merged-slice evidence (retained)

This table records earlier integration history. It does not restore superseded requirements, close a whole package or certify the current candidate. It is carried forward verbatim from the previous master plan because it is the record of what was actually merged.

| Slice | Merge | Evidence |
|---|---|---|
| F-01 baseline, source guard, Linux/Windows CI | — | 124-check baseline recorded |
| Worker capability: OpenClaw Git handoff, Hermes bundle handoff, one bounded Hermes child | #3, #4, #6 | PRE-02/03/06 exercises |
| F-03 auth/runtime + pilot contracts | #11 `a9a4cfd` | 12 scenarios / 13 runner checks |
| F-02/A-01 local SQL least-privilege isolation | #18 `a58f6fb` | 10 scenarios / 11 runner checks; four runtime/bootstrap roles, immutable submissions, atomic enqueue, one debit after saved assessment, deletion tombstones |
| F-04 / PILOT-01 CSS bounding | #12 `bb30267` | **Only D5/D6 reproduced and changed.** D2/D3/D8 were false positives; 200% zoom filenames unreliable as proof |
| C-01 discovery | #20 `a9ed166` | `7e24229`: 24 sets / 180 slots / 6 writing prompts, **0 tracked fixed audio**, rights/review unknown |
| Master-plan alignment | #22 `074aebf` | plan + board + discovery |
| Integration stack (USER-03 + USER-04) | #35 `82ae9c2` | 13 files added, 6589 insertions, **0 deletions** — a real three-way merge, not a hand rebuild. PR #33 (hand rebuild) rejected by independent review and retained as the rejection record |
| F-1 origin/authorization gate | #38 `9c57ffd` | `server-origin-check.mjs` 16/16; the reviewer's own probe showed pre-fix `82ae9c2` returned 200 **and rewrote the env file**, fixed head returns 403 `origin_rejected`; 14 bypass classes, 78 assertions, zero bypasses |
| Owned client transport | #41 `de4ecb6` | `owned-client-check.mjs` **31/31**; generation fencing holds even when the transport ignores `AbortSignal` |
| F-2 reset actually deletes | #42 `675a3f6` | `reset-check.mjs` 9/9; independent review then found the **in-flight-save race** |
| F-3 AI disclosure | #44 `0ee7e13` | learner-facing copy; flagged for human C-06 review |
| SEC-02 race correction | #45 `258f200`… | `progressEqual` compared `JSON.stringify` against a differently-ordered `mergeProgress` output, so identical records compared unequal and the server shipped a full payload on **every** POST |
| F-2 race: revision fence | #47 `8a71f71` | `revision-check.mjs` **8/8 including pre-fix discrimination**; a `DELETE` now invalidates older in-flight writes with `409 stale_revision` |
| OWNAPI-01 owned API | #48 `2974359` | `owned-api-check.mjs` **24/24** driven by the real client over real HTTP |
| F-7 key exposure | #50 `616e1e5` | `keymask-check.mjs` **12/12**; pre-fix disclosed exactly **5 runs of ≥3 key characters**, fixed discloses none |
| F-8 account name | #46 `fa53e30` | machine paths and OS account name removed from tracked docs |
| PM-01 `progressEqual` | #49 `2f892d2` | `progress-equal-check.mjs` **10/10** with pre-fix discrimination |
| **DRAFT-SESSION-01 draft service** | **#51 `c8bf97a`** | 4 files added, **0 deletions**, `exam.js` byte-identical; checker **17/17**, tests **21/21**; **independent review: accept-with-notes, no blocking defect** |
| **OWNAPI-02 PostgreSQL adapter + RLS evidence** | **#52 `5a63429`** | own package scope (`pg` 8.23.1) so the root app stays dependency-free; coordinator ran the proof on real PostgreSQL — **6/6** isolation tests and **24/24** the same suite on the pg backend; **discrimination proven by mutation** (granting the learner role `BYPASSRLS` makes it fail with "leaked a cross-owner row") |

---

## 14. The wider library, and adaptive learning on a database

Ron, 2 October 2026: *"apart from mock exams there is adaptive learning, exercises, words and other aspects of the library, sentence building — these are features related to actual features that were offered in the b1_prep previous version that we still need to incorporate including the seed data needed in the database to serve the content. The adaptive learning requires interaction with ai and an active monitoring of user performance since we are not using flat files but a database now we need to find a way to achieve this."*

### The inventory as measured

| Corpus | Size | Shape | In the database? |
|---|---|---|---|
| `seed.json` | 93 KB | LV1-3, SB1-2, HV1-3: 24 sets, 180 answers | **YES — migration `0010`** |
| `vocab.json` | 80 KB | `words` | no |
| `noun-lexicon.json` | 98 KB | `nouns` | no |
| `grammar-guide.json` | 64 KB | `topics` | no |
| `core-phrases.json` | 55 KB | `tiers` | no |
| `core-grammar.json` | 54 KB | `tiers` | no |
| `speaking-guide.json` | 52 KB | `parts` | no |
| `writing-guide.json` | 35 KB | `sections`, `phrases`, `examples`, `checklist` | no |
| `gender-rules.json` | 27 KB | `rules`, `exceptions`, `doubleGender` | no |
| `cases-guide.json` | 17 KB | `tables`, `triggers`, `examples` | no |

**About 483 KB of authored content is currently served to nobody**: it is not in the database, and the `/data/**` route it used to travel by is retired. Every one of these needs its own table. They do **not** share a shape, and flattening them into one "content" table would be the same mistake as flattening the objective families into one multiple-choice row — it would destroy the authored structure.

### Adaptive learning: why the flat-file version cannot be ported, and what replaces it

The previous version was adaptive **in the browser, over files**: it read `progress.json` beside the app plus the content JSON, and chose what to show next inside the page. Three of its assumptions are now false: there is no file, there is no single user, and the browser is not trusted with the decision.

**What stays the same:** adaptivity is a *selection* problem over recorded evidence.

**What replaces it — the loop, with the parts that must be server-side marked:**

1. **Evidence is recorded per item, per learner, in the database.** A new table, roughly
   `item_evidence(owner_id, exam_id, set_id, item_id, family, skill, correct, answered_at, latency_ms)`.
   This is the raw signal and it is the thing the flat file was standing in for. **It must be server-side**:
   a decision made from browser state cannot see the learner's history on another device, and cannot be
   audited or corrected.
2. **Mastery is DERIVED, not stored.** Per-skill accuracy is an aggregate over `item_evidence`
   (`GROUP BY skill`). For the pilot scale this is computed on read, which means it can never be stale
   and never disagrees with the evidence. A materialised `skill_state` is a later optimisation and would
   need an invalidation story; today it would only add a way to be wrong.
3. **Selection is a ROUTE, and it is deterministic.** `GET /api/v1/practice/next` reads the derived
   accuracy, picks the weakest skill with headroom, and returns the next unserved set from the
   catalogue. **Rules choose; AI does not choose.** AI selection is unrepeatable, unauditable and costs
   tokens per request, and a learner cannot be told *why* they were given an item.
4. **AI is used where it is actually needed:** explanations in the learner's own language, and
   evaluating free writing. Both are **queued through the worker** — never in the request path —
   costed, and cached per `(item_version, language)` so the same explanation is not paid for twice
   (`CONTENT-POOL-01`).
5. **"Active monitoring" is a job over recorded evidence, not a per-request call.** The worker already
   owns leases, one debit, idempotency and retry; a monitoring job that reads evidence and writes an
   insight reuses all of it. It produces a **claim with its evidence attached** ("Perfekt auxiliaries:
   4 of 5 missed"), never a bare verdict, and never a pass prediction.

**The one thing this design deliberately does not do** is let a model decide what a learner studies.
That is the difference between an adaptive product and an unpredictable one, and it is also what makes
the choice explainable to the learner and cheap enough to run for every account.

### Slices this creates

| | Slice | Note |
|---|---|---|
| **PILOT-21** | Library corpora into the database | vocab, noun lexicon, guides, sentence building. Generated seeds, one table per shape, on the `0010` pattern |
| **PILOT-22** | `item_evidence` + `GET /api/v1/practice/next` | Deterministic adaptive selection over recorded performance |
| **PILOT-23** | AI monitoring job | Evidence → insight, queued through the worker, with its evidence attached |

