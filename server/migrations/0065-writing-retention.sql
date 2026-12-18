-- WRITING-RETENTION-01: track last-save timestamp on drafts and provide bounded
-- owner-id-only discovery for automatic writing retention expiry under FORCE RLS.

ALTER TABLE "__SCHEMA__".drafts
  ADD COLUMN IF NOT EXISTS updated_at timestamptz;

ALTER TABLE "__SCHEMA__".drafts
  ALTER COLUMN updated_at SET DEFAULT clock_timestamp();

CREATE FUNCTION "__SCHEMA__".touch_draft_updated_at() RETURNS trigger
  LANGUAGE plpgsql SET search_path = pg_catalog, "__SCHEMA__" AS $fn$
BEGIN
  IF NEW.updated_at IS NOT DISTINCT FROM OLD.updated_at THEN
    NEW.updated_at := clock_timestamp();
  END IF;
  RETURN NEW;
END $fn$;

REVOKE ALL ON FUNCTION "__SCHEMA__".touch_draft_updated_at() FROM PUBLIC;

CREATE TRIGGER touch_draft_updated_at
  BEFORE UPDATE OF text, revision ON "__SCHEMA__".drafts
  FOR EACH ROW EXECUTE FUNCTION "__SCHEMA__".touch_draft_updated_at();

CREATE INDEX IF NOT EXISTS drafts_updated_at_idx
  ON "__SCHEMA__".drafts (updated_at)
  WHERE updated_at IS NOT NULL;

CREATE INDEX IF NOT EXISTS submissions_owner_created_idx
  ON "__SCHEMA__".submissions (owner_id, created_at);

-- Schema-owner SELECT policies so SECURITY DEFINER retention discovery can read drafts
-- and mock_writing under FORCE RLS without widening any runtime role policy.
CREATE POLICY retention_discovery_drafts ON "__SCHEMA__".drafts
  FOR SELECT TO CURRENT_USER USING (true);
CREATE POLICY retention_discovery_mock_writing ON "__SCHEMA__".mock_writing
  FOR SELECT TO CURRENT_USER USING (true);

CREATE FUNCTION "__SCHEMA__".find_expired_writing_owners(
  p_as_of timestamptz,
  p_draft_days integer,
  p_submission_days integer,
  p_limit integer
) RETURNS TABLE(owner_id text)
  LANGUAGE plpgsql VOLATILE SECURITY DEFINER
  SET search_path = pg_catalog, "__SCHEMA__" AS $fn$
DECLARE
  caller text := coalesce(nullif(current_setting('role', true), 'none'), session_user);
  draft_cutoff timestamptz;
  submission_cutoff timestamptz;
BEGIN
  IF caller <> '__DELETION__' THEN
    RAISE EXCEPTION 'writing_retention_forbidden' USING ERRCODE = '42501';
  END IF;
  IF p_as_of IS NULL
    OR p_draft_days IS NULL OR p_draft_days NOT BETWEEN 1 AND 36500
    OR p_submission_days IS NULL OR p_submission_days NOT BETWEEN 1 AND 36500
    OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 1000
  THEN
    RAISE EXCEPTION 'writing_retention_invalid' USING ERRCODE = '22023';
  END IF;
  draft_cutoff := p_as_of - (p_draft_days * interval '24 hours');
  submission_cutoff := p_as_of - (p_submission_days * interval '24 hours');
  RETURN QUERY
  WITH attempt_state AS (
    SELECT
      a.id,
      a.owner_id,
      a.created_at,
      a.deleted_at,
      d.updated_at AS draft_updated_at,
      (d.attempt_id IS NOT NULL) AS has_draft,
      (SELECT max(s.created_at) FROM submissions s WHERE s.attempt_id = a.id AND s.owner_id = a.owner_id) AS latest_submission_at,
      EXISTS (SELECT 1 FROM mock_writing w WHERE w.attempt_id = a.id AND w.owner_id = a.owner_id) AS mock_bound,
      EXISTS (
        SELECT 1 FROM jobs j
        JOIN submissions s ON s.id = j.submission_id AND s.owner_id = j.owner_id
        WHERE s.attempt_id = a.id AND s.owner_id = a.owner_id
          AND j.status IN ('queued', 'running')
      ) AS active_job,
      EXISTS (
        SELECT 1 FROM attempts child
        JOIN submissions s ON s.id = child.parent_submission_id AND s.owner_id = child.owner_id
        WHERE s.attempt_id = a.id AND s.owner_id = a.owner_id AND child.owner_id = a.owner_id
      ) AS has_revision_child
    FROM attempts a
    LEFT JOIN drafts d ON d.attempt_id = a.id
  )
  SELECT DISTINCT s.owner_id
  FROM attempt_state s
  WHERE NOT s.mock_bound
    AND NOT s.active_job
    AND NOT s.has_revision_child
    AND (
      (
        s.latest_submission_at IS NOT NULL
        AND s.latest_submission_at <= p_as_of
        AND s.latest_submission_at <= submission_cutoff
      )
      OR (
        s.latest_submission_at IS NULL
        AND s.has_draft
        AND coalesce(s.draft_updated_at, s.created_at) <= p_as_of
        AND coalesce(s.draft_updated_at, s.created_at) <= draft_cutoff
      )
      OR (
        s.latest_submission_at IS NULL
        AND NOT s.has_draft
        AND s.deleted_at IS NOT NULL
        AND coalesce(s.deleted_at, s.created_at) <= p_as_of
        AND coalesce(s.deleted_at, s.created_at) <= draft_cutoff
      )
    )
  ORDER BY s.owner_id
  LIMIT p_limit;
END $fn$;

REVOKE ALL ON FUNCTION "__SCHEMA__".find_expired_writing_owners(timestamptz, integer, integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__SCHEMA__".find_expired_writing_owners(timestamptz, integer, integer, integer) TO "__DELETION__";
