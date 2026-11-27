import gsap from "gsap";

type Box = { x: number; y: number; w: number; h: number; cx: number; cy: number } | null;
type L = { el: HTMLElement; x: number; y: number; r: number; vx: number; vy: number; vr: number; fly: boolean; rest: number; hitAt: number };

/**
 * Chapter titles are made of loose letters. They drop into place with real gravity when the chapter
 * arrives, and anything fast enough (the cursor, or Basel walking past) knocks them flying.
 * They bounce on the title's baseline and spring home a moment later.
 */
export function initKinetic(reduced: boolean, basel: () => Box) {
  const heads = [...document.querySelectorAll<HTMLElement>("#work .sh h2, .film h2, .panel .sh h2")];
  if (!heads.length || reduced) return;
  const all: L[] = [];
  const groups = heads.map((h) => {
    const text = h.textContent || "";
    h.setAttribute("aria-label", text);
    h.classList.add("kin");
    h.innerHTML = text.split(" ").map((w) => `<span class="kw" aria-hidden="true">${[...w].map((c) => `<span class="kl">${c}</span>`).join("")}</span>`).join(" ");
    const ls = [...h.querySelectorAll<HTMLElement>(".kl")].map((el) => ({ el, x: 0, y: 0, r: 0, vx: 0, vy: 0, vr: 0, fly: false, rest: 0, hitAt: 0 }));
    all.push(...ls);
    return { h, ls, dropped: false };
  });

  const G = 2600, BOUNCE = 0.42;
  const paint = (l: L) => {
    const tilt = Math.max(-40, Math.min(40, l.vy * -0.02));
    l.el.style.transform = `translate3d(${l.x}px,${l.y}px,0) rotate(${l.r}deg) rotateX(${tilt}deg) rotateY(${Math.max(-50, Math.min(50, l.vx * 0.03))}deg)`;
  };
  const launch = (l: L, vx: number, vy: number) => {
    gsap.killTweensOf(l);
    l.vx = vx; l.vy = vy; l.vr = (Math.random() - 0.5) * 900 + vx * 0.4; l.fly = true; l.rest = 0; l.el.classList.add("hot");
    wake();
  };

  // entrance: each title rains down letter by letter the first time it's on screen
  const io = new IntersectionObserver((en) => en.forEach((e) => {
    const g = groups.find((q) => q.h === e.target);
    if (!g || g.dropped || !e.isIntersecting) return;
    g.dropped = true;
    g.ls.forEach((l, i) => { l.y = -260 - Math.random() * 380; l.r = (Math.random() - 0.5) * 120; paint(l); gsap.delayedCall(i * 0.035, () => launch(l, 0, 0)); });
  }), { threshold: 0.6 });
  groups.forEach((g) => { g.ls.forEach((l) => { l.y = -400; l.el.style.opacity = "0"; }); io.observe(g.h); });

  // the cursor kicks letters when it moves fast through them
  let px = 0, py = 0, pvx = 0, pvy = 0, pt = performance.now();
  addEventListener("pointermove", (e) => {
    const now = performance.now(), dt = Math.max(8, now - pt) / 1000;
    pvx = (e.clientX - px) / dt; pvy = (e.clientY - py) / dt; px = e.clientX; py = e.clientY; pt = now;
    const sp = Math.hypot(pvx, pvy);
    if (sp < 700) return;
    const t = (e.target as HTMLElement).closest<HTMLElement>(".kl");
    if (!t) return;
    const l = all.find((q) => q.el === t);
    if (l && now - l.hitAt > 300) { l.hitAt = now; launch(l, pvx * 0.5, Math.min(-500, pvy * 0.4 - 600)); }
  }, { passive: true });

  let running = false, last = 0;
  const wake = () => { if (!running) { running = true; last = performance.now(); gsap.ticker.add(tick); } };
  const home = (l: L) => {
    l.fly = false;
    gsap.to(l, { x: 0, y: 0, r: 0, duration: 0.9, ease: "elastic.out(1,0.55)", onUpdate: () => paint(l), onComplete: () => l.el.classList.remove("hot") });
  };

  // Basel bumps letters when his body overlaps a title
  let bCheck = 0;
  const baselHits = (now: number) => {
    const b = basel(); if (!b) return;
    groups.forEach((g) => {
      const hr = g.h.getBoundingClientRect();
      if (hr.bottom < b.y || hr.top > b.y + b.h || hr.right < b.x || hr.left > b.x + b.w) return;
      g.ls.forEach((l) => {
        const r = l.el.getBoundingClientRect();
        if (r.right < b.x || r.left > b.x + b.w || r.bottom < b.y || r.top > b.y + b.h || now - l.hitAt < 900) return;
        l.hitAt = now;
        const dir = r.left + r.width / 2 < b.cx ? -1 : 1;
        launch(l, dir * (500 + Math.random() * 500), -700 - Math.random() * 500);
      });
    });
  };
  setInterval(() => baselHits(performance.now()), 120);

  function tick() {
    const now = performance.now(), dt = Math.min(0.033, (now - last) / 1000); last = now;
    let any = false;
    for (const l of all) {
      if (!l.fly) continue;
      any = true;
      l.el.style.opacity = "1";
      l.vy += G * dt; l.x += l.vx * dt; l.y += l.vy * dt; l.r += l.vr * dt;
      if (l.y > 0) { // the baseline is the floor
        l.y = 0; l.vy *= -BOUNCE; l.vx *= 0.7; l.vr *= 0.6;
        if (Math.abs(l.vy) < 90) { l.vy = 0; l.rest += dt; }
      }
      l.vx *= 0.995;
      paint(l);
      if (l.vy === 0 && l.y === 0 && (Math.abs(l.vx) < 40 || l.rest > 0.25)) { if (l.x === 0 && Math.abs(l.r) < 1) { l.fly = false; l.r = 0; paint(l); l.el.classList.remove("hot"); } else home(l); }
    }
    bCheck++;
    if (!any) { running = false; gsap.ticker.remove(tick); }
  }
}
