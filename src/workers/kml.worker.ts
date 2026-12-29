import {computeKmlProject} from '../features/files/kml-compute.ts';
import type {KmlParseModel} from '../core/types.ts';

const scope = self as unknown as {onmessage: ((event: MessageEvent<KmlParseModel>) => void) | null; postMessage(value: unknown): void};
scope.onmessage = event => {
  try { scope.postMessage({ok:true, value:computeKmlProject(event.data)}); }
  catch(error) { scope.postMessage({ok:false, message:error instanceof Error ? error.message : String(error)}); }
};
