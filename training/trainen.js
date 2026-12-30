// Traint een netwerk uit js/net.js op de videokaart (WebGPU in Chrome).
import { Net, afmaken, SPEC_PUNT, SPEC_ZOEK, SPEC_POSE, SPEC_GROOT, ZN, CW, CH } from '../app/js/herkenning/netwerk.js';

const U = GPUBufferUsage;
export class Trainer {
  static async maak(spec, w, h, batch, soort) { const a = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' }), L = a.limits, d = await a.requestDevice({ requiredLimits: { maxStorageBufferBindingSize: L.maxStorageBufferBindingSize, maxBufferSize: L.maxBufferSize } }); d.addEventListener('uncapturederror', e => console.log('GPU-fout ' + e.error.message)); return new Trainer(d, spec, w, h, batch, soort); }
  constructor(d, spec, w, h, B, soort) {
    Object.assign(this, { d, spec, B, soort, t: 0 }); const buf = (n, u = 0) => d.createBuffer({ size: n * 4, usage: U.STORAGE | U.COPY_DST | U.COPY_SRC | u });
    let W = w, H = h, o = 0; this.x0 = buf(B * W * H * spec[0][0]); let x = this.x0; this.L = [];
    for (const [a, b, s] of spec) { const W2 = W / s, H2 = H / s, y = buf(B * W2 * H2 * b), g = buf(B * W2 * H2 * b), n = 9 * a * b + b; this.L.push({ x, y, g, W, H, W2, H2, n, o, w: buf(n), dw: buf(n) }); o += n; x = y; W = W2; H = H2; }
    this.n = o; this.p = new Float32Array(o); this.m = new Float32Array(o); this.v = new Float32Array(o); this.decay = new Float32Array(o);
    spec.forEach(([a, b], i) => { const l = this.L[i], end = i === spec.length - 1, sd = Math.sqrt(2 / (9 * a)) * (end ? .1 : a === b ? .5 : 1); for (let k = 0; k < 9 * a * b; k++) { this.p[l.o + k] = Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(6.28318 * Math.random()) * sd; this.decay[l.o + k] = 1; } if (end && soort !== 'punt') this.p.fill(-4, l.o + 9 * a * b, l.o + l.n); });
    this.out = W * H * spec.at(-1)[1]; this.tgt = buf(B * this.out); this.ls = buf(B); this.rd = d.createBuffer({ size: (o + B) * 4, usage: U.COPY_DST | U.MAP_READ }); this.rl = d.createBuffer({ size: B * this.out * 4, usage: U.COPY_DST | U.MAP_READ });
    const pipe = (code, bufs) => { const p = d.createComputePipeline({ layout: 'auto', compute: { module: d.createShaderModule({ code }), entryPoint: 'main' } }); return { p, g: d.createBindGroup({ layout: p.getBindGroupLayout(0), entries: bufs.map((buffer, binding) => ({ binding, resource: { buffer } })) }) }; };
    const rw = (n, ro) => ro.map((q, i) => `@group(0) @binding(${i}) var<storage,${q}> ${n[i]}:array<f32>;`).join('\n'), R = 'read', X = 'read_write';
    spec.forEach(([a, b, s, dl], i) => {
      const vier = b % 4 === 0, xv = a % 4 === 0, b4 = b / 4, V = 'vec4f', bind = L => L.map(([n, q, ty], i) => `@group(0) @binding(${i}) var<storage,${q}> ${n}:array<${ty}>;`).join('\n'), l = this.L[i], pad = s === 1 ? dl : 0, end = i === spec.length - 1, res = !end && a === b, C = `const B=${B}u;const W=${l.W};const H=${l.H};const W2=${l.W2};const H2=${l.H2};const a=${a}u;const b=${b}u;const s=${s};const dl=${dl};const pad=${pad};`;
      l.fwd = pipe(`${rw(['x', 'w', 'y'], [R, R, X])}\n${C}
@compute @workgroup_size(8,8,1) fn main(@builtin(global_invocation_id) id:vec3u){let i=i32(id.x);let j=i32(id.y);if(i>=W2||j>=H2){return;}let n=id.z;let t=((n*u32(H2)+id.y)*u32(W2)+id.x)*b;
var acc:array<f32,${b}>;for(var e=0u;e<b;e++){acc[e]=w[${9 * a * b}u+e];}
for(var q=0;q<3;q++){let Y=j*s+q*dl-pad;if(Y<0||Y>=H){continue;}for(var p=0;p<3;p++){let X=i*s+p*dl-pad;if(X<0||X>=W){continue;}let at=((n*u32(H)+u32(Y))*u32(W)+u32(X))*a;let k=u32(q*3+p)*a*b;
for(var c=0u;c<a;c++){let v=x[at+c];if(v==0.){continue;}let z=k+c*b;for(var e=0u;e<b;e++){acc[e]+=v*w[z+e];}}}}
for(var e=0u;e<b;e++){y[t+e]=${end ? 'acc[e]' : `max(acc[e],0.)${res ? '+x[t+e]' : ''}`};}}`, [l.x, l.w, l.y]);
      if (vier) l.fwd = pipe(`${bind([['x', R, 'f32'], ['w', R, V], ['y', X, V]])}\n${C}
@compute @workgroup_size(8,8,1) fn main(@builtin(global_invocation_id) id:vec3u){let i=i32(id.x);let j=i32(id.y);if(i>=W2||j>=H2){return;}let n=id.z;let t=((n*u32(H2)+id.y)*u32(W2)+id.x)*b;
var acc:array<vec4f,${b4}>;for(var e=0u;e<${b4}u;e++){acc[e]=w[${9 * a * b / 4}u+e];}
for(var q=0;q<3;q++){let Y=j*s+q*dl-pad;if(Y<0||Y>=H){continue;}for(var p=0;p<3;p++){let X=i*s+p*dl-pad;if(X<0||X>=W){continue;}let at=((n*u32(H)+u32(Y))*u32(W)+u32(X))*a;let k=u32(q*3+p)*a*${b4}u;
for(var c=0u;c<a;c++){let v=x[at+c];if(v==0.){continue;}let z=k+c*${b4}u;for(var e=0u;e<${b4}u;e++){acc[e]+=v*w[z+e];}}}}
for(var e=0u;e<${b4}u;e++){y[t/4u+e]=${end ? 'acc[e]' : `max(acc[e],vec4f(0.))${res ? '+vec4f(x[t+e*4u],x[t+e*4u+1u],x[t+e*4u+2u],x[t+e*4u+3u])' : ''}`};}}`, [l.x, l.w, l.y]);
      // g = afgeleide naar de uitvoer (na relu en sprong). Eerst omrekenen naar voor de relu (h), dan gewichten en invoer.
      if (!end) { l.h = buf(B * l.W2 * l.H2 * b); l.pre = pipe(`${rw(res ? ['g', 'y', 'h', 'x'] : ['g', 'y', 'h'], res ? [R, R, X, R] : [R, R, X])}
@compute @workgroup_size(256) fn main(@builtin(global_invocation_id) id:vec3u){let i=id.x+id.y*65535u*256u;if(i>=arrayLength(&h)){return;}h[i]=select(0.,g[i],y[i]${res ? '-x[i]' : ''}>0.);}`, res ? [l.g, l.y, l.h, l.x] : [l.g, l.y, l.h]); } else l.h = l.g;
      l.dwp = pipe(`${rw(['x', 'g', 'dw'], [R, R, X])}\n${C}
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id:vec3u){let k=id.x;if(k>=${l.n}u){return;}var S=0.;
if(k>=${9 * a * b}u){let e=k-${9 * a * b}u;for(var i=0u;i<B*${l.W2 * l.H2}u;i++){S+=g[i*b+e];}dw[k]=S;return;}
let e=k%b;let c=(k/b)%a;let qp=i32(k/(a*b));let q=qp/3;let p=qp%3;
for(var n=0u;n<B;n++){for(var j=0;j<H2;j++){let Y=j*s+q*dl-pad;if(Y<0||Y>=H){continue;}for(var i=0;i<W2;i++){let X=i*s+p*dl-pad;if(X<0||X>=W){continue;}
let v=g[((n*u32(H2)+u32(j))*u32(W2)+u32(i))*b+e];if(v!=0.){S+=v*x[((n*u32(H)+u32(Y))*u32(W)+u32(X))*a+c];}}}}dw[k]=S;}`, [l.x, l.h, l.dw]);
      if (vier) { // per beeld apart optellen, daarna samenvoegen
        const ga = xv ? 4 : 1, na = a / ga, K = 9 * na * b4; l.deel = buf(B * l.n);
        l.dwp = pipe(`${bind([['x', R, xv ? V : 'f32'], ['g', R, V], ['o', X, V]])}\n${C}
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id:vec3u){let k=id.x;let n=id.y;if(k>=${K + b4}u){return;}let O=n*${l.n / 4}u;
if(k>=${K}u){let e=k-${K}u;var S=vec4f(0.);for(var i=0u;i<${l.W2 * l.H2}u;i++){S+=g[(n*${l.W2 * l.H2}u+i)*${b4}u+e];}o[O+${9 * a * b4}u+e]=S;return;}
let e=k%${b4}u;let c=(k/${b4}u)%${na}u;let qp=k/${na * b4}u;let q=i32(qp/3u);let p=i32(qp%3u);${xv ? 'var S=mat4x4f();' : 'var S=vec4f(0.);'}
for(var j=0;j<H2;j++){let Y=j*s+q*dl-pad;if(Y<0||Y>=H){continue;}for(var i=0;i<W2;i++){let X=i*s+p*dl-pad;if(X<0||X>=W){continue;}
let v=g[((n*u32(H2)+u32(j))*u32(W2)+u32(i))*${b4}u+e];let u=x[((n*u32(H)+u32(Y))*u32(W)+u32(X))*${na}u+c];${xv ? 'S[0]+=v*u.x;S[1]+=v*u.y;S[2]+=v*u.z;S[3]+=v*u.w;' : 'S+=v*u;'}}}
${xv ? `for(var f=0u;f<4u;f++){o[O+(qp*a+c*4u+f)*${b4}u+e]=S[f];}` : `o[O+(qp*a+c)*${b4}u+e]=S;`}}`, [l.x, l.h, l.deel]); l.K = K + b4;
        l.som = pipe(`${bind([['o', R, V], ['dw', X, V]])}
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id:vec3u){if(id.x>=${l.n / 4}u){return;}var S=vec4f(0.);for(var n=0u;n<${B}u;n++){S+=o[n*${l.n / 4}u+id.x];}dw[id.x]=S;}`, [l.deel, l.dw]);
      }
      if (i) l.dxp = vier ? pipe(`${bind(res ? [['g', R, V], ['w', R, V], ['dx', X, 'f32'], ['g0', R, 'f32']] : [['g', R, V], ['w', R, V], ['dx', X, 'f32']])}\n${C}
@compute @workgroup_size(8,8,1) fn main(@builtin(global_invocation_id) id:vec3u){let X=i32(id.x);let Y=i32(id.y);if(X>=W||Y>=H){return;}let n=id.z;let t=((n*u32(H)+id.y)*u32(W)+id.x)*a;var acc:array<f32,${a}>;
for(var q=0;q<3;q++){let jj=Y+pad-q*dl;if(jj<0||jj%s!=0){continue;}let j=jj/s;if(j>=H2){continue;}for(var p=0;p<3;p++){let ii=X+pad-p*dl;if(ii<0||ii%s!=0){continue;}let i=ii/s;if(i>=W2){continue;}
let at=((n*u32(H2)+u32(j))*u32(W2)+u32(i))*${b4}u;let k=u32(q*3+p)*a*${b4}u;for(var e=0u;e<${b4}u;e++){let v=g[at+e];for(var c=0u;c<a;c++){acc[c]+=dot(v,w[k+c*${b4}u+e]);}}}}
for(var c=0u;c<a;c++){dx[t+c]=acc[c]${res ? '+g0[t+c]' : ''};}}`, res ? [l.h, l.w, this.L[i - 1].g, l.g] : [l.h, l.w, this.L[i - 1].g]) : pipe(`${rw(res ? ['g', 'w', 'dx', 'g0'] : ['g', 'w', 'dx'], res ? [R, R, X, R] : [R, R, X])}\n${C}
@compute @workgroup_size(8,8,1) fn main(@builtin(global_invocation_id) id:vec3u){let X=i32(id.x);let Y=i32(id.y);if(X>=W||Y>=H){return;}let n=id.z;let t=((n*u32(H)+id.y)*u32(W)+id.x)*a;var acc:array<f32,${a}>;
for(var q=0;q<3;q++){let jj=Y+pad-q*dl;if(jj<0||jj%s!=0){continue;}let j=jj/s;if(j>=H2){continue;}for(var p=0;p<3;p++){let ii=X+pad-p*dl;if(ii<0||ii%s!=0){continue;}let i=ii/s;if(i>=W2){continue;}
let at=((n*u32(H2)+u32(j))*u32(W2)+u32(i))*b;let k=u32(q*3+p)*a*b;for(var e=0u;e<b;e++){let v=g[at+e];if(v==0.){continue;}for(var c=0u;c<a;c++){acc[c]+=v*w[k+c*b+e];}}}}
for(var c=0u;c<a;c++){dx[t+c]=acc[c]${res ? '+g0[t+c]' : ''};}}`, res ? [l.h, l.w, this.L[i - 1].g, l.g] : [l.h, l.w, this.L[i - 1].g]);
    });
    const e = this.L.at(-1);
    this.loss = pipe(`${rw(['y', 't', 'g', 'ls'], [R, R, X, X])}\nconst N=${this.out}u;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id:vec3u){let o=id.x*N;var L=0.;${soort !== 'punt'
  ? `for(var i=o;i<o+N;i++){let p=1./(1.+exp(-clamp(y[i],-30.,30.)));let f=abs(p-t[i]);L+=f*f;g[i]=(p-t[i])*(f+.03)*select(1.,3.,t[i]>.1)/${B}.;}ls[id.x]=L;`
  : `var m=-1e9;for(var i=o;i<o+N;i++){m=max(m,y[i]);}var s=0.;for(var i=o;i<o+N;i++){s+=exp(y[i]-m);}for(var i=o;i<o+N;i++){let p=exp(y[i]-m)/s;L-=t[i]*(y[i]-m-log(s));g[i]=(p-t[i])/${B}.;}ls[id.x]=L;`}}`, [e.y, this.tgt, e.g, this.ls]);
  }
  heen(c) { this.L.forEach(l => { this.d.queue.writeBuffer(l.w, 0, this.p, l.o, l.n); const p = c.beginComputePass(); p.setPipeline(l.fwd.p); p.setBindGroup(0, l.fwd.g); p.dispatchWorkgroups(Math.ceil(l.W2 / 8), Math.ceil(l.H2 / 8), this.B); p.end(); }); }
  /** Een stap: x en t zijn Float32Array's voor de hele batch. Geeft de fout terug. */
  async stap(x, t, lr, toepassen = true) {
    const { d, B } = this, c = d.createCommandEncoder(); d.queue.writeBuffer(this.x0, 0, x); d.queue.writeBuffer(this.tgt, 0, t); this.heen(c);
    const doe = (q, ...n) => { const p = c.beginComputePass(); p.setPipeline(q.p); p.setBindGroup(0, q.g); p.dispatchWorkgroups(...n); p.end(); };
    doe(this.loss, B);
    for (let i = this.L.length - 1; i >= 0; i--) { const l = this.L[i]; if (l.pre) { const n = Math.ceil(B * l.W2 * l.H2 * this.spec[i][1] / 256); doe(l.pre, Math.min(n, 65535), Math.ceil(n / 65535)); } if (l.som) { doe(l.dwp, Math.ceil(l.K / 64), B); doe(l.som, Math.ceil(l.n / 256)); } else doe(l.dwp, Math.ceil(l.n / 64)); if (l.dxp) doe(l.dxp, Math.ceil(l.W / 8), Math.ceil(l.H / 8), B); c.copyBufferToBuffer(l.dw, 0, this.rd, l.o * 4, l.n * 4); }
    c.copyBufferToBuffer(this.ls, 0, this.rd, this.n * 4, B * 4); d.queue.submit([c.finish()]); await this.rd.mapAsync(GPUMapMode.READ); const r = new Float32Array(this.rd.getMappedRange().slice(0)); this.rd.unmap();
    let L = 0; for (let i = 0; i < B; i++) L += r[this.n + i] / B; this.g = r; if (!toepassen || !isFinite(L)) return L;
    let nn = 0; for (let i = 0; i < this.n; i++) nn += r[i] * r[i]; const clip = Math.min(1, 5 / Math.sqrt(nn + 1e-12)); this.t++;
    const c1 = 1 - .9 ** this.t, c2 = 1 - .999 ** this.t; for (let i = 0; i < this.n; i++) { const g = r[i] * clip; this.m[i] = .9 * this.m[i] + .1 * g; this.v[i] = .999 * this.v[i] + .001 * g * g; this.p[i] -= lr * (this.m[i] / c1 / (Math.sqrt(this.v[i] / c2) + 1e-8) + 1e-3 * this.decay[i] * this.p[i]); }
    return L;
  }
  async voorspel(x) { const c = this.d.createCommandEncoder(); this.d.queue.writeBuffer(this.x0, 0, x); this.heen(c); c.copyBufferToBuffer(this.L.at(-1).y, 0, this.rl, 0, this.B * this.out * 4); this.d.queue.submit([c.finish()]); await this.rl.mapAsync(GPUMapMode.READ); const r = new Float32Array(this.rl.getMappedRange().slice(0)); this.rl.unmap(); return r; }
  b64() { const u = new Uint8Array(new Float16Array(this.p).buffer); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); }
}
/** Controle: klopt de afgeleide met een kleine verandering, en rekent js/net.js hetzelfde uit? */
export async function controle() {
  const uit = [];
  for (const [soort, spec, w, h] of [['zoek', SPEC_ZOEK, ZN, ZN], ['punt', SPEC_PUNT, CW, CH]]) {
    const T = await Trainer.maak(spec, w, h, 2, soort), crop = Uint8Array.from({ length: 2 * w * h * 6 }, (_, i) => 128 + 90 * Math.sin(i * .013) * Math.cos(i * .0007)), x = Float32Array.from(crop, (v, i) => i % 6 < 3 ? (v - 128) / 64 : (crop[i - 3] - v) / 32), t = new Float32Array(2 * T.out); t[T.out >> 1] = 1; t[T.out + 99] = 1;
    const l = await T.voorspel(x), n = afmaken(new Net(T.b64(), spec, w, h).lagen(crop.subarray(0, w * h * 6))); let m = 0; n.forEach((v, i) => m = Math.max(m, Math.abs(v - l[i])));
    let vgl = ''; if (soort === 'punt') { await T.stap(x, t, 0, false); const g = T.g.slice(); for (const q of T.L.slice(0, 7).map(l => { let k = l.o; for (let i = l.o; i < l.o + l.n; i++) if (Math.abs(g[i]) > Math.abs(g[k])) k = i; return k; })) { const e = 2e-3, b = T.p[q]; T.p[q] = b + e; const p = await T.stap(x, t, 0, false); T.p[q] = b - e; const r = await T.stap(x, t, 0, false); T.p[q] = b; vgl += ` ${g[q].toFixed(3)}/${((p - r) / 2 / e).toFixed(3)}`; } }
    const t0 = performance.now(); for (let i = 0; i < 5; i++) await T.stap(x, t, 0, false); uit.push(`${soort}: ${T.n} gewichten, verschil ${m.toFixed(4)}, afgeleide${vgl}, ${((performance.now() - t0) / 5) | 0} ms/stap(2)`);
  }
  for (const [soort, spec, w, h] of [['zoek', SPEC_ZOEK, ZN, ZN], ['punt', SPEC_PUNT, CW, CH]]) { const T = await Trainer.maak(spec, w, h, 32, soort), x = new Float32Array(32 * w * h * 6).fill(.3), t = new Float32Array(32 * T.out); await T.stap(x, t, 0, false); const t0 = performance.now(); for (let i = 0; i < 10; i++) await T.stap(x, t, 0, false); uit.push(`${soort} volle batch ${((performance.now() - t0) / 10).toFixed(0)} ms`); }
  return uit.join('\n');
}
/**
 * Traint op /data/<naam>.* bestanden. val = aantal bestanden dat apart blijft (andere borden).
 * tegelijk = zoveel bestanden per ronde in het geheugen; de volgende ronde krijgt andere, tot alles is geweest.
 */
export async function train({ soort, namen, val, epochs, B = 32, lr = 3e-3, uit, start, tegelijk = 250 }) {
  const zoek = soort !== 'punt', pose = soort === 'pose', [spec, w, h, k] = zoek ? [{ zoek: SPEC_ZOEK, pose: SPEC_POSE, groot: SPEC_GROOT }[soort], ZN, ZN, 'z'] : [SPEC_PUNT, CW, CH, 'p'], G = w * h * 6, ny = zoek ? 6 : 2, D = [];
  const haal = async n => { const [x, y] = await Promise.all([k, k + 'y'].map(e => fetch(`/data/${n}.${e}`).then(r => r.arrayBuffer()))); return { x: new Uint8Array(x), y: new Float32Array(y), s: pose && new Float32Array(await (await fetch(`/data/${n}.zt`)).arrayBuffer()) }; };
  const haalAlle = async L => { const u = []; for (let i = 0; i < L.length; i += 12) u.push(...await Promise.all(L.slice(i, i + 12).map(haal))); return u; };
  const schud = L => { for (let i = L.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [L[i], L[j]] = [L[j], L[i]]; } return L; };
  D.push(...await haalAlle(namen.slice(0, val)));
  let rij = [];
  /** Zet andere oefenbestanden in het geheugen. */
  const wissel = async () => {
    if (rij.length < Math.min(tegelijk, namen.length - val)) rij = [...rij, ...schud(namen.slice(val).filter(n => !rij.includes(n)))];
    D.length = val;
    D.push(...await haalAlle(rij.splice(0, tegelijk)));
    return schud(lijst(val, D.length));
  };
  const lijst = (a, b) => D.slice(a, b).flatMap((d, i) => Array.from({ length: d.y.length / ny }, (_, j) => [a + i, j])), V = lijst(0, val), T = await Trainer.maak(spec, w, h, B, soort), t0 = performance.now(), R = Math.random;
  const x = new Float32Array(B * G), t = new Float32Array(B * T.out), ruis = Float32Array.from({ length: 65536 }, () => Math.sqrt(-2 * Math.log(1 - R())) * Math.cos(6.28318 * R()));
  const vul = (b, [f, j], aug) => {
    const d = D[f], o = j * G, flip = aug && R() < .5, sg = aug ? .75 + R() * .5 : 1, sh = aug ? (R() - .5) * 40 : 0, ko = aug && R() < .35 ? [[1, 0, 2], [2, 1, 0], [0, 2, 1], [1, 2, 0]][R() * 4 | 0] : [0, 1, 2], tint = [0, 1, 2].map(() => aug ? 1 + (R() - .5) * .12 : 1), grijs = aug && R() < .08, nz = aug ? R() ** 2 * 7 : 0, gam = aug ? .75 + R() * .6 : 1; let q = R() * 65536 | 0; const lut = Float32Array.from({ length: 256 }, (_, i) => 255 * (i / 255) ** gam * sg + sh);
    for (let v = 0; v < h; v++) for (let u = 0; u < w; u++) { const s = o + ((flip ? h - 1 - v : v) * w + u) * 6, e = (b * w * h + v * w + u) * 6; for (let m = 0; m < 6; m += 3) { let r = lut[d.x[s + m + ko[0]]] * tint[0], g = lut[d.x[s + m + ko[1]]] * tint[1], l = lut[d.x[s + m + ko[2]]] * tint[2]; if (grijs) r = g = l = (r + 2 * g + l) / 4; const c = (z) => ((z < 0 ? 0 : z > 255 ? 255 : z) - 128) / 64; x[e + m] = c(r + ruis[q = q + 7 & 65535] * nz); x[e + m + 1] = c(g + ruis[q = q + 7 & 65535] * nz); x[e + m + 2] = c(l + ruis[q = q + 7 & 65535] * nz); } for (let m = 0; m < 3; m++) x[e + 3 + m] = (x[e + m] - x[e + 3 + m]) * 2; }
    const P = []; for (let i = 0; i < ny; i += 2) { const u = d.y[j * ny + i], v = d.y[j * ny + i + 1]; if (u >= 0) P.push([u, zoek ? (flip ? h - 1 - v : v) : (flip ? h - v : v)]); }
    t.fill(0, b * T.out, (b + 1) * T.out);
    const C = spec.at(-1)[1], doel = P.map(q => [...q, 0]); if (pose) for (let i = 0; i < ny; i += 2) { const u = d.s[j * ny + i], v = d.s[j * ny + i + 1]; if (u >= 0) doel.push([u, flip ? h - 1 - v : v, 16]); }
    if (zoek) for (const [u, v, op] of doel) for (let y = Math.max(0, Math.round(v) - 2); y <= Math.min(h - 1, Math.round(v) + 2); y++) for (let z = Math.max(0, Math.round(u) - 2); z <= Math.min(w - 1, Math.round(u) + 2); z++) { const i = b * T.out + ((y >> 2) * w / 4 + (z >> 2)) * C + op + (y & 3) * 4 + (z & 3); t[i] = Math.max(t[i], Math.exp(-((z - u) ** 2 + (y - v) ** 2) / 1.6)); }
    else { const [cx, cy] = [(P[0][0] - 1) / 2, (P[0][1] - 1) / 2]; let s = 0; for (const f of [0, 1]) for (let y = 0; y < 16; y++) for (let z = 0; z < 48; z++) { const g = Math.exp(-((z - cx) ** 2 + (y - cy) ** 2) / .605); if (f) t[b * T.out + y * 48 + z] = g / (s + 1e-9); else s += g; } }
    return P;
  };
  if (start) { const s = atob(await (await fetch('/data/' + start)).text()); const o = new Float16Array(Uint8Array.from(s, c => c.charCodeAt(0)).buffer), l = T.L.at(-1); if (o.length === T.n) T.p.set(o); else if (pose) { // eerder getrainde zoeker als begin: alleen de laatste laag krijgt er de flights bij
    T.p.set(o.subarray(0, l.o)); const a = spec.at(-1)[0]; for (let i = 0; i < 9 * a; i++) for (let e = 0; e < 16; e++) T.p[l.o + i * 32 + e] = o[l.o + i * 16 + e]; for (let e = 0; e < 16; e++) T.p[l.o + 9 * a * 32 + e] = o[l.o + 9 * a * 16 + e]; } else throw Error('begin past niet'); } // verder trainen
  const N0 = new Net(btoa('\0'.repeat(T.n * 2)), spec, w, h); let laatste = '';
  const toets = async () => {
    let echt = 0, raak = 0, vals = 0, leeg = 0, spook = 0; const er = [];
    for (let i = 0; i + B <= V.length; i += B) {
      const P = []; for (let b = 0; b < B; b++) P.push(vul(b, V[i + b], false)); const l = await T.voorspel(x);
      for (let b = 0; b < B; b++) { const s = l.subarray(b * T.out, (b + 1) * T.out);
        if (zoek) { const pk = N0.peaks(s, .4); echt += P[b].length; if (!P[b].length) { leeg++; if (pk.length) spook++; } for (const [u, v] of P[b]) { const m = pk.findIndex(q => Math.hypot(q.u - u, q.v - v) < 3); if (m >= 0) { raak++; pk.splice(m, 1); } } vals += pk.length; }
        else { const q = N0.run(s); er.push(Math.hypot(q.x * 2 + 1 - P[b][0][0], q.y * 2 + 1 - P[b][0][1])); } }
    }
    if (zoek) return `gevonden ${(raak / echt * 100).toFixed(2)}% van ${echt}, vals ${vals}, spook op beeld zonder pijl ${spook}/${leeg}`;
    er.sort((a, b) => a - b); return `midden ${er[er.length >> 1].toFixed(2)} mm, p90 ${er[er.length * .9 | 0].toFixed(2)}, <2 mm ${(er.filter(q => q < 2).length / er.length * 100).toFixed(1)}%, <3 mm ${(er.filter(q => q < 3).length / er.length * 100).toFixed(1)}%`;
  };
  console.log(`${soort}: ${namen.length - val} oefenbestanden, ${V.length} toetsbeelden, ${T.n} gewichten`);
  let n = 0; for (let e = 0; e < epochs; e++) {
    const A = await wissel(), per = A.length / B | 0; let S = 0;
    const klaarzetten = i => { for (let b = 0; b < B; b++) vul(b, A[i * B + b], true); }; klaarzetten(0);
    for (let i = 0; i < per; i++) { const f = Math.min(1, n / 300) * (.5 + .5 * Math.cos(Math.PI * (e + i / per) / epochs)) + .005; const p = T.stap(x, t, lr * f); if (i + 1 < per) klaarzetten(i + 1); S += await p; n++; }
    if (e < 3 || e % 2 || e === epochs - 1) { laatste = await toets(); await fetch('/data/' + uit, { method: 'POST', body: T.b64() }); }
    console.log(`${soort} ${e + 1}/${epochs} fout ${(S / per).toFixed(4)} | ${laatste} | ${((performance.now() - t0) / 1000) | 0}s`);
  }
}
