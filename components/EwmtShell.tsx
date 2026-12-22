'use client';

import { useEffect } from 'react';

const SCRIPT_PATHS = [
  'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.min.js',
  '/ewmtdemo/js/00-dom.js',
  '/ewmtdemo/js/01-stimuli.js',
  '/ewmtdemo/js/02-words.js',
  '/ewmtdemo/js/03-scoring.js',
  '/ewmtdemo/js/04-audio.js',
  '/ewmtdemo/js/05-stats.js',
  '/ewmtdemo/js/06-grid-3d.js',
  '/ewmtdemo/js/07-engine.js',
  '/ewmtdemo/js/08-app.js',
  '/ewmtdemo/js/09-theme.js',
  '/ewmtdemo/js/10-custom-words.js',
];

declare global {
  interface Window {
    __ewmtScriptsPromise?: Promise<void>;
  }
}

function loadScriptSequential(src: string): Promise<void> {
  return new Promise((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[data-ewmt-src="${src}"]`);
    if (existing) {
      resolve();
      return;
    }
    const script = document.createElement('script');
    script.src = src;
    script.async = false;
    script.dataset.ewmtSrc = src;
    script.onload = () => resolve();
    script.onerror = () => {
      console.warn('[ATTENTIONAL SHIELD] Script failed to load:', src);
      resolve();
    };
    document.body.appendChild(script);
  });
}

export default function EwmtShell({ bodyHtml }: { bodyHtml: string }) {
  useEffect(() => {
    if (!window.__ewmtScriptsPromise) {
      window.__ewmtScriptsPromise = (async () => {
        for (const src of SCRIPT_PATHS) {
          await loadScriptSequential(src);
        }
      })();
    }
  }, []);

  return (
    <div
      id="ewmt-root"
      suppressHydrationWarning
      dangerouslySetInnerHTML={{ __html: bodyHtml }}
    />
  );
}
