import {flushSync, mount} from 'svelte';
import AppShell from './AppShell.svelte';

/** Mount once before the map and command owners acquire their DOM anchors. */
export function mountAppShell(root: HTMLElement): void {
  flushSync(() => mount(AppShell, {target:root}));
}
