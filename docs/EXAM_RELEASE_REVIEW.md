# Goethe B2 and IELTS Academic release review

## Owner acceptance update — 29 November 2026

After receiving the exact IELTS v2 and corrected Goethe v6 review packets, Ron stated: "reviewed and approved lets move to the next task on the plan after deploy". He then explicitly waived physical-device evidence for this instance: "evidence not needed in this instance". EXAM-PUBLICATION-20261129 records these as owner approval and a release-specific evidence waiver; no physical tests or additional qualifications are asserted. Available reference releases IELTS v3 and Goethe v7 preserve every reviewed content, audio, blueprint and form identity. The earlier pending-acceptance descriptions below are historical preparation records, superseded for these exact packets by this instruction. Future changed subjects require new acceptance.

Engineering completion, content acceptance and catalogue publication are separate. Revised Goethe B2v6 and IELTS Academicv2 remain internal. The runtime uses the configured live DeepSeek grader; offline synthetic fixtures do not represent learner grading. Original authored practice scenarios are teaching material, not claims about real learner data or official exam ownership.

## Review packets

The coordinator exports private packets under `D:\Hatoove\handoff\ron-agent\exam-release-20261129`. Each contains a complete readable HTML document, machine-readable source/answer/rubric packets, exact content/blueprint/form hashes, audio links and an empty decision template. Packets use the production `readReviewPacket` resolver against a disposable database; actual audio bytes are checked before inclusion. They contain protected answer keys and must never be published under `public/`.

IELTS has20 review subjects: seven objective sets, four audio recordings, two writing tasks, two rubrics, one blueprint and four forms. Goethe has24: nine objective sets, eight recordings, two writing tasks, one rubric, one blueprint and three forms. Decisions must name the reviewer, category/language, exact subject hash, result and evidence. AI editorial checks leave decisions empty and do not grant reviewer authority.

## IELTS correction and remaining acceptance

The independent AI preflight checked all80 IELTS objective items against passages/transcripts, keys and explanations, both writing tasks and both rubrics. It found three corrections, now represented byv2 identities: ReadingQ5 refers to printed books supported by the passage; Q25–26 follow passage order; ListeningPart4 previews31–40 at the start and has only an unannounced short refocus pause. The corrected recording is real Google Cloud TTS. Originalv1 package, transcript and audio remain available for historical receipts; `releases/listening-source-v1.json` resolves the earlier audio's transcript.

The current package has40 reading and40 listening items, two required writing tasks,27.06 minutes of fixed audio including reading pauses and a152-minute supported written practice window. Its listening tasks are multiple choice with British TTS voices. That narrower task/accent coverage must be disclosed; do not present it as exhaustive IELTS preparation. Speaking and official band prediction are absent. A qualified reviewer must still assess naturalness, difficulty, distractors, rubric wording and the actual recordings.

Sources checked29November2026: [official Academic Reading format](https://ielts.org/take-a-test/test-types/ielts-academic-test/ielts-academic-format-reading), [official Academic Writing format](https://ielts.org/take-a-test/test-types/ielts-academic-test/ielts-academic-format-writing), and [shared Listening FAQ, page3](https://www.cambridgeenglish.org/it/Images/269899-ielts-general-training-faqs.pdf#page=3). These establish ordering, writing structure and Part4 preview behavior; they do not validate the difficulty of Hatoove's original content.

## Goethe corrections and remaining acceptance

The independent AI preflight identified abbreviated listening, answer patterns and writing-length guidance in originalv4. Version6 addresses those findings while retaining every historicalv4 content/media/form identity:

- Eight expanded original scripts now have2,949 unique spoken words. New realGoogleTTS recordings measure24.90minutes uniquely and36.07minutes with the required repeats, fitting the40-minute module. Preview pauses serve question reading; no speedup or artificial timer padding was used. Voices are distinct within the two-woman dialogue, interview and three-speaker attribution task. Compare the [official adult model](https://www.goethe.de/en/spr/prf/ueb/pb2.html) during qualified review; timing alone does not establish difficulty.
- Matching keys and speaker assignments are varied, and the25 three-option comprehension items distribute correct answersa8/b8/c9. Distractors were revised. The independent reviewer checked all60 keys against stimuli, then rechecked all30 listening keys after shortening the scripts; no unsupported key remained in that AI preflight.
- Both version2 writing tasks now request approximately150 and100 words, matching the [official model, page24](https://www.goethe.de/pro/relaunch/prf/materialien/B2/b2_modellsatz_erwachsene.pdf#page=24). Required two-task behavior and the existing four-criterion rubric remain unchanged.

The corrected24-subject packet still requires qualified human content/rubric/audio review and physical-device acceptance. AI review, byte/hash/PCM checks and plausible timing do not constitute human audition or calibrated B2 difficulty. The earlierv4 packet is a historical defect-review baseline; use the newv6 packet for decisions. No approval or public activation is recorded.

## Physical-device acceptance

Use a separate source-only preview deployment and disposable accounts, with these exact candidate versions. Record tester, date, device/model, OS/browser version, package hashes, result and evidence for each step on both iPhone Safari and Android Chrome. Existing headless desktop/mobile screenshots do not satisfy this requirement.

1. Open both IELTS writing tasks. Confirm the table, prompts, English original directions and selected de/en/uk/ar/tr guidance are readable, including Arabic RTL with English LTR content.
2. Enter and edit each draft using the onscreen keyboard. Switch tasks, navigate away, reload and return; each draft and selection must persist independently without the keyboard obscuring controls.
3. Play all four recordings. Check intelligibility, volume, interruption/background recovery, network loss/retry and one-play timing in the timed flow. Listen to the entire correctedPart4 preview and refocus pause.
4. Save/submit both required writing tasks. Check pending, real assessed or preserved failure state, refresh/recovery and history. Record observed results; never substitute a fabricated response or claim a live call if the test worker was paused.
5. Verify the overall152-minute timer and transitions without claiming a speaking test or official IELTS band. Record desktop/mobile screenshot evidence separately from device keyboard/audio observations.

## Publication sequence after acceptance

Collect qualified human decisions for the exact IELTS20-subject and Goethe24-subject candidate packets and physical-device evidence. Record named-review authority/decisions through the existing ledger, prepare reference-only available releases and eligibility checks, then add catalogue/landing-page translations and desktop/mobile evidence. Independent review and CI precede integration. Ron has already authorized deployment and will reviewIELTS/arrange device checks; actual decisions/results remain pending. The same acceptance sequence applies to correctedGoethev6.
