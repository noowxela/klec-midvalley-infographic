// Debug hook used by the browser checks in scripts/ (window.__mv). Typing it here means tsc fails
// if a member the checks read is removed or renamed, including the World members named below.
import type { World } from './scene';
import type { Lang } from './i18n';

/** World members the checks in scripts/ read (see AGENTS.md history: trains, ktmTrains, lrtTracks, ktmTracks, ktmTrackLine, controls, mode, setMode, flyTo). */
export type CheckedWorld = Pick<World, 'trains' | 'ktmTrains' | 'lrtTracks' | 'ktmTracks' | 'ktmTrackLine' | 'controls' | 'mode' | 'setMode' | 'flyTo'>;

export interface MvDebug {
  ready: boolean;
  revealed: boolean;
  goTo: (id: number) => void;
  chapters: number[];
  setLang: (l: Lang) => void;
  lang: () => Lang;
  world: World & CheckedWorld;
}

declare global {
  interface Window {
    __mv: MvDebug;
  }
}
