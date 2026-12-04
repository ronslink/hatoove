/** Read-only objective-set coverage; supplied snapshots are assertions, not review evidence. */
const EXAM = /^[a-z0-9][a-z0-9-]{0,63}$/;
const ID = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/;
const VERSION = /^v[0-9]{1,4}$/;
export const MAX_COVERAGE_TARGETS = 256;
export const MAX_COVERAGE_SETS = 10000;
const fail = () => { throw new TypeError('pool_coverage_invalid'); };
const demand = value => { if (!value) fail(); };
const integer = value => Number.isSafeInteger(value) && value >= 0;
const matches = (value, pattern) => typeof value === 'string' && pattern.test(value);
const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0;
const key = row => JSON.stringify([row.examId, row.family, row.version]);
function shape(value, fields) {
  demand(value !== null && typeof value === 'object' && !Array.isArray(value));
  demand(Object.keys(value).length === fields.length && fields.every(field => Object.hasOwn(value, field)));
}
function identity(row) {
  demand(matches(row.examId, EXAM) && matches(row.family, ID) && matches(row.version, VERSION));
}
function array(value, limit) { demand(Array.isArray(value) && value.length <= limit); }
function uniqueEnums(values, allowed) {
  array(values, allowed.length);
  demand(new Set(values).size === values.length && values.every(value => allowed.includes(value)));
}

/** No default count or exam: every target is an explicitly supplied count of whole sets. */
export function validateCoverageTargets(targets) {
  array(targets, MAX_COVERAGE_TARGETS);
  demand(targets.length > 0);
  const seen = new Set();
  let total = 0;
  for (const row of targets) {
    shape(row, ['examId', 'family', 'version', 'targetSets']);
    identity(row);
    demand(integer(row.targetSets) && !seen.has(key(row)));
    total += row.targetSets;
    demand(Number.isSafeInteger(total));
    seen.add(key(row));
  }
  return targets.map(row => ({...row})).sort((a, b) => compare(key(a), key(b)));
}

/** Only identities and admission facts are accepted; content/learner fields fail closed. */
export function validateCoverageSnapshot(snapshot) {
  shape(snapshot, ['schemaVersion', 'policy', 'exams', 'sets']);
  demand(snapshot.schemaVersion === 1);
  shape(snapshot.policy, ['mode', 'review', 'rights']);
  demand(['public', 'internal-preview', 'invalid'].includes(snapshot.policy.mode));
  uniqueEnums(snapshot.policy.review, ['approved']);
  uniqueEnums(snapshot.policy.rights, ['generated', 'licensed', 'commissioned']);
  if (snapshot.policy.mode === 'invalid') demand(!snapshot.policy.review.length && !snapshot.policy.rights.length);
  array(snapshot.exams, MAX_COVERAGE_TARGETS);
  array(snapshot.sets, MAX_COVERAGE_SETS);
  const exams = new Map(), sets = new Map();
  for (const row of snapshot.exams) {
    shape(row, ['examId', 'status', 'releaseVersion']);
    demand(matches(row.examId, EXAM) && !exams.has(row.examId));
    demand(['eligible', 'exam_unavailable', 'release_unavailable', 'invalid_policy'].includes(row.status));
    demand(row.releaseVersion === null || matches(row.releaseVersion, VERSION));
    exams.set(row.examId, {...row});
  }
  for (const row of snapshot.sets) {
    shape(row, ['examId', 'family', 'version', 'setId', 'itemCount', 'servable', 'kind']);
    identity(row);
    demand(matches(row.setId, ID) && integer(row.itemCount) && row.itemCount > 0 && row.itemCount <= 100);
    demand(typeof row.servable === 'boolean' && ['exam-format', 'grammar-drill'].includes(row.kind));
    demand(exams.has(row.examId));
    if (row.servable) demand(snapshot.policy.review.includes('approved') && snapshot.policy.rights.length > 0);
    const setKey = JSON.stringify([row.examId, row.setId, row.version]);
    const prior = sets.get(setKey);
    if (prior) demand(['family', 'itemCount', 'servable', 'kind'].every(field => prior[field] === row[field]));
    else sets.set(setKey, {...row});
  }
  return {schemaVersion: 1, policy: {mode: snapshot.policy.mode,
    review: [...snapshot.policy.review].sort(), rights: [...snapshot.policy.rights].sort()},
    exams: [...exams.values()].sort((a, b) => compare(a.examId, b.examId)),
    sets: [...sets.values()].sort((a, b) => compare(JSON.stringify([a.examId, a.setId, a.version]), JSON.stringify([b.examId, b.setId, b.version])))};
}

export function buildPoolCoverageReport(targets, snapshot, {provenance = 'supplied-snapshot'} = {}) {
  const requested = validateCoverageTargets(targets), source = validateCoverageSnapshot(snapshot);
  demand(['supplied-snapshot', 'database-derived'].includes(provenance));
  const exams = new Map(source.exams.map(row => [row.examId, row]));
  const pools = new Map();
  for (const row of source.sets) {
    const pool = pools.get(key(row)) ?? {storedSets: 0, storedItems: 0, admittedSets: 0, admittedItems: 0, excludedDrillSets: 0};
    pool.storedSets++; pool.storedItems += row.itemCount;
    if (row.kind === 'grammar-drill') pool.excludedDrillSets++;
    else if (row.servable && exams.get(row.examId).status === 'eligible') {
      pool.admittedSets++; pool.admittedItems += row.itemCount;
    }
    pools.set(key(row), pool);
  }
  const coverage = requested.map(target => {
    const exam = exams.get(target.examId) ?? {status: 'exam_unavailable', releaseVersion: null};
    const counts = pools.get(key(target)) ?? {storedSets: 0, storedItems: 0, admittedSets: 0, admittedItems: 0, excludedDrillSets: 0};
    return {...target, examStatus: exam.status, releaseVersion: exam.releaseVersion, ...counts,
      deficitSets: Math.max(0, target.targetSets - counts.admittedSets)};
  });
  const totals = Object.fromEntries(['targetSets', 'storedSets', 'storedItems', 'admittedSets', 'admittedItems', 'excludedDrillSets', 'deficitSets']
    .map(field => [field, coverage.reduce((sum, row) => sum + row[field], 0)]));
  return {schemaVersion: 1, scope: 'current-objective-set-coverage', units: 'sets', provenance,
    policy: source.policy, coverage, totals};
}
