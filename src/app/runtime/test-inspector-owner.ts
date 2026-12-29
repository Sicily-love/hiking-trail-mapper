export type RuntimeInspectorAccessors = Record<string, () => unknown>;

const DOMAIN_RULES: ReadonlyArray<[string, RegExp]> = [
  ['project', /(?:project|trail|storage|import|export|kml|zip|data|stateActions|testDriver)/i],
  ['map', /(?:map|trackLayer|drawTracks|fitWorkspace|resetView|tooltip|marker|waypoint|wp)/i],
  ['measure', /(?:measure|elev)/i],
  ['planning', /(?:segment|day|escape|stitch)/i],
  ['runtime', /(?:runtime|interaction|render|APP_VERSION|HTM_|window|L$|^t$|setLang)/i],
];

function domainFor(name: string): string {
  return DOMAIN_RULES.find(([, pattern]) => pattern.test(name))?.[0] ?? 'ui';
}

/** Adds grouped read-only domains while preserving the legacy flat test surface. */
export function createStudioTestInspector(
  createReadonly: (accessors: RuntimeInspectorAccessors) => unknown,
  accessors: RuntimeInspectorAccessors,
): unknown {
  const grouped: Record<string, Record<string, unknown>> = {};
  for(const [name, accessor] of Object.entries(accessors)) {
    const domain = domainFor(name);
    const view = grouped[domain] ?? (grouped[domain] = {});
    Object.defineProperty(view, name, {enumerable:true, get:accessor});
  }
  const domains = Object.freeze(Object.fromEntries(
    Object.entries(grouped).map(([name, view]) => [name, Object.freeze(view)]),
  ));
  return createReadonly({...accessors, domains:() => domains});
}
