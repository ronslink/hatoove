# Automatic writing retention expiry (WRITING-RETENTION-01)

**Authorized policy (Ron, 18 December 2026):**
1. **Retention periods:** unsubmitted drafts (and tombstoned unsubmitted attempts) expire after **90 fixed 24-hour days**; submitted writing attempts and their assessments/explanations/telemetry expire after **365 fixed 24-hour days**.
2. **Draft clock:** migration `0065-writing-retention.sql` adds nullable `drafts.updated_at` (`DEFAULT clock_timestamp()` for new inserts, stamped automatically by the `touch_draft_updated_at` `BEFORE UPDATE OF text, revision` trigger so pre-0065 historical upgrade fixtures remain unaffected). Pre-0065 rows retain `NULL` (avoiding table rewrites or finalised-mock trigger collisions) and fall back to `attempts.created_at`.
3. **Dependency guards:** skip mock-bound attempts (`mock_writing`), active grading jobs (`queued`/`running`), attempts with any surviving revision child (`attempts.parent_submission_id`), and future clocks (`> asOf`). Fully expired revision chains are peeled leaf-to-root so truncated batches always preserve foreign-key integrity.
4. **Hard deletion & role isolation:** executes exclusively as the restricted `__DELETION__` role (`NOSUPERUSER`, `NOBYPASSRLS`, FORCE RLS). Cross-owner candidate discovery uses a narrow migration-owned `SECURITY DEFINER` function `find_expired_writing_owners` returning only distinct `owner_id` values (`REVOKE ALL FROM PUBLIC`, `GRANT EXECUTE TO "__DELETION__"`, pinned `search_path`, runtime caller check). Per-owner expiry runs in one locked transaction matching the canonical lock order (`lockMockOwner` -> `entitlements ORDER BY exam_id FOR UPDATE`), verifies zero remaining rows across all 10 writing tables before `COMMIT`, and never modifies `entitlements`, payments, mock runs or account records.

## Delivered files

- Contract: `docs/contracts/WRITING-RETENTION-01.md`
- Migration & ledger pin: `server/migrations/0065-writing-retention.sql`, `server/migrations/MANIFEST.json`
- Pure planner & sweep config: `server/writing-retention.mjs`
- PostgreSQL deletion engine & hosted scheduler: `server/owned-postgres/writing-retention.mjs`
- CLI runner: `server/expire-writing.mjs`
- Hosted runtime wiring (zero extra DB connections): `server/accounts.mjs`
- Public privacy disclosure: `public/datenschutz.html`
- Tests & CI wiring: `tools/writing-retention-check.mjs`, `tools/writing-retention-pg-check.mjs`, `.github/workflows/ci.yml`

## Explicit boundaries

- Automatic expiry applies to live application database writing records only. Existing operator backups and writing texts previously transmitted to an external AI grading provider are outside this sweep and remain disclosed accordingly in `/datenschutz` and `DELETE /api/v1/account`.
- Read-only `tools/retention-inventory-report.mjs` and its existing checks remain unchanged.
