/** One number drives the whole day: T goes 0 (morning) to 4 (night) as the page scrolls. */
import ScrollTrigger from "gsap/ScrollTrigger";

export const day = { T: 0, shown: 0, name: "Morning" };

const SKY = [["#8EC5FF", "#FFE3C7"], ["#6FB1FF", "#DCEBFF"], ["#7FA8F0", "#FFD9B0"], ["#6C5CC4", "#FF9A6B"], ["#0E1440", "#2B2472"]];
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mix = (a: string, b: string, t: number) => { const A = hex(a), B = hex(b); return `rgb(${A.map((v, i) => Math.round(lerp(v, B[i], t))).join(",")})`; };
const tcode = (f: number) => { const fr = f % 24, s = Math.floor(f / 24) % 60, m = Math.floor(f / 1440) % 60; return ["00", m, s, fr].map((n) => String(n).padStart(2, "0")).join(":"); };

export function initSky() {
  const anchors = [...document.querySelectorAll<HTMLElement>(".anchor")];
  let AP: { y: number; v: number; n: string }[] = [];
  const measure = () => { AP = anchors.map((a) => ({ y: a.getBoundingClientRect().top + scrollY, v: parseFloat(a.dataset.state!), n: a.dataset.name! })); };
  measure();
  addEventListener("load", measure);
  addEventListener("resize", measure);
  ScrollTrigger.addEventListener("refresh", measure);

  const target = (): [number, string] => {
    const y = scrollY + innerHeight * 0.5;
    if (!AP.length) return [0, "Morning"];
    if (y <= AP[0].y) return [AP[0].v, AP[0].n];
    for (let i = 0; i < AP.length - 1; i++) if (y >= AP[i].y && y < AP[i + 1].y) return [lerp(AP[i].v, AP[i + 1].v, (y - AP[i].y) / (AP[i + 1].y - AP[i].y)), AP[i].n];
    const l = AP[AP.length - 1];
    return [l.v, l.n];
  };

  const sky = document.getElementById("sky")!, sun = document.getElementById("sun")!;
  const clouds = [...document.querySelectorAll<HTMLElement>(".cloud")];
  const paint = (t: number) => {
    const i = Math.min(3, Math.floor(t)), f = t - i;
    sky.style.setProperty("--skyT", mix(SKY[i][0], SKY[i + 1][0], f));
    sky.style.setProperty("--skyB", mix(SKY[i][1], SKY[i + 1][1], f));
    document.body.style.background = mix(SKY[i][1], SKY[i + 1][1], f);
    sun.style.top = lerp(20, 96, smooth(0, 3.6, t)) + "%";
    sun.style.opacity = String(1 - smooth(3.3, 3.8, t));
    clouds.forEach((c) => (c.style.opacity = String(0.85 * (1 - smooth(3, 3.8, t)))));
  };

  // the timeline scrubber at the bottom of the screen
  const strack = document.getElementById("strack")!, sph = document.getElementById("sph")!, stc = document.getElementById("stc")!, snm = document.getElementById("snm")!;
  const placeKeys = () => {
    strack.querySelectorAll("i").forEach((n) => n.remove());
    const max = document.documentElement.scrollHeight - innerHeight;
    AP.forEach((a) => { const k = document.createElement("i"); k.style.left = clamp(((a.y - innerHeight * 0.5) / max) * 100, 0, 100) + "%"; strack.appendChild(k); });
  };
  setTimeout(placeKeys, 2500);
  addEventListener("resize", () => setTimeout(placeKeys, 300));

  const loop = () => {
    const [t, n] = target();
    day.T = t; day.name = n;
    day.shown += (t - day.shown) * 0.08;
    paint(day.shown);
    const max = document.documentElement.scrollHeight - innerHeight, p = max > 0 ? scrollY / max : 0;
    sph.style.left = p * 100 + "%";
    stc.textContent = tcode(Math.round(p * 90 * 24));
    if (snm.textContent !== n) snm.textContent = n;
    requestAnimationFrame(loop);
  };
  loop();
}
