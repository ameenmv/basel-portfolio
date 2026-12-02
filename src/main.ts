import "./style.css";
import gsap from "gsap";
import ScrollTrigger from "gsap/ScrollTrigger";
import Lenis from "lenis";
import { initSky } from "./sky";
import { createShapes } from "./three/shapes";
import { createAvatar } from "./three/avatar";
import { initPlayer } from "./player";

gsap.registerPlugin(ScrollTrigger);
if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).ScrollTrigger = ScrollTrigger;
const RM = matchMedia("(prefers-reduced-motion: reduce)").matches;
const FINE = matchMedia("(hover:hover) and (pointer:fine)").matches;
const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector(s) as T;
const $$ = <T extends Element = HTMLElement>(s: string) => [...document.querySelectorAll(s)] as T[];
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/* split text into masked words */
function splitWords(el: HTMLElement) {
  const wrap = (t: string) => t.split(/(\s+)/).map((p) => (!p ? "" : /^\s+$/.test(p) ? " " : `<span class="word"><span>${p}</span></span>`)).join("");
  el.innerHTML = [...el.childNodes].map((n) => (n.nodeType === 3 ? wrap(n.textContent || "") : (() => { const e = n as HTMLElement; e.innerHTML = wrap(e.textContent || ""); return e.outerHTML; })())).join("");
  return $$<HTMLElement>(`#${el.id || (el.id = "w" + Math.random().toString(36).slice(2))} .word > span`);
}

/* ---------- smooth scroll ---------- */
let lenis: Lenis | null = null;
if (!RM) {
  lenis = new Lenis({ lerp: 0.09, wheelMultiplier: 1, touchMultiplier: 1.4, autoRaf: false });
  lenis.on("scroll", ScrollTrigger.update);
  gsap.ticker.add((t) => lenis!.raf(t * 1000));
  gsap.ticker.lagSmoothing(0);
  $$<HTMLAnchorElement>('a[href^="#"]').forEach((a) => a.addEventListener("click", (e) => {
    const id = a.getAttribute("href")!;
    const t = id === "#top" ? 0 : $(id);
    if (t !== null) { e.preventDefault(); lenis!.scrollTo(t as HTMLElement | number, { duration: 2.2 }); }
  }));
}

/* ---------- 3D ---------- */
const cur = $("#cur"), curLbl = cur.querySelector("span")!;
const setCur = (on: boolean, label = "Squish") => { if (!FINE) return; if (on) { curLbl.textContent = label; cur.classList.add("big"); } else if (!document.querySelector("[data-cur]:hover")) cur.classList.remove("big"); };
window.addEventListener("basel-hover", (e) => setCur((e as CustomEvent<boolean>).detail, "Click me"));
try { createShapes($("#gl") as HTMLCanvasElement, RM, (on) => setCur(on)); } catch (e) { console.warn("Shapes unavailable", e); }
const avatar = createAvatar($("#avatar") as HTMLCanvasElement, RM);
initSky();

/* ---------- preloader ---------- */
const loader = $("#loader");
function intro() {
  if (RM) { loader.remove(); avatar.intro(); return; }
  document.body.classList.add("loading"); lenis?.stop();
  const o = { v: 0 }, num = $("#lnum"), lfr = $("#lfr");
  const tl = gsap.timeline({ onComplete: () => { loader.remove(); document.body.classList.remove("loading"); lenis?.start(); ScrollTrigger.refresh(); } });
  tl.to(o, { v: 100, duration: 1.6, ease: "power2.inOut", onUpdate: () => { const s = String(Math.round(o.v)).padStart(3, "0"); num.textContent = s; lfr.textContent = s; } })
    .add(() => { avatar.ready.then(() => {}); })
    .to(".loader .cnt", { yPercent: -40, opacity: 0, duration: 0.5, ease: "power3.in" })
    .to(".loader .h1", { yPercent: -100, duration: 1, ease: "expo.inOut" }, "-=.1")
    .to(".loader .h2", { yPercent: 100, duration: 1, ease: "expo.inOut" }, "<")
    .add(() => avatar.intro(), "-=.4")
    .from("h1 .line > span", { yPercent: 115, rotate: 4, duration: 1.4, ease: "expo.out", stagger: 0.1 }, "-=.55")
    .fromTo(".hello,.lede,.hero .btns,.hint,.cue,.badge,.top .inner > *", { y: 26, opacity: 0 }, { y: 0, opacity: 1, duration: 1, ease: "expo.out", stagger: 0.07, immediateRender: false }, "-=1.1");
}
// wait for the character so he can land right when the curtain opens
Promise.race([avatar.ready, new Promise((r) => setTimeout(r, 4000))]).then(intro);

/* ---------- rotating word ---------- */
const rot = $$<HTMLElement>("#rot span:not(.sz)"); let ri = 0;
rot.forEach((s, i) => (s.style.opacity = i ? "0" : "1"));
if (!RM) setInterval(() => {
  const a = rot[ri], b = rot[(ri + 1) % rot.length]; ri = (ri + 1) % rot.length;
  gsap.to(a, { yPercent: -100, opacity: 0, duration: 0.55, ease: "power3.in" });
  gsap.fromTo(b, { yPercent: 100, opacity: 0, rotate: 8 }, { yPercent: 0, opacity: 1, rotate: 0, duration: 1, ease: "elastic.out(1,.55)", delay: 0.4 });
}, 2400);

/* ---------- story: the neop logo as an image sequence on a canvas ----------
   Seeking a <video> on every scroll tick stutters, so the 126 frames are stills. The canvas eases toward the
   scroll position every animation frame and blends the two nearest frames, so motion stays smooth between them. */
const slogo = $("#slogo") as HTMLCanvasElement, sctx = slogo.getContext("2d")!;
const LOGO_FRAMES = 105; // the motion settles on frame 105; the source holds still after that
const frames: HTMLImageElement[] = [];
const loadFrames = () => { for (let i = 1; i <= LOGO_FRAMES; i++) { const im = new Image(); im.decoding = "async"; im.src = `/video/neop/${String(i).padStart(4, "0")}.webp`; frames.push(im); } };
const ok = (im?: HTMLImageElement) => !!im && im.complete && im.naturalWidth > 0;
let logoTarget = 0, logoShown = -1;
const drawLogo = (f: number) => {
  const a = Math.floor(f), b = Math.min(LOGO_FRAMES - 1, a + 1), k = f - a;
  let A = a; while (A > 0 && !ok(frames[A])) A--; // fall back to the nearest frame that has loaded
  if (!ok(frames[A])) return;
  sctx.globalAlpha = 1; sctx.drawImage(frames[A], 0, 0, slogo.width, slogo.height);
  if (k > 0.01 && A === a && ok(frames[b])) { sctx.globalAlpha = k; sctx.drawImage(frames[b], 0, 0, slogo.width, slogo.height); sctx.globalAlpha = 1; }
};
const logoAt = (f: number) => { logoTarget = Math.min(LOGO_FRAMES - 1, Math.max(0, f)); $("#sfr").textContent = String(Math.round(logoTarget) + 1).padStart(4, "0"); };
gsap.ticker.add(() => {
  const d = logoTarget - (logoShown < 0 ? logoTarget : logoShown);
  const next = Math.abs(d) < 0.01 ? logoTarget : (logoShown < 0 ? logoTarget : logoShown) + d * 0.22;
  if (next !== logoShown || frames.length && !ok(frames[Math.floor(next)])) { logoShown = next; drawLogo(next); }
});
loadFrames();
frames[0].onload = () => drawLogo(Math.max(0, logoShown));
if (RM) logoAt(LOGO_FRAMES - 1);
const slines = $$<HTMLElement>(".sline").map(splitWords);

/* ---------- scroll choreography ---------- */
if (!RM) {
  gsap.timeline({ scrollTrigger: { trigger: ".hero", start: "top top", end: "+=140%", pin: true, scrub: 1 } })
    .to(".hero h1", { scale: 1.18, yPercent: -8, ease: "none" }, 0)
    .fromTo(".hello,.lede,.hero .btns,.hint,.cue,.badge", { y: 0, opacity: 1 }, { y: -60, opacity: 0, stagger: 0.03, ease: "power2.in", immediateRender: false }, 0)
    .fromTo("#iris", { clipPath: "circle(0% at 72% 50%)" }, { clipPath: "circle(150% at 72% 50%)", ease: "power3.in", duration: 0.8 }, 0.25)
    .from("#iris .chap", { opacity: 0, y: 20, duration: 0.2 }, 0.8);

  slines.forEach((w, i) => i && gsap.set(w, { yPercent: 110, opacity: 0 }));
  const lf = { f: 0 };
  gsap.timeline({ scrollTrigger: { trigger: ".story", start: "top top", end: "+=170%", pin: true, scrub: true } })
    .fromTo(".reelbox", { scale: 0.86, rotate: -3 }, { scale: 1, rotate: 0, duration: 0.6, ease: "power2.out" }, 0)
    .to(lf, { f: LOGO_FRAMES - 1, duration: 4.4, ease: "none", onUpdate: () => logoAt(lf.f) }, 0.3)
    .to(slines[0], { yPercent: -110, opacity: 0, stagger: 0.03, duration: 0.6, ease: "power3.in" }, 1.2)
    .to(slines[1], { yPercent: 0, opacity: 1, stagger: 0.03, duration: 0.6, ease: "power3.out" }, 1.7)
    .to(slines[1], { yPercent: -110, opacity: 0, stagger: 0.03, duration: 0.6, ease: "power3.in" }, 3.4)
    .to(slines[2], { yPercent: 0, opacity: 1, stagger: 0.05, duration: 0.8, ease: "back.out(2)" }, 3.9)
    .to(".story", { clipPath: "inset(7% 5% 7% 5% round 48px)", duration: 0.8, ease: "power2.inOut" }, 5.2)
    .to(".story .inner", { scale: 0.92, duration: 0.8, ease: "power2.inOut" }, 5.2);

  const say = $("#say");
  say.innerHTML = (say.textContent || "").split(" ").map((w) => `<span class="w">${w}</span>`).join(" ");
  const ws = $$<HTMLElement>("#say .w");
  ScrollTrigger.create({ trigger: say, start: "top 80%", end: "bottom 40%", scrub: true, onUpdate: (s) => { const n = s.progress * ws.length; ws.forEach((w, i) => (w.style.opacity = String(clamp(0.2 + (n - i) * 0.8, 0.2, 1)))); } });

  const mq = $("#mqtr"); let mx = 0, vel = 0;
  gsap.ticker.add(() => { mx -= 1 + vel; const half = mq.scrollWidth / 2; if (mx <= -half) mx += half; if (mx > 0) mx -= half; mq.style.transform = `translateX(${mx}px)`; vel *= 0.92; });
  ScrollTrigger.create({ onUpdate: (s) => { vel = clamp(Math.abs(s.getVelocity()) / 300, 0, 14); } });

  $$<HTMLElement>(".sh h2,.film h2").forEach((h) => gsap.from(splitWords(h), { yPercent: 110, rotate: 5, stagger: 0.06, duration: 1.2, ease: "expo.out", scrollTrigger: { trigger: h, start: "top 88%" } }));

  const cards = $$<HTMLElement>(".card");
  // the card underneath shrinks as the next one arrives, and only dims once it is mostly covered
  cards.forEach((c, i) => {
    if (i === cards.length - 1) return;
    gsap.to(c, { scale: 0.92, ease: "none", scrollTrigger: { trigger: cards[i + 1], start: "top 85%", end: "top 15%", scrub: true } });
    gsap.fromTo(c, { "--dim": 0 }, { "--dim": 0.35, ease: "none", scrollTrigger: { trigger: cards[i + 1], start: "top 40%", end: "top 12%", scrub: true } });
  });
  cards.forEach((c) => gsap.from(c.querySelectorAll("h3, .txt p, .tags span"), { y: 40, opacity: 0, stagger: 0.06, duration: 1, ease: "expo.out", scrollTrigger: { trigger: c, start: "top 70%" } }));

  const reelx = $("#reelx"), ffr = $("#ffr");
  gsap.to(reelx, { x: () => -(reelx.scrollWidth - innerWidth), ease: "none", scrollTrigger: { trigger: ".film", start: "top top", end: () => "+=" + (reelx.scrollWidth - innerWidth) * 1.1, pin: true, scrub: 1, invalidateOnRefresh: true, onUpdate: (s) => (ffr.textContent = String(Math.round(s.progress * 119) + 1).padStart(3, "0") + " / 120") } });
  $$<HTMLElement>(".fcell").forEach((c, i) => gsap.fromTo(c, { rotate: i % 2 ? 3 : -3 }, { rotate: i % 2 ? -3 : 3, ease: "none", scrollTrigger: { trigger: ".film", start: "top top", end: "+=200%", scrub: true } }));

  gsap.to(".film .band,.film .head", { yPercent: 30, scale: 0.94, opacity: 0.4, ease: "none", scrollTrigger: { trigger: ".panel", start: "top bottom", end: "top top", scrub: true } });
  $$<HTMLElement>(".tile").forEach((t, i) => gsap.from(t, { y: 80, rotate: i % 2 ? 3 : -3, opacity: 0, duration: 1.1, ease: "expo.out", scrollTrigger: { trigger: t, start: "top 92%" } }));

  gsap.fromTo(".night", { clipPath: "circle(6% at 50% 12%)" }, { clipPath: "circle(150% at 50% 12%)", ease: "power2.in", scrollTrigger: { trigger: ".night", start: "top 95%", end: "top 5%", scrub: true } });
  gsap.from(".night .moonbig", { scale: 0.4, ease: "none", scrollTrigger: { trigger: ".night", start: "top bottom", end: "top top", scrub: true } });
  // the keyframes join into a constellation (a B) as the night comes in
  // a B drawn like an After Effects motion path: keyframes with bezier handles, a glowing gradient stroke
  // with a comet at its tip. It floats fixed from the night to the door and is built by the scroll.
  const cEl = $(".constel"); document.body.appendChild(cEl);
  const cMain = cEl.querySelector<SVGPathElement>(".cpath:not(.glow)")!, cLen = cMain.getTotalLength();
  const comet = cEl.querySelector<SVGCircleElement>(".comet")!;
  const placeComet = (t: number) => { const pt = cMain.getPointAtLength(cLen * Math.min(1, Math.max(0, t))); comet.setAttribute("cx", String(pt.x)); comet.setAttribute("cy", String(pt.y)); };
  const nodes = cEl.querySelectorAll(".kf:not(.far)");
  gsap.set(nodes, { scale: 0, transformOrigin: "50% 50%" });
  const draw = { t: 0 };
  let loop: gsap.core.Tween | null = null;
  const loopOn = (on: boolean) => {
    if (on && !loop) {
      gsap.fromTo(".constel .cpulse", { strokeDashoffset: 0.07, opacity: 1 }, { strokeDashoffset: -1, opacity: 0.2, duration: 1.4, ease: "power2.inOut" });
      gsap.fromTo(nodes, { scale: 1 }, { scale: 1.6, duration: 0.25, yoyo: true, repeat: 1, stagger: 0.06, transformOrigin: "50% 50%" });
      const c = { t: 0 };
      loop = gsap.to(c, { t: 1, duration: 4.5, ease: "none", repeat: -1, onUpdate: () => placeComet(c.t) });
    } else if (!on && loop) { loop.kill(); loop = null; gsap.set(".constel .cpulse", { opacity: 0 }); }
  };
  gsap.timeline({ scrollTrigger: { trigger: ".night", start: "top 20%", endTrigger: ".portal", end: "top top", scrub: 0.6,
      onUpdate: (st) => loopOn(st.progress > 0.97) } })
    .fromTo(cEl, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.06 }, 0)
    .from(".constel .cfar", { opacity: 0, duration: 0.1 }, 0.02)
    .to(nodes, { scale: 1, stagger: 0.04, duration: 0.08, ease: "back.out(4)" }, 0.05)
    .to(".constel .hd", { opacity: 1, stagger: 0.04, duration: 0.08 }, 0.15)
    .to(".constel .comet", { opacity: 1, duration: 0.04 }, 0.24)
    .to(".constel .cpath", { strokeDashoffset: 0, duration: 0.66, ease: "none" }, 0.26)
    .to(draw, { t: 1, duration: 0.66, ease: "none", onUpdate: () => { if (!loop) placeComet(draw.t); } }, 0.26);
  placeComet(0);
  // the far stars drift a little with the pointer, for depth
  addEventListener("pointermove", (e) => { gsap.to(".constel .cfar", { x: (e.clientX / innerWidth - 0.5) * -6, y: (e.clientY / innerHeight - 0.5) * -6, duration: 1.2, ease: "power2.out" }); }, { passive: true });
  ScrollTrigger.create({ trigger: ".portal", start: "top top", end: "+=60%", scrub: true, animation: gsap.fromTo(cEl, { scale: 1, opacity: 1 }, { scale: 0.6, opacity: 0, ease: "power1.in", immediateRender: false }) });
  gsap.from(splitWords($("#nh")), { yPercent: 110, stagger: 0.05, duration: 1.2, ease: "expo.out", scrollTrigger: { trigger: "#nh", start: "top 85%" } });
  gsap.fromTo(".giant span", { yPercent: 100, rotate: 12 }, { yPercent: 0, rotate: 0, stagger: 0.07, duration: 1.4, ease: "elastic.out(1,.5)", scrollTrigger: { trigger: ".giant", start: "top 95%", toggleActions: "play none none none", invalidateOnRefresh: true } });
} else {
  $(".night").style.clipPath = "none";
  gsap.set(".constel .cpath", { strokeDashoffset: 0 }); gsap.set(".constel .hd", { opacity: 1 });
  $("#iris").style.display = "none";
}

/* ---------- exit portal: the door opens and the camera flies through the light ---------- */
{
  const scene = $(".pt-scene");
  const cover = () => { const r = scene.getBoundingClientRect(), w = r.width / ((gsap.getProperty(scene, "scale") as number) || 1); return Math.max(innerWidth / (w * 0.8), innerHeight / (w / 0.62 * 0.8)) * 1.6; };
  if (RM) gsap.set(".pt-end", { opacity: 1, visibility: "visible", backgroundColor: "#FFD45C" });
  else gsap.timeline({ scrollTrigger: { trigger: ".portal", start: "top top", end: "+=200%", pin: true, scrub: 0.8, invalidateOnRefresh: true } })
    .to(".pt-door", { rotateY: -112, duration: 1, ease: "power2.inOut" }, 0)
    .to(".pt-spill", { opacity: 1, duration: 0.8 }, 0.2)
    .to(".pt-light", { boxShadow: "0 0 160px 50px rgba(255,200,90,.55)", duration: 0.8 }, 0.2)
    .to(".pt-cap", { opacity: 0, y: 20, duration: 0.4 }, 0.3)
    .to(scene, { scale: cover, duration: 1.3, ease: "expo.in" }, 1)
    .to(".pt-end", { autoAlpha: 1, backgroundColor: "#FFD45C", duration: 0.2 }, 2.2)
    .fromTo(".pt-end > *:not(.foot)", { y: 60, opacity: 0 }, { y: 0, opacity: 1, stagger: 0.08, duration: 0.5, ease: "expo.out" }, 2.25);
}

// created after the pins so their positions include the pin spacing
/* ---------- where Basel stands in each chapter ---------- */
const spots: [string, Parameters<typeof avatar.goTo>[0]][] = [[".hero", "hero"], [".story", "story"], ["#about", "craft"], ["#work", "work"], [".film", "frames"], [".panel", "more"], [".night", "night"]];
// the active chapter is the last one whose start has been passed (pinned sections make element heights useless here)
const zones = spots.map(([sel, key]) => ({ key, st: ScrollTrigger.create({ trigger: sel, refreshPriority: -1, start: "top 55%", end: "bottom 45%" }) }));
const pickZone = () => { const y = scrollY; let k: (typeof zones)[number]["key"] = "hero"; zones.forEach((z) => { if (y >= z.st.start) k = z.key; }); avatar.goTo(k); };
ScrollTrigger.create({ onUpdate: pickZone });
setInterval(pickZone, 250); // self-correct after jumps, fast flings and anchor links
ScrollTrigger.addEventListener("refresh", () => requestAnimationFrame(pickZone));
ScrollTrigger.create({ trigger: "#nh", refreshPriority: -1, start: "top 70%", onEnter: () => avatar.wake() });

initPlayer(lenis, RM);

/* ---------- magnetic buttons + cursor ---------- */
if (FINE && !RM) {
  $$<HTMLElement>(".mag").forEach((b) => {
    const inner = b.querySelectorAll<HTMLElement>(".t,.play");
    b.addEventListener("pointermove", (e) => { const r = b.getBoundingClientRect(); const x = e.clientX - r.left - r.width / 2, y = e.clientY - r.top - r.height / 2; gsap.to(b, { x: x * 0.25, y: y * 0.35, duration: 0.4 }); gsap.to(inner, { x: x * 0.12, y: y * 0.12, duration: 0.4 }); });
    b.addEventListener("pointerleave", () => { gsap.to([b, ...inner], { x: 0, y: 0, duration: 0.9, ease: "elastic.out(1.2,.4)" }); });
  });
  let cx = -100, cy = -100, tx = -100, ty = -100;
  addEventListener("pointermove", (e) => { tx = e.clientX; ty = e.clientY; });
  gsap.ticker.add(() => { cx += (tx - cx) * 0.2; cy += (ty - cy) * 0.2; cur.style.transform = `translate(${cx}px,${cy}px)`; });
  $$<HTMLElement>("[data-cur]").forEach((el) => { el.addEventListener("pointerenter", () => setCur(true, el.dataset.cur)); el.addEventListener("pointerleave", () => cur.classList.remove("big")); });
}

/* ---------- local time ---------- */
const ck = $("#clock");
const upd = () => { ck.textContent = new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Cairo", hour: "2-digit", minute: "2-digit" }).format(new Date()); };
upd(); setInterval(upd, 20000);
