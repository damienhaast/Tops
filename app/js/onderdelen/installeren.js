// Tops op het beginscherm zetten, en een nieuwe versie aanbieden.
import { $$, dialog, toast } from './scherm.js';

let prompt = null;
export const installed = () =>
  matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches || navigator.standalone === true;
addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  prompt = e;
});
addEventListener('appinstalled', () => {
  prompt = null;
  toast('Tops staat op je beginscherm');
});
/** Android: is de app nog met een tijdbalk geïnstalleerd, ga dan bij een tik zelf naar volledig scherm. */
export function volledigScherm() {
  if (!/Android/.test(navigator.userAgent)) return;
  addEventListener(
    'pointerup',
    () => {
      if (matchMedia('(display-mode: standalone)').matches && !document.fullscreenElement)
        document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => {});
    },
    true,
  );
}
export function wireInstall() {
  $$('[data-install]').forEach(
    b =>
      (b.onclick = async () => {
        if (prompt) {
          prompt.prompt();
          const r = await prompt.userChoice;
          if (r.outcome === 'accepted') prompt = null;
          return;
        }
        const ios =
          /iPhone|iPad|iPod/.test(navigator.userAgent) ||
          (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
        dialog(
          `<h2 id="sheet-title">Tops installeren</h2><p>${ios ? 'Tik in Safari op de deelknop en kies ‘Zet op beginscherm’.' : 'Open het menu van je browser en kies ‘App installeren’ of ‘Toevoegen aan startscherm’.'}</p><button class="btn" data-close>Oké</button>`,
        );
      }),
  );
}
export function volgUpdates() {
  if (!('serviceWorker' in navigator)) return;
  const had = !!navigator.serviceWorker.controller;
  let once = false;
  navigator.serviceWorker
    .register('sw.js')
    .then(r => {
      const ask = w => toast('Er is een nieuwe versie van Tops', 'Werk bij', () => w.postMessage('nu'));
      if (r.waiting) ask(r.waiting);
      r.addEventListener('updatefound', () => {
        const w = r.installing;
        w?.addEventListener('statechange', () => {
          if (w.state === 'installed' && navigator.serviceWorker.controller) ask(w);
        });
      });
    })
    .catch(() => {});
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (had && !once) {
      once = true;
      location.reload();
    }
  });
}
