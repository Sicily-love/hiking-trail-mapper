import type {Trail} from '../../core/project-model.ts';
import TrailCardDetails from './TrailCardDetails.svelte';
import PrimaryCard from './PrimaryCard.svelte';
import {flushSync, mount, unmount} from 'svelte';
import GroupList from './GroupList.svelte';
import TrailCardHeader from './TrailCardHeader.svelte';
import DaySummary from './DaySummary.svelte';
import EscapeRouteCard from './EscapeRouteCard.svelte';
import type {EscapeRoute, EscapeRouteDirection} from '../../core/escape.ts';

export interface SidebarComponentViews {
  groups(target: HTMLElement, props: {groups: {name: string; count: number}[]; active: string | null; english: boolean; select(group: string | null): void}): void;
  trailHeader(target: HTMLElement, props: {id: string; name: string; color: string; active: boolean; expanded: boolean; selected: boolean; english: boolean}): void;
  trailDetails(target:HTMLElement, props:{trail:Trail; thumbnail:string; sourceUrl:string|null; groups:string[]; group:string; primary:boolean; t:(key:string)=>string}):void;
  primaryCard(target:HTMLElement, props:{trail:Trail|null; sourceUrl:string|null; english:boolean; emptyKey:string; t:(key:string)=>string}):void;
  daySummary(target: HTMLElement, props: {day: number; route: string; km: number; asc: number; desc: number; max: number; min: number; camp: string; campElevation: string}): void;
  escapeRoute(target: HTMLElement, props: {route:EscapeRoute; days:number[]; direction:EscapeRouteDirection; crossTrail:boolean; english:boolean}): void;
  clearTrails(): void;
  clearDays(): void;
  dispose(): void;
}

export function createSidebarComponentViews(): SidebarComponentViews {
  const trails: (() => void)[] = [];
  const days: (() => void)[] = [];
  let primary: (() => void) | null = null;
  const clear = (items: (() => void)[]) => { for(const dispose of items.splice(0)) dispose(); };
  return {
    groups(target, props) { const view = flushSync(() => mount(GroupList, {target, props})); trails.push(() => void unmount(view)); },
    trailHeader(target, props) { const view = flushSync(() => mount(TrailCardHeader, {target, props})); trails.push(() => void unmount(view)); },
    primaryCard(target, props) { primary?.(); const view = flushSync(() => mount(PrimaryCard, {target, props})); primary = () => void unmount(view); },
    trailDetails(target, props) { const view = flushSync(() => mount(TrailCardDetails, {target, props})); trails.push(() => void unmount(view)); },
    daySummary(target, props) { const view = flushSync(() => mount(DaySummary, {target, props})); days.push(() => void unmount(view)); },
    escapeRoute(target, props) { const view = flushSync(() => mount(EscapeRouteCard, {target, props})); days.push(() => void unmount(view)); },
    clearTrails:() => clear(trails), clearDays:() => clear(days),
    dispose() { clear(trails); clear(days); primary?.(); primary = null; },
  };
}
