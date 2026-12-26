// How the check bends. Works out where every point of the paper is at one moment.
import { CHECK_W, CHECK_H, MARK } from "./print.js";

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = x => x * x * (3 - 2 * x);
const HALF_W = CHECK_W / 2, HALF_H = CHECK_H / 2;
const TURN = .5, C = Math.cos(TURN), S = Math.sin(TURN);         // the bank pulls towards the back right
const REACH = HALF_W * C + HALF_H * S, STEPS = 80;
const along = new Float32Array(STEPS + 1), up = new Float32Array(STEPS + 1), lean = new Float32Array(STEPS + 1);

// hit: seconds since the stamp landed (very negative before). press: 1 while it's held down.
// cling: how far the paper sticks to the stamp as it lifts. pull: 0 to 1 as the check is taken.
export function bendCheck(geometry, flat, { hit, press, cling, pull }) {
  const out = geometry.attributes.position.array, ct = Math.cos(MARK.turn), st = Math.sin(MARK.turn);
  const ringing = hit >= 0;

  // 1. Pulling. Paper can bend but not stretch, so we give each strip across the check an angle
  //    and add the strips up from the trailing end. Nothing gets longer or shorter.
  if (pull > 0) {
    const front = 1.12 - 1.9 * smooth(clamp(pull / .72)), rise = smooth(clamp(pull / .5));
    const step = 2 * REACH / STEPS, go = clamp((pull - .34) / .66);
    along[0] = -REACH + 11 * go ** 3; up[0] = 12 * go ** 2.5;
    for (let i = 0; i <= STEPS; i++) {
      const q = i / STEPS, peeled = smooth(clamp((q - front) / .55));
      const flap = Math.sin(q * 7 - pull * 17) * .34 * go;        // it flutters once it's in the air
      lean[i] = peeled * (.95 + .25 * rise) + peeled * peeled * .85 * q * (1 - .75 * go) + flap;
      if (i) { along[i] = along[i - 1] + Math.cos(lean[i]) * step; up[i] = up[i - 1] + Math.sin(lean[i]) * step; }
    }
  }

  for (let i = 0; i < flat.length; i += 3) {
    const x = flat[i], y = flat[i + 1];

    // 2. Lying down: a curled corner, a lifted left edge, and the fold from the envelope.
    const corner = clamp((x * .82 - y * .95 - 2.45) / 1.5), left = clamp((-x - 2.1) / .9), far = clamp((y + x * .25 - .95) / 1.1);
    let h = .62 * corner * corner + .17 * left * left + .16 * far * far + .075 * Math.exp(-Math.abs(x + .95) * 1.7);

    // 3. The hit. Distance from the stamp's edge decides what each point does.
    const mx = x - MARK.x, my = y - MARK.y;
    const dx = Math.abs(mx * ct + my * st) - MARK.w / 2, dy = Math.abs(my * ct - mx * st) - MARK.h / 2;
    const d = Math.hypot(Math.max(dx, 0), Math.max(dy, 0)), under = Math.exp(-((d / .42) ** 2));
    if (ringing) {
      const kick = Math.exp(-hit * 3.4), out = Math.min(d, 2);
      h += .5 * kick * out * out * .62 * Math.abs(Math.cos(hit * 15)) * clamp(hit * 24);      // free edges jump up
      h += .2 * kick * Math.sin(d * 7.5 - hit * 30) * Math.min(1, d * 2.4) * Math.exp(-d * .5); // a ripple runs outwards
      h *= 1 - press * under;
      h += cling * Math.exp(-((d / .75) ** 2));
      const off = hit - .28; if (off > .3) h += .09 * under * Math.sin((off - .3) * 26) * Math.exp(-(off - .3) * 7);
      h += .035 * Math.exp(-(((d - .12) / .16) ** 2)) * clamp(hit * 10);                       // a dent stays around the mark
    }
    h = Math.max(h, .004);

    if (pull <= 0) { out[i] = x; out[i + 1] = y; out[i + 2] = h; continue; }
    const u = x * C + y * S, v = y * C - x * S;
    const f = clamp((u + REACH) / (2 * REACH)) * STEPS, k = Math.min(STEPS - 1, f | 0), r = f - k;
    const a = lean[k] + (lean[k + 1] - lean[k]) * r, keep = h * (1 - .6 * clamp(pull * 2));
    const A = along[k] + (along[k + 1] - along[k]) * r - Math.sin(a) * keep, U = up[k] + (up[k + 1] - up[k]) * r + Math.cos(a) * keep;
    out[i] = A * C - v * S; out[i + 1] = A * S + v * C; out[i + 2] = Math.max(U, .004);
  }
  geometry.attributes.position.needsUpdate = true;
  geometry.computeVertexNormals();
}
