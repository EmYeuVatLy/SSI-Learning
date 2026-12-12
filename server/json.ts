import type {Json} from './database.types.ts';
/** JSON-roundtrip external payloads before passing them to jsonb columns. */
export function asJson(value:object):NonNullable<Json>;
export function asJson(value:unknown):Json;
export function asJson(value:unknown):Json { return JSON.parse(JSON.stringify(value ?? null)) as Json; }
