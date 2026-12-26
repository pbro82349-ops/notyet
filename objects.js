// The things on the desk, built from simple shapes: spun profiles, bevelled blocks and bent wire.
import * as THREE from "./vendor/three.module.min.js";
import { drawLabel, drawEnvelope } from "./print.js";

const V = (x, y) => new THREE.Vector2(x, y);
const mat = (color, roughness, metalness = 0, more = {}) => new THREE.MeshPhysicalMaterial({ color, roughness, metalness, ...more });
const lacquer = color => mat(color, .32, 0, { clearcoat: 1, clearcoatRoughness: .12 });
const brass = () => mat("#e0a63c", .26, 1);

function add(group, geometry, material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z); m.castShadow = m.receiveShadow = true;
  group.add(m);
  return m;
}
// A smooth curve through a few points, spun round like a pot on a wheel.
function spin(points, around = 48, along = 40) {
  const curve = new THREE.SplineCurve(points.map(p => V(...p)));
  return new THREE.LatheGeometry(curve.getPoints(along).map(p => V(Math.max(0, p.x), p.y)), around);
}
const turned = (points, around = 48) => new THREE.LatheGeometry(points.map(p => V(...p)), around);
// A box with soft edges, standing on y = 0.
function block(w, h, d, r, bevel) {
  const s = new THREE.Shape(), x = w / 2 - bevel, y = d / 2 - bevel;
  s.moveTo(-x + r, -y); s.lineTo(x - r, -y); s.quadraticCurveTo(x, -y, x, -y + r); s.lineTo(x, y - r); s.quadraticCurveTo(x, y, x - r, y);
  s.lineTo(-x + r, y); s.quadraticCurveTo(-x, y, -x, y - r); s.lineTo(-x, -y + r); s.quadraticCurveTo(-x, -y, -x + r, -y);
  const g = new THREE.ExtrudeGeometry(s, { depth: h - 2 * bevel, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 4, curveSegments: 6 });
  g.translate(0, 0, bevel); g.rotateX(-Math.PI / 2);
  return g;
}
export function texture(canvas, color = true, aniso = 8) {
  const t = new THREE.CanvasTexture(canvas);
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  return t;
}

// Rubber stamp. Its origin is the middle of the rubber face.
export function makeStamp() {
  const g = new THREE.Group(), W = 3.82, D = 1.42;
  add(g, block(W - .06, .15, D - .06, .05, .02), mat("#7c1226", .8));
  add(g, block(W, .5, D, .08, .05), mat("#e9bd84", .5, 0, { clearcoat: .5, clearcoatRoughness: .3 }), 0, .14);
  add(g, block(W - .5, .1, D - .34, .1, .04), mat("#c58a4c", .5), 0, .62);
  const label = add(g, new THREE.PlaneGeometry(1.24, .4), mat("#fff", .7, 0, { map: texture(drawLabel()) }), 0, .39, D / 2 + .004);
  label.castShadow = false;
  add(g, turned([[0, .7], [.4, .7], [.42, .73], [.42, .8], [.38, .83], [.3, .86], [.3, .98], [.33, 1], [.33, 1.06], [.27, 1.1], [0, 1.1]]), brass());
  add(g, spin([[.25, 1.08], [.21, 1.22], [.21, 1.36], [.3, 1.6], [.46, 1.86], [.52, 2.12], [.43, 2.39], [.2, 2.54], [0, 2.57]]), lacquer("#d3162f"));
  return g;
}
// Ink pad in a tin. The stamp rests on it.
export const PAD_TOP = .34;
export function makePad() {
  const g = new THREE.Group(), tin = mat("#23409f", .3, .35, { clearcoat: .8, clearcoatRoughness: .2 });
  add(g, block(4.3, .3, 1.9, .2, .06), tin);
  add(g, block(4.04, .06, 1.64, .1, .02), mat("#8b0f26", .55), 0, PAD_TOP - .06);
  return g;
}
export function makePen() {
  const g = new THREE.Group(), body = lacquer("#17807a"), gold = brass();
  add(g, spin([[0, 0], [.1, .02], [.15, .2], [.185, .9], [.195, 1.6], [.19, 2.3], [.18, 2.62]], 32), body);
  add(g, turned([[.18, 2.6], [.2, 2.62], [.2, 2.7], [.18, 2.72], [.18, 2.76], [.2, 2.78], [.2, 2.81], [.17, 2.83]], 32), gold);
  add(g, spin([[.165, 2.82], [.135, 3.1], [.125, 3.35], [.15, 3.46]], 32, 16), lacquer("#142a66"));
  // Nib: a piece of a cone, split down the middle
  const nib = new THREE.ConeGeometry(.12, .56, 20, 6, true, -1.25, 2.5); add(g, nib, mat("#f0c46a", .2, 1, { side: THREE.DoubleSide }), 0, 3.73, 0);
  const slit = add(g, new THREE.BoxGeometry(.008, .3, .008), mat("#2a1c08", .6), 0, 3.79, .062); slit.rotation.x = -.21; slit.castShadow = false;
  const feed = add(g, new THREE.ConeGeometry(.075, .44, 12), mat("#111a3a", .5), 0, 3.66, -.02); feed.scale.z = .6;
  // Lay it down along x
  const lay = new THREE.Group(); g.rotation.set(-Math.PI / 2, 0, -Math.PI / 2); g.position.set(-2, .2, 0); lay.add(g);
  return lay;
}
export function makePencil() {
  const g = new THREE.Group(), r = .135;
  const hex = new THREE.CylinderGeometry(r, r, 3.2, 6).toNonIndexed(); hex.computeVertexNormals();
  add(g, hex, lacquer("#2f9d5b"), 0, 0, 0);
  const cone = new THREE.CylinderGeometry(.035, r * .97, .46, 24); add(g, cone, mat("#efc792", .75), 0, 1.83, 0);
  add(g, new THREE.CylinderGeometry(.004, .036, .15, 16), mat("#33343c", .4, .3), 0, 2.13, 0);
  const ring = []; for (let i = 0; i <= 14; i++) ring.push([.138 + (i % 4 < 2 ? .012 : 0), -1.95 + i * .026]);
  add(g, turned(ring, 28), mat("#d9b25a", .3, 1));
  add(g, spin([[0, -2.27], [.09, -2.26], [.132, -2.2], [.135, -1.93]], 28, 14), mat("#ef8fa6", .85));
  g.rotation.z = -Math.PI / 2; g.position.y = r * .87;
  const lay = new THREE.Group(); lay.add(g); lay.userData.roll = g;
  return lay;
}
export function makeClip(color) {
  const pts = [], arc = (cx, cy, r, a, b) => { for (let i = 0; i <= 10; i++) { const t = a + (b - a) * i / 10; pts.push(new THREE.Vector3(cx + Math.cos(t) * r, .035 + (pts.length % 40) * .0009, cy + Math.sin(t) * r)); } };
  const H = Math.PI / 2;
  pts.push(new THREE.Vector3(-.2, .03, -.13)); arc(.36, 0, .13, -H, H); arc(-.36, -.03, .16, H, 3 * H); arc(.44, 0, .19, -H, H); pts.push(new THREE.Vector3(-.1, .07, .19));
  const g = new THREE.Group();
  add(g, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, "centripetal"), 90, .024, 7), mat(color, .3, .55, { clearcoat: 1 }));
  return g;
}
export function makeMug() {
  const g = new THREE.Group(), glaze = mat("#17a398", .22, 0, { clearcoat: 1, clearcoatRoughness: .08 });
  add(g, turned([[0, .03], [.68, .03], [.74, 0], [.8, .03], [.9, .16], [.97, .42], [1, .9], [1, 1.86], [.99, 1.93], [.95, 1.96], [.91, 1.93], [.9, 1.86], [.9, .5], [.8, .2], [0, .2]], 64), glaze);
  const ear = add(g, new THREE.TorusGeometry(.52, .125, 14, 40, 3.7), glaze, .98, 1, 0); ear.rotation.z = -1.85; ear.scale.set(.95, 1, 1.15);
  const coffee = add(g, new THREE.CircleGeometry(.905, 48), mat("#4a2208", .12, 0, { clearcoat: 1 }), 0, 1.62); coffee.rotation.x = -Math.PI / 2;
  return g;
}
export function makeEnvelope() {
  const g = new THREE.Group(), geo = new THREE.PlaneGeometry(6.3, 2.9, 30, 14), p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, .012 + .02 * Math.max(0, 1 - Math.hypot(p.getX(i) / 3.1, p.getY(i) / 1.4)) + .03 * (Math.abs(p.getX(i)) / 3.15) ** 6);
  geo.computeVertexNormals();
  const m = add(g, geo, mat("#fff", .85, 0, { map: texture(drawEnvelope()), side: THREE.DoubleSide })); m.rotation.x = -Math.PI / 2;
  return g;
}
