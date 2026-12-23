import { useEffect } from 'react';

interface SavedBodyStyles {
  scrollY: number;
  htmlOverflow: string;
  htmlOverscrollBehavior: string;
  bodyOverflow: string;
  bodyPosition: string;
  bodyTop: string;
  bodyLeft: string;
  bodyRight: string;
  bodyWidth: string;
  bodyOverscrollBehavior: string;
}

let activeLockCount = 0;
let savedStyles: SavedBodyStyles | null = null;

function acquireScrollLock(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  if (activeLockCount === 0) {
    const html = document.documentElement;
    const body = document.body;
    const scrollY = window.scrollY;

    savedStyles = {
      scrollY,
      htmlOverflow: html.style.overflow,
      htmlOverscrollBehavior: html.style.overscrollBehavior,
      bodyOverflow: body.style.overflow,
      bodyPosition: body.style.position,
      bodyTop: body.style.top,
      bodyLeft: body.style.left,
      bodyRight: body.style.right,
      bodyWidth: body.style.width,
      bodyOverscrollBehavior: body.style.overscrollBehavior,
    };

    html.style.overflow = 'hidden';
    html.style.overscrollBehavior = 'none';
    body.style.overflow = 'hidden';
    body.style.position = 'fixed';
    body.style.top = `-${scrollY}px`;
    body.style.left = '0';
    body.style.right = '0';
    body.style.width = '100%';
    body.style.overscrollBehavior = 'none';
  }

  activeLockCount += 1;
}

function releaseScrollLock(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  activeLockCount = Math.max(0, activeLockCount - 1);
  if (activeLockCount === 0 && savedStyles) {
    const snap = savedStyles;
    savedStyles = null;

    const html = document.documentElement;
    const body = document.body;

    html.style.overflow = snap.htmlOverflow;
    html.style.overscrollBehavior = snap.htmlOverscrollBehavior;
    body.style.overflow = snap.bodyOverflow;
    body.style.position = snap.bodyPosition;
    body.style.top = snap.bodyTop;
    body.style.left = snap.bodyLeft;
    body.style.right = snap.bodyRight;
    body.style.width = snap.bodyWidth;
    body.style.overscrollBehavior = snap.bodyOverscrollBehavior;

    window.scrollTo({ top: snap.scrollY, behavior: 'instant' as ScrollBehavior });
  }
}

export function useBodyScrollLock(locked: boolean): void {
  useEffect(() => {
    if (!locked) return;
    acquireScrollLock();
    return () => {
      releaseScrollLock();
    };
  }, [locked]);
}
