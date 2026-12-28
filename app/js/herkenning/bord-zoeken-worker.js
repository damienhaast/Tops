// Zoekt het bord in een aparte thread, zodat het beeld blijft lopen.
import { calibrate } from './bord-zoeken.js';
onmessage = e => { const { id, img, start, bol } = e.data; postMessage({ id, r: calibrate(img, start, bol) }); };
