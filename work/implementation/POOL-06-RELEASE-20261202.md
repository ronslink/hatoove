# POOL-06 accepted listening release

Execution: POOL-06-RELEASE-20261202-A. Source: PR217 at fdd54036cb2d3128d22626991d0e7f3cd3987dea. Release author b2da58d46151dbce6c02e22fc1056515b6b8dbf3 integrated as c4a9ce8. Independent author-SHA review CLEAR; final integration review and hosted CI pending.

Ron answered "yes there are reviewed" on 2 December 2026 to the explicit question whether both delivered POOL-06 listening sets and recordings had been reviewed and accepted. Exact source, packet, content, descriptor and recording hashes were independently checked. This records the owner's stated acceptance without asserting additional professional qualifications, exam calibration or physical-device checks. The original held source/descriptors and private review packet remain unchanged; the separate pool-06 approval ledger records the later decision.

Migration0060 adds only HV1.05/.06 at v1, ten items, two fixed audio descriptors and their provenance. The approved text and audio subjects are validated before review writes. Review application is transactional and idempotent and preserves later rejection, withdrawal and category-specific authority revocation. Both persistent provisioning paths apply the acceptance ledger.

Focused negative testing exposed an existing practice gate gap: recording existence alone admitted withdrawn audio. The narrow correction enforces effective text/audio review and rights during selection, active playback, playback receipt replay and marking. Existing saved attempts and evidence are retained when further use is refused. No API or UI shape changes are included.

Measured latest-version-per-identity telc corpus in the migrated persistent fixture:44sets/332items. LV1=6/30, LV2=6/30, LV3=6/60, SB1=6/62, SB2=6/60, HV1=6/30, HV2=4/40, HV3=4/20. The labelled twelve-item SB1 grammar drill remains distinct; non-drill corpus43/320. Six HV1 identities include three historical recordingless seeds excluded from playable selection; the playable pool traverses .04/.05/.06 before wrapping.

Validation completed before final integration review:

- Author and coordinator independently passed the three focused PostgreSQL groups: exact historical preservation/import and learner playback, owner/answer/transcript privacy, public denial before audio acceptance, actual returned WAV hashes, rejection/withdrawal and preserved pending work, both revoked authority scopes, retries, fresh install and atomic rollback on final descriptor or WAV mismatch.
- Coordinator persistent provisioning:6passed; S0 content-access suite:6passed. The persistent fixture contains exactly two educational and two audio/de acceptance decisions for this release.
- Author retained pool02/03/04/05 release suites:3groups each passed. Practice runner:48passed. Broader mirror-db invocation:11/12passed; only an old single-playable-HV1 expectation failed. The corrected selection gate then passed47legs and its mutation checks, independently reviewed; the other11gates were unchanged.
- Coordinator source validator:16negative mutations; fixed-media validator:7negative mutations; shipped media reader:3groups covering all70recordings. Workflow shape:15passed. Author staged repository guard:1070tracked files/913text blobs; whitespace clean.

Coordinator offline baseline14/14, workflow shape15, release-builder reproduction/changed-source/descriptor refusal and migration-EOL7 (including both real PostgreSQL checkout-conversion upgrades) also pass. Integrated runtime and all three records independently reviewed CLEAR. Final staged guard, final integration SHA confirmation, hosted CI, merge and verified deployment are pending. Production remains the previously verified SB2 release e072b4d. No live provider generation or payment call was made. Local database checks used only the task-owned Docker Compose tmpfs fixture at127.0.0.1:62568/hatoove_spike.
