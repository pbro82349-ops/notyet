// Movement on the page (the 3D desk has its own file, scene.js).
// Everything here also works with no movement: people who ask for reduced motion see the end state right away.
const calm = matchMedia("(prefers-reduced-motion: reduce)");
export const still = () => calm.matches;

const span = (cls, text = "") => Object.assign(document.createElement("span"), { className: cls, textContent: text });

// Rolls a dollar amount like a counter: only the digits that changed move. delay is in seconds.
export function roll(box, text, { down = false, delay = 0 } = {}) {
  const old = box.dataset.shown;
  if (old === text) return;
  box.dataset.shown = text;
  const view = span("digits");
  view.setAttribute("aria-hidden", "true");
  // Screen readers get the plain number, not the separate digits.
  box.replaceChildren(span("sr", text), view);
  // While it waits, keep showing the old number.
  if (old !== undefined && delay && !still()) {
    const hold = span("hold", old), time = { duration: 1, delay: delay * 1000, fill: "both" };
    hold.setAttribute("aria-hidden", "true");
    box.append(hold);
    view.animate([{ opacity: 0 }, { opacity: 1 }], time);
    hold.animate([{ opacity: 1 }, { opacity: 0 }], time).finished.then(() => hold.remove(), () => {});
  }
  [...text].forEach((c, i) => {
    const spot = span("digit"), now = span("now", c), was = old?.[old.length - text.length + i];
    spot.append(now);
    view.append(spot);
    if (old === undefined || was === c || still()) return;
    const gone = span("was", was ?? ""), time = { duration: 620, delay: delay * 1000 + (text.length - i) * 55, easing: "cubic-bezier(.2,1.25,.4,1)", fill: "both" };
    spot.append(gone);
    const from = down ? "-105%" : "105%", to = down ? "105%" : "-105%";
    now.animate([{ transform: `translateY(${from})` }, { transform: "none" }], time);
    gone.animate([{ transform: "none" }, { transform: `translateY(${to})` }], time).finished.then(() => gone.remove(), () => {});
  });
}

// Tells you when something comes on screen, once.
export function onSight(node, go, threshold = .35) {
  if (still() || !("IntersectionObserver" in window)) return go();
  const eye = new IntersectionObserver(([e]) => { if (e.isIntersecting) { eye.disconnect(); go(); } }, { threshold });
  eye.observe(node);
}

// The sum that gets rubbed out. How far it has got depends only on how far you have scrolled.
export function rubOut(section, svg) {
  const path = svg.querySelector("#rub"), eraser = svg.querySelector("#eraser"), crumbs = svg.querySelector("#crumbs");
  const length = path.getTotalLength();
  path.style.strokeDasharray = `${length} ${length + 200}`;
  // Little bits of rubber, dropped along the way. The numbers are worked out so they land in the same place every time.
  const bits = Array.from({ length: 26 }, (_, i) => {
    const at = path.getPointAtLength(length * (i + 1) / 27), bit = document.createElementNS("http://www.w3.org/2000/svg", "path");
    const size = 3 + (i * 7 % 5);
    bit.setAttribute("d", `M0 0q${size} ${-size} ${size * 2.6} 0q${-size} ${size * .9} ${-size * 2.6} 0`);
    bit.setAttribute("transform", `translate(${at.x + (i * 37 % 50) - 25} ${402 + (i * 53 % 34)}) rotate(${i * 47 % 180})`);
    crumbs.append(bit);
    return bit;
  });
  const draw = t => {
    const at = path.getPointAtLength(length * t);
    // Dash moved past the start by 60 so the round end doesn't show before you begin.
    path.style.strokeDashoffset = length + 60 - (length + 60) * t;
    eraser.setAttribute("transform", `translate(${at.x} ${at.y}) rotate(${-14 + 7 * Math.sin(at.y / 40)})`);
    bits.forEach((b, i) => b.classList.toggle("on", t > (i + 1) / 27));
    svg.classList.toggle("done", t > .97);
  };
  if (still()) return draw(1);
  let waiting = false;
  const read = () => {
    waiting = false;
    const box = section.getBoundingClientRect(), high = innerHeight, spare = box.height - high;
    // A tall section stays pinned, so use the spare height. A short one uses its trip up the screen.
    const t = spare > high * .3 ? (-box.top - high * .04) / (spare * .86) : (high * .55 - box.top) / (high * .6);
    draw(Math.min(1, Math.max(0, t)));
  };
  const soon = () => { if (!waiting) { waiting = true; requestAnimationFrame(read); } };
  addEventListener("scroll", soon, { passive: true });
  addEventListener("resize", soon);
  read();
}

// Tears the old page off the calendar. fill() puts the new date on the page underneath.
export function tearOff(page, fill) {
  if (!page.children.length || still()) return fill();
  const old = page.cloneNode(true);
  old.removeAttribute("id");
  old.classList.add("torn");
  page.after(old);
  fill();
  old.animate([
    { transform: "none", opacity: 1 },
    { transform: "rotate(5deg) translateY(6%)", opacity: 1, offset: .3 },
    { transform: "translate(34%, 95%) rotate(32deg)", opacity: 0 },
  ], { duration: 720, easing: "cubic-bezier(.5,.05,.8,.5)" }).finished.then(() => old.remove(), () => old.remove());
}

// Connects the 3D desk. The page is already complete without it.
export async function openScene(play) {
  const canvas = document.getElementById("scene"), stage = document.getElementById("stage");
  try {
    const { createScene } = await import("./scene.js");
    const scene = await createScene({ canvas, reducedMotion: still() });
    window.__scene = { seek: scene.seek, duration: scene.duration }; // for filming, frame by frame
    let seen = true;
    const awake = () => scene.setActive(seen && !document.hidden);
    new IntersectionObserver(([e]) => { seen = e.isIntersecting; awake(); }).observe(stage);
    document.addEventListener("visibilitychange", awake);
    new ResizeObserver(() => scene.resize()).observe(stage);
    if (!still()) play.addEventListener("pointermove", e => {
      const box = stage.getBoundingClientRect();
      scene.setPointer((e.clientX - box.left) / box.width * 2 - 1, (e.clientY - box.top) / box.height * 2 - 1);
    }, { passive: true });
    stage.classList.add("live");
    return scene;
  } catch { return null; } // no 3D here, so the still picture stays
}
