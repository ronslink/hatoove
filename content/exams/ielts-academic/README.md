# IELTS Academic written practice package

Version 2 is internal and unreviewed. It contains original preparation content, not reproduced official IELTS questions. AI-assisted authoring and Google Cloud Text-to-Speech provenance are recorded in the sources and manifest. Qualified human content, rubric and audio review remains required. Version1 is retained in `releases/v1.json` with its original audio for immutable historical attempts.

- Reading: three passages, 2,323 words, 40 questions and explanations; 60 minutes.
- Listening: four sections, 40 questions and explanations, four real PCM WAVs; once per recording in an exam run. The computer-style window is 32 minutes, including final answer checking. Recorded speech and question-reading pauses total 27.06 minutes. This first package uses multiple-choice listening tasks and British TTS voices; it does not cover every official listening task type or accent.
- Writing: a 150-word visual report and a 250-word discussion essay; both required within 60 minutes. Each has its own saved draft, submission and task-specific formative rubric. Feedback categories are not official IELTS bands.

Speaking is not included, and this package does not issue an overall IELTS score. Interface and explanation language are independent of English exam content. Dataset figures and named scenarios are original teaching material; they are not claims about real institutions or learner records.

Version2 corrects ReadingQ5's printed-book statement, puts ReadingQ25–26 in passage order, and gives all Part4 questions at the initial preview with a short unannounced refocus pause. LV1/LV2/HV4 sets, HV4 audio and their dependent forms receive new versions; writing tasks/rubrics and other recordings stay unchanged. The shared [official Listening FAQ, page3](https://www.cambridgeenglish.org/it/Images/269899-ielts-general-training-faqs.pdf#page=3) specifies the Part4 pause structure (checked29November2026).

Format references checked 28 November 2026: [IELTS Academic reading](https://ielts.org/take-a-test/test-types/ielts-academic-test/ielts-academic-format-reading), [IELTS Academic writing](https://ielts.org/take-a-test/test-types/ielts-academic-test/ielts-academic-format-writing), and [British Council listening format](https://takeielts.britishcouncil.org/what-is-ielts/how-it-works/test-format/listening).

Run `node tools/ielts-package-build.mjs` to rebuild the manifest without provider calls, and `node tools/ielts-package-check.mjs` to validate content shape and every WAV byte/hash/duration. Audio synthesis and live grading are separate explicit commands; neither runs as setup or an offline gate.
