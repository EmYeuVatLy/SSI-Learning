import { readFileSync } from 'node:fs';

// Public CI logs must not contain Supabase credentials, connection strings,
// SQL statements, seed values, or raw container output. Report only known
// diagnostic patterns and migration filenames; never echo arbitrary log lines.
const file = process.argv[2];
if (!['.cache/stack-start.log', '.cache/migrations.log'].includes(file)) {
  throw new Error('Expected a disposable CI database log.');
}
const raw = readFileSync(file, 'utf8').replace(/\x1b\[[0-9;]*[A-Za-z]/g, '');
const migrations = [...raw.matchAll(/(?:Applying migration|Running migration)\s+([0-9]+_[a-z0-9_]+\.sql)\b/gi)];
if (migrations.length) console.error('Last migration: ' + migrations.at(-1)[1]);
const states = [...new Set([...raw.matchAll(/\bSQLSTATE\s*[:=]?\s*([0-9A-Z]{5})\b/gi)].map(match => match[1]))];
if (states.length) console.error('SQLSTATE: ' + states.join(', '));

const patterns = [
  ['SQL syntax error', /syntax error at or near/i],
  ['Missing function', /function\s+[^\n]+does not exist/i],
  ['Missing relation', /relation\s+[^\n]+does not exist/i],
  ['Missing column', /column\s+[^\n]+does not exist/i],
  ['Missing constraint', /constraint\s+[^\n]+does not exist/i],
  ['Missing policy', /policy\s+[^\n]+does not exist/i],
  ['Duplicate database object', /already exists|duplicate (?:key|object)/i],
  ['Invalid function definition', /cannot change (?:name of input parameter|return type)|invalid function definition/i],
  ['Check/foreign key violation', /violates (?:check|foreign key) constraint/i],
  ['Ambiguous column or reference', /column reference[^\n]+ambiguous/i],
  ['Permission denied', /permission denied|unauthorized/i],
  ['Container failed health check', /unhealthy|health check[^\n]*(?:failed|timeout)/i],
  ['Docker daemon unavailable', /cannot connect to the Docker daemon|error during connect/i],
  ['Image pull failed', /failed to pull|pull access denied|toomanyrequests|manifest unknown/i],
  ['Network connection or timeout', /connection refused|context deadline exceeded|i\/o timeout|TLS handshake timeout/i],
  ['Port conflict', /port is already allocated|address already in use/i],
  ['Disk space exhausted', /no space left on device/i],
];
for (const [label, pattern] of patterns) {
  if (pattern.test(raw)) console.error('Diagnosis: ' + label);
}

// Error object names may be useful, but allow only database identifier syntax
// from explicit PostgreSQL error messages, never free-form strings.
for (const match of raw.matchAll(/\b(relation|column|constraint|policy|function)\s+"([a-z_][a-z0-9_.]{0,63})"\s+(?:of relation "[a-z_][a-z0-9_.]{0,63}"\s+)?does not exist/gi)) {
  console.error('Missing ' + match[1] + ': ' + match[2]);
}
if (!states.length && !patterns.some(([, pattern]) => pattern.test(raw))) {
  console.error('Unclassified startup failure; raw log has been withheld to protect credentials.');
}
