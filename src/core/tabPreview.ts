import type { CSSProperties } from 'react';

export interface LiveTabPreviewState {
  tabId: string;
  cardLeft: number;
  cardTop: number;
  cardWidth: number;
  previewHeight: number;
  sourceWidth: number;
  renderHeight: number;
  scale: number;
}

export function computeLiveTabPreview(tabId: string, tabRect: DOMRect): LiveTabPreviewState {
  const viewportW = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const viewportH = typeof window !== 'undefined' ? window.innerHeight : 720;

  const cardWidth = Math.min(300, Math.max(220, viewportW - 16));
  const innerWidth = cardWidth - 2; // inside 1px left/right border

  const sourceWidth = Math.max(viewportW, 1024);
  const sourceHeight = Math.max(viewportH, 640);
  const scale = innerWidth / sourceWidth;
  const previewHeight = Math.min(184, Math.max(134, Math.round((sourceHeight / sourceWidth) * innerWidth)));
  const renderHeight = Math.ceil(previewHeight / scale);

  const cardLeft = Math.min(
    Math.max(8, Math.round(tabRect.left)),
    Math.max(8, viewportW - cardWidth - 8)
  );
  const cardTop = Math.max(38, Math.round(tabRect.bottom + 8));

  return {
    tabId,
    cardLeft,
    cardTop,
    cardWidth,
    previewHeight,
    sourceWidth,
    renderHeight,
    scale,
  };
}

export function buildLivePreviewStyle(preview: LiveTabPreviewState): CSSProperties {
  const reduced =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const topCornerRadius = Math.round(11 / preview.scale);
  return {
    position: 'fixed',
    left: `${preview.cardLeft + 1}px`,
    top: `${preview.cardTop + 1}px`,
    width: `${preview.sourceWidth}px`,
    height: `${preview.renderHeight}px`,
    flex: 'none',
    transform: `scale(${preview.scale})`,
    transformOrigin: 'top left',
    pointerEvents: 'none',
    zIndex: 60,
    borderTopLeftRadius: `${topCornerRadius}px`,
    borderTopRightRadius: `${topCornerRadius}px`,
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
    overflow: 'hidden',
    ...(reduced
      ? {}
      : { animation: 'tab-preview-frame-enter 140ms cubic-bezier(0.16, 1, 0.3, 1) forwards' }),
  };
}
