-- PILOT-EXAM-CREDITS-20261129: one configured registration allowance per supported exam.
-- Legacy eligibility is snapshotted once from existence of a telc B1 entitlement; its
-- balance/usage/reservations/expiry are never copied. No account/entitlement rows are updated.
-- Fence account inserts so none can commit under the old trigger after the cohort snapshot.
LOCK TABLE "__SCHEMA__"."user" IN SHARE ROW EXCLUSIVE MODE;
CREATE TABLE "__SCHEMA__".pilot_exam_credit_grant (
  owner_id text NOT NULL REFERENCES "__SCHEMA__"."user"(id),
  exam_id text NOT NULL CHECK (exam_id IN ('telc-deutsch-b1','dtz-a2-b1','goethe-zertifikat-b1','telc-deutsch-b2','goethe-zertifikat-b2','ielts-academic')),
  allowance integer NOT NULL CHECK (allowance BETWEEN 0 AND 10000),
  eligibility_basis text NOT NULL CHECK (eligibility_basis IN ('registration_allowance','legacy_telc_entitlement')),
  created_at timestamptz NOT NULL DEFAULT now(),
  fulfilled_at timestamptz,
  disposition text CHECK (disposition IN ('inserted','existing')),
  PRIMARY KEY (owner_id,exam_id),
  CHECK ((fulfilled_at IS NULL) = (disposition IS NULL))
);
-- No package FK: a durable grant intent may precede a bundled package import.
ALTER TABLE "__SCHEMA__".pilot_exam_credit_grant ENABLE ROW LEVEL SECURITY;
ALTER TABLE "__SCHEMA__".pilot_exam_credit_grant FORCE ROW LEVEL SECURITY;
REVOKE ALL ON "__SCHEMA__".pilot_exam_credit_grant FROM PUBLIC;
GRANT SELECT ON "__SCHEMA__".pilot_exam_credit_grant TO "__LEARNER__";
GRANT SELECT,DELETE ON "__SCHEMA__".pilot_exam_credit_grant TO "__DELETION__";
CREATE POLICY pilot_grant_owner ON "__SCHEMA__".pilot_exam_credit_grant FOR SELECT TO "__LEARNER__"
  USING (owner_id = nullif(current_setting('hatoove.owner_id',true),''));
CREATE POLICY pilot_grant_deletion ON "__SCHEMA__".pilot_exam_credit_grant TO "__DELETION__"
  USING (owner_id = nullif(current_setting('hatoove.owner_id',true),''));
CREATE POLICY pilot_grant_migration ON "__SCHEMA__".pilot_exam_credit_grant TO "__MIGRATION__"
  USING (true) WITH CHECK (true);

CREATE FUNCTION "__SCHEMA__".fulfil_pilot_exam_credit_grants(target_owner text)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER
SET search_path = "__SCHEMA__", pg_temp AS $fn$
DECLARE
  intent record;
  inserted_count integer;
  fulfilled_count integer := 0;
  previous_owner text := current_setting('hatoove.owner_id',true);
  previous_provisioning text := current_setting('hatoove.provisioning',true);
BEGIN
  -- Same owner advisory lock as submit and hard deletion; do not invert their balance/user locks.
  PERFORM pg_advisory_xact_lock(hashtextextended(target_owner,7352));
  PERFORM 1 FROM "user" WHERE id=target_owner FOR KEY SHARE;
  IF NOT FOUND THEN RETURN 0; END IF;
  PERFORM set_config('hatoove.owner_id',target_owner,true);
  PERFORM set_config('hatoove.provisioning','on',true);
  FOR intent IN
    SELECT g.exam_id,g.allowance FROM pilot_exam_credit_grant g
    JOIN exam_package e ON e.exam_id=g.exam_id
    WHERE g.owner_id=target_owner AND g.fulfilled_at IS NULL
    ORDER BY g.exam_id FOR UPDATE OF g
  LOOP
    -- INSERT only. Existing expired, exhausted, purchased and reserved balances all win.
    INSERT INTO entitlements(owner_id,exam_id,allowance,used,reserved,expires_at)
    VALUES(target_owner,intent.exam_id,intent.allowance,0,0,NULL)
    ON CONFLICT(owner_id,exam_id) DO NOTHING;
    GET DIAGNOSTICS inserted_count = ROW_COUNT;
    UPDATE pilot_exam_credit_grant SET fulfilled_at=now(),
      disposition=CASE WHEN inserted_count=1 THEN 'inserted' ELSE 'existing' END
      WHERE owner_id=target_owner AND exam_id=intent.exam_id;
    fulfilled_count := fulfilled_count+1;
  END LOOP;
  PERFORM set_config('hatoove.provisioning',coalesce(previous_provisioning,''),true);
  PERFORM set_config('hatoove.owner_id',coalesce(previous_owner,''),true);
  RETURN fulfilled_count;
END $fn$;
REVOKE ALL ON FUNCTION "__SCHEMA__".fulfil_pilot_exam_credit_grants(text) FROM PUBLIC,"__AUTH__","__LEARNER__","__WORKER__","__DELETION__","__PAYMENTS__","__OPERATOR__";

CREATE OR REPLACE FUNCTION "__SCHEMA__".provision_registered_learner()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path = "__SCHEMA__", pg_temp AS $fn$
DECLARE
  allowance_text text;
  initial_allowance integer;
  previous_owner text := current_setting('hatoove.owner_id',true);
  previous_provisioning text := current_setting('hatoove.provisioning',true);
BEGIN
  IF TG_OP <> 'INSERT' OR TG_TABLE_SCHEMA <> '__SCHEMA__' OR TG_TABLE_NAME <> 'user' THEN
    RAISE EXCEPTION 'provisioning_requires_account_insert' USING ERRCODE='insufficient_privilege';
  END IF;
  allowance_text := nullif(current_setting('hatoove.registration_allowance',true),'');
  IF allowance_text IS NOT NULL AND allowance_text !~ '^[0-9]{1,5}$' THEN
    RAISE EXCEPTION 'invalid_allowance' USING ERRCODE='check_violation';
  END IF;
  initial_allowance := allowance_text::integer;
  IF initial_allowance > 10000 THEN
    RAISE EXCEPTION 'invalid_allowance' USING ERRCODE='check_violation';
  END IF;
  PERFORM set_config('hatoove.owner_id',NEW.id,true);
  PERFORM set_config('hatoove.provisioning','on',true);
  INSERT INTO learner_preparation(id,owner_id,exam_id,state,revision)
  VALUES(gen_random_uuid(),NEW.id,'telc-deutsch-b1','active',1) ON CONFLICT DO NOTHING;
  IF initial_allowance IS NOT NULL THEN
    INSERT INTO pilot_exam_credit_grant(owner_id,exam_id,allowance,eligibility_basis)
    SELECT NEW.id,exam_id,initial_allowance,'registration_allowance'
    FROM unnest(ARRAY['telc-deutsch-b1','dtz-a2-b1','goethe-zertifikat-b1','telc-deutsch-b2','goethe-zertifikat-b2','ielts-academic']) AS exams(exam_id)
    ON CONFLICT(owner_id,exam_id) DO NOTHING;
    PERFORM fulfil_pilot_exam_credit_grants(NEW.id);
  END IF;
  PERFORM set_config('hatoove.provisioning',coalesce(previous_provisioning,''),true);
  PERFORM set_config('hatoove.owner_id',coalesce(previous_owner,''),true);
  RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION "__SCHEMA__".provision_registered_learner() FROM PUBLIC,"__AUTH__","__LEARNER__","__WORKER__","__DELETION__","__PAYMENTS__","__OPERATOR__";

-- Capture the legacy cohort only while applying 0055. Runtime retries never infer eligibility
-- from later purchased balances. Historical signup allowance is not reconstructible:
-- any telc entitlement present at upgrade qualifies, including one created by a purchase.
-- Legacy accounts without that entitlement are excluded; existing paid balances remain untouched.
DO $backfill$
DECLARE account_id text;
  previous_owner text := current_setting('hatoove.owner_id',true);
  previous_provisioning text := current_setting('hatoove.provisioning',true);
BEGIN
  FOR account_id IN SELECT id FROM "__SCHEMA__"."user" ORDER BY id LOOP
    PERFORM set_config('hatoove.owner_id',account_id,true);
    PERFORM set_config('hatoove.provisioning','on',true);
    IF EXISTS(SELECT 1 FROM "__SCHEMA__".entitlements WHERE owner_id=account_id AND exam_id='telc-deutsch-b1') THEN
      INSERT INTO "__SCHEMA__".pilot_exam_credit_grant(owner_id,exam_id,allowance,eligibility_basis)
      SELECT account_id,exam_id,10,'legacy_telc_entitlement'
      FROM unnest(ARRAY['telc-deutsch-b1','dtz-a2-b1','goethe-zertifikat-b1','telc-deutsch-b2','goethe-zertifikat-b2','ielts-academic']) AS exams(exam_id);
    END IF;
  END LOOP;
  PERFORM set_config('hatoove.provisioning',coalesce(previous_provisioning,''),true);
  PERFORM set_config('hatoove.owner_id',coalesce(previous_owner,''),true);
END $backfill$;
