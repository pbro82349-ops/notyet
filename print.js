// Draws everything printed or handwritten in the scene, on ordinary 2D canvases.
// scene.js then wraps these canvases around the 3D objects.

export const CHECK_W = 6, CHECK_H = 2.75; // size of the check in scene units
export const MARK = { x: .3, y: -.12, w: 3.7, h: 1.3, turn: .13 }; // where BOUNCED lands on the check

const BLUE = "#1d2f8f", GREEN = "#0c6f68";
const TAU = Math.PI * 2;

// The same "random" numbers every time, so the scene always looks the same.
export function dice(seed) {
  return () => {
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
// Soft, cloudy noise between 0 and 1. Used for paper, uneven ink and pen pressure.
export function clouds(seed) {
  const r = dice(seed), grid = Float32Array.from({ length: 65536 }, r);
  const at = (x, y) => grid[((y & 255) << 8) | (x & 255)];
  return (x, y) => {
    const X = Math.floor(x), Y = Math.floor(y);
    let u = x - X, v = y - Y;
    u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
    const a = at(X, Y) * (1 - u) + at(X + 1, Y) * u, b = at(X, Y + 1) * (1 - u) + at(X + 1, Y + 1) * u;
    return a * (1 - v) + b * v;
  };
}
export function sheet(w, h, fill) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const g = c.getContext("2d", { willReadFrequently: true });
  if (fill) { g.fillStyle = fill; g.fillRect(0, 0, w, h); }
  return [c, g];
}
export async function loadFonts() {
  const list = [["Scene Note", "diplomata"], ["Scene Serif", "oldstandard"], ["Scene Hand", "belleaurore"], ["Scene Sans", "bricolage"]];
  await Promise.all(list.map(async ([name, file]) => {
    try {
      const f = new FontFace(name, `url(${new URL(`fonts/${file}.woff2`, import.meta.url).href})`, name === "Scene Sans" ? { weight: "200 800" } : {});
      document.fonts.add(await f.load());
    } catch { /* A missing font falls back to a system one. The scene still works. */ }
  }));
}

// ---------- Ink that isn't perfectly even ----------
// Blur a shape, then cut it at a level that wanders. High level = thin line, low level = fat line.
function blur(a, w, h, r) {
  const b = new Float32Array(a.length), n = 2 * r + 1;
  for (let y = 0; y < h; y++) {
    let s = 0;
    for (let x = -r; x < w; x++) {
      if (x + r < w) s += a[y * w + x + r];
      if (x - r - 1 >= 0) s -= a[y * w + x - r - 1];
      if (x >= 0) b[y * w + x] = s / n;
    }
  }
  for (let x = 0; x < w; x++) {
    let s = 0;
    for (let y = -r; y < h; y++) {
      if (y + r < h) s += b[(y + r) * w + x];
      if (y - r - 1 >= 0) s -= b[(y - r - 1) * w + x];
      if (y >= 0) a[y * w + x] = s / n;
    }
  }
}
function uneven(c, g, radius, alphaAt) {
  const { width: w, height: h } = c, img = g.getImageData(0, 0, w, h), px = img.data;
  const a = new Float32Array(w * h);
  for (let i = 0; i < a.length; i++) a[i] = px[i * 4 + 3] / 255;
  blur(a, w, h, radius);
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) px[i * 4 + 3] = a[i] < .02 ? 0 : 255 * alphaAt(a[i], x, y);
  g.putImageData(img, 0, 0);
}
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));

// Handwriting: the line swells and thins, the ink pools, and the pen sometimes skips.
function handwrite(g, text, x, y, size, turn = 0, seed = 1, wide = 1) {
  const pad = size * .6;
  g.font = `${size}px "Scene Hand", cursive`;
  const w = Math.ceil((g.measureText(text).width) * wide + pad * 2), h = Math.ceil(size * 2.2);
  const [c, p] = sheet(w, h);
  p.font = g.font; p.fillStyle = "#14206e"; p.strokeStyle = "#14206e"; p.lineWidth = size * .034; p.lineJoin = "round";
  p.translate(pad, size * 1.4); p.scale(wide, 1);
  p.fillText(text, 0, 0); p.strokeText(text, 0, 0);
  const n = clouds(seed), s = size;
  uneven(c, p, Math.max(1, Math.round(size * .011)), (a, X, Y) => {
    const press = n(X / s * 3.1, Y / s * 1.4), skip = n(X / s * 26, Y / s * 5 + 40), pool = n(X / s * 5 + 90, Y / s * 5);
    const cut = .2 + .52 * press;
    let v = clamp((a - cut) / .16);
    if (skip > .8 && press > .52) v *= .3;
    return v * (.74 + .26 * pool);
  });
  g.save(); g.translate(x, y); g.rotate(turn); g.drawImage(c, -pad, -size * 1.4); g.restore();
}

// ---------- Security print ----------
function line(g, n, at) { g.beginPath(); for (let i = 0; i <= n; i++) { const [x, y] = at(i / n); i ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke(); }

// A rosette: many closed wavy rings that cross each other.
function rosette(g, x, y, r, { petals = 12, rings = 16, inner = .3, wave = .16, twist = .5, squash = 1 }) {
  for (let k = 0; k < rings; k++) {
    const f = inner + (1 - inner) * (k / (rings - 1)), R = r * f / (1 + wave);
    for (const side of [1, -1]) line(g, petals * 18, t => {
      const a = t * TAU, q = R * (1 + wave * Math.sin(petals * a + side * (k * twist + .4)) + wave * .3 * Math.sin(petals * 2 * a - k * twist));
      return [x + Math.cos(a) * q, y + Math.sin(a) * q * squash];
    });
  }
}
// A straight run of woven border, drawn as pale lines cut out of a solid band.
function weave(g, x0, y0, len, thick, turns) {
  for (let k = 0; k < 7; k++) line(g, Math.round(turns * 22), t => {
    const a = t * turns * TAU, amp = thick * (.12 + .06 * k);
    return [x0 + t * len, y0 + Math.sin(a + k * .42) * amp * Math.cos(a * .5 + k * .1)];
  });
  for (let k = 0; k < 5; k++) line(g, Math.round(turns * 22), t => {
    const a = t * turns * TAU;
    return [x0 + t * len, y0 - Math.cos(a * .5 + k * .24) * thick * .4];
  });
}

export function drawCheck(W) {
  const S = W / 3072, H = Math.round(W * CHECK_H / CHECK_W);
  const [c, g] = sheet(W, H);
  const [bc, b] = sheet(W >> 1, H >> 1, "#808080"); // height map: darker is pressed in
  g.scale(S, S); b.scale(S / 2, S / 2);
  const w = 3072, h = 1408, both = f => { f(g); f(b); };

  // Coloured stock, a little warmer to one side
  let paint = g.createLinearGradient(0, 0, w, h);
  paint.addColorStop(0, "#b9dcec"); paint.addColorStop(.5, "#d3ebea"); paint.addColorStop(1, "#b4dfda");
  g.fillStyle = paint; g.fillRect(0, 0, w, h);

  // Three layers of hairlines at different angles, with ink that drifts from blue to green
  const ink = (a, z, alpha) => { const p = g.createLinearGradient(0, 0, w, h * .4); p.addColorStop(0, a); p.addColorStop(.55, z); p.addColorStop(1, a); g.strokeStyle = p; g.globalAlpha = alpha; };
  g.save(); g.beginPath(); g.rect(130, 130, w - 260, h - 260); g.clip();
  ink("#2a62b8", "#1c9486", .5); g.lineWidth = 2.3;
  for (let k = -14; k < 86; k++) line(g, 260, t => [t * w, k * 17 + 60 * Math.sin(t * 8 + k * .055) + 24 * Math.sin(t * 27 - k * .13)]);
  ink("#1c9486", "#4a77d0", .38); g.lineWidth = 2;
  for (let k = -20; k < 175; k++) line(g, 120, t => [k * 20 + 46 * Math.sin(t * 9 + k * .09) + t * 240, t * h]);
  // Big faint rosette in the middle, like a watermark in print
  g.globalAlpha = .22; g.strokeStyle = "#2456ad"; g.lineWidth = 2.4;
  rosette(g, w * .52, h * .52, 640, { petals: 16, rings: 26, inner: .12, wave: .13, twist: .34, squash: .86 });
  g.restore(); g.globalAlpha = 1;

  // Sample marking, large and see-through but easy to read
  g.save(); g.translate(w * .5, h * .56); g.rotate(-.2); g.textAlign = "center"; g.textBaseline = "middle";
  g.font = '430px "Scene Note", serif'; const fit = 2150 / g.measureText("SAMPLE").width; g.scale(fit, fit);
  g.globalAlpha = .3; g.fillStyle = "#3f9fa0"; g.fillText("SAMPLE", 0, 0);
  g.globalAlpha = .6; g.strokeStyle = GREEN; g.lineWidth = 7; g.strokeText("SAMPLE", 0, 0); g.restore();

  // Engraved border: solid band, pale woven lines, ruled edges, a rosette in each corner
  const m = 46, band = 92;
  g.strokeStyle = BLUE; g.lineWidth = band; g.strokeRect(m + band / 2, m + band / 2, w - 2 * m - band, h - 2 * m - band);
  b.strokeStyle = "#585858"; b.lineWidth = band; b.strokeRect(m + band / 2, m + band / 2, w - 2 * m - band, h - 2 * m - band);
  both(q => {
    q.strokeStyle = q === g ? "#d6eef0" : "#a2a2a2"; q.lineWidth = q === g ? 3 : 5;
    weave(q, m, m + band / 2, w - 2 * m, band, 38); weave(q, m, h - m - band / 2, w - 2 * m, band, 38);
    for (const x of [m + band / 2, w - m - band / 2]) { q.save(); q.translate(x, m); q.rotate(Math.PI / 2); weave(q, 0, 0, h - 2 * m, band, 16); q.restore(); }
  });
  both(q => {
    q.strokeStyle = q === g ? BLUE : "#585858";
    for (const [inset, lw] of [[m - 16, 6], [m + band + 14, 8], [m + band + 30, 3], [m + band + 40, 2]]) { q.lineWidth = lw; q.strokeRect(inset, inset, w - 2 * inset, h - 2 * inset); }
  });
  for (const [x, y] of [[118, 118], [w - 118, 118], [118, h - 118], [w - 118, h - 118]]) both(q => {
    q.fillStyle = q === g ? "#d3ecea" : "#808080"; q.beginPath(); q.arc(x, y, 112, 0, TAU); q.fill();
    q.strokeStyle = q === g ? BLUE : "#505050"; q.lineWidth = 3.2;
    rosette(q, x, y, 110, { petals: 10, rings: 9, inner: .26, wave: .2, twist: .7 });
    q.lineWidth = 7; q.beginPath(); q.arc(x, y, 112, 0, TAU); q.stroke();
  });

  // Words in print
  const say = (t, x, y, size, font = "Scene Serif", color = BLUE, align = "left", dent = "#5c5c5c") => both(q => {
    q.font = `${size}px "${font}", serif`; q.textAlign = align; q.fillStyle = q === g ? color : dent; q.fillText(t, x, y);
  });
  // Medallion with a big zero, because that's what this check is worth
  both(q => {
    q.strokeStyle = q === g ? GREEN : "#666"; q.lineWidth = 3;
    q.fillStyle = q === g ? "#cde9e4" : "#808080"; q.beginPath(); q.arc(368, 372, 168, 0, TAU); q.fill();
    rosette(q, 368, 372, 178, { petals: 18, rings: 13, inner: .5, wave: .13, twist: .5 });
    q.fillStyle = q === g ? GREEN : "#606060"; q.beginPath(); q.arc(368, 372, 96, 0, TAU); q.fill();
    q.font = '118px "Scene Note", serif'; q.textAlign = "center"; q.fillStyle = q === g ? "#dcf2ee" : "#a0a0a0"; q.fillText("0", 368, 414);
  });
  say("First Bank of Nowhere", 600, 330, 71, "Scene Note");
  both(q => { q.lineWidth = 2.5; q.strokeStyle = q === g ? "#9fd3d6" : "#808080"; q.font = '71px "Scene Note", serif'; q.save(); q.beginPath(); q.rect(560, 303, 1700, 8); q.rect(560, 316, 1700, 4); q.clip(); q.fillStyle = q === g ? "#8cc6d0" : "#808080"; q.textAlign = "left"; q.fillText("First Bank of Nowhere", 600, 330); q.restore(); });
  say("Nobody & Sons Supply, 0 Nowhere Lane", 604, 402, 50);
  say("A made-up company with a made-up bank", 604, 458, 42, "Scene Serif", GREEN);
  say("Sample", w - 262, 286, 62, "Scene Note", BLUE, "right");
  say("Date", 2180, 430, 46);
  say("Pay to the", 250, 660, 46); say("order of", 250, 708, 46);
  say("Dollars", w - 250, 884, 50, "Scene Serif", BLUE, "right");
  say("Memo", 250, 1086, 46);
  say("Signed", 1790, 1086, 46);
  both(q => { // rules to write on
    q.strokeStyle = q === g ? BLUE : "#606060"; q.lineWidth = 4;
    for (const [x, y, x2] of [[2280, 436, w - 250], [450, 712, 2130], [250, 892, 2560], [390, 1092, 1500], [1950, 1092, w - 250]]) { q.beginPath(); q.moveTo(x, y); q.lineTo(x2, y); q.stroke(); }
  });
  // Amount box with its own fine lines
  g.fillStyle = "#e4f5ef"; g.fillRect(2210, 560, 600, 170);
  g.strokeStyle = GREEN; g.globalAlpha = .4; g.lineWidth = 2; for (let k = 0; k < 13; k++) line(g, 80, t => [2210 + t * 600, 568 + k * 13 + 5 * Math.sin(t * 40 + k)]);
  g.globalAlpha = 1;
  both(q => { q.strokeStyle = q === g ? BLUE : "#505050"; q.lineWidth = 8; q.strokeRect(2210, 560, 600, 170); q.lineWidth = 2.5; q.strokeRect(2196, 546, 628, 198); });
  say("$", 2146, 690, 116, "Scene Note", BLUE, "center");

  // Numbers for the reading machine. All zeros, so it can't be a real account.
  const digit = (x, y) => both(q => { q.fillStyle = q === g ? "#1b2550" : "#606060"; q.fillRect(x, y, 34, 52); q.fillStyle = q === g ? "#cfe9e0" : "#808080"; q.fillRect(x + 8, y + 8, 14, 36); });
  const mark = (x, y) => both(q => { q.fillStyle = q === g ? "#1b2550" : "#606060"; q.fillRect(x, y, 9, 52); q.fillRect(x + 16, y, 14, 20); q.fillRect(x + 16, y + 32, 14, 20); });
  let x = 560; for (const s of "|000000000| 0000000000 | 0000") { if (s === "0") digit(x, 1172); else if (s === "|") mark(x, 1172); x += 48; }
  say("Sample, not a real check", w - 246, 1222, 58, "Scene Serif", BLUE, "right");

  // Handwriting
  handwrite(g, "Dec 1, 2026", 2310, 424, 100, -.02, 5);
  handwrite(g, "Alex Sample", 500, 690, 172, -.012, 9, 1.12);
  handwrite(g, "2,000.00", 2245, 706, 168, -.02, 21, 1.08);
  handwrite(g, "Two thousand and 00/100", 300, 872, 158, -.006, 33, 1.12);
  handwrite(g, "equipment", 420, 1076, 124, -.015, 41);
  handwrite(g, "N. O. Body", 2010, 1072, 168, -.045, 57, 1.08);
  g.strokeStyle = "#14206e"; g.lineCap = "round"; // the line people draw after the amount, and a flourish under the name
  for (const [x0, y0, x1, y1] of [[1890, 846, 2540, 838], [2080, 1122, 2760, 1060]]) for (let i = 0; i < 60; i++) { const t = i / 60; g.lineWidth = 3 + 6 * Math.sin(t * 3.1) + 2 * Math.sin(t * 17); g.beginPath(); for (const u of [t, t + 1 / 58]) g.lineTo(x0 + (x1 - x0) * u, y0 + (y1 - y0) * u + 9 * Math.sin(u * 7)); g.stroke(); }

  fibres(g, b, w, h);
  return [c, bc];
}

// Paper fibre: short pale and dark hairs, plus grain in the height map.
function fibres(g, b, w, h, many = 2600) {
  const r = dice(77);
  g.lineCap = "round";
  for (let i = 0; i < many; i++) {
    const x = r() * w, y = r() * h, a = r() * TAU, l = 8 + r() * 34, v = r();
    for (const q of b ? [g, b] : [g]) {
      q.globalAlpha = q === g ? (v < .05 ? .55 : .2) : .3; q.lineWidth = 1.6 + r() * 1.6;
      q.strokeStyle = q === b ? (v > .5 ? "#a8a8a8" : "#606060") : v < .025 ? "#2a62b8" : v < .05 ? "#0c8a6c" : v > .5 ? "#ffffff" : "#6d9ba0";
      q.beginPath(); q.moveTo(x, y); q.quadraticCurveTo(x + Math.cos(a) * l, y + Math.sin(a) * l, x + Math.cos(a + .8) * l * 1.7, y + Math.sin(a + .8) * l * 1.7); q.stroke();
    }
  }
  g.globalAlpha = 1; if (b) b.globalAlpha = 1;
}

// ---------- The BOUNCED mark ----------
// Returned as a see-through layer the size of the whole check, so it bends with the paper.
export function drawMark(W) {
  const u = W / CHECK_W, H = Math.round(W * CHECK_H / CHECK_W);
  const w = Math.round((MARK.w + .3) * u), h = Math.round((MARK.h + .3) * u);
  const [c, g] = sheet(w, h);
  g.translate(w / 2, h / 2); stampFace(g, u);
  const n = clouds(3), k = 1 / u;
  uneven(c, g, Math.max(1, Math.round(u * .006)), (a, x, y) => {
    const X = x * k, Y = y * k;
    const big = n(X * 1.5 + 7, Y * 1.9), mid = n(X * 9, Y * 9 + 30), dot = n(X * 46, Y * 46), fine = n(X * 95 + 5, Y * 95);
    const dry = clamp((big - .56) * 3.2) + clamp((X - (MARK.w - .5)) * .7) * .8; // one end was pressed more lightly
    let v = clamp((a - .34) / .2);
    v *= 1 - .7 * clamp((dot * .6 + mid * .4 - (.76 - dry * .28)) * 7);
    v *= 1 - .85 * clamp((fine - (.96 - dry * .36)) * 6);
    const rim = clamp((1 - a) * 1.6) * .22;                                       // ink squeezes out to the edges
    return v * clamp(.8 + rim + .25 * mid);
  });
  const [full, f] = sheet(W, H);
  f.translate(W / 2 + MARK.x * u, H / 2 - MARK.y * u); f.rotate(-MARK.turn); f.drawImage(c, -w / 2, -h / 2);
  return full;
}
export function stampFace(g, u, color = "#c4122f") {
  g.fillStyle = g.strokeStyle = color; g.lineJoin = "round";
  const w = MARK.w * u, h = MARK.h * u;
  g.lineWidth = .085 * u; g.strokeRect(-w / 2 + .06 * u, -h / 2 + .06 * u, w - .12 * u, h - .12 * u);
  g.lineWidth = .024 * u; g.strokeRect(-w / 2 + .15 * u, -h / 2 + .15 * u, w - .3 * u, h - .3 * u);
  g.font = `800 ${.9 * u}px "Scene Sans", "Arial Black", sans-serif`; g.textAlign = "center"; g.textBaseline = "alphabetic";
  const t = "BOUNCED", m = g.measureText(t), fit = (w - .5 * u) / m.width, tall = .8 * u / m.actualBoundingBoxAscent;
  g.save(); g.scale(fit, tall); g.fillText(t, 0, m.actualBoundingBoxAscent / 2); g.restore();
}

// ---------- Desk, envelope, stamp label, sunlight ----------
export function drawDesk(size) {
  const [c, g] = sheet(size, size, "#f7bd22"), [bc, b] = sheet(size >> 1, size >> 1, "#808080");
  const n = clouds(12), img = g.getImageData(0, 0, size, size), bi = b.getImageData(0, 0, size >> 1, size >> 1);
  const grain = (x, y) => { // painted wood: long streaks showing through the colour
    const wob = n(x * 3, y * 9) * 2.4;
    return .55 * n(x * 5 + 9, y * 120 + wob * 6) + .45 * n(x * 14, y * 330 + wob * 9);
  };
  for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++, i += 4) {
    const X = x / size, Y = y / size, a = grain(X, Y), t = n(X * 6, Y * 6), v = (a - .5) * 34 + (t - .5) * 16;
    img.data[i] = 236 + v * .5; img.data[i + 1] = 176 + v; img.data[i + 2] = 6;
  }
  for (let y = 0, i = 0; y < size >> 1; y++) for (let x = 0; x < size >> 1; x++, i += 4) bi.data[i] = bi.data[i + 1] = bi.data[i + 2] = 60 + 150 * grain(x * 2 / size, y * 2 / size);
  g.putImageData(img, 0, 0); b.putImageData(bi, 0, 0);
  return [c, bc];
}
// The patch of desk the check was covering: the sun hasn't faded it, so it's deeper in colour.
export function drawGhost() {
  const [c, g] = sheet(768, 384);
  g.fillStyle = "#c06a00";
  for (let i = 0; i < 9; i++) { g.globalAlpha = .06; g.fillRect(28 + i * 2, 28 + i * 2, 712 - i * 4, 328 - i * 4); }
  g.globalAlpha = .16; g.strokeStyle = "#fff1c4"; g.lineWidth = 2; g.strokeRect(27, 27, 714, 330);
  return c;
}
export function drawEnvelope() {
  const w = 1536, h = 704, [c, g] = sheet(w, h, "#6f9fe6");
  g.strokeStyle = "#5d8ddb"; g.lineWidth = 2; g.globalAlpha = .6;
  for (let k = 0; k < 90; k++) line(g, 60, t => [t * w, k * 8 + 3 * Math.sin(t * 60 + k)]);
  g.globalAlpha = 1;
  g.fillStyle = "#e8f1ff"; g.fillRect(w - 250, 48, 196, 226); g.fillStyle = "#1b8f86"; g.fillRect(w - 236, 62, 168, 198);
  g.strokeStyle = "#d9f3ee"; g.lineWidth = 2; rosette(g, w - 152, 161, 78, { petals: 9, rings: 10, inner: .3, wave: .2, twist: .6 });
  g.strokeStyle = "#1d2f8f"; g.lineWidth = 5; g.globalAlpha = .75; // postmark
  for (const r of [92, 78]) { g.beginPath(); g.arc(w - 330, 170, r, 0, TAU); g.stroke(); }
  for (let k = 0; k < 5; k++) line(g, 60, t => [w - 232 + t * 210, 110 + k * 28 + 8 * Math.sin(t * 20)]);
  g.fillStyle = "#1d2f8f"; g.font = '34px "Scene Serif", serif'; g.textAlign = "center"; g.fillText("Nowhere", w - 330, 166); g.fillText("sample", w - 330, 200);
  g.globalAlpha = 1;
  g.textAlign = "left"; g.font = '30px "Scene Serif", serif'; g.fillText("Nobody & Sons Supply", 56, 76); g.fillText("0 Nowhere Lane", 56, 112);
  handwrite(g, "Alex Sample", 470, 400, 110, -.03, 71); handwrite(g, "12 Example Street", 470, 510, 100, -.03, 72);
  fibres(g, null, w, h, 260);
  return c;
}
export function drawLabel() {
  const [c, g] = sheet(768, 256, "#fff3dc");
  g.translate(384, 128); stampFace(g, 768 / 3.9);
  return c;
}
// Sunlight through a window with a plant on the sill. Shone through the lamp like a slide.
export function drawSun(size = 512) {
  const [c, g] = sheet(size, size, "#72645a"), r = dice(8), s = size / 512;
  const [d, q] = sheet(size, size); q.scale(s, s);
  const p = q.createLinearGradient(0, 0, 512, 512); p.addColorStop(0, "#fff8e6"); p.addColorStop(1, "#ffeecb");
  q.fillStyle = p;
  for (let i = -1; i < 4; i++) for (let j = -1; j < 4; j++) q.fillRect(-34 + i * 196, -58 + j * 206, 182, 192);
  q.globalCompositeOperation = "destination-out";
  for (const [x, y, a, n] of [[300, -20, 1.75, 10], [330, 0, 1.2, 11], [540, 60, 2.7, 9], [-20, 420, -.35, 9]]) { // stems with leaves
    let X = x, Y = y, A = a;
    for (let i = 0; i < n; i++) {
      A += (r() - .5) * .3; X += Math.cos(A) * 25; Y += Math.sin(A) * 25;
      for (const side of [-1, 1]) { q.save(); q.translate(X, Y); q.rotate(A + side * (.75 + r() * .3)); q.beginPath(); q.moveTo(0, 0); q.quadraticCurveTo(28, -17, 58 + r() * 14, 0); q.quadraticCurveTo(28, 17, 0, 0); q.fill(); q.restore(); }
      q.fillRect(X - 3, Y - 3, 6, 6);
    }
  }
  // Soften by averaging many shifted copies: the sun is a disc, not a point.
  const [flat, f] = sheet(size, size, "#72645a"); f.drawImage(d, 0, 0);
  for (let i = 0; i < 40; i++) {
    const a = i * 2.4, R = Math.sqrt(i / 40) * 6.5 * s;
    g.globalAlpha = 1 / (i + 1); g.drawImage(flat, Math.cos(a) * R, Math.sin(a) * R);
  }
  g.globalAlpha = 1;
  return c;
}
