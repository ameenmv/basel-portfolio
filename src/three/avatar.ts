import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import gsap from "gsap";

/**
 * Basel, the character who walks with the visitor through the site.
 * Built on the rigged avatar.glb (25 bones, 7 clips). Basel's own look is added in code:
 * dark curly hair (instanced curls on the head bone), round glasses, black tee and jeans.
 */

type SpotKey = "hero" | "story" | "craft" | "work" | "frames" | "more" | "night";
type Spot = { x: number; y: number; mx: number; my: number; anim: string; say?: string };

// x / y are feet positions in screen space (-1..1). mx / my are the phone versions.
const SPOTS: Record<SpotKey, Spot> = {
  hero: { x: 0.5, y: -0.66, mx: 0.42, my: 0.02, anim: "t-idle", say: "أهلًا، أنا باسل! يلا نحرّك فكرتك" },
  story: { x: -0.74, y: -0.8, mx: 0.6, my: -0.86, anim: "t-idle", say: "دي كانت أول مرة شفت فيها لوجو بيتحرك" },
  craft: { x: -0.8, y: -0.8, mx: 0.62, my: -0.86, anim: "contact-idle" },
  work: { x: 0.86, y: -0.82, mx: 0.64, my: -0.88, anim: "t-idle", say: "دول أحب شغل عملته السنة دي" },
  frames: { x: 0.84, y: -0.82, mx: 0.64, my: -0.88, anim: "contact-idle", say: "كل فريم ليه سبب" },
  more: { x: -0.84, y: -0.82, mx: -0.6, my: -0.88, anim: "t-idle" },
  night: { x: -0.72, y: -0.78, mx: -0.6, my: -0.86, anim: "sleeping" },
};

const FACE = { default: [0, 1, 2, 3], sleeping: 4, proud: [12, 13, 14, 15], wake: [8, 9, 10] };

export function createAvatar(canvas: HTMLCanvasElement, reduced: boolean) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
  camera.position.set(0, 0, 12);

  const rig = new THREE.Group(); // feet position, jump arcs, squash
  const turn = new THREE.Group(); // facing
  rig.add(turn);
  scene.add(rig);
  rig.visible = false;

  const bubble = document.getElementById("bubble") as HTMLDivElement;
  const bubbleText = document.getElementById("bubbleText") as HTMLSpanElement;

  let W = 1, H = 1, halfW = 1, halfH = 1, mobile = false;
  const resize = () => {
    W = innerWidth; H = innerHeight; mobile = W < 760;
    renderer.setSize(W, H, false);
    camera.aspect = W / H; camera.updateProjectionMatrix();
    halfH = Math.tan((camera.fov * Math.PI) / 360) * 12; halfW = halfH * camera.aspect;
    rig.scale.setScalar(mobile ? 0.68 : 1);
    if (current && !moving) placeAt(current);
  };

  let mixer: THREE.AnimationMixer | null = null;
  const actions = new Map<string, THREE.AnimationAction>();
  let active: THREE.AnimationAction | null = null;
  let headBone: THREE.Bone | null = null;
  let faceTex: THREE.Texture | null = null;
  let current: SpotKey | null = null;
  let moving = false;
  let faceMode: "default" | "sleeping" | "proud" | "wake" = "default";
  const blink = { v: 0 };
  let wakeFrame = 8;

  const spotPos = (k: SpotKey) => {
    const s = SPOTS[k];
    return new THREE.Vector3((mobile ? s.mx : s.x) * halfW, (mobile ? s.my : s.y) * halfH, 0);
  };
  const placeAt = (k: SpotKey) => {
    rig.position.copy(spotPos(k));
    turn.rotation.y = -rig.position.x / halfW * 0.5;
  };

  /* ---------- loading and dressing ---------- */
  const tl = new THREE.TextureLoader();
  const tex = (url: string, srgb = true) => {
    const t = tl.load(url);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const matcaps = {
    black: tex("/textures/matcap-black.webp"),
    gray: tex("/textures/matcap-gray.webp"),
    skin: tex("/textures/matcap-skin.webp"),
    white: tex("/textures/matcap-white.webp"),
    denim: tex("/textures/matcap-denim.webp"),
  };

  const ready = new Promise<void>((resolve) => {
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
      syncSkin();
      const bb = (o: THREE.Object3D) => { syncSkin(); return new THREE.Box3().setFromObject(o, true); };
      const headO = model.getObjectByName("head")!, faceO = model.getObjectByName("face")!;
      const dir = bb(faceO).getCenter(new THREE.Vector3()).sub(bb(headO).getCenter(new THREE.Vector3()));
      holder.rotation.y = -Math.atan2(dir.x, dir.z); // face the camera (+z)
      scene.updateMatrixWorld(true);
      // normalise: feet on y=0, about 2.3 world units tall
      const box = bb(model);
      const size = box.getSize(new THREE.Vector3());
      const s = 2.3 / size.y;
      holder.scale.setScalar(s);
      scene.updateMatrixWorld(true);
      const box2 = bb(model), c = box2.getCenter(new THREE.Vector3());
      holder.position.set(-c.x, -box2.min.y, -c.z);
      scene.updateMatrixWorld(true);

      model.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        m.frustumCulled = false;
        switch (m.name) {
          case "gray": m.material = new THREE.MeshMatcapMaterial({ matcap: matcaps.black }); break; // tee: black like his photos
          case "black": m.material = new THREE.MeshMatcapMaterial({ matcap: matcaps.denim }); break; // jeans
          case "skin": m.material = new THREE.MeshMatcapMaterial({ matcap: matcaps.skin }); break;
          case "white": m.material = new THREE.MeshMatcapMaterial({ matcap: matcaps.white }); break;
          case "head": {
            const t = tex("/textures/head-basel.webp");
            t.flipY = false;
            m.material = new THREE.MeshBasicMaterial({ map: t });
            break;
          }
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
      const head = model.getObjectByName("head");
      const face = model.getObjectByName("face");
      if (headBone && head && face) dress(head, face, headBone);

      mixer.stopAllAction();
      gltf.animations.forEach((clip) => {
        const a = mixer!.clipAction(clip);
        if (["wave", "wake-up"].includes(clip.name)) { a.loop = THREE.LoopOnce; a.clampWhenFinished = true; }
        else a.loop = THREE.LoopPingPong;
        actions.set(clip.name, a);
      });
      mixer.addEventListener("finished", (e) => {
        const name = (e.action as THREE.AnimationAction).getClip().name;
        if (name === "wave") play(SPOTS[current || "hero"].anim === "sleeping" ? "contact-idle" : SPOTS[current || "hero"].anim, 0.5);
        if (name === "wake-up") { play("contact-idle", 0.6); faceMode = "proud"; }
      });
      play("t-idle", 0);
      resolve();
    });
  });

  function dress(head: THREE.Object3D, face: THREE.Object3D, bone: THREE.Bone) {
    const hb = new THREE.Box3().setFromObject(head, true);
    const fb = new THREE.Box3().setFromObject(face, true);
    const hc = hb.getCenter(new THREE.Vector3()), hs = hb.getSize(new THREE.Vector3());
    const fc = fb.getCenter(new THREE.Vector3()), fs = fb.getSize(new THREE.Vector3());
    const front = 1; // the holder already turned him to face +z
    const R = new THREE.Vector3(hs.x / 2, hs.y / 2, hs.z / 2);

    // curls: dense on top and back, a fringe at the front
    const curlMat = new THREE.MeshMatcapMaterial({ matcap: matcaps.gray, color: new THREE.Color("#2c2326") });
    const geo = new THREE.IcosahedronGeometry(1, 2);
    const N = 150;
    const curls = new THREE.InstancedMesh(geo, curlMat, N);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
    let n = 0, guard = 0;
    const rnd = (a: number, b: number) => a + Math.random() * (b - a);
    while (n < N && guard++ < 6000) {
      const d = new THREE.Vector3(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1));
      if (d.lengthSq() > 1 || d.lengthSq() < 0.05) continue;
      d.normalize();
      const fz = d.z * front;
      const ok = d.y > 0.38 || (d.y > -0.05 && fz < -0.1) || (d.y > 0.15 && Math.abs(d.x) > 0.75 && fz < 0.3);
      if (!ok) continue;
      if (fz > 0.55 && d.y < 0.62) continue; // keep the forehead open for the glasses
      const p = new THREE.Vector3(hc.x + d.x * R.x * 0.98, hc.y + d.y * R.y * 0.98 + hs.y * 0.03, hc.z + d.z * R.z * 0.98);
      const r = hs.x * rnd(0.075, 0.12);
      sc.setScalar(r);
      m4.compose(p, q, sc);
      curls.setMatrixAt(n++, m4);
    }
    curls.count = n;
    curls.instanceMatrix.needsUpdate = true;
    curls.frustumCulled = false;
    const hairGroup = new THREE.Group();
    hairGroup.add(curls);

    // round glasses
    const gMat = new THREE.MeshMatcapMaterial({ matcap: matcaps.black, color: new THREE.Color("#3a2a24") });
    const glasses = new THREE.Group();
    const lensR = fs.x * 0.17;
    const eyeY = fc.y + fs.y * 0.12;
    const zf = hb.max.z + hs.z * 0.03;
    const ring = new THREE.TorusGeometry(lensR, lensR * 0.13, 12, 40);
    [-1, 1].forEach((sx) => {
      const l = new THREE.Mesh(ring, gMat);
      l.position.set(fc.x + sx * fs.x * 0.24, eyeY, zf);
      glasses.add(l);
      const glass = new THREE.Mesh(new THREE.CircleGeometry(lensR * 0.92, 32), new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.12, depthWrite: false }));
      glass.position.copy(l.position);
      glasses.add(glass);
    });
    const bridge = new THREE.Mesh(new THREE.CylinderGeometry(lensR * 0.1, lensR * 0.1, fs.x * 0.14, 8), gMat);
    bridge.rotation.z = Math.PI / 2;
    bridge.position.set(fc.x, eyeY + lensR * 0.25, zf);
    glasses.add(bridge);
    glasses.traverse((o) => { o.renderOrder = 30; o.frustumCulled = false; });
    if (front < 0) glasses.rotation.y = Math.PI; // torus faces +z by default

    bone.attach(hairGroup);
    bone.attach(glasses);
  }

  /* ---------- animation helpers ---------- */
  function play(name: string, fade = 0.4) {
    const next = actions.get(name);
    if (!next || next === active) return;
    next.reset().setEffectiveWeight(1).play();
    if (active) active.crossFadeTo(next, fade, false);
    active = next;
    faceMode = name === "sleeping" ? "sleeping" : faceMode === "sleeping" ? "default" : faceMode;
  }

  let bubbleTimer: gsap.core.Tween | null = null;
  function say(text: string, ms = 4200) {
    bubbleText.textContent = text;
    bubble.classList.add("show");
    bubbleTimer?.kill();
    bubbleTimer = gsap.delayedCall(ms / 1000, () => bubble.classList.remove("show"));
  }

  function wave(text?: string) {
    play("wave", 0.25);
    faceMode = "proud";
    gsap.delayedCall(3, () => { if (faceMode === "proud" && current !== "night") faceMode = "default"; });
    if (text) say(text);
  }

  function goTo(k: SpotKey) {
    if (!mixer || k === current) return;
    const from = rig.position.clone();
    const to = spotPos(k);
    const prev = current;
    current = k;
    const spot = SPOTS[k];
    if (!prev || reduced) {
      placeAt(k); play(spot.anim, 0.3);
      if (spot.say && prev) say(spot.say);
      return;
    }
    moving = true;
    bubble.classList.remove("show");
    const o = { p: 0 };
    const dist = from.distanceTo(to);
    const t = gsap.timeline({ onComplete: () => { moving = false; play(spot.anim, 0.5); if (spot.say) say(spot.say); } });
    t.to(rig.scale, { y: rig.scale.x * 0.78, duration: 0.12, ease: "power2.in" })
      .to(rig.scale, { y: rig.scale.x * 1.12, duration: 0.14, ease: "power2.out" })
      .to(o, {
        p: 1, duration: 0.55 + Math.min(0.5, dist * 0.04), ease: "power1.inOut",
        onUpdate: () => {
          rig.position.lerpVectors(from, to, o.p);
          rig.position.y += Math.sin(o.p * Math.PI) * (1.4 + dist * 0.08);
          turn.rotation.y = THREE.MathUtils.lerp(turn.rotation.y, Math.sign(to.x - from.x) * 0.9, 0.15);
        },
      }, "<")
      .to(rig.scale, { y: rig.scale.x, duration: 0.2 }, "<0.1")
      .to(rig.scale, { y: rig.scale.x * 0.72, duration: 0.08, ease: "power2.in" })
      .to(rig.scale, { y: rig.scale.x, duration: 0.6, ease: "elastic.out(1.2,0.35)" })
      .to(turn.rotation, { y: -to.x / halfW * 0.5, duration: 0.6, ease: "power3.out" }, "<");
  }

  function intro() {
    ready.then(() => {
      current = "hero";
      const to = spotPos("hero");
      rig.position.set(to.x, halfH + 2, 0);
      turn.rotation.y = -to.x / halfW * 0.5;
      rig.visible = true;
      if (reduced) { placeAt("hero"); say(SPOTS.hero.say!); return; }
      gsap.timeline()
        .to(rig.position, { y: to.y, duration: 0.7, ease: "power2.in" })
        .to(rig.scale, { y: rig.scale.x * 0.65, duration: 0.09, ease: "power2.out" })
        .to(rig.scale, { y: rig.scale.x, duration: 0.8, ease: "elastic.out(1.3,0.3)" })
        .add(() => wave(SPOTS.hero.say), "-=0.5");
    });
  }

  function wake() {
    if (current !== "night" || faceMode !== "sleeping") return;
    faceMode = "wake";
    gsap.to({ f: 8 }, { f: 10.99, duration: 0.5, onUpdate() { wakeFrame = Math.floor((this.targets()[0] as { f: number }).f); } });
    play("wake-up", 0.3);
    gsap.delayedCall(1.2, () => say("صحّيتني! يلا نتكلم؟", 5000));
  }

  /* ---------- interaction ---------- */
  const mouse = new THREE.Vector2(0, 0), look = new THREE.Vector2(0, 0);
  let lastMove = performance.now(), bored = false;
  addEventListener("pointermove", (e) => {
    mouse.set((e.clientX / W) * 2 - 1, -(e.clientY / H) * 2 + 1);
    lastMove = performance.now(); bored = false;
  });
  const lines = ["أنا بحب الـ ease-in-out", "دوس تاني وأنا أرقص", "الحركة فكرة مش بركة", "شفت الـ showreel؟"];
  let li = 0;
  addEventListener("pointerdown", (e) => {
    if (!rig.visible || !headBone || (e.target as HTMLElement).closest("a,button")) return;
    const p = rig.position.clone().add(new THREE.Vector3(0, 0.95 * rig.scale.x, 0)).project(camera);
    const sx = (p.x + 1) / 2 * W, sy = (1 - p.y) / 2 * H;
    const rpx = (1.1 * rig.scale.x / (halfH * 2)) * H;
    if (Math.abs(e.clientX - sx) > rpx * 0.55 || Math.abs(e.clientY - sy) > rpx) return;
    if (current === "night" && faceMode === "sleeping") { wake(); return; }
    gsap.timeline()
      .to(rig.scale, { y: rig.scale.x * 0.7, duration: 0.08 })
      .to(rig.scale, { y: rig.scale.x, duration: 0.9, ease: "elastic.out(1.4,0.3)" });
    wave(lines[li++ % lines.length]);
  });

  /* ---------- loop ---------- */
  const clock = new THREE.Clock();
  const hp = new THREE.Vector3(), q = new THREE.Quaternion(), pq = new THREE.Quaternion(), eul = new THREE.Euler();
  const headBase = new THREE.Quaternion(); let hasBase = false;
  function frame() {
    const dt = Math.min(0.05, clock.getDelta());
    // undo last frame's look offset (some clips have no head track, so the mixer would not reset it)
    if (headBone && hasBase) headBone.quaternion.copy(headBase);
    if (mixer) mixer.update(dt);
    if (headBone) { headBase.copy(headBone.quaternion); hasBase = true; }
    // head follows the cursor, on top of whatever clip is playing
    look.lerp(mouse, 0.08);
    if (headBone && headBone.parent && faceMode !== "sleeping" && !(window as unknown as { __noLook?: boolean }).__noLook) {
      // turn the head in world space (yaw around up, pitch around screen x), whatever the bone's own axes are
      const lx = THREE.MathUtils.clamp(look.x - rig.position.x / halfW, -1, 1);
      eul.set(-look.y * 0.25, lx * 0.55 - turn.rotation.y * 0.4, 0, "YXZ");
      q.setFromEuler(eul);
      headBone.parent.getWorldQuaternion(pq);
      headBone.quaternion.premultiply(pq).premultiply(q).premultiply(pq.invert());
    }
    // face sprite
    if (faceTex) {
      let f = 0;
      if (faceMode === "sleeping") f = FACE.sleeping;
      else if (faceMode === "wake") f = wakeFrame;
      else if (faceMode === "proud") f = FACE.proud[Math.round(blink.v)];
      else f = FACE.default[Math.round(blink.v)];
      faceTex.offset.set((f % 4) * 0.25, (3 - Math.floor(f / 4)) * 0.25);
    }
    // boredom
    if (!bored && current && current !== "night" && performance.now() - lastMove > 9000 && !moving) {
      bored = true; say("لسه هنا؟ كمّل سكرول", 3000);
    }
    // speech bubble follows the head
    if (headBone && bubble.classList.contains("show")) {
      headBone.getWorldPosition(hp); hp.y += 0.55 * rig.scale.x; hp.project(camera);
      const x = (hp.x + 1) / 2 * W, y = (1 - hp.y) / 2 * H;
      bubble.style.transform = `translate(${Math.min(W - 16, Math.max(16, x))}px,${Math.max(70, y)}px)`;
      bubble.classList.toggle("left", x > W * 0.6);
    }
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }
  // blinking
  const scheduleBlink = () => gsap.delayedCall(2.5 + Math.random() * 3, () => {
    gsap.timeline().to(blink, { v: 3, duration: 0.1 }).to(blink, { v: 0, duration: 0.18 });
    scheduleBlink();
  });

  resize();
  addEventListener("resize", resize);
  requestAnimationFrame(frame);
  if (!reduced) scheduleBlink();

  if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__basel = { rig, turn, camera, actions, scene, get current() { return current; } };
  return { ready, intro, goTo, wake, say };
}
