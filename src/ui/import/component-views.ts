import {flushSync, mount, unmount} from 'svelte';
import type {Trail} from '../../core/project-model.ts';
import KmlImportRow from './KmlImportRow.svelte';

export function mountKmlImportRow(target:HTMLElement, props:{displayLabel:string; trail:Trail; t:(key:string)=>string}): () => void {
  const view = flushSync(() => mount(KmlImportRow, {target, props}));
  return () => void unmount(view);
}
