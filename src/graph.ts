import gsap from "gsap";

/** An After Effects style panel: scroll scrubs the playhead, the ball follows the motion path on an editable bezier ease. */
export function initGraph(reduced: boolean) {
  const sec = document.getElementById("timeline");
  if (!sec) return;
  const $ = <T extends Element>(id: string) => document.getElementById(id) as unknown as T;
  const path = $<SVGPathElement>("aePath"), ball = $<SVGGElement>("aeBall"), ballIn = $<SVGGElement>("aeBallIn");
  const curve = $<SVGPathElement>("aeCurve"), l1 = $<SVGLineElement>("aeL1"), l2 = $<SVGLineElement>("aeL2");
  const h1 = $<SVGRectElement>("aeH1"), h2 = $<SVGRectElement>("aeH2"), gph = $<SVGLineElement>("aeGph"), dot = $<SVGCircleElement>("aeDot");
  const g = $<SVGSVGElement>("aeG"), ph = $<HTMLElement>("aePh"), tc = $<HTMLElement>("aeTc"), easeTxt = $<HTMLElement>("aeEase");
  const keys = [...sec.querySelectorAll<HTMLElement>(".ae-track b")];
  const len = path.getTotalLength();

  // motion-path ticks, like AE's spatial keyframe dots
  const ticks = $<SVGGElement>("aeTicks");
  const e = { x1: 0.7, y1: 0, x2: 0.2, y2: 1 };
  const bez = (a: number, b: number, s: number) => 3 * a * s * (1 - s) ** 2 + 3 * b * s * s * (1 - s) + s ** 3;
  const ease = (t: number) => { let lo = 0, hi = 1, s = t; for (let i = 0; i < 24; i++) { s = (lo + hi) / 2; if (bez(e.x1, e.x2, s) < t) lo = s; else hi = s; } return bez(e.y1, e.y2, s); };
  const drawTicks = () => {
    ticks.innerHTML = "";
    for (let i = 1; i < 24; i++) { const p = path.getPointAtLength(len * Math.min(1, Math.max(0, ease(i / 24)))); ticks.insertAdjacentHTML("beforeend", `<circle cx="${p.x}" cy="${p.y}" r="3" fill="rgba(255,255,255,.55)"/>`); }
  };

  // graph space: x 0..400 = time, y 200..0 = value
  const X = (v: number) => v * 400, Y = (v: number) => 200 - v * 200;
  const drawCurve = () => {
    curve.setAttribute("d", `M0 200 C ${X(e.x1)} ${Y(e.y1)}, ${X(e.x2)} ${Y(e.y2)}, 400 0`);
    l1.setAttribute("x1", "0"); l1.setAttribute("y1", "200"); l1.setAttribute("x2", String(X(e.x1))); l1.setAttribute("y2", String(Y(e.y1)));
    l2.setAttribute("x1", "400"); l2.setAttribute("y1", "0"); l2.setAttribute("x2", String(X(e.x2))); l2.setAttribute("y2", String(Y(e.y2)));
    h1.setAttribute("transform", `translate(${X(e.x1)} ${Y(e.y1)}) rotate(45) translate(-8 -8)`);
    h2.setAttribute("transform", `translate(${X(e.x2)} ${Y(e.y2)}) rotate(45) translate(-8 -8)`);
    easeTxt.textContent = `cubic-bezier(${[e.x1, e.y1, e.x2, e.y2].map((v) => v.toFixed(2).replace(/^(-?)0\./, "$1.")).join(", ")})`;
    drawTicks();
  };

  let t = 0, prevV = 0;
  const render = () => {
    const v = ease(t), p = path.getPointAtLength(len * Math.min(1, Math.max(0, v)));
    const sp = Math.abs(v - prevV); prevV = v;
    const sc = 1 + 0.35 * Math.sin(Math.PI * t); // the mid scale key
    const st = Math.min(0.35, sp * 6);
    ball.setAttribute("transform", `translate(${p.x} ${p.y})`);
    ballIn.setAttribute("transform", `rotate(${v * 360}) scale(${sc * (1 + st)} ${sc / (1 + st)})`);
    ph.style.left = `calc(var(--lab) + ${t} * (100% - var(--lab) - 24px))`;
    gph.setAttribute("x1", String(X(t))); gph.setAttribute("x2", String(X(t)));
    dot.setAttribute("cx", String(X(t))); dot.setAttribute("cy", String(Y(v)));
    const f = Math.round(t * 24); tc.textContent = `0:00:00:${String(f).padStart(2, "0")}`;
    keys.forEach((k) => k.classList.toggle("on", parseFloat(k.style.left) / 100 <= t + 0.001));
  };

  // drag the handles
  const toGraph = (ev: PointerEvent) => { const pt = g.createSVGPoint(); pt.x = ev.clientX; pt.y = ev.clientY; const q = pt.matrixTransform(g.getScreenCTM()!.inverse()); return { x: Math.min(1, Math.max(0, q.x / 400)), y: Math.min(1.4, Math.max(-0.4, (200 - q.y) / 200)) }; };
  ([[h1, "1"], [h2, "2"]] as [SVGRectElement, string][]).forEach(([h, n]) => {
    h.addEventListener("pointerdown", (ev) => {
      ev.preventDefault(); h.setPointerCapture(ev.pointerId);
      const move = (m: PointerEvent) => { const q = toGraph(m); if (n === "1") { e.x1 = q.x; e.y1 = q.y; } else { e.x2 = q.x; e.y2 = q.y; } drawCurve(); render(); };
      const up = () => { h.removeEventListener("pointermove", move as EventListener); h.removeEventListener("pointerup", up); };
      h.addEventListener("pointermove", move as EventListener); h.addEventListener("pointerup", up);
    });
  });

  drawCurve();
  if (reduced) { t = 1; render(); return; }
  render();
  gsap.timeline({ scrollTrigger: { trigger: sec, start: "top top", end: "+=180%", pin: true, scrub: 0.6, onUpdate: (s) => { t = Math.min(1, Math.max(0, (s.progress - 0.08) / 0.84)); render(); } } })
    .fromTo(sec.querySelectorAll(".ae > *"), { y: 50, opacity: 0 }, { y: 0, opacity: 1, stagger: 0.04, duration: 0.1 }, 0)
    .to({}, { duration: 1 });
}
