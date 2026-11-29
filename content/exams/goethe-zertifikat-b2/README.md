# Goethe-Zertifikat B2 content revision

This is an internal, unreviewed authoring draft. The revised reading/writing input is release `v5`; the complete package builder targets release `v6`. The existing `listening-package.json` remains the historical complete `v4` package until the coordinator reviews the text, synthesizes and checks all eight new `v2` recordings, and rebuilds it. Do not treat an unchanged old recording as evidence for a revised transcript. The builder refuses a source/media version mismatch.

Original AI-assisted Hatoove practice material is used throughout. The people, conversations and situations are authored teaching scenarios, not interviews with identified real experts or official Goethe-Institut examination questions. Speaking, official scores, calibrated difficulty and readiness claims are excluded. Human content/rubric review, full audio listening and physical-device acceptance remain outstanding.

## Editorial changes

- All eight listening scripts now contain sustained discourse, with qualifications, alternative proposals and contextual detail. The 30 questions have revised distractors, explicit keys and explanations. The playback policy remains `1/2/1/2`.
- HV1 true/false keys are `R,F,F,F,R`; question 5 distinguishes the unchanged discussion start from the delayed question-and-answer session.
- The 25 three-option comprehension questions across LV3/HV1/HV2/HV4 have eight `a`, eight `b` and nine `c` keys. HV3 uses all three speakers: `b,a,c,b,c,a`. Its moderator and Katja need recognisably distinct synthesis voices.
- LV2 keys are `d,a,g,b,h,e`; its unused sentences are topical alternatives. LV4 keys are `e,b,g,a,f,c`; LV5 keys are `f,b,d`. The original examples remain excluded from the answer options. LV3 has plausible alternatives and `c,a,b,a,c,b` keys. LV1 is unchanged.
- Writing Task A requests approximately 150 words and Task B approximately 100 words. The two tasks remain required; rubric `writing.goethe-b2@v1` is unchanged and remains unreviewed.

## Timing estimate before synthesis

Counts include spoken question-preview instructions and exclude speaker labels and pause markers. They establish script volume, not audio duration or examination validity.

| Recording | Spoken words | Preview seconds | Maximum mock plays | Measured old-recording words/minute |
| --- | ---: | ---: | ---: | ---: |
| HV1-01 | 178 | 15 | 1 | 121 |
| HV1-02 | 194 | 15 | 1 | 147 |
| HV1-03 | 177 | 15 | 1 | 144 |
| HV1-04 | 185 | 15 | 1 | 135 |
| HV1-05 | 190 | 15 | 1 | 147 |
| HV2-01 | 606 | 45 | 2 | 135 |
| HV3-01 | 753 | 45 | 1 | 137 |
| HV4-01 | 666 | 45 | 2 | 123 |

There are 2,949 unique spoken words, or 4,221 with the permitted repeats. Preview pauses total 300 seconds with repeats; they are assigned to reading the questions, not padding the timer. The coordinator measured the rates in the last column from the original recordings. Applying each rate to its revised script gives approximately 31.99 minutes of weighted speech. The previews and the current assembler's 700 ms turn boundaries (57.4 seconds weighted) give a provisional total of **37.94 minutes**. This replaces the overly optimistic generic 150–160 words/minute estimate used for the first draft. The revision trims background and repetition while retaining the tested propositions and distractor contrasts; it does not rely on faster speech or additional silence. New voices and longer discourse may behave differently. The coordinator must measure the new WAVs, target approximately 35–39 minutes including meaningful pauses, and ensure the full sequence fits within the 40-minute module. No new audio-duration evidence is claimed here.

## Immutable identities

The original partial release `v3`, complete release `v4`, transcript source and media descriptors are preserved in `releases/reading-writing-v3.json`, `complete-v4.json`, `listening-source-v1.json` and `listening-media-v1.json`. Original WAVs remain untouched.

LV2/LV3 become `v2`; LV4/LV5 become `v3`; LV1 remains `v1`. Both writing tasks become `v2`. The reading and writing forms become `v3`. All four listening sets and eight media bindings become `v2`. The complete and two listening forms become `v3`. The structural blueprints remain unchanged (`v3` in the partial input, `v4` in the complete package). Changed release identities are partial `v5` and complete `v6`; both are internal.

## References and validation boundary

Format reference: [official adult model, including writing on page 24](https://www.goethe.de/pro/relaunch/prf/materialien/B2/b2_modellsatz_erwachsene.pdf#page=24), consulted 29 November 2026. [Official practice materials](https://www.goethe.de/ins/de/de/m/prf/gzb2/ue9.html) supply the listening model used as a pacing reference. No official task or transcript has been copied.

Draft checks validate the partial package, all 30 listening keys, supported speaker/pause segmentation, provider turn-length bounds, unchanged original snapshots and refusal to bind old media to new scripts. The full `goethe-b2-package-check.mjs` expects complete `v6` and new recordings, so its final package/media leg cannot pass until coordinator synthesis and rebuilding. These checks do not approve the authored content or establish a B2 difficulty calibration.
