# Writing retention expiry contract (WRITING-RETENTION-01)

**Adopted policy (Ron, 18 December 2026):** automatic hard deletion of expired standalone writing records, bounded per batch and isolated to the restricted deletion role, while keeping entitlement/payment balances, active work, revision chains and mock-exam records intact.

## 1. Retention periods and clocks

- **Unsubmitted drafts** (`attempts` with a `drafts` row and zero `submissions` rows): expire **90 fixed 24-hour days** after `COALESCE(drafts.updated_at, attempts.created_at)`.
  - Migration `0065-writing-retention.sql` adds `drafts.updated_at` (`timestamptz`, default `clock_timestamp()` for new inserts, stamped automatically by the `touch_draft_updated_at` `BEFORE UPDATE OF text, revision` trigger on every draft save).
  - Existing pre-0065 draft rows keep `updated_at = NULL` (no table rewrite, no trigger side effects on finalised mocks) and fall back to `attempts.created_at`.
- **Tombstoned unsubmitted attempts** (`attempts.deleted_at IS NOT NULL`, zero `drafts` rows, zero `submissions` rows): expire **90 fixed 24-hour days** after `COALESCE(attempts.deleted_at, attempts.created_at)`.
- **Submitted writing attempts** (`attempts` with one or more `submissions` rows, including any historical tombstoned attempt that retains a submission): expire **365 fixed 24-hour days** after `MAX(submissions.created_at)` (the immutable submission timestamp).
- **Cutoff semantics:** inclusive boundary (`observed_clock <= as_of - period_days * 86400000 ms`) with strict exclusion of future timestamps (`observed_clock > as_of` is never eligible).

## 2. Dependency guards (never orphan chains, mocks or in-flight work)

An attempt is **skipped** (never deleted) when any of the following holds inside the owner lock:

1. **Mock-exam attachment (`mock_writing`):** any attempt referenced by `mock_writing.attempt_id` (active or finalised) is skipped so mock exam history and foreign-key integrity remain intact.
2. **Active grading job (`jobs`):** any attempt whose submission has a `queued` or `running` job is skipped so in-flight worker execution and `entitlements.reserved` are never disturbed. Only terminal jobs (`succeeded`, `failed`, `cancelled`) or jobless rows may expire.
3. **Surviving revision children (`attempts.parent_submission_id`):** any attempt whose submission is referenced by a child attempt is skipped unless every descendant in that chain is also eligible for deletion in the same bounded batch (evaluated leaf-to-root).
4. **Future clock:** any attempt whose observed clock is strictly after `asOf` is skipped.

## 3. Hard-deletion scope, locking and role isolation

- **Role:** executes exclusively as the restricted `__DELETION__` role (`NOSUPERUSER`, `NOBYPASSRLS`, `FORCE ROW LEVEL SECURITY` active). Learner, worker, auth, payments, provisioner and operator roles receive no new write/delete privilege.
- **Cross-owner discovery:** `find_expired_writing_owners(p_as_of, p_draft_days, p_submission_days, p_limit)` is a narrow migration-owned `SECURITY DEFINER` function (`SET search_path = pg_catalog, "__SCHEMA__"`, `REVOKE ALL FROM PUBLIC`, `GRANT EXECUTE TO "__DELETION__"`, runtime `current_user = '__DELETION__'` check) returning only distinct candidate `owner_id` values. No learner text, email or row identity leaves the function.
- **Per-owner transaction and lock order:** for each owner, the engine runs one transaction with `set_config('hatoove.owner_id', ownerId, true)` and takes the canonical lock order shared with `adapter.mjs` and `deleteAccount()`:
  1. `pg_advisory_xact_lock(hashtextextended(ownerId, 7352))`
  2. `SELECT 1 FROM entitlements WHERE owner_id = $1 ORDER BY exam_id FOR UPDATE`
- All eligibility rules are re-evaluated inside the lock under FORCE RLS before any mutation.
- **Exact FK-safe deletion order (scoped strictly to the selected attempt/submission IDs):**
  1. `provider_attempt_observation`
  2. `provider_attempt`
  3. `UPDATE attempts SET parent_submission_id = NULL` (only on the deleting attempt IDs)
  4. `writing_explanation_head`
  5. `writing_explanation_representation`
  6. `usage_ledger`
  7. `assessments`
  8. `jobs`
  9. `drafts` (with `hatoove.deleting_attempts` pinned transaction-locally)
  10. `submissions`
  11. `attempts`
- **Pre-COMMIT proof:** reads back all 10 writing tables for the deleted IDs and aborts (rolls back) if any row remains (`verifiedAbsent: true`).
- **Preserved state:** `entitlements` (allowance, used, reserved, expires_at), `payment_*`, `pilot_exam_credit_grant`, `mock_run`, `mock_writing`, `item_evidence`, `practice_attempt`, `learner_preparation`, `learner_settings`, `"user"`, `session`, `account` are never modified or deleted.

## 4. Execution and honest boundaries

- **CLI (`server/expire-writing.mjs`):** bounded one-shot or interval runner over the restricted `deletion` pool (`--help`, `--dry-run`, `--once`, `--interval=<ms>`, `--max-iterations=<n>`, `--as-of=<ISO>`, `--draft-days=<n>`, `--submission-days=<n>`, `--max-owners=<n>`, `--max-attempts-per-owner=<n>`). Emits aggregate-only JSON without learner IDs, emails, text or credentials.
- **Automatic hosted sweep (`server/accounts.mjs`):** schedules a bounded background sweep on the existing `runtime.deletion` pool (default every 6 hours after an initial 5-minute delay, `.unref()`'d and cleanly cancelled on shutdown; configurable via `HATOVE_WRITING_RETENTION_SWEEP=0` to disable or `HATOVE_WRITING_RETENTION_INTERVAL_MS`). Adds zero extra PostgreSQL connections.
- **External boundaries:** automatic expiry removes rows from the live application database only. Existing operator backups and any writing text previously transmitted to an external AI grading provider are outside this sweep and remain disclosed accordingly in `/datenschutz` and `DELETE /api/v1/account`.
