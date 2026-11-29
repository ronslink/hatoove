-- Logical step0049 recovery for an inventory outside its historical authorization.
-- Deliberately grant no authority, append no decisions and change no review state.
-- The runner records the executed digest and superseded artifact separately in one transaction.
SELECT '0049-preserve-review-state-v1' AS migration_replacement;
