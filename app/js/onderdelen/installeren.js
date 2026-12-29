// Tops op het beginscherm zetten, en een nieuwe versie aanbieden.
import { $, $$, dialog, toast } from './scherm.js';
import { t } from './taal.js';

let prompt = null;
export const installed = () =>
  matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches || navigator.standalone === true;
addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  prompt = e;
});
addEventListener('appinstalled', () => {
  prompt = null;
  toast(t`Tops staat op je beginscherm`);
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
          `<h2 id="sheet-title">${t`Tops installeren`}</h2><p>${ios ? t`Tik in Safari op de deelknop en kies ‘Zet op beginscherm’.` : t`Open het menu van je browser en kies ‘App installeren’ of ‘Toevoegen aan startscherm’.`}</p><button class="btn" data-close>${t`Oké`}</button>`,
        );
      }),
  );
}
/** Op Start gaat een nieuwe versie vanzelf in. Ergens anders vraagt Tops het eerst, zodat je niets kwijtraakt. */
function werkBij(w) {
  const nu = () => w.postMessage('nu');
  if ($('.home') && !$('#sheet').open) nu();
  else toast(t`Er is een nieuwe versie van Tops`, t`Werk bij`, nu);
}
export function volgUpdates() {
  if (!('serviceWorker' in navigator)) return;
  const had = !!navigator.serviceWorker.controller;
  let once = false;
  navigator.serviceWorker
    .register('sw.js')
    .then(r => {
      if (r.waiting) werkBij(r.waiting);
      // Een geïnstalleerde app blijft vaak open op de achtergrond, dus kijk ook als je terugkomt.
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) return;
        if (r.waiting) werkBij(r.waiting);
        else r.update().catch(() => {});
      });
      r.addEventListener('updatefound', () => {
        const w = r.installing;
        w?.addEventListener('statechange', () => {
          if (w.state === 'installed' && navigator.serviceWorker.controller) werkBij(w);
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
