# Goethe B2 and IELTS Academic release review

Engineering completion, content acceptance and catalogue publication are separate. Goethe B2v4 and IELTS Academicv2 remain internal. The runtime uses the configured live DeepSeek grader; offline synthetic fixtures do not represent learner grading. Original authored practice scenarios are teaching material, not claims about real learner data or official exam ownership.

## Review packets

The coordinator exports private packets under `D:\Hatoove\handoff\ron-agent\exam-release-20261129`. Each contains a complete readable HTML document, machine-readable source/answer/rubric packets, exact content/blueprint/form hashes, audio links and an empty decision template. Packets use the production `readReviewPacket` resolver against a disposable database; actual audio bytes are checked before inclusion. They contain protected answer keys and must never be published under `public/`.

IELTS has20 review subjects: seven objective sets, four audio recordings, two writing tasks, two rubrics, one blueprint and four forms. Goethe has24: nine objective sets, eight recordings, two writing tasks, one rubric, one blueprint and three forms. Decisions must name the reviewer, category/language, exact subject hash, result and evidence. AI editorial checks leave decisions empty and do not grant reviewer authority.

## IELTS correction and remaining acceptance

The independent AI preflight checked all80 IELTS objective items against passages/transcripts, keys and explanations, both writing tasks and both rubrics. It found three corrections, now represented byv2 identities: ReadingQ5 refers to printed books supported by the passage; Q25–26 follow passage order; ListeningPart4 previews31–40 at the start and has only an unannounced short refocus pause. The corrected recording is real Google Cloud TTS. Originalv1 package, transcript and audio remain available for historical receipts; `releases/listening-source-v1.json` resolves the earlier audio's transcript.

The current package has40 reading and40 listening items, two required writing tasks,27.06 minutes of fixed audio including reading pauses and a152-minute supported written practice window. Its listening tasks are multiple choice with British TTS voices. That narrower task/accent coverage must be disclosed; do not present it as exhaustive IELTS preparation. Speaking and official band prediction are absent. A qualified reviewer must still assess naturalness, difficulty, distractors, rubric wording and the actual recordings.

Sources checked29November2026: [official Academic Reading format](https://ielts.org/take-a-test/test-types/ielts-academic-test/ielts-academic-format-reading), [official Academic Writing format](https://ielts.org/take-a-test/test-types/ielts-academic-test/ielts-academic-format-writing), and [shared Listening FAQ, page3](https://www.cambridgeenglish.org/it/Images/269899-ielts-general-training-faqs.pdf#page=3). These establish ordering, writing structure and Part4 preview behavior; they do not validate the difficulty of Hatoove's original content.

## Goethe content blockers

The independent AI preflight checked all60 objective items, both writing tasks and the rubric. Media integrity passes, but the package is not ready for a full-length exam claim:

- Audio totals7.59minutes uniquely,11.42minutes with permitted repeats, despite a40-minute module timer. The [official adult model](https://www.goethe.de/en/spr/prf/ueb/pb2.html) has substantially longer listening material. Expand content/pacing or explicitly scope the product as abbreviated practice; a long timer alone is insufficient.
- LV2 andLV4 keys each runa–f; LV5 runsa–c. All25 three-option comprehension items use onlya/b, andHV3 alternatesb/c. Revise distractors and answer placement so the pattern does not reveal answers.
- Writing guidance needs alignment with the [official model, page24](https://www.goethe.de/pro/relaunch/prf/materialien/B2/b2_modellsatz_erwachsene.pdf#page=24): approximately150 words for TaskA and100 forTaskB. Current TaskB asks120–150.

These are content-development findings, not a request to approve known defects. Revisions require new immutable identities and a new review packet. Do not activate Goethe B2 until corrected and reviewed.

## Physical-device acceptance

Use a separate source-only preview deployment and disposable accounts, with these exact candidate versions. Record tester, date, device/model, OS/browser version, package hashes, result and evidence for each step on both iPhone Safari and Android Chrome. Existing headless desktop/mobile screenshots do not satisfy this requirement.

1. Open both IELTS writing tasks. Confirm the table, prompts, English original directions and selected de/en/uk/ar/tr guidance are readable, including Arabic RTL with English LTR content.
2. Enter and edit each draft using the onscreen keyboard. Switch tasks, navigate away, reload and return; each draft and selection must persist independently without the keyboard obscuring controls.
3. Play all four recordings. Check intelligibility, volume, interruption/background recovery, network loss/retry and one-play timing in the timed flow. Listen to the entire correctedPart4 preview and refocus pause.
4. Save/submit both required writing tasks. Check pending, real assessed or preserved failure state, refresh/recovery and history. Record observed results; never substitute a fabricated response or claim a live call if the test worker was paused.
5. Verify the overall152-minute timer and transitions without claiming a speaking test or official IELTS band. Record desktop/mobile screenshot evidence separately from device keyboard/audio observations.

## Publication sequence after acceptance

Collect qualified human decisions for the exact IELTS20-subject packet and physical-device evidence. Record named-review authority/decisions through the existing ledger, prepare a reference-only available release and eligibility checks, then add catalogue/landing-page translations and desktop/mobile evidence. Independent review and CI precede integration. Ron has already authorized deployment; only the missing content/device evidence remains to be obtained. Goethe requires the content corrections above before this sequence.
