// The desk scene. A check lies in the sun, a stamp marks it BOUNCED, and the bank pulls it away.
// Every frame is worked out from one number, the time in seconds, so any moment can be drawn on its own.
import * as THREE from "./vendor/three.module.min.js";
import { CHECK_W, CHECK_H, MARK, loadFonts, drawCheck, drawMark, drawDesk, drawGhost, drawSun } from "./print.js";
import { makeStamp, makePad, makePen, makePencil, makeClip, makeMug, makeEnvelope, texture, PAD_TOP } from "./objects.js";
import { bendCheck } from "./paper.js";

// The moments, in seconds
const T = { up: .12, over: .62, drop: .98, hit: 1.14, off: 1.42, home: 2.35, pull: 2.45, gone: 4.3, end: 4.8 };
const REST = -100; // "long before the hit"

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const span = (t, a, b) => clamp((t - a) / (b - a));
const smooth = x => x * x * (3 - 2 * x);
const mix = (a, b, k) => a + (b - a) * k;
const ring = (t, speed, fade) => t < 0 ? 0 : Math.sin(t * speed) * Math.exp(-t * fade);

// Where things sit. A phone gets its own arrangement with the headline space on top.
// Each entry is [x, z, turn]. x goes right, z comes towards you.
const LAYOUT = {
  wide: {
    view: { from: [.2, 11.6, 9.2], at: [.15, 0, -.8], width: 12.8, height: 7.1 }, push: 1, penUp: .07, // the pen lies on the envelope
    check: [1.45, .98, .15], envelope: [-3.0, 2.15, -.3], stamp: [2.95, -2.2, -.12], pen: [-3.5, 1.3, -.62],
    pencil: [4.95, 1.55, 1.2], mug: [6.2, -1.7, -.5], clips: [[-1.9, -.75, .7], [-2.5, -.3, 2.2]],
  },
  tall: {
    view: { from: [0, 13, 7.4], at: [0, 0, -1.35], width: 6.9, height: 10.6 }, push: .6, penUp: 0,
    check: [0, .2, .22], envelope: [-1.0, 3.75, .14], stamp: [1.85, -2.65, .1], pen: [-2.7, -2.0, 1.32],
    pencil: [1.75, 3.5, .5], mug: [4.1, 3, -.6], clips: [[2.75, .9, .7], [2.9, 1.5, 2.2]],
  },
};

export async function createScene({ canvas, reducedMotion = false }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = .93;
  const small = Math.min(canvas.clientWidth, canvas.clientHeight) < 500 || renderer.capabilities.maxTextureSize < 4096;
  const rest = () => new Promise(r => setTimeout(r)); // lets the page breathe between heavy drawings
  await loadFonts();

  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#f2ab1c");
  const camera = new THREE.PerspectiveCamera(26, 1, 1, 60);

  // ---------- Light: one low sun through a window, plus soft light from the room ----------
  const sun = new THREE.SpotLight("#fff6e6", 3.7, 0, .41, 0, 0);
  sun.position.set(-17, 15, -13); sun.target.position.set(.3, 0, .2);
  sun.map = texture(drawSun(), true, 1);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.radius = 3.5;
  sun.shadow.camera.near = 12; sun.shadow.camera.far = 42; sun.shadow.bias = -.0004; sun.shadow.normalBias = .025;
  scene.add(sun, sun.target);
  const { room, tidy } = makeRoom();
  const pmrem = new THREE.PMREMGenerator(renderer), sky = pmrem.fromScene(room, .04);
  scene.environment = sky.texture; scene.environmentIntensity = .62;
  tidy(); pmrem.dispose();
  await rest();

  // ---------- Desk ----------
  const [deskC, deskB] = drawDesk(small ? 768 : 1024);
  const deskMap = texture(deskC), deskBump = texture(deskB, false);
  const desk = new THREE.Mesh(new THREE.PlaneGeometry(44, 44), new THREE.MeshPhysicalMaterial({ map: deskMap, bumpMap: deskBump, bumpScale: 1.1, roughness: .6, clearcoat: .1, clearcoatRoughness: .4 }));
  for (const m of [deskMap, deskBump]) { m.wrapS = m.wrapT = THREE.MirroredRepeatWrapping; m.repeat.set(3, 3); }
  desk.rotation.x = -Math.PI / 2; desk.receiveShadow = true;
  scene.add(desk);
  await rest();

  // ---------- Check ----------
  const checkSpot = new THREE.Group(); scene.add(checkSpot);
  const size = small ? 2048 : 3072;
  const [printC, bumpC] = drawCheck(size); await rest();
  const markC = drawMark(small ? 1024 : 2048); await rest();
  const paperGeo = new THREE.PlaneGeometry(CHECK_W, CHECK_H, 96, 44);
  const flat = paperGeo.attributes.position.array.slice();
  const inked = { value: 0 }, markMap = { value: texture(markC, false) };
  const paperMat = new THREE.MeshPhysicalMaterial({ map: texture(printC), bumpMap: texture(bumpC, false), bumpScale: 2.4, roughness: .78, side: THREE.DoubleSide, shadowSide: THREE.DoubleSide });
  paperMat.emissiveMap = paperMat.map; // thin paper lets some sun through when it is held up
  // Two small additions to the normal material: the red mark, and a plain back.
  paperMat.onBeforeCompile = s => {
    s.uniforms.inked = inked; s.uniforms.markMap = markMap;
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform float inked; uniform sampler2D markMap; float wet = 0.;")
      .replace("#include <map_fragment>", `#include <map_fragment>
        float red = texture2D(markMap, vMapUv).a * inked;
        if (gl_FrontFacing) { diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(.3, .01, .02) + vec3(.44, .004, .022), red * .97); wet = red; }
        else diffuseColor.rgb = mix(vec3(.74, .87, .84), diffuseColor.rgb, .12) * mix(vec3(1.), vec3(.95, .7, .72), red);`)
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance *= mix(vec3(1.), vec3(1.1, .03, .06), wet);")
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .42, wet);");
  };
  const paper = new THREE.Mesh(paperGeo, paperMat);
  paper.rotation.x = -Math.PI / 2; paper.position.y = .07; paper.castShadow = paper.receiveShadow = true; paper.frustumCulled = false;
  checkSpot.add(paper);
  const ghost = new THREE.Mesh(new THREE.PlaneGeometry(CHECK_W * 1.08, CHECK_H * 1.17), new THREE.MeshStandardMaterial({ map: texture(drawGhost()), transparent: true, roughness: .6, depthWrite: false }));
  ghost.rotation.x = -Math.PI / 2; ghost.position.y = .004; ghost.receiveShadow = true; ghost.renderOrder = -1; checkSpot.add(ghost);

  // ---------- Everything else ----------
  const stamp = makeStamp(), pad = makePad(), pen = makePen(), pencil = makePencil(), mug = makeMug(), envelope = makeEnvelope();
  const clips = [makeClip("#4d7be8"), makeClip("#f7f7f2")];
  scene.add(stamp, pad, pen, pencil, mug, envelope, ...clips);
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  scene.traverse(o => { if (o.material?.map) o.material.map.anisotropy = aniso; });

  // ---------- One frame ----------
  let place = LAYOUT.wide, now = 0, px = 0, py = 0, wantX = 0, wantY = 0;
  const target = new THREE.Vector3(), above = new THREE.Vector3(), eye = new THREE.Vector3(), look = new THREE.Vector3();

  function pose(t) {
    now = t;
    const e = t - T.hit, [cx, cz, cr] = place.check, [sx, sz, sr] = place.stamp;
    checkSpot.position.set(cx, 0, cz); checkSpot.rotation.y = cr;
    target.set(MARK.x, 0, -MARK.y).applyAxisAngle(THREE.Object3D.DEFAULT_UP, cr).add(checkSpot.position);

    // The stamp: off the pad, up and back (the wind-up), down hard, hold, and home again.
    const going = smooth(span(t, T.up, T.over)), wind = smooth(span(t, T.over - .16, T.drop)), fall = span(t, T.drop, T.hit) ** 2.6;
    const lift = span(t, T.off, T.off + .5), home = smooth(span(t, T.off + .22, T.home));
    const over = going * (1 - home);
    const cling = t > T.off ? .3 * Math.sin(Math.PI * span(t, T.off, T.off + .3)) : 0;
    let high;
    if (t > T.off) high = mix(.1 + 2.3 * smooth(lift), PAD_TOP, smooth(span(t, T.home - .5, T.home)));
    else if (t >= T.drop) high = mix(2.15, .1, fall);
    else if (t <= T.over - .16) high = PAD_TOP + 1.25 * going;
    else high = mix(PAD_TOP + 1.25 * going, 2.15, wind);
    stamp.position.set(mix(sx, target.x, over), high, mix(sz, target.z, over));
    const settle = t > T.home ? ring(t - T.home, 34, 12) * .02 : 0;
    stamp.rotation.set((-.2 * wind * (1 - fall)) * (t < T.hit) + settle, mix(sr, cr + MARK.turn, over), .1 * Math.sin(Math.PI * going) * (t < T.over) - .16 * Math.sin(Math.PI * lift) + .12 * wind * (1 - fall) * (t < T.hit));
    const squash = t >= T.hit && t < T.off ? Math.exp(-e * 16) * .07 : 0;
    stamp.scale.set(1 + squash * .3, 1 - squash, 1 + squash * .3);
    pad.position.set(sx, 0, sz); pad.rotation.y = sr;

    // The paper
    inked.value = e >= 0 ? 1 : 0;
    const pull = span(t, T.pull, T.gone);
    paper.visible = pull < 1; paperMat.emissive.setScalar(.27 * smooth(span(pull, .15, .5))); paper.position.y = .07 + .12 * smooth(span(pull, 0, .2)); ghost.visible = pull > 0;
    if (paper.visible) {
      bendCheck(paperGeo, flat, { hit: e >= 0 ? e : REST, press: t >= T.hit && t < T.off ? 1 : t >= T.off ? 1 - span(t, T.off, T.off + .12) : 0, cling, pull });
    }

    // The desk jolts, so loose things hop. When the check goes, the air drags them a little.
    const hop = k => e > 0 && e < .34 ? k * Math.sin(Math.PI * e / .34) : 0, gust = smooth(span(t, 3.35, 4.3));
    const [px0, pz0, pr0] = place.pen; pen.position.set(px0, place.penUp + hop(.2), pz0); pen.rotation.set(0, pr0 + .05 * smooth(span(e, 0, .3)), hop(.05));
    const [qx, qz, qr] = place.pencil, rolled = smooth(span(e, .05, .9)) * .5 + gust * .6;
    pencil.position.set(qx + Math.sin(qr) * rolled * .5, .05 + hop(.24), qz + Math.cos(qr) * rolled * .5); pencil.rotation.y = qr; pencil.userData.roll.rotation.x = rolled * 3.7;
    clips.forEach((c, i) => { const [x, z, r] = place.clips[i]; c.position.set(x, hop(.42 + i * .16), z); c.rotation.set(hop(.9), r + .5 * (i ? -1 : 1) * smooth(span(e, 0, .34)), hop(.5)); });
    const [mx, mz, mr] = place.mug; mug.position.set(mx, 0, mz); mug.rotation.set(ring(e, 40, 9) * .012, mr, 0);
    const [ex, ez, er] = place.envelope; envelope.position.set(ex + gust * .22, hop(.03) + .03 * Math.sin(Math.PI * gust), ez - gust * .12); envelope.rotation.set(0, er + gust * .05, .012 * Math.sin(Math.PI * gust));

    // The camera leans in for the stamp, takes the knock, then sits back as the check leaves.
    const v = place.view, near = place.push * smooth(span(t, .3, T.hit)) * (1 - smooth(span(t, 2.5, 3.9)));
    const follow = Math.sin(Math.PI * smooth(span(t, 2.7, 4.5)));
    look.set(...v.at); eye.set(...v.from);
    const d = eye.clone().sub(look).normalize();
    eye.copy(look).addScaledVector(d, reach);
    above.copy(target).sub(look).multiplyScalar(.24 * near); eye.add(above); look.add(above);
    eye.addScaledVector(d, -reach * .13 * near);
    eye.y -= .5 * near; look.x += .25 * follow; look.y += .15 * follow;
    const knock = ring(e, 46, 9);
    eye.x += px * .55 + knock * .05; eye.y += py * .35 + knock * .1; look.y -= knock * .06;
    camera.up.set(0, 1, 0); camera.position.copy(eye); camera.lookAt(look);
  }

  let reach = 14;
  function resize() {
    const w = Math.max(1, canvas.clientWidth), h = Math.max(1, canvas.clientHeight), a = w / h;
    renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1)); renderer.setSize(w, h, false);
    place = a < 1 ? LAYOUT.tall : LAYOUT.wide;
    camera.aspect = a; camera.updateProjectionMatrix();
    const half = Math.tan(camera.fov * Math.PI / 360);
    reach = Math.max(place.view.width / a, place.view.height) / 2 / half;
    if (a >= 1) reach = place.view.width / Math.max(1.35, Math.min(a, 1.8)) / 2 / half;
    draw(now);
  }
  function draw(t) { if (gone) return; pose(t); renderer.render(scene, camera); }

  // ---------- Clock ----------
  let gone = false, active = true, frame = 0, started = 0, finish = null;
  const still = () => finish === null && Math.abs(wantX - px) + Math.abs(wantY - py) < .002;
  function tick(clock) {
    frame = 0;
    if (gone || !active) return;
    if (finish) {
      started ||= clock;
      now = Math.min(T.end, (clock - started) / 1000);
      if (now >= T.end) { const f = finish; finish = null; f(); }
    }
    px += (wantX - px) * .09; py += (wantY - py) * .09;
    draw(now);
    wake();
  }
  function wake() { if (!frame && active && !gone && !still()) frame = requestAnimationFrame(tick); }
  function stop() { if (finish) { const f = finish; finish = null; f(); } }

  resize();
  await renderer.compileAsync?.(scene, camera);
  draw(0);

  return {
    duration: T.end,
    play() {
      stop();
      if (reducedMotion) { draw(T.end); return Promise.resolve(); }
      return new Promise(done => { now = 0; started = 0; finish = done; wake(); });
    },
    reset() { stop(); draw(0); },
    seek(seconds) { stop(); px = wantX; py = wantY; draw(clamp(seconds, 0, T.end)); },
    setPointer(x, y) { if (reducedMotion) return; wantX = clamp(x, -1, 1); wantY = clamp(y, -1, 1); wake(); },
    resize,
    setActive(on) {
      if (on === active) return;
      active = on;
      if (!on) { cancelAnimationFrame(frame); frame = 0; }
      else { if (finish) started = performance.now() - now * 1000; wake(); }
    },
    dispose() {
      gone = true; cancelAnimationFrame(frame); stop();
      scene.traverse(o => { o.geometry?.dispose(); if (o.material) { o.material.map?.dispose(); o.material.bumpMap?.dispose(); o.material.dispose(); } });
      markMap.value.dispose(); sun.map.dispose(); sun.shadow.map?.dispose(); sky.dispose(); renderer.dispose();
    },
    info: () => ({ ...renderer.info.render }), // for checking the weight of the scene
  };
}

// A simple room that only exists to be reflected: warm walls, a bright window, a pale ceiling.
function makeRoom() {
  const room = new THREE.Scene(), made = [];
  const panel = (w, h, d, color, power, x, y, z) => {
    const g = new THREE.BoxGeometry(w, h, d), m = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide });
    const b = new THREE.Mesh(g, m); b.position.set(x, y, z); room.add(b); made.push(g, m);
  };
  panel(20, 14, 20, "#ffd9b0", .62, 0, 0, 0);
  panel(.2, 7, 4, "#eaf4ff", 9, -9, 3.5, -4.5); panel(.2, 7, 4, "#eaf4ff", 9, -9, 3.5, 1);
  panel(12, .2, 9, "#fff2e0", 1.7, 0, 6.8, 0);
  panel(8, 5, .2, "#9cc4ff", 1.3, 4, 2, 9.5);
  return { room, tidy: () => made.forEach(x => x.dispose()) };
}
