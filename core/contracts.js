// Initial envelope. Domain-specific records follow in their allocated AP.
export const SCHEMA_VERSION = 1;
export const ENVIRONMENT = 'synthetic';
export const APP_VERSION = '0.1.0-dev.4';
export function makeTestRecord(payload, previous = null) {
  if (typeof payload !== 'string' || payload.length > 200) throw Error('Ungültiger Testwert');
  if (previous && (previous.environment !== ENVIRONMENT || previous.kind !== 'SyntheticProbe')) throw Error('Falscher Datenbereich');
  return { schemaVersion: SCHEMA_VERSION, id: previous?.id ?? crypto.randomUUID(), environment: ENVIRONMENT,
    kind: 'SyntheticProbe', subjectId: 'synthetic-profile', origin: 'test',
    revision: (previous?.revision ?? 0) + 1, previousRevision: previous?.revision ?? null,
    recordedAt: new Date().toISOString(), source: 'synthetic-probe', payload };
}
export function validateTestRecord(r) {
  if (!r || r.schemaVersion !== SCHEMA_VERSION || r.environment !== ENVIRONMENT || r.kind !== 'SyntheticProbe' ||
      r.subjectId !== 'synthetic-profile' || r.origin !== 'test' || typeof r.id !== 'string' ||
      !Number.isSafeInteger(r.revision) || r.revision < 1 || r.previousRevision !== (r.revision === 1 ? null : r.revision-1) ||
      typeof r.payload !== 'string' || r.payload.length > 200 || !Number.isFinite(Date.parse(r.recordedAt))) throw Error('Ungültiger Testdatensatz');
  return r;
}
