// Opstartanimatie: het logo valt in elkaar en schuift naar zijn plek op Start. Dekt ook de overgang naar volledig scherm af.
import { $ } from './scherm.js';
import { VEER, beweeg, kort, rustig } from './beweging.js';
import { logo } from './logo-iconen.js';

export async function opstart() {
  const vlak = $('#opstart');
  const doel = $('.logo svg');
  if (rustig.matches || !doel) return vlak.remove();
  vlak.innerHTML = logo();
  const beeld = $('svg', vlak);
  const [zij, dubbel, steel, woord] = beeld.querySelectorAll('path');
  const o = { fill: 'backwards' };
  const dicht = { opacity: 0 };
  beweeg(steel, [{ ...dicht, translate: '0 60px' }, {}], 380, o);
  beweeg(zij, [{ ...dicht, translate: '0 -50px' }, {}], 380, { ...o, delay: 120 });
  beweeg(dubbel, [{ ...dicht, translate: '0 -120px' }, {}], 420, { ...o, delay: 300, easing: VEER });
  beweeg(woord, [{ ...dicht, translate: '-50px 0' }, {}], 420, { ...o, delay: 480 });
  await new Promise(r => setTimeout(r, 1250));
  if (!doel.isConnected) return vlak.remove();
  const a = beeld.getBoundingClientRect();
  const b = doel.getBoundingClientRect();
  doel.style.visibility = 'hidden';
  doel.parentElement.style.animation = 'none'; // het logo vliegt er zelf al heen
  kort($('.view'), 'in', 1100);
  beweeg(vlak, [{ backgroundColor: 'transparent' }], 350, { fill: 'forwards' });
  const vlucht = beweeg(
    beeld,
    [{ transform: 'none' }, { transform: `translate(${b.x - a.x}px,${b.y - a.y}px) scale(${b.width / a.width})` }],
    520,
    { fill: 'forwards' },
  );
  await vlucht.finished.catch(() => {});
  doel.style.visibility = '';
  vlak.remove();
}
