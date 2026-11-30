# Approved LV3 release

**30 November 2026 — LV3 release CI ordering correction.** PR213 at229dba3 passed four required jobs; the version-specific content gate expected tied catalogue rows in v1/v2 order despite no version ordering contract. The reproduced result was v2/v1 with both approved versions present. POOL-03-RELEASE-20261130-B sorts only the filtered identities before exact comparison, still rejecting missing, extra or duplicate versions; all negative content-policy checks remain. All six real PostgreSQL cases pass locally. Runtime is unchanged. Independent R2 review and fresh-head hosted CI precede merge and deployment.

Execution POOL-03-RELEASE-20261130-A, base c019aee8c54e6b9213c5eb8a22e02ac4bee3ec5f. Ron stated on 30 November 2026: "LV3 is approved and reviewed next task". This accepts the exact current LV3 review packet. The existing deployment authorization remains in force; no reviewer qualifications or device tests are invented.

Root verified the canonical source SHA256 a4fcd4cc8ef6ac329bfee0556f4058da1b0b6e78e1736ec86cef1fc7b79cb023, canonical packet SHA256 c43380109bfcae4e9539a1676f4f636c55717fe47401cbde938b29bde931fdb3, and all three subject hashes. The held source remains an immutable historical artifact; current owner approval is recorded separately.

Scope: additive migration0057 for telc-deutsch-b1.lv3.04–.06@v1, with 30 situations and their 36 advertisements, accurately attributed batch3 provenance and exact review decisions. Preserve existing content, learner records, balances and later rejection or authority revocation. Require public learner DTO/key separation including x, atomicity, retry, historical upgrade/fresh installation checks, independent review, staged guard and hosted CI before merge and actual deployment verification.

Author and coordinator use separate worktrees. Independent review is POOL-03-RELEASE-20261130-R1. No new live payment/provider activity is part of the change. Runtime remains Docker Compose; the allocated test database uses only a task-specific tmpfs project.

Author delivery37db3ad578a3f2b4f75f6b710ff7689598a88475 is integrated as aec2be4. Independent R1 review found one stale retained non-drill count, corrected to36/260; there is no runtime finding. Actual tests pass: focused LV3 PostgreSQL3 groups, retained LV2 PostgreSQL3 groups, retained pool16 groups plus mutations, corpus48, workflow15, held-source14 mutations, generator/changed-source refusal, migration-EOL5 and frozen0010 identity. Root independently reran the integrated LV3 release3 and persistent-provision6 PostgreSQL groups successfully. Full Docker/browser checks were not rerun for this content-only release; the retained Docker census assertions match the measured database.

Fresh migrated census (sets/items): LV1=6/30, LV2=6/30, LV3=6/60, SB1=4/42, SB2=3/30, HV1=4/20, HV2=4/40, HV3=4/20; total37/272, counting historical versions once per set. SB1 explicitly contains three ten-item exam-format sets and the separate twelve-item grammar drill.

Status: local implementation and independent review delivered; final integrated SHA confirmation, staged guard and hosted CI precede merge/deployment. Production remains verified b0283a0 until a new deployment receipt exists.

Next: two original held SB1 sets, bringing the four-set practice pool to six. One existing set is the disclosed grammar drill, so the result will be five exam-format sets plus that drill. This is a practice-pool target, not a claim that the drill is an examination set. New drafts require separate human review.
