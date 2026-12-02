import * as THREE from "three";
import gsap from "gsap";
import { day, smooth } from "../sky";

/** The squishy shapes that float in the sky and rearrange themselves for each chapter. */
const lerp = THREE.MathUtils.lerp;
const clamp = THREE.MathUtils.clamp;
const ez = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

export function createShapes(canvas: HTMLCanvasElement, reduced: boolean, onHover: (on: boolean) => void) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.25));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
  cam.position.set(0, 0, 12);
  const hemi = new THREE.HemisphereLight(0xffffff, 0x6a4a7a, 1.6); scene.add(hemi);
  const key = new THREE.DirectionalLight(0xfff1dd, 2.6); key.position.set(5, 6, 7); scene.add(key);
  const fill = new THREE.DirectionalLight(0x9cc4ff, 0.7); fill.position.set(-6, -2, 4); scene.add(fill);
  const rim = new THREE.PointLight(0xff8fb8, 30, 30, 1.5); rim.position.set(-4, 3, -4); scene.add(rim);
  const mat = (c: number) => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.15, emissive: new THREE.Color(c), emissiveIntensity: 0 });

  const defs: [THREE.BufferGeometry, number, [number, number, number]?][] = [
    [new THREE.CylinderGeometry(0.8, 0.8, 0.42, 3, 1), 0xff7a3d, [Math.PI / 2, 0, -Math.PI / 2]],
    [new THREE.TorusGeometry(0.7, 0.3, 40, 100), 0x5ea8ff],
    [new THREE.SphereGeometry(0.72, 64, 64), 0xffd45c],
    [new THREE.CapsuleGeometry(0.42, 0.9, 12, 32), 0xff8fb8],
    [new THREE.IcosahedronGeometry(0.78, 0), 0x5fd6a8],
    [new THREE.ConeGeometry(0.66, 1.25, 64), 0x7a6cff],
    [new THREE.TorusKnotGeometry(0.44, 0.16, 180, 28), 0xff7a3d],
    [new THREE.TorusGeometry(0.62, 0.24, 32, 80, Math.PI), 0xffd45c],
    [new THREE.SphereGeometry(0.5, 48, 48), 0xff8fb8],
    [new THREE.SphereGeometry(0.5, 48, 48), 0x5ea8ff],
  ];
  const objs = defs.map(([g, c, r0]) => {
    const m = new THREE.Mesh(g, mat(c));
    if (r0) m.rotation.set(...r0);
    const grp = new THREE.Group(); grp.add(m); scene.add(grp);
    return { grp, m, spin: new THREE.Vector3((Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 0.8, (Math.random() - 0.5) * 0.4), ph: Math.random() * 6.28, off: new THREE.Vector2(), vel: new THREE.Vector2(), pop: { v: 0 } };
  });

  const sg = new THREE.BufferGeometry(), N = 700, pos = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) { pos[i * 3] = (Math.random() - 0.5) * 60; pos[i * 3 + 1] = (Math.random() - 0.5) * 36; pos[i * 3 + 2] = -18 - Math.random() * 10; }
  sg.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 0.09, transparent: true, opacity: 0, depthWrite: false }));
  scene.add(stars);

  type S = [number, number, number, number][];
  const S0: S = [[3.2, 0.5, 1, 1.4], [4.9, 2, -1, 1.1], [2.1, -1.7, 0, 1], [5.3, -1.3, 0.5, 1], [1.4, 2, -1.5, 0.85], [3.9, -2.7, -0.5, 0.85], [2.6, 2.9, -2, 0.75], [5.9, 0.4, -2, 0.95], [0.9, 0.2, 1.6, 0.45], [4.5, 0, 2.6, 0.35]];
  const S1: S = [[-5.6, 2.5, -2, 0.75], [5.7, 2.6, -3, 0.65], [-5.9, -2.4, -1, 0.75], [5.5, -2.5, -1, 0.75], [-3.4, 3.6, -4, 0.55], [3, -3.7, -3, 0.55], [0, 4, -5, 0.5], [6.6, 0, -4, 0.6], [-6.6, 0, -2, 0.45], [-2, -3.9, -2, 0.45]];
  const S2: S = S1.map(([x, y, z, s]) => [x * 1.2, y * 1.15, z - 3, s * 0.85]);
  const S3: S = S0.map((_, i) => { const u = i / 9; return [-6 + 12 * ez(u), 2.9 - Math.sin(u * Math.PI) * 0.6, -2, 0.55]; });
  const S4: S = S0.map((_, i) => { const a = (i / 10) * Math.PI * 2 + Math.PI / 2; return [Math.cos(a) * 4.6, 0.4 + Math.sin(a) * 2.8, -2.5, 0.62]; });
  const STATES = [S0, S1, S2, S3, S4];

  let W = 1, H = 1, aspect = 1, halfH = 1, halfW = 1;
  const size = () => { W = innerWidth; H = innerHeight; aspect = W / H; renderer.setSize(W, H, false); cam.aspect = aspect; cam.updateProjectionMatrix(); halfH = Math.tan((cam.fov * Math.PI) / 360) * 12; halfW = halfH * aspect; };
  size(); addEventListener("resize", size);

  const mouse = new THREE.Vector2(99, 99), ndc = new THREE.Vector2(9, 9);
  addEventListener("pointermove", (e) => { ndc.set((e.clientX / W) * 2 - 1, -(e.clientY / H) * 2 + 1); mouse.set(ndc.x * halfW, ndc.y * halfH); });
  const ray = new THREE.Raycaster();
  const hit = () => { ray.setFromCamera(ndc, cam); const h = ray.intersectObjects(objs.map((o) => o.m), false)[0]; return h && objs.find((o) => o.m === h.object); };
  const free = () => { const el = document.elementFromPoint(((ndc.x + 1) / 2) * W, ((1 - ndc.y) / 2) * H); return !document.body.classList.contains("pl-open") && (!el || !el.closest(".story,.card,.panel,.night,.band,.mq,a,button,.loader,.vplayer")); };
  addEventListener("pointerdown", (e) => {
    if ((e.target as HTMLElement).closest("a,button")) return;
    ndc.set((e.clientX / W) * 2 - 1, -(e.clientY / H) * 2 + 1);
    if (!free()) return;
    const o = hit(); if (!o) return;
    gsap.killTweensOf(o.pop);
    gsap.fromTo(o.pop, { v: -0.38 }, { v: 0, duration: 1.5, ease: "elastic.out(1.2,0.3)" });
    o.vel.add(new THREE.Vector2((Math.random() - 0.5) * 0.7, 0.55)); o.spin.multiplyScalar(-1.6);
  });

  const pose = (state: number, i: number) => {
    const f = clamp(Math.floor(state), 0, 3), k = ez(clamp(state - f, 0, 1)), a = STATES[f][i], b = STATES[f + 1][i];
    let x = lerp(a[0], b[0], k), y = lerp(a[1], b[1], k); const z = lerp(a[2], b[2], k); let s = lerp(a[3], b[3], k);
    const nar = clamp(aspect / 1.75, 0.42, 1);
    if (nar < 1) { x *= nar * 1.15; if (state < 0.7) { x = x * 0.9 - 0.6; y = y * 0.7 + 2.3; s *= 0.85; } s *= 0.62 + 0.38 * nar; }
    return [x, y, z, s];
  };

  let cur = 0, clock = 0, last = performance.now(), n = 0, hovering = false;
  const tmp = new THREE.Vector3();
  // skip rendering while an opaque chapter fills the screen (story, cards panel, night)
  const covers = [...document.querySelectorAll<HTMLElement>(".story,.panel,.night,.portal")];
  let covered = false;
  const frame = (now: number) => {
    requestAnimationFrame(frame);
    if (n % 8 === 0) covered = covers.some((el) => { const r = el.getBoundingClientRect(); return r.top <= 0 && r.bottom >= innerHeight; });
    if (covered) { n++; last = now; return; }
    const dt = Math.min(0.05, (now - last) / 1000); last = now; clock += dt; n++;
    const target = Number.isFinite(day.T) ? clamp(day.T, 0, 4) : 0;
    cur += (target - cur) * Math.min(1, dt * 3);
    if (!Number.isFinite(cur)) cur = 0;
    const night = smooth(3.3, 3.9, cur);
    objs.forEach((o, i) => {
      const [x, y, z, s] = pose(cur, i);
      const dx = x + o.off.x - mouse.x, dy = y + o.off.y - mouse.y, d = Math.hypot(dx, dy), R = 2.1 * s + 0.6;
      if (d < R && d > 0.001) { const f = (1 - d / R) * 0.09; o.vel.x += (dx / d) * f; o.vel.y += (dy / d) * f; }
      o.vel.x += -o.off.x * 0.02; o.vel.y += -o.off.y * 0.02; o.vel.multiplyScalar(0.9); o.off.add(o.vel);
      const bob = reduced ? 0 : Math.sin(clock * 1.1 + o.ph) * 0.16;
      o.grp.position.set(x + o.off.x, y + o.off.y + bob, z);
      const sp = Math.hypot(o.vel.x, o.vel.y), sq = 1 + o.pop.v, st = 1 + Math.min(0.25, sp * 1.2);
      o.grp.scale.set((s * sq) / Math.sqrt(st), s * (2 - sq) * st, (s * sq) / Math.sqrt(st));
      if (!reduced) { o.grp.rotation.x += o.spin.x * dt + o.vel.y * 0.3; o.grp.rotation.y += o.spin.y * dt + o.vel.x * 0.3; o.grp.rotation.z += o.spin.z * dt; }
      o.spin.lerp(tmp.set(Math.sign(o.spin.x) * 0.3, Math.sign(o.spin.y) * 0.4, Math.sign(o.spin.z) * 0.2), dt * 0.5);
      (o.m.material as THREE.MeshPhysicalMaterial).emissiveIntensity = night * 0.42;
    });
    (stars.material as THREE.PointsMaterial).opacity = night * 0.9; stars.rotation.z = clock * 0.004;
    hemi.intensity = lerp(1.6, 0.7, night); key.intensity = lerp(2.6, 1, night); rim.intensity = lerp(30, 80, night);
    cam.position.x = lerp(cam.position.x, ndc.x < 5 ? ndc.x * 0.35 : 0, 0.04); cam.position.y = lerp(cam.position.y, ndc.y < 5 ? ndc.y * 0.25 : 0, 0.04); cam.lookAt(0, 0, 0);
    if (ndc.x < 5 && n % 4 === 0) { const h = !!hit() && free(); if (h !== hovering) { hovering = h; onHover(h); } }
    renderer.render(scene, cam);
  };
  requestAnimationFrame(frame);
}
