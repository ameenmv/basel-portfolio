import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import gsap from "gsap";

/**
 * Basel, the character who walks with the visitor through the site.
 * Built on the rigged avatar.glb (25 bones, 7 clips). Basel's own look is added in code:
 * dark curly hair (instanced curls on the head bone), round glasses, black tee and jeans.
 */

export type SpotKey = "hero" | "story" | "craft" | "work" | "frames" | "more" | "night";
type Spot = { x: number; y: number; mx: number; my: number; anim: string; say?: string };

// Feet position in screen space (-1..1). x/y for wide screens, mx/my for phones.
// Each spot sits in the empty margin of its chapter so Basel never covers the copy.
const SPOTS: Record<SpotKey, Spot> = {
  hero: { x: 0.3, y: -0.62, mx: 0.38, my: 0.2, anim: "t-idle", say: "أهلًا، أنا باسل! يلا نحرّك فكرتك" },
  story: { x: 0.9, y: -0.88, mx: -0.8, my: -0.97, anim: "t-idle", say: "دي كانت أول مرة شفت فيها لوجو بيتحرك" },
  craft: { x: -0.84, y: -0.84, mx: -0.8, my: -0.97, anim: "contact-idle", say: "ده كلامي بجد" },
  work: { x: 0.9, y: -0.86, mx: 0.8, my: -0.97, anim: "t-idle", say: "دول أحب شغل عملته السنة دي" },
  frames: { x: 0.86, y: -0.86, mx: 0.8, my: -0.97, anim: "contact-idle", say: "كل فريم ليه سبب" },
  more: { x: -0.9, y: -0.86, mx: -0.8, my: -0.97, anim: "t-idle", say: "اضغط عليّا، عندي حركات" },
  night: { x: -0.8, y: -0.84, mx: -0.84, my: -0.97, anim: "sleeping" },
};

const FACE = { default: [0, 1, 2, 3], sleeping: 4, proud: [12, 13, 14, 15] };
const PALETTE = [0xff7a3d, 0xffd45c, 0x5ea8ff, 0x5fd6a8, 0xff8fb8, 0x7a6cff];
const TRICK_LINES = ["بوووم! دي الحركة", "كمان؟ اضغط تاني", "الحركة فكرة مش بركة", "شفت الـ showreel؟", "ease-in-out يا معلم"];
const HEIGHT = 2.3;

export function createAvatar(canvas: HTMLCanvasElement, reduced: boolean) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
  camera.position.set(0, 0, 12);

  const rig = new THREE.Group(); // feet position and squash
  const turn = new THREE.Group(); // facing and spins
  rig.add(turn);
  scene.add(rig);
  rig.visible = false;
  const fx = new THREE.Group(); // the play box and confetti live outside the rig
  scene.add(fx);

  const bubble = document.getElementById("bubble") as HTMLDivElement;
  const bubbleText = document.getElementById("bubbleText") as HTMLSpanElement;

  let W = 1, H = 1, halfW = 1, halfH = 1, mobile = false, base = 1;
  let current: SpotKey | null = null;
  let travel: gsap.core.Timeline | null = null; // the jump between chapters
  let trick: gsap.core.Timeline | null = null; // a click trick
  const busy = () => !!(travel?.isActive() || trick?.isActive());

  const spotPos = (k: SpotKey) => {
    const s = SPOTS[k];
    return new THREE.Vector3((mobile ? s.mx : s.x) * halfW, (mobile ? s.my : s.y) * halfH, 0);
  };
  const facing = (x: number) => -(x / halfW) * 0.5;
  const placeAt = (k: SpotKey) => {
    rig.position.copy(spotPos(k));
    turn.rotation.set(0, facing(rig.position.x), 0);
    rig.scale.setScalar(base);
  };
  const resize = () => {
    W = innerWidth; H = innerHeight; mobile = W < 760;
    renderer.setSize(W, H, false);
    camera.aspect = W / H; camera.updateProjectionMatrix();
    halfH = Math.tan((camera.fov * Math.PI) / 360) * 12; halfW = halfH * camera.aspect;
    base = mobile ? (current && current !== "hero" ? 0.5 : 0.62) : Math.min(1, Math.max(0.75, H / 900));
    if (current) { travel?.kill(); trick?.kill(); placeAt(current); }
  };

  let mixer: THREE.AnimationMixer | null = null;
  const actions = new Map<string, THREE.AnimationAction>();
  let active: THREE.AnimationAction | null = null;
  let headBone: THREE.Bone | null = null;
  let faceTex: THREE.Texture | null = null;
  let faceMode: "default" | "sleeping" | "proud" | "wake" = "default";
  const blink = { v: 0 };
  let wakeFrame = 8;

  /* ---------- loading and dressing ---------- */
  const tl = new THREE.TextureLoader();
  const tex = (url: string) => { const t = tl.load(url); t.colorSpace = THREE.SRGBColorSpace; return t; };
  const matcaps = {
    black: tex("/textures/matcap-black.webp"),
    gray: tex("/textures/matcap-gray.webp"),
    skin: tex("/textures/matcap-skin.webp"),
    white: tex("/textures/matcap-white.webp"),
    denim: tex("/textures/matcap-denim.webp"),
  };

  const ready = new Promise<void>((resolve, reject) => {
    new GLTFLoader().load("/models/avatar.glb", (gltf) => {
      const model = gltf.scene;
      const holder = new THREE.Group(); // fixes the rig's own orientation
      holder.add(model);
      turn.add(holder);

      // pose him with the standing clip first: the rest pose of this rig is not upright
      mixer = new THREE.AnimationMixer(model);
      const standClip = gltf.animations.find((a) => a.name === "t-idle") || gltf.animations[0];
      mixer.clipAction(standClip).play();
      mixer.update(0.01);
      const syncSkin = () => { scene.updateMatrixWorld(true); model.traverse((o) => (o as THREE.SkinnedMesh).isSkinnedMesh && (o as THREE.SkinnedMesh).skeleton.update()); };
      const bb = (o: THREE.Object3D) => { syncSkin(); return new THREE.Box3().setFromObject(o, true); };
      const headO = model.getObjectByName("head")!, faceO = model.getObjectByName("face")!;
      const dir = bb(faceO).getCenter(new THREE.Vector3()).sub(bb(headO).getCenter(new THREE.Vector3()));
      holder.rotation.y = -Math.atan2(dir.x, dir.z); // face the camera (+z)
      const box = bb(model);
      holder.scale.setScalar(HEIGHT / box.getSize(new THREE.Vector3()).y);
      const box2 = bb(model), c = box2.getCenter(new THREE.Vector3());
      holder.position.set(-c.x, -box2.min.y, -c.z);
      syncSkin();

      model.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        m.frustumCulled = false;
        switch (m.name) {
          case "gray": m.material = new THREE.MeshMatcapMaterial({ matcap: matcaps.black }); break; // tee: black like his photos
          case "black": m.material = new THREE.MeshMatcapMaterial({ matcap: matcaps.denim }); break; // jeans
          case "skin": m.material = new THREE.MeshMatcapMaterial({ matcap: matcaps.skin }); break;
          case "white": m.material = new THREE.MeshMatcapMaterial({ matcap: matcaps.white }); break;
          case "head": { const t = tex("/textures/head-basel.webp"); t.flipY = false; m.material = new THREE.MeshBasicMaterial({ map: t }); break; }
          case "face": {
            faceTex = tex("/textures/face-spritesheet.png");
            faceTex.repeat.set(0.25, 0.25);
            m.material = new THREE.MeshBasicMaterial({ map: faceTex, transparent: true, depthTest: false, depthWrite: false });
            m.renderOrder = 25;
            break;
          }
        }
      });

      syncSkin();
      headBone = model.getObjectByName("headBone") as THREE.Bone;
      if (headBone) dress(headO, faceO, headBone);

      mixer.stopAllAction();
      gltf.animations.forEach((clip) => {
        const a = mixer!.clipAction(clip);
        if (["wave", "wake-up"].includes(clip.name)) { a.loop = THREE.LoopOnce; a.clampWhenFinished = true; }
        else a.loop = THREE.LoopPingPong;
        actions.set(clip.name, a);
      });
      mixer.addEventListener("finished", (e) => {
        const name = (e.action as THREE.AnimationAction).getClip().name;
        if (name === "wave") play(restAnim(), 0.5);
        if (name === "wake-up") { play("contact-idle", 0.6); faceMode = "proud"; }
      });
      play("t-idle", 0);
      resolve();
    }, undefined, reject);
  });

  function dress(head: THREE.Object3D, face: THREE.Object3D, bone: THREE.Bone) {
    const hb = new THREE.Box3().setFromObject(head, true);
    const fb = new THREE.Box3().setFromObject(face, true);
    const hc = hb.getCenter(new THREE.Vector3()), hs = hb.getSize(new THREE.Vector3());
    const fc = fb.getCenter(new THREE.Vector3()), fs = fb.getSize(new THREE.Vector3());
    const R = new THREE.Vector3(hs.x / 2, hs.y / 2, hs.z / 2);

    // hair like his photos: a tall, curly crown, short faded sides, a few curls falling on the forehead
    const N = 260;
    const curls = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 2), new THREE.MeshMatcapMaterial({ matcap: matcaps.gray, color: new THREE.Color("#2a2124") }), N + 10);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
    let n = 0, guard = 0;
    const rnd = (a: number, b: number) => a + Math.random() * (b - a);
    const put = (p: THREE.Vector3, r: number) => { sc.setScalar(r); curls.setMatrixAt(n++, m4.compose(p, q, sc)); };
    while (n < N && guard++ < 20000) {
      const d = new THREE.Vector3(rnd(-1, 1), rnd(-0.2, 1), rnd(-1, 1));
      if (d.lengthSq() > 1 || d.lengthSq() < 0.05) continue;
      d.normalize();
      const crown = d.y > 0.42; // the volume sits on top
      const back = d.z < -0.25 && d.y > 0.05; // short at the back
      if (!crown && !back) continue; // sides stay faded (the dark head texture shows)
      if (d.z > 0.6 && d.y < 0.7) continue; // keep the forehead open
      const lift = crown ? rnd(0.0, 0.16) * (0.6 + d.y) : rnd(0, 0.04); // stacked curls give the crown height
      const out = 0.96 + lift;
      const p = new THREE.Vector3(hc.x + d.x * R.x * out, hc.y + d.y * R.y * out + hs.y * (crown ? 0.06 : 0.02), hc.z + d.z * R.z * out);
      put(p, hs.x * (crown ? rnd(0.06, 0.1) : rnd(0.045, 0.07)));
    }
    // a small fringe of curls dropping over the front of the crown
    for (let i = 0; i < 10; i++) {
      const x = rnd(-0.5, 0.5);
      put(new THREE.Vector3(hc.x + x * R.x, hc.y + R.y * rnd(0.62, 0.78), hc.z + R.z * rnd(0.72, 0.86)), hs.x * rnd(0.055, 0.075));
    }
    curls.count = n;
    curls.frustumCulled = false;

    // round glasses
    const gMat = new THREE.MeshMatcapMaterial({ matcap: matcaps.black, color: new THREE.Color("#3a2a24") });
    const glasses = new THREE.Group();
    const lensR = fs.x * 0.17, eyeY = fc.y + fs.y * 0.12, zf = hb.max.z + hs.z * 0.03;
    const ring = new THREE.TorusGeometry(lensR, lensR * 0.13, 12, 40);
    const glassMat = new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.12, depthWrite: false });
    [-1, 1].forEach((sx) => {
      const l = new THREE.Mesh(ring, gMat);
      l.position.set(fc.x + sx * fs.x * 0.24, eyeY, zf);
      const glass = new THREE.Mesh(new THREE.CircleGeometry(lensR * 0.92, 32), glassMat);
      glass.position.copy(l.position);
      glasses.add(l, glass);
    });
    const bridge = new THREE.Mesh(new THREE.CylinderGeometry(lensR * 0.1, lensR * 0.1, fs.x * 0.14, 8), gMat);
    bridge.rotation.z = Math.PI / 2;
    bridge.position.set(fc.x, eyeY + lensR * 0.25, zf);
    glasses.add(bridge);
    glasses.traverse((o) => { o.renderOrder = 30; o.frustumCulled = false; });

    const hair = new THREE.Group(); hair.add(curls);
    bone.attach(hair);
    bone.attach(glasses);
  }

  /* ---------- animation helpers ---------- */
  const restAnim = () => (current ? (SPOTS[current].anim === "sleeping" && faceMode !== "sleeping" ? "contact-idle" : SPOTS[current].anim) : "t-idle");
  function play(name: string, fade = 0.4) {
    const next = actions.get(name);
    if (!next) return;
    if (next === active && name !== "wave") return;
    next.reset().setEffectiveWeight(1).play();
    if (active && active !== next) active.crossFadeTo(next, fade, false);
    active = next;
    if (name === "sleeping") faceMode = "sleeping";
    else if (faceMode === "sleeping") faceMode = "default";
  }

  let bubbleTimer: gsap.core.Tween | null = null;
  function say(text: string, ms = 4200) {
    bubbleText.textContent = text;
    bubble.classList.add("show");
    bubbleTimer?.kill();
    bubbleTimer = gsap.delayedCall(ms / 1000, () => bubble.classList.remove("show"));
  }
  const proud = (sec = 2.5) => { faceMode = "proud"; gsap.delayedCall(sec, () => { if (faceMode === "proud" && current !== "night") faceMode = "default"; }); };

  // the rig's "wave" clip is a seated, turned-away pose, so a greeting is a happy face and the line instead
  function wave(text?: string) { proud(3); if (text) say(text); }

  // a squashy hop from the current spot; onApex fires at the top
  function hop(t: gsap.core.Timeline, height: number, dur: number, onApex?: () => void, spin = 0) {
    const y0 = rig.position.y, t0 = t.duration(), up = t0 + 0.1, apex = up + dur / 2, land = up + dur;
    t.to(rig.scale, { y: base * 0.72, x: base * 1.12, z: base * 1.12, duration: 0.1, ease: "power2.in" }, t0)
      .to(rig.scale, { y: base * 1.15, x: base * 0.92, z: base * 0.92, duration: 0.12, ease: "power2.out" }, up)
      .to(rig.position, { y: y0 + height, duration: dur / 2, ease: "power2.out" }, up)
      .to(rig.scale, { y: base, x: base, z: base, duration: 0.2 }, up + 0.12)
      .to(rig.position, { y: y0, duration: dur / 2, ease: "power2.in" }, apex)
      .to(rig.scale, { y: base * 0.7, x: base * 1.15, z: base * 1.15, duration: 0.08, ease: "power2.in" }, land)
      .to(rig.scale, { y: base, x: base, z: base, duration: 0.7, ease: "elastic.out(1.3,0.35)" }, land + 0.08);
    if (spin) t.to(turn.rotation, { y: `+=${spin}`, duration: dur, ease: "power1.inOut" }, up);
    if (onApex) t.add(onApex, apex);
    return t;
  }

  function goTo(k: SpotKey) {
    if (!mixer || k === current) return;
    const prev = current;
    current = k;
    if (mobile) base = k === "hero" ? 0.62 : 0.5; // smaller in the corner on phones, where text fills the width
    const spot = SPOTS[k];
    trick?.kill(); travel?.kill(); clearBox();
    if (!prev || reduced) {
      placeAt(k); play(spot.anim, 0.3);
      if (spot.say && prev) say(spot.say);
      return;
    }
    // fast scrolling can interrupt a jump mid-air: always start from where he is now
    const from = rig.position.clone(), to = spotPos(k);
    const dist = from.distanceTo(to);
    bubble.classList.remove("show");
    play("contact-idle", 0.2);
    const o = { p: 0 };
    const dur = 0.55 + Math.min(0.5, dist * 0.04);
    travel = gsap.timeline({ onComplete: () => { play(spot.anim, 0.5); if (spot.say) say(spot.say); } });
    travel.set(rig.scale, { x: base, y: base, z: base })
      .to(rig.scale, { y: base * 0.75, x: base * 1.1, z: base * 1.1, duration: 0.12, ease: "power2.in" })
      .to(rig.scale, { y: base * 1.14, x: base * 0.92, z: base * 0.92, duration: 0.14, ease: "power2.out" })
      .to(o, {
        p: 1, duration: dur, ease: "power1.inOut",
        onUpdate: () => {
          rig.position.lerpVectors(from, to, o.p);
          rig.position.y += Math.sin(o.p * Math.PI) * (1.4 + dist * 0.08);
          turn.rotation.y = THREE.MathUtils.lerp(turn.rotation.y, Math.sign(to.x - from.x || 1) * 0.9, 0.15);
        },
      }, "<")
      .to(rig.scale, { y: base, x: base, z: base, duration: 0.2 }, "<0.1")
      .to(rig.scale, { y: base * 0.7, x: base * 1.15, z: base * 1.15, duration: 0.08, ease: "power2.in" }, ">" + (dur - 0.3))
      .to(rig.scale, { y: base, x: base, z: base, duration: 0.6, ease: "elastic.out(1.2,0.35)" })
      .to(turn.rotation, { y: facing(to.x), duration: 0.6, ease: "power3.out" }, "<");
  }

  /* ---------- the play box and confetti ---------- */
  const boxTex = (() => {
    const c = document.createElement("canvas"); c.width = c.height = 128;
    const g = c.getContext("2d")!;
    g.fillStyle = "#FF7A3D"; g.fillRect(0, 0, 128, 128);
    g.fillStyle = "#FFFFFF"; g.beginPath(); g.moveTo(48, 36); g.lineTo(48, 92); g.lineTo(94, 64); g.closePath(); g.fill();
    g.strokeStyle = "rgba(0,0,0,.18)"; g.lineWidth = 10; g.strokeRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const playBox = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.62, 0.62), new THREE.MeshMatcapMaterial({ matcap: matcaps.white, map: boxTex }));
  playBox.visible = false;
  fx.add(playBox);
  const clearBox = () => { gsap.killTweensOf(playBox.scale); gsap.killTweensOf(playBox.position); gsap.killTweensOf(playBox.rotation); playBox.visible = false; };

  type Bit = { m: THREE.Mesh; v: THREE.Vector3; w: THREE.Vector3; life: number; floor: number };
  const bits: Bit[] = [];
  const bitGeos = [new THREE.BoxGeometry(0.14, 0.14, 0.14), new THREE.SphereGeometry(0.08, 12, 12), new THREE.TorusGeometry(0.08, 0.035, 8, 16), new THREE.ConeGeometry(0.08, 0.16, 12)];
  const bitMats = PALETTE.map((c) => new THREE.MeshMatcapMaterial({ matcap: matcaps.white, color: c }));
  function burst(at: THREE.Vector3, floor: number, n = 22) {
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(bitGeos[i % bitGeos.length], bitMats[i % bitMats.length]);
      m.position.copy(at);
      m.scale.setScalar(base * (0.8 + Math.random() * 0.6));
      fx.add(m);
      const a = Math.random() * Math.PI * 2;
      bits.push({ m, v: new THREE.Vector3(Math.cos(a) * (1.5 + Math.random() * 2.5), 3 + Math.random() * 4, Math.sin(a) * 1.5), w: new THREE.Vector3(Math.random() * 10, Math.random() * 10, Math.random() * 10), life: 2.2 + Math.random(), floor });
    }
  }
  function stepBits(dt: number) {
    for (let i = bits.length - 1; i >= 0; i--) {
      const b = bits[i];
      b.v.y -= 14 * dt;
      b.m.position.addScaledVector(b.v, dt);
      if (b.m.position.y < b.floor) { b.m.position.y = b.floor; b.v.y *= -0.45; b.v.x *= 0.7; b.w.multiplyScalar(0.7); }
      b.m.rotation.x += b.w.x * dt; b.m.rotation.y += b.w.y * dt; b.m.rotation.z += b.w.z * dt;
      b.life -= dt;
      if (b.life < 0.4) b.m.scale.multiplyScalar(0.86);
      if (b.life <= 0) { fx.remove(b.m); bits.splice(i, 1); }
    }
  }

  /* ---------- click tricks ---------- */
  let ti = 0, li = 0;
  function doTrick() {
    if (busy() || !current) return;
    if (current === "night" && faceMode === "sleeping") { wake(); return; }
    const kind = ["box", "flip", "wave", "box", "spin"][ti++ % 5];
    const line = TRICK_LINES[li++ % TRICK_LINES.length];
    const h = HEIGHT * base;
    trick = gsap.timeline();
    if (kind === "box") {
      // a play box pops in above his head; he jumps and headbutts it, confetti everywhere
      const top = rig.position.clone().add(new THREE.Vector3(0, h * 1.42, 0));
      playBox.position.copy(top); playBox.rotation.set(0.3, -0.5, 0); playBox.scale.setScalar(0.001); playBox.visible = true;
      trick.to(playBox.scale, { x: base, y: base, z: base, duration: 0.5, ease: "back.out(3)" })
        .to(playBox.rotation, { y: "+=0.5", duration: 0.5 }, "<");
      hop(trick, h * 0.3, 0.6, () => {
        burst(top.clone().add(new THREE.Vector3(0, 0.25 * base, 0)), rig.position.y);
        gsap.timeline()
          .to(playBox.position, { y: top.y + 0.35 * base, duration: 0.12, ease: "power2.out" })
          .to(playBox.scale, { x: base * 1.25, y: base * 0.75, z: base * 1.25, duration: 0.12 }, "<")
          .to(playBox.position, { y: top.y, duration: 0.5, ease: "elastic.out(1.2,0.3)" })
          .to(playBox.scale, { x: base, y: base, z: base, duration: 0.5, ease: "elastic.out(1.2,0.3)" }, "<")
          .to(playBox.rotation, { x: "+=6.28", duration: 0.8, ease: "power3.out" }, "<")
          .to(playBox.scale, { x: 0.001, y: 0.001, z: 0.001, duration: 0.35, ease: "back.in(2)", delay: 0.5, onComplete: () => { playBox.visible = false; } });
        proud(2.5);
        say(line, 2600);
      });
    } else if (kind === "flip" || kind === "spin") {
      hop(trick, h * 0.45, 0.85, () => { proud(2); say(line, 2400); }, Math.PI * 2);
    } else {
      hop(trick, h * 0.15, 0.4);
      trick.add(() => wave(line));
    }
  }

  function intro() {
    ready.then(() => {
      current = "hero";
      const to = spotPos("hero");
      rig.scale.setScalar(base);
      rig.position.set(to.x, halfH + 2, 0);
      turn.rotation.set(0, facing(to.x), 0);
      rig.visible = true;
      if (reduced) { placeAt("hero"); say(SPOTS.hero.say!); return; }
      travel = gsap.timeline()
        .to(rig.position, { y: to.y, duration: 0.7, ease: "power2.in" })
        .to(rig.scale, { y: base * 0.65, x: base * 1.15, z: base * 1.15, duration: 0.09, ease: "power2.out" })
        .to(rig.scale, { y: base, x: base, z: base, duration: 0.8, ease: "elastic.out(1.3,0.3)" })
        .add(() => { burst(to.clone().add(new THREE.Vector3(0, 0.1, 0)), to.y, 14); wave(SPOTS.hero.say); }, "-=0.6");
    }).catch(() => { /* model failed: the page still works without him */ });
  }

  function wake() {
    if (current !== "night" || faceMode !== "sleeping" || busy()) return;
    faceMode = "wake";
    const o = { f: 8 };
    gsap.to(o, { f: 10.99, duration: 0.5, onUpdate: () => { wakeFrame = Math.floor(o.f); } });
    play("wake-up", 0.3);
    gsap.delayedCall(1.2, () => say("صحّيتني! يلا نتكلم؟", 5000));
  }

  /* ---------- pointer ---------- */
  const mouse = new THREE.Vector2(0, 0), look = new THREE.Vector2(0, 0);
  let lastMove = performance.now(), bored = false;
  addEventListener("pointermove", (e) => {
    mouse.set((e.clientX / W) * 2 - 1, -(e.clientY / H) * 2 + 1);
    lastMove = performance.now(); bored = false;
  }, { passive: true });
  // phones have no cursor: scrolling and touching count as activity too
  const markActive = () => { lastMove = performance.now(); bored = false; };
  addEventListener("scroll", markActive, { passive: true });
  addEventListener("touchstart", markActive, { passive: true });
  const overBasel = (cx: number, cy: number) => {
    if (!rig.visible) return false;
    const p = rig.position.clone().add(new THREE.Vector3(0, HEIGHT * base * 0.5, 0)).project(camera);
    const sx = ((p.x + 1) / 2) * W, sy = ((1 - p.y) / 2) * H;
    const hpx = ((HEIGHT * base) / (halfH * 2)) * H;
    return Math.abs(cx - sx) < hpx * 0.3 && Math.abs(cy - sy) < hpx * 0.55;
  };
  addEventListener("pointerdown", (e) => {
    if ((e.target as HTMLElement).closest("a,button")) return;
    if (overBasel(e.clientX, e.clientY)) doTrick();
  });
  let hoverBasel = false;
  addEventListener("pointermove", (e) => {
    const h = overBasel(e.clientX, e.clientY);
    if (h !== hoverBasel) { hoverBasel = h; document.body.classList.toggle("over-basel", h); window.dispatchEvent(new CustomEvent("basel-hover", { detail: h })); }
  }, { passive: true });

  /* ---------- loop ---------- */
  const clock = new THREE.Clock();
  const hp = new THREE.Vector3(), q = new THREE.Quaternion(), pq = new THREE.Quaternion(), eul = new THREE.Euler();
  const headBase = new THREE.Quaternion(); let hasBase = false;
  function frame() {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, clock.getDelta());
    if (!rig.visible) return;
    // undo last frame's look offset (some clips have no head track, so the mixer would not reset it)
    if (headBone && hasBase) headBone.quaternion.copy(headBase);
    mixer?.update(dt);
    if (headBone) { headBase.copy(headBone.quaternion); hasBase = true; headBone.scale.set(0.94, 1.12, 0.97); } // his face is longer than the base rig's
    // head follows the cursor, in world space so the bone's own axes don't matter
    look.lerp(mouse, 0.08);
    if (headBone && headBone.parent && faceMode !== "sleeping" && !trick?.isActive()) {
      const lx = THREE.MathUtils.clamp(look.x - rig.position.x / halfW, -1, 1);
      const ty = Math.atan2(Math.sin(turn.rotation.y), Math.cos(turn.rotation.y));
      eul.set(-look.y * 0.25, lx * 0.55 - ty * 0.4, 0, "YXZ");
      q.setFromEuler(eul);
      headBone.parent.getWorldQuaternion(pq);
      headBone.quaternion.premultiply(pq).premultiply(q).premultiply(pq.invert());
    }
    if (faceTex) {
      let f: number;
      if (faceMode === "sleeping") f = FACE.sleeping;
      else if (faceMode === "wake") f = wakeFrame;
      else f = (faceMode === "proud" ? FACE.proud : FACE.default)[Math.round(blink.v)];
      faceTex.offset.set((f % 4) * 0.25, (3 - Math.floor(f / 4)) * 0.25);
    }
    stepBits(dt);
    // self-heal: an interrupted jump or trick can leave him turned sideways or stuck in the travel pose
    if (current && rig.visible && !busy()) {
      const want = facing(rig.position.x);
      turn.rotation.y = Math.atan2(Math.sin(turn.rotation.y), Math.cos(turn.rotation.y));
      turn.rotation.y = THREE.MathUtils.lerp(turn.rotation.y, want, Math.min(1, dt * 4));
      const rest = actions.get(restAnim());
      if (rest && active !== rest && active?.getClip().name !== "wave" && active?.getClip().name !== "wake-up") play(restAnim(), 0.4);
      if (Math.abs(rig.scale.y - base) > 0.001 && !gsap.isTweening(rig.scale)) rig.scale.setScalar(base);
    }
    if (!bored && current && current !== "night" && performance.now() - lastMove > 12000 && !busy()) {
      bored = true; say("لسه هنا؟ اضغط عليّا أو كمّل سكرول", 3200);
    }
    // the speech bubble rides above his head and stays on screen
    if (headBone && bubble.classList.contains("show")) {
      headBone.getWorldPosition(hp); hp.y += 0.55 * base; hp.project(camera);
      const x = ((hp.x + 1) / 2) * W, y = ((1 - hp.y) / 2) * H;
      // keep the whole bubble on screen; the tail points toward his side
      const bw = bubbleText.offsetWidth || 200, pad = 14, VW = document.documentElement.clientWidth || W;
      const left = x > VW * 0.5;
      const bx = Math.min(VW - pad - bw, Math.max(pad, left ? x - bw * 0.8 : x - bw * 0.2));
      bubble.classList.toggle("left", left);
      bubble.style.transform = `translate(${Math.round(bx)}px,${Math.round(Math.max(96, y))}px)`;
    }
    renderer.render(scene, camera);
  }
  const scheduleBlink = () => gsap.delayedCall(2.5 + Math.random() * 3, () => {
    gsap.timeline().to(blink, { v: 3, duration: 0.1 }).to(blink, { v: 0, duration: 0.18 });
    scheduleBlink();
  });

  resize();
  addEventListener("resize", resize);
  requestAnimationFrame(frame);
  if (!reduced) scheduleBlink();

  if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__basel = { rig, turn, camera, actions, scene, doTrick, get current() { return current; } };
  return { ready, intro, goTo, wake, say };
}
