// Laat de videochip van het toestel de netwerken uitrekenen (WebGPU). De uitkomst is dezelfde als die van netwerk.js.
// Kan het toestel dit niet, of klopt de proef niet, dan rekent netwerk.js gewoon verder.

const AFWIJKING = 0.05; // zoveel mag de uitkomst hooguit verschillen van netwerk.js

let chip; // belofte met het apparaat, of null als er geen is

function zoekChip() {
  chip ??= (async () => {
    const kaart = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' });
    if (!kaart || kaart.info?.isFallbackAdapter) return null;
    const apparaat = await kaart.requestDevice();
    apparaat.lost.then(() => (chip = undefined));
    return apparaat;
  })().catch(() => null);
  return chip;
}

/** Rekenprogramma voor een laag met filters van 3 x 3. De getallen gaan met vier tegelijk; de laatste laag mag er een per vakje geven. */
function programma([invoer, uitvoer, stap, wijd], W, H, laatste) {
  const pad = stap === 1 ? wijd : 0;
  const vier = invoer % 4 === 0;
  const groepIn = vier ? invoer / 4 : invoer;
  const groepUit = Math.ceil(uitvoer / 4);
  const sprong = !laatste && invoer === uitvoer;
  const optellen = vier
    ? 'som[e] += v.x * w[k + e] + v.y * w[k + UIT + e] + v.z * w[k + 2 * UIT + e] + v.w * w[k + 3 * UIT + e];'
    : 'som[e] += v * w[k + e];';
  const klaar = laatste ? 'som[e]' : `max(som[e], vec4f(0))${sprong ? ' + x[doel + e]' : ''}`;
  return `
const W = ${W}; const H = ${H}; const W2 = ${W / stap}; const H2 = ${H / stap};
const IN = ${groepIn}; const UIT = ${groepUit};
@group(0) @binding(0) var<storage, read> x: array<${vier ? 'vec4f' : 'f32'}>;
@group(0) @binding(1) var<storage, read> w: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> y: array<vec4f>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = i32(id.x); let j = i32(id.y);
  if (i >= W2 || j >= H2) { return; }
  let doel = (j * W2 + i) * UIT;
  var som: array<vec4f, ${groepUit}>;
  for (var e = 0; e < UIT; e++) { som[e] = w[${9 * invoer} * UIT + e]; }
  for (var q = 0; q < 3; q++) {
    let Y = j * ${stap} + q * ${wijd} - ${pad};
    if (Y < 0 || Y >= H) { continue; }
    for (var p = 0; p < 3; p++) {
      let X = i * ${stap} + p * ${wijd} - ${pad};
      if (X < 0 || X >= W) { continue; }
      let plek = (Y * W + X) * IN;
      for (var c = 0; c < IN; c++) {
        let v = x[plek + c];
        let k = ((q * 3 + p) * ${invoer} + c * ${vier ? 4 : 1}) * UIT;
        for (var e = 0; e < UIT; e++) { ${optellen} }
      }
    }
  }
  for (var e = 0; e < UIT; e++) { y[doel + e] = ${klaar}; }
}`;
}

/** Vult de uitvoer aan tot een veelvoud van vier, want de chip rekent met vier getallen tegelijk. */
function gewichtenPerVier({ w, bias }, [invoer, uitvoer]) {
  const breed = Math.ceil(uitvoer / 4) * 4;
  const rijen = 9 * invoer;
  const uit = new Float32Array((rijen + 1) * breed);
  for (let r = 0; r < rijen; r++) uit.set(w.subarray(r * uitvoer, (r + 1) * uitvoer), r * breed);
  uit.set(bias, rijen * breed);
  return uit;
}

/** Een netwerk uit netwerk.js, klaargezet op de videochip. */
class NetOpChip {
  static async maak(apparaat, net) {
    const zelf = new NetOpChip();
    const { STORAGE, COPY_DST, COPY_SRC, MAP_READ } = GPUBufferUsage;
    const buffer = (aantal, gebruik) => apparaat.createBuffer({ size: aantal * 4, usage: gebruik });
    let { w: W, h: H } = net;
    zelf.apparaat = apparaat;
    zelf.invoer = buffer(W * H * 6, STORAGE | COPY_DST);
    zelf.lagen = [];
    let vorige = zelf.invoer;
    for (const [n, laag] of net.spec.entries()) {
      const [, uitvoer, stap] = laag;
      const code = programma(laag, W, H, n === net.spec.length - 1);
      const pipeline = await apparaat.createComputePipelineAsync({
        layout: 'auto',
        compute: { module: apparaat.createShaderModule({ code }), entryPoint: 'main' },
      });
      W /= stap;
      H /= stap;
      const getallen = gewichtenPerVier(net.layers[n], laag);
      const gewichten = buffer(getallen.length, STORAGE | COPY_DST);
      apparaat.queue.writeBuffer(gewichten, 0, getallen);
      zelf.maat = W * H * Math.ceil(uitvoer / 4) * 4;
      zelf.perVakje = uitvoer;
      const resultaat = buffer(zelf.maat, STORAGE | COPY_SRC);
      const entries = [vorige, gewichten, resultaat].map((b, binding) => ({ binding, resource: { buffer: b } }));
      const groep = apparaat.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries });
      zelf.lagen.push({ pipeline, groep, blokken: [Math.ceil(W / 8), Math.ceil(H / 8)] });
      vorige = resultaat;
    }
    zelf.uitvoer = vorige;
    zelf.lezen = buffer(zelf.maat, MAP_READ | COPY_DST);
    return zelf;
  }
  /** Geeft een belofte met de ruwe uitvoer van de laatste laag. Een nieuwe som wacht tot de vorige klaar is. */
  reken(getallen) {
    const som = (this.vorige ?? Promise.resolve()).then(() => this.som(getallen));
    this.vorige = som.catch(() => {});
    return som;
  }
  async som(getallen) {
    const { apparaat, lezen } = this;
    const opdracht = apparaat.createCommandEncoder();
    apparaat.queue.writeBuffer(this.invoer, 0, getallen);
    const ronde = opdracht.beginComputePass();
    for (const { pipeline, groep, blokken } of this.lagen) {
      ronde.setPipeline(pipeline);
      ronde.setBindGroup(0, groep);
      ronde.dispatchWorkgroups(...blokken);
    }
    ronde.end();
    opdracht.copyBufferToBuffer(this.uitvoer, 0, lezen, 0, this.maat * 4);
    apparaat.queue.submit([opdracht.finish()]);
    await lezen.mapAsync(GPUMapMode.READ);
    const alles = new Float32Array(lezen.getMappedRange().slice(0));
    lezen.unmap();
    if (this.perVakje % 4 === 0) return alles;
    const breed = Math.ceil(this.perVakje / 4) * 4;
    return Float32Array.from({ length: (alles.length / breed) * this.perVakje }, (_, i) => {
      const vakje = Math.floor(i / this.perVakje);
      return alles[vakje * breed + (i % this.perVakje)];
    });
  }
}

const adem = () => new Promise(klaar => setTimeout(klaar, 0));

/** Rekent een netwerk uit met netwerk.js, met pauzes zodat het scherm blijft bewegen. */
async function rekenGewoon(net, beeld) {
  const werk = net.lagen(beeld);
  let duur = 0;
  while (true) {
    const begin = performance.now();
    const { done, value } = werk.next();
    duur += performance.now() - begin;
    if (done) return { uit: value, duur };
    await adem();
  }
}

/** Rekent de chip hetzelfde uit als netwerk.js, en sneller? Op sommige telefoons is dat niet zo. */
async function keurGoed(net, opChip) {
  const beeld = Uint8Array.from({ length: net.w * net.h * 6 }, (_, i) => 128 + 90 * Math.sin(i * 0.013) * Math.cos(i * 0.0007));
  const getallen = net.getallen(beeld);
  await opChip.reken(getallen); // de eerste keer is traag en telt niet mee
  const begin = performance.now();
  const chipUit = await opChip.reken(getallen);
  const chipDuur = performance.now() - begin;
  const { uit, duur } = await rekenGewoon(net, beeld);
  const gelijk = uit.length === chipUit.length && uit.every((v, i) => Math.abs(v - chipUit[i]) < AFWIJKING);
  return gelijk && chipDuur < duur;
}

/** Zet een netwerk op de videochip. Geeft true als dat goed gaat; anders blijft netwerk.js het doen. */
export async function zetOpChip(net) {
  try {
    const apparaat = await zoekChip();
    if (!apparaat) return false;
    const opChip = await NetOpChip.maak(apparaat, net);
    if (!(await keurGoed(net, opChip))) return false;
    net.chip = opChip;
    return true;
  } catch {
    return false;
  }
}
