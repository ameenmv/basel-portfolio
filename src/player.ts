import gsap from "gsap";
import type Lenis from "lenis";

/**
 * Basel's work, played inside the site.
 * - Hovering a card swaps its still for a muted Vimeo loop (desktop only).
 * - Clicking anything with data-vimeo opens a fullscreen player that grows out of the card (FLIP),
 *   with sound, previous / next, Esc to close, and the page scroll paused underneath.
 */
type Item = { id: string; src?: string; ratio: string; title: string; no: string; text: string; from: HTMLElement };

const vimeoSrc = (id: string, bg = false) =>
  bg
    ? `https://player.vimeo.com/video/${id}?background=1&muted=1&loop=1&autopause=0&dnt=1&quality=540p`
    : `https://player.vimeo.com/video/${id}?autoplay=1&title=0&byline=0&portrait=0&dnt=1&color=FF7A3D`;

export function initPlayer(lenis: Lenis | null, reduced: boolean) {
  const root = document.getElementById("player")!;
  const frame = document.getElementById("plFrame")!;
  const bg = root.querySelector<HTMLElement>(".pl-bg")!;
  const elNo = document.getElementById("plNo")!, elTitle = document.getElementById("plTitle")!, elText = document.getElementById("plText")!;
  const link = document.getElementById("plLink") as HTMLAnchorElement;
  const btnPrev = document.getElementById("plPrev") as HTMLButtonElement, btnNext = document.getElementById("plNext") as HTMLButtonElement;
  const btnClose = document.getElementById("plClose") as HTMLButtonElement;

  // the list you can page through is the work cards, in order
  const cards = [...document.querySelectorAll<HTMLElement>(".card[data-vimeo],.card[data-src]")];
  const fromCard = (c: HTMLElement): Item => ({
    id: c.dataset.vimeo || "", src: c.dataset.src, ratio: c.dataset.ratio || "16/9", from: c.querySelector<HTMLElement>(".vis") || c,
    title: c.querySelector("h3")?.textContent?.trim() || "Basel Zidan",
    no: c.querySelector(".no")?.textContent?.trim() || "",
    text: c.querySelector(".txt p")?.textContent?.trim() || "",
  });
  let index = -1, openItem: Item | null = null, lastFocus: Element | null = null;

  const fit = (ratio: string) => {
    const [a, b] = ratio.split("/").map(Number);
    const r = a / b, vw = innerWidth, vh = innerHeight, wide = vw > 900;
    const maxW = wide ? vw * 0.62 : vw - 32, maxH = wide ? vh - 120 : vh * 0.62;
    let w = maxW, h = w / r;
    if (h > maxH) { h = maxH; w = h * r; }
    frame.style.width = Math.round(w) + "px"; frame.style.height = Math.round(h) + "px";
  };

  function fill(it: Item) {
    elNo.textContent = it.no; elTitle.textContent = it.title; elText.textContent = it.text;
    link.href = it.src || `https://vimeo.com/${it.id}`;
    link.hidden = !!it.src; // self-hosted films have no Vimeo page
    btnPrev.hidden = btnNext.hidden = index < 0;
  }

  function load(it: Item) {
    if (it.src) { frame.innerHTML = `<video src="${it.src}" controls autoplay playsinline></video>`; return; }
    frame.innerHTML = `<iframe src="${vimeoSrc(it.id)}" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen title="${it.title.replace(/"/g, "")}"></iframe>`;
  }

  function open(it: Item, i: number) {
    index = i; openItem = it; lastFocus = document.activeElement;
    fill(it); fit(it.ratio);
    root.hidden = false; document.body.classList.add("pl-open"); lenis?.stop();
    frame.innerHTML = "";
    const src = it.from.getBoundingClientRect(), dst = frame.getBoundingClientRect();
    const img = it.from.querySelector("img");
    if (img) frame.style.backgroundImage = `url("${img.currentSrc || img.src}")`;
    if (reduced) { load(it); btnClose.focus(); return; }
    gsap.timeline({ onComplete: () => { load(it); btnClose.focus(); } })
      .fromTo(bg, { opacity: 0 }, { opacity: 1, duration: 0.4 }, 0)
      .fromTo(frame, {
        x: src.left + src.width / 2 - (dst.left + dst.width / 2), y: src.top + src.height / 2 - (dst.top + dst.height / 2),
        scaleX: src.width / dst.width, scaleY: src.height / dst.height, borderRadius: 26,
      }, { x: 0, y: 0, scaleX: 1, scaleY: 1, borderRadius: 18, duration: 0.8, ease: "expo.inOut" }, 0)
      .fromTo(".pl-info > *, .pl-close", { y: 24, opacity: 0 }, { y: 0, opacity: 1, stagger: 0.05, duration: 0.6, ease: "expo.out" }, 0.45);
  }

  function close() {
    if (root.hidden || !openItem) return;
    const it = openItem; openItem = null;
    frame.innerHTML = "";
    const done = () => { root.hidden = true; document.body.classList.remove("pl-open"); lenis?.start(); (lastFocus as HTMLElement | null)?.focus?.({ preventScroll: true }); gsap.set(frame, { clearProps: "transform" }); };
    if (reduced) { done(); return; }
    const src = it.from.getBoundingClientRect(), dst = frame.getBoundingClientRect();
    const visible = src.bottom > 0 && src.top < innerHeight;
    gsap.timeline({ onComplete: done })
      .to(".pl-info > *, .pl-close", { opacity: 0, duration: 0.2 }, 0)
      .to(frame, visible
        ? { x: src.left + src.width / 2 - (dst.left + dst.width / 2), y: src.top + src.height / 2 - (dst.top + dst.height / 2), scaleX: src.width / dst.width, scaleY: src.height / dst.height, borderRadius: 26, duration: 0.6, ease: "expo.inOut" }
        : { scale: 0.85, opacity: 0, duration: 0.4 }, 0)
      .to(bg, { opacity: 0, duration: 0.45 }, 0.15);
  }

  function step(d: number) {
    if (index < 0) return;
    const i = (index + d + cards.length) % cards.length;
    const it = fromCard(cards[i]);
    index = i; openItem = it;
    gsap.timeline()
      .to(frame, { opacity: 0, scale: 0.96, duration: 0.2, onComplete: () => { frame.innerHTML = ""; fill(it); fit(it.ratio); const img = it.from.querySelector("img"); frame.style.backgroundImage = img ? `url("${img.currentSrc || img.src}")` : ""; } })
      .to(frame, { opacity: 1, scale: 1, duration: 0.35, ease: "expo.out", onComplete: () => load(it) });
  }

  // open from cards and from any other data-vimeo button (hero reel, bento player)
  document.addEventListener("click", (e) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>("[data-vimeo],[data-src]");
    if (!t || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    const i = cards.indexOf(t);
    if (i >= 0) open(fromCard(t), i);
    else {
      const twin = cards.find((c) => c.dataset.vimeo === t.dataset.vimeo);
      open(twin ? { ...fromCard(twin), from: t } : { id: t.dataset.vimeo!, ratio: t.dataset.ratio || "16/9", from: t, title: "Basel Zidan", no: "", text: "" }, twin ? cards.indexOf(twin) : -1);
    }
  });
  root.addEventListener("click", (e) => { if ((e.target as HTMLElement).hasAttribute("data-close")) close(); });
  btnClose.addEventListener("click", close);
  btnPrev.addEventListener("click", () => step(-1));
  btnNext.addEventListener("click", () => step(1));
  addEventListener("keydown", (e) => {
    if (root.hidden) return;
    if (e.key === "Escape") close();
    if (e.key === "ArrowRight") step(1);
    if (e.key === "ArrowLeft") step(-1);
    if (e.key === "Tab") { // keep focus inside the dialog
      const f = [...root.querySelectorAll<HTMLElement>("button:not([hidden]),a[href],iframe")];
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });
  addEventListener("resize", () => { if (openItem) fit(openItem.ratio); });

  /* hover previews: a muted Vimeo loop replaces the still while the pointer is on the card */
  if (!reduced && matchMedia("(hover:hover) and (pointer:fine)").matches) {
    cards.forEach((c) => {
      const vis = c.querySelector<HTMLElement>(".vis")!;
      let timer = 0;
      c.addEventListener("pointerenter", () => {
        timer = window.setTimeout(() => {
          if (vis.querySelector("iframe,video")) return;
          if (c.dataset.src) { // self-hosted: a muted loop straight from the file
            const v = document.createElement("video");
            Object.assign(v, { src: c.dataset.src, muted: true, loop: true, playsInline: true, autoplay: true });
            v.setAttribute("aria-hidden", "true");
            v.addEventListener("playing", () => vis.classList.add("live"), { once: true });
            (vis.querySelector(".ph") || vis).appendChild(v); return;
          }
          const [a, b] = (c.dataset.ratio || "16/9").split("/").map(Number);
          const r = a / b, w = vis.clientWidth, h = vis.clientHeight;
          const iw = Math.max(w, h * r), ih = iw / r; // cover the box
          const f = document.createElement("iframe");
          f.src = vimeoSrc(c.dataset.vimeo!, true);
          f.allow = "autoplay; fullscreen";
          f.tabIndex = -1;
          f.setAttribute("aria-hidden", "true");
          f.style.cssText = `width:${iw}px;height:${Math.max(ih, h)}px`;
          f.addEventListener("load", () => vis.classList.add("live"));
          vis.appendChild(f);
        }, 250);
      });
      c.addEventListener("pointerleave", () => {
        clearTimeout(timer);
        vis.classList.remove("live");
        setTimeout(() => { if (!vis.classList.contains("live")) vis.querySelector("iframe,video")?.remove(); }, 300);
      });
    });
  }
}
