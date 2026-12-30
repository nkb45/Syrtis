import { useEffect, useState } from 'react';

interface WindowControlsOverlayLike extends EventTarget {
  readonly visible: boolean;
  getTitlebarAreaRect(): DOMRect;
}

interface WindowControlsOverlayGeometryEvent extends Event {
  readonly visible?: boolean;
  readonly titlebarAreaRect?: DOMRect;
}

export interface WindowControlsOverlayState {
  supported: boolean;
  visible: boolean;
  leftInset: number;
  rightInset: number;
  height: number;
}

const DEFAULT_STATE: WindowControlsOverlayState = {
  supported: false,
  visible: false,
  leftInset: 0,
  rightInset: 0,
  height: 32,
};

function getOverlay(): WindowControlsOverlayLike | null {
  if (typeof navigator === 'undefined') return null;
  const candidate = (navigator as unknown as { windowControlsOverlay?: WindowControlsOverlayLike })
    .windowControlsOverlay;
  if (!candidate || typeof candidate.getTitlebarAreaRect !== 'function') {
    return null;
  }
  return candidate;
}

function readOverlayState(
  overlay: WindowControlsOverlayLike | null,
  rectOverride?: DOMRect,
  visibleOverride?: boolean
): WindowControlsOverlayState {
  if (!overlay) return DEFAULT_STATE;
  const visible = typeof visibleOverride === 'boolean' ? visibleOverride : Boolean(overlay.visible);
  if (!visible) {
    return {
      supported: true,
      visible: false,
      leftInset: 0,
      rightInset: 0,
      height: 32,
    };
  }
  const rect = rectOverride ?? overlay.getTitlebarAreaRect();
  const viewportWidth = typeof window !== 'undefined' ? window.innerWidth : rect.width;
  const leftInset = Math.max(0, Math.round(rect.x));
  const rightInset = Math.max(0, Math.round(viewportWidth - (rect.x + rect.width)));
  const height = rect.height > 0 ? Math.max(32, Math.round(rect.height)) : 32;
  return {
    supported: true,
    visible: true,
    leftInset,
    rightInset,
    height,
  };
}

function applyOverlayCssVars(state: WindowControlsOverlayState): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (state.visible) {
    root.dataset.wco = 'visible';
    root.style.setProperty('--wco-left-inset', `${state.leftInset}px`);
    root.style.setProperty('--wco-right-inset', `${state.rightInset}px`);
    root.style.setProperty('--wco-height', `${state.height}px`);
    root.style.setProperty('--chrome-top-height', `${state.height + 40}px`);
  } else {
    delete root.dataset.wco;
    root.style.removeProperty('--wco-left-inset');
    root.style.removeProperty('--wco-right-inset');
    root.style.removeProperty('--wco-height');
    root.style.setProperty('--chrome-top-height', '72px');
  }
}

export function useWindowControlsOverlay(): WindowControlsOverlayState {
  const [state, setState] = useState<WindowControlsOverlayState>(() =>
    readOverlayState(getOverlay())
  );

  useEffect(() => {
    const overlay = getOverlay();
    const initial = readOverlayState(overlay);
    setState(initial);
    applyOverlayCssVars(initial);

    if (!overlay) return;

    const handleGeometryChange = (event: Event) => {
      const geoEvent = event as WindowControlsOverlayGeometryEvent;
      const next = readOverlayState(overlay, geoEvent.titlebarAreaRect, geoEvent.visible);
      setState(next);
      applyOverlayCssVars(next);
    };

    const handleResize = () => {
      const next = readOverlayState(overlay);
      setState(next);
      applyOverlayCssVars(next);
    };

    overlay.addEventListener('geometrychange', handleGeometryChange);
    window.addEventListener('resize', handleResize);

    return () => {
      overlay.removeEventListener('geometrychange', handleGeometryChange);
      window.removeEventListener('resize', handleResize);
    };
  }, []);

  return state;
}
