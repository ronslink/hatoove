/** Engineering inventory only. Explicit age inputs never establish deletion eligibility or retention policy. */
export const MAX_INVENTORY_ROWS = 10000;
export const MAX_INVENTORY_TARGETS = 256;
export const MAX_PERIOD_DAYS = 36500;
export const DEPENDENCY_FIELDS = Object.freeze(['submissions', 'queuedJobs', 'runningJobs', 'succeededJobs',
  'failedJobs', 'cancelledJobs', 'directRevisionChildren', 'mockBindings', 'parentSubmissions']);
const EXAM = /^[a-z0-9][a-z0-9-]{0,63}$/;
const OWNER = /^[A-Za-z0-9][A-Za-z0-9_.:@-]{0,127}$/;
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const DAY_MS = 86400000;
const fail = () => { throw new TypeError('retention_inventory_invalid'); };
const demand = value => { if (!value) fail(); };
const matches = (value, pattern) => typeof value === 'string' && pattern.test(value);
function shape(value, fields) {
  demand(value !== null && typeof value === 'object' && !Array.isArray(value));
  demand(Object.keys(value).length === fields.length && fields.every(field => Object.hasOwn(value, field)));
}
function boundedArray(value, max) { demand(Array.isArray(value) && value.length <= max); }
function utc(value) {
  demand(matches(value, DATE));
  const millis = Date.parse(value);
  demand(Number.isFinite(millis) && new Date(millis).toISOString() === value);
  return millis;
}
export function validateInventoryScope(scope) {
  shape(scope, ['ownerId', 'examIds']);
  demand(matches(scope.ownerId, OWNER));
  boundedArray(scope.examIds, MAX_INVENTORY_TARGETS);
  demand(scope.examIds.length > 0 && scope.examIds.every(id => matches(id, EXAM)) && new Set(scope.examIds).size === scope.examIds.length);
  return {ownerId: scope.ownerId, examIds: [...scope.examIds].sort()};
}
export function validateInventoryRequest(request) {
  shape(request, ['asOf', 'targets']);
  const asOf = utc(request.asOf);
  boundedArray(request.targets, MAX_INVENTORY_TARGETS); demand(request.targets.length > 0);
  const seen = new Set();
  const targets = request.targets.map(row => {
    shape(row, ['examId', 'kind', 'clock', 'periodDays']);
    demand(matches(row.examId, EXAM) && ['draft', 'submission'].includes(row.kind) && ['created-at', 'last-save'].includes(row.clock));
    demand(Number.isSafeInteger(row.periodDays) && row.periodDays >= 0 && row.periodDays <= MAX_PERIOD_DAYS);
    const identity = JSON.stringify([row.examId, row.kind, row.clock]);
    demand(!seen.has(identity)); seen.add(identity);
    const cutoff = new Date(asOf - row.periodDays * DAY_MS).toISOString();
    demand(DATE.test(cutoff));
    return {...row};
  });
  return {asOf: request.asOf, targets};
}
export function validateInventorySnapshot(snapshot) {
  shape(snapshot, ['schemaVersion', 'scope', 'rows']); demand(snapshot.schemaVersion === 1);
  const scope = validateInventoryScope(snapshot.scope);
  boundedArray(snapshot.rows, MAX_INVENTORY_ROWS);
  const seen = new Set();
  const rows = snapshot.rows.map(row => {
    shape(row, ['id', 'ownerId', 'examId', 'kind', 'createdAt', 'tombstoned', 'dependencies']);
    demand(matches(row.id, UUID) && row.ownerId === scope.ownerId && scope.examIds.includes(row.examId));
    demand(['draft', 'submission'].includes(row.kind) && typeof row.tombstoned === 'boolean');
    if (row.createdAt !== null) utc(row.createdAt);
    const identity = JSON.stringify([row.kind, row.id]); demand(!seen.has(identity)); seen.add(identity);
    shape(row.dependencies, DEPENDENCY_FIELDS);
    for (const value of Object.values(row.dependencies)) demand(Number.isSafeInteger(value) && value >= 0 && value <= 1000000);
    return {...row, dependencies: {...row.dependencies}};
  });
  return {schemaVersion: 1, scope, rows};
}
const emptyDependencies = () => Object.fromEntries(DEPENDENCY_FIELDS.map(field => [field, 0]));
export function buildRetentionInventory(request, snapshot, {provenance = 'supplied-snapshot'} = {}) {
  const input = validateInventoryRequest(request), source = validateInventorySnapshot(snapshot);
  demand(['supplied-snapshot', 'database-derived'].includes(provenance));
  demand(input.targets.every(target => source.scope.examIds.includes(target.examId)));
  const asOf = Date.parse(input.asOf);
  const inventory = input.targets.map((target, targetIndex) => {
    const cutoff = asOf - target.periodDays * DAY_MS;
    const rows = source.rows.filter(row => row.examId === target.examId && row.kind === target.kind);
    const counts = {rows: rows.length, ageMatched: 0, newer: 0, future: 0, missingClock: 0, unsupportedClock: 0,
      tombstonedRows: 0, rowsWithDependencies: 0, ageMatchedWithDependencies: 0, ageMatchedTombstoned: 0};
    const allRows = emptyDependencies(), ageMatchedRows = emptyDependencies();
    for (const row of rows) {
      let matched = false;
      if (target.clock === 'last-save') counts.unsupportedClock++;
      else if (row.createdAt === null) counts.missingClock++;
      else {
        const time = Date.parse(row.createdAt);
        if (time > asOf) counts.future++;
        else if (time <= cutoff) { counts.ageMatched++; matched = true; }
        else counts.newer++;
      }
      const dependencies = DEPENDENCY_FIELDS.some(field => row.dependencies[field] > 0);
      if (dependencies) counts.rowsWithDependencies++;
      if (row.tombstoned) counts.tombstonedRows++;
      if (matched && dependencies) counts.ageMatchedWithDependencies++;
      if (matched && row.tombstoned) counts.ageMatchedTombstoned++;
      for (const field of DEPENDENCY_FIELDS) {
        allRows[field] += row.dependencies[field];
        if (matched) ageMatchedRows[field] += row.dependencies[field];
      }
    }
    return {targetIndex, ...target, cutoffInclusive: new Date(cutoff).toISOString(),
      clockBasis: target.clock === 'last-save' ? 'unsupported-unobserved' : target.kind === 'draft'
        ? 'attempts.created_at-backfill-possible' : 'submissions.created_at-immutable',
      counts, dependencyReferences: {allRows, ageMatchedRows}};
  });
  return {schemaVersion: 1, purpose: 'writing-age-and-dependency-inventory', provenance, asOf: input.asOf,
    periodUnit: 'fixed-24-hour-days', ageBoundary: 'observed-clock-at-or-before-cutoff-and-not-after-as-of',
    deletionEligibility: 'not-evaluated', inventory,
    limitations: ['Engineering inputs are not an adopted retention policy.',
      'Drafts have no recorded last-save clock. Attempt creation can be the 0016 migration backfill time.',
      'Submission creation is immutable; neither creation clock establishes inactivity.',
      'Only the explicit owner and exam scope is measured. Unbound historical exam identities are unobserved.',
      'Revision counts cover direct child attempts only; deeper descendants and inherited mock bindings are unobserved.',
      'Dependency counts are references per inventory row and may overlap across rows or targets.',
      'Assessments, explanations, provider artifacts, backup copies and other dependencies are not inventoried.',
      'Age matches and zero observed dependencies never establish safe deletion or retention compliance.']};
}
