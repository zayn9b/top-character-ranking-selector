/* Données : characters.js · Mouvement : GSAP · Défilement : Lenis */
const S = window.SITE || {}, C = window.CHARACTERS || [], N = C.length, G = window.gsap || null;
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const mv = d => reduced.matches ? 0 : d, sc = v => reduced.matches ? 1 : v;
const EASE = "power3.out", EXPO = "expo.out";
if (G && reduced.matches) G.globalTimeline.timeScale(3);
const maxDuels = n => { if (n < 2) return 0; const k = Math.ceil(Math.log2(n)); return n * k - 2 ** k + 1; };
const pad = n => String(n).padStart(2, "0");

/* ---------- Lenis : page + feuille, un seul métronome (GSAP) ---------- */
const lenises = new Set();
function smooth(opts) {
  if (!window.Lenis || reduced.matches) return null;
  const l = new Lenis(Object.assign({ lerp: 0.1, smoothWheel: true, autoRaf: false }, opts));
  lenises.add(l); return l;
}
if (G) { G.ticker.add(t => lenises.forEach(l => l.raf(t * 1000))); G.ticker.lagSmoothing(0); }
else { const loop = t => { lenises.forEach(l => l.raf(t)); requestAnimationFrame(loop); }; requestAnimationFrame(loop); }
const pageLenis = smooth();
const toTop = () => pageLenis ? pageLenis.scrollTo(0, { immediate: true, force: true }) : scrollTo(0, 0);

/* ---------- Moteur : tri fusion rejoué à partir des réponses ---------- */
function run(order, answers) {
  let i = 0;
  const cmp = (a, b) => { if (i < answers.length) return answers[i++]; throw { pending: [a, b] }; };
  const sort = arr => {
    if (arr.length < 2) return arr;
    const m = arr.length >> 1, l = sort(arr.slice(0, m)), r = sort(arr.slice(m)), out = [];
    let x = 0, y = 0;
    while (x < l.length && y < r.length) out.push(cmp(l[x], r[y]) ? l[x++] : r[y++]);
    return out.concat(l.slice(x), r.slice(y));
  };
  try { return { done: sort(order) }; }
  catch (e) { if (e.pending) return { pending: e.pending }; throw e; }
}
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
let st = null, lock = false, current = null;       // st = { order, answers, hist:[{w,l}], a, final }

/* ---------- Couleurs : chaque personnage a sa lumière ---------- */
const HUES = ["#a8d0ff", "#a9ecd9", "#ffc9ab", "#ffb7d1", "#bcd6ff", "#ffe0a8", "#a6e6f5", "#f5bccd"];
const glowOf = i => C[i].glow || HUES[i % HUES.length];
const hx = n => Math.round(Math.max(0, Math.min(255, n))).toString(16).padStart(2, "0");
function boost(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; let h = 0, s = 0, l = (mx + mn) / 2;
  if (d) { s = l > .5 ? d / (2 - mx - mn) : d / (mx + mn); h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h /= 6; }
  s = Math.min(Math.max(s, .6), .85); l = .78;
  const q = l < .5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
  const f = t => { t = (t + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
  return "#" + hx(f(h + 1 / 3) * 255) + hx(f(h) * 255) + hx(f(h - 1 / 3) * 255);
}
function sampleGlow(c) {                           // teinte dominante de l'image, si le serveur l'autorise
  if (!c.image || c.glow) return;
  const i = new Image(); i.crossOrigin = "anonymous"; i.referrerPolicy = "no-referrer";
  i.onload = () => {
    try {
      const cv = document.createElement("canvas"); cv.width = cv.height = 16;
      const x = cv.getContext("2d", { willReadFrequently: true }); x.drawImage(i, 0, 0, 16, 16);
      const d = x.getImageData(0, 0, 16, 16).data; let r = 0, g = 0, b = 0, t = 0;
      for (let k = 0; k < d.length; k += 4) {
        const mx = Math.max(d[k], d[k + 1], d[k + 2]), mn = Math.min(d[k], d[k + 1], d[k + 2]), w = ((mx - mn) / (mx || 1)) ** 2 * (mx / 255) + .001;
        r += d[k] * w; g += d[k + 1] * w; b += d[k + 2] * w; t += w;
      }
      c.glow = boost(r / t, g / t, b / t);
    } catch (e) { /* image protégée : on garde la teinte du thème */ }
  };
  i.src = c.image;
}

/* ---------- Composants ---------- */
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const nameOf = c => String(c.name || "?").trim() || "?";
const TICK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
function stats(i) {
  let w = 0, l = 0;
  if (st) for (const h of st.hist) { if (h.w === i) w++; else if (h.l === i) l++; }
  const n = w + l; return { w, l, n, rate: n ? w / n : 0 };
}
const statusText = s => !s.n ? "Nouveau" : !s.l ? "Invaincu" : s.w + " V · " + s.l + " D";
function art(i) {
  const c = C[i], box = el("span", "art tone" + (i % 3));
  box.setAttribute("aria-hidden", "true");
  box.append(el("span", "initial", Array.from(nameOf(c))[0].toUpperCase()));
  if (c.image) {
    const img = new Image();
    img.alt = ""; img.decoding = "async"; img.draggable = false; img.referrerPolicy = "no-referrer";
    const show = () => { img.classList.add("on"); box.classList.add("loaded"); };
    img.onload = show; img.onerror = () => img.remove();
    img.src = c.image;
    if (img.complete && img.naturalWidth) { img.classList.add("now"); show(); }
    box.append(img);
  }
  return box;
}
function meter(s) {
  const m = el("span", "meter"), t = el("span", "bar-track"), b = document.createElement("i");
  b.style.width = Math.round(s.rate * 100) + "%"; t.append(b);
  m.append(t, el("em", "", s.n ? Math.round(s.rate * 100) + " %" : "—"));
  return m;
}
/* kind : thumb | fan | card | tile | mini */
function face(i, kind, o = {}) {
  const f = el("span", "frame k-" + kind), s = stats(i);
  f.style.setProperty("--g", glowOf(i));
  f.append(art(i));
  if (kind === "thumb") return f;
  f.append(el("span", "shade"), el("span", "glare"));
  const top = el("span", "top");
  if (kind !== "mini") top.append(el("span", "tag", o.tag || "N°" + pad(i + 1)));
  top.append(el("span", "chip" + (s.n && !s.l ? " ok" : ""), statusText(s)));
  const cap = el("span", "cap"); cap.append(el("span", "nm", nameOf(C[i])), meter(s));
  f.append(top, cap);
  return f;
}
const fine = matchMedia("(hover:hover) and (pointer:fine)");
/* Tilt 3D + glare + parallaxe de l'image, suivis à la souris */
function interactive(root, tilt, art, o) {
  if (!G || reduced.matches) return;
  G.set(tilt, { transformPerspective: 1000 }); if (art) G.set(art, { scale: 1.08 });
  const rx = G.quickTo(tilt, "rotationX", { duration: .7, ease: EASE }), ry = G.quickTo(tilt, "rotationY", { duration: .7, ease: EASE });
  const ax = art && G.quickTo(art, "x", { duration: .9, ease: EASE }), ay = art && G.quickTo(art, "y", { duration: .9, ease: EASE });
  const aim = (px, py) => { rx((.5 - py) * o.max * 2); ry((px - .5) * o.max * 2); if (art) { ax((.5 - px) * 20); ay((.5 - py) * 20); } root.style.setProperty("--mx", px * 100 + "%"); root.style.setProperty("--my", py * 100 + "%"); };
  const enter = () => { if (lock) return; root.classList.add("hot"); G.to(tilt, { y: -o.lift, scale: 1.02, duration: .6, ease: EASE, overwrite: "auto" }); if (art) G.to(art, { scale: 1.15, duration: 1.1, ease: EASE, overwrite: "auto" }); };
  const leave = () => { root.classList.remove("hot"); rx(0); ry(0); if (art) { ax(0); ay(0); G.to(art, { scale: 1.08, duration: .9, ease: EASE, overwrite: "auto" }); } G.to(tilt, { y: 0, scale: 1, duration: .8, ease: EASE, overwrite: "auto" }); };
  root.addEventListener("pointerenter", e => e.pointerType === "mouse" && enter());
  root.addEventListener("pointermove", e => { if (e.pointerType !== "mouse" || lock) return; const r = root.getBoundingClientRect(); aim((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height); });
  root.addEventListener("pointerleave", e => e.pointerType === "mouse" && leave());
  root.addEventListener("focus", () => { if (root.matches(":focus-visible")) { aim(.5, .35); enter(); } });
  root.addEventListener("blur", leave);
  root.addEventListener("pointerdown", () => !lock && G.to(tilt, { scale: .975, duration: .18, ease: EASE, overwrite: "auto" }));
  ["pointerup", "pointercancel"].forEach(ev => root.addEventListener(ev, () => !lock && G.to(tilt, { scale: root.classList.contains("hot") ? 1.02 : 1, duration: .45, ease: EASE, overwrite: "auto" })));
}
/* Titre : mots en deux graisses, lettres montées en GSAP */
function split(h, parts) {
  h.textContent = ""; h.setAttribute("aria-label", parts.map(p => p.t).join(" "));
  parts.forEach(p => p.t.split(" ").forEach(word => {
    const w = el("span", "w " + p.cls); w.setAttribute("aria-hidden", "true");
    for (const ch of word) w.append(el("span", "ch", ch));
    h.append(w, " ");
  }));
}
const twoWeights = t => { const a = String(t).trim().split(" "); return a.length > 1 ? [{ t: a[0], cls: "thin" }, { t: a.slice(1).join(" "), cls: "bold" }] : [{ t: a[0], cls: "bold" }]; };

/* ---------- Atmosphère ---------- */
const blobs = $$(".blob"), ACCENT = ["#a8d0ff", "#ffc9ab", "#a9ecd9"];
function ambient(cols, o = {}) {
  if (!G) return;
  cols.forEach((c, k) => G.to(blobs[k], { color: c, opacity: [.5, .48, .26][k] * (o.k || 1), scale: o.scale ? o.scale[k] : 1, duration: o.d || 1.8, ease: "power2.inOut", overwrite: "auto" }));
}
function atmosphere() {
  if (!G || reduced.matches) return;
  blobs.forEach((b, i) => G.to(b, { x: () => G.utils.random(-7, 7) + "vw", y: () => G.utils.random(-6, 6) + "vh", duration: G.utils.random(9, 14), ease: "sine.inOut", repeat: -1, yoyo: true, repeatRefresh: true, delay: i }));
  const box = $("#motes");
  for (let i = 0; i < 28; i++) {
    const m = el("i", "mote"), s = G.utils.random(1, 2.6);
    m.style.cssText = "left:" + G.utils.random(0, 100) + "%;top:" + G.utils.random(0, 100) + "%;width:" + s + "px;height:" + s + "px;opacity:0";
    box.append(m);
    G.to(m, { y: -G.utils.random(50, 150), x: G.utils.random(-30, 30), opacity: G.utils.random(.2, .75), duration: G.utils.random(5, 10), ease: "sine.inOut", repeat: -1, yoyo: true, delay: G.utils.random(0, 5) });
  }
  const bx = G.quickTo("#blobs", "x", { duration: 2, ease: EASE }), by = G.quickTo("#blobs", "y", { duration: 2, ease: EASE });
  addEventListener("pointermove", e => { bx((e.clientX / innerWidth - .5) * -50); by((e.clientY / innerHeight - .5) * -40); }, { passive: true });
}

/* ---------- Accueil ---------- */
let fanN = 0;
const fanPose = i => { const d = i - (fanN - 1) / 2; return { rotation: d * 6.5, y: d * d * 16 }; };
function gallery() {
  const ids = [...new Map(C.map((c, i) => [c.image || "nom:" + c.name, i])).values()];
  fanN = Math.min(5, ids.length); if (!fanN) return;
  $("#fanIn").replaceChildren(...Array.from({ length: fanN }, (_, k) => {
    const i = ids[Math.floor(k * ids.length / fanN)], fi = el("span", "fi"), fc = el("span", "fc");
    fc.style.setProperty("--g", glowOf(i)); fc.append(face(i, "fan")); fi.append(fc); return fi;
  }));
  if (G) G.set(".fi", { y: i => fanPose(i).y, rotation: i => fanPose(i).rotation });
  if (G && !reduced.matches) {
    const fy = G.quickTo("#fanIn", "rotationY", { duration: 1.2, ease: EASE }), fx = G.quickTo("#fanIn", "rotationX", { duration: 1.2, ease: EASE });
    $("#start").addEventListener("pointermove", e => { if (e.pointerType !== "mouse") return; fy((e.clientX / innerWidth - .5) * 16); fx((.5 - e.clientY / innerHeight) * 8); });
  }
}
function homeIntro() {
  if (!G) return;
  G.timeline({ defaults: { ease: EXPO } })
    .from("#title .ch", { yPercent: 118, rotation: 7, opacity: 0, duration: 1.3, stagger: .035 }, 0)
    .from(".home .eyebrow, .intro, .entry", { y: mv(24), opacity: 0, duration: 1.1, stagger: .1, clearProps: "opacity,transform" }, .35)
    .fromTo(".fi", { y: i => fanPose(i).y + mv(180), rotation: i => fanPose(i).rotation * 2.6, opacity: 0, scale: .8 },
      { y: i => fanPose(i).y, rotation: i => fanPose(i).rotation, opacity: 1, scale: 1, duration: 1.6, ease: "back.out(1.25)", stagger: { each: .09, from: "center" } }, .25)
    .add(() => { if (reduced.matches) return; $$(".fc").forEach((fc, k) => G.to(fc, { y: k % 2 ? 9 : -9, rotation: k % 2 ? 1.2 : -1.2, duration: 3.2 + k * .4, ease: "sine.inOut", repeat: -1, yoyo: true })); }, 1.4);
}

/* ---------- Choix ---------- */
function card(i) {
  const root = el("button", "card"), tilt = el("span", "tilt"), f = face(i, "card"), tick = el("span", "tick");
  root.type = "button"; root.dataset.idx = i; root.style.setProperty("--g", glowOf(i));
  root.setAttribute("aria-label", "Choisir " + nameOf(C[i]));
  tick.innerHTML = TICK;
  f.append(el("span", "ring"), tick); tilt.append(f); root.append(tilt, el("span", "fx"));
  interactive(root, tilt, f.querySelector(".art"), { max: 9, lift: 10 });
  return root;
}
function spark(root, col, n = 18, dist = 1) {
  const fx = root.querySelector(".fx"); if (!G || !fx) return;
  for (let k = 0; k < n; k++) {
    const p = el("i", "sp"), a = Math.random() * 6.283, d = (110 + Math.random() * 190) * dist;
    p.style.setProperty("--sc", Math.random() < .35 ? "#fff" : col); fx.append(p);
    G.fromTo(p, { x: 0, y: 0, scale: .4 + Math.random(), opacity: 1 }, { x: Math.cos(a) * d, y: Math.sin(a) * d, scale: 0, opacity: 0, duration: .8 + Math.random() * .7, ease: "power3.out", onComplete: () => p.remove() });
  }
}
function choose(win, lose) {
  if (lock) return; lock = true;
  const wi = +win.dataset.idx, li = +lose.dataset.idx, dir = lose === $("#duel").children[0] ? -1 : 1, col = glowOf(wi);
  const commit = () => { st.hist.push({ w: wi, l: li }); st.answers.push(wi === st.a); render(); setTimeout(() => lock = false, 450); };
  if (!G) return commit();
  win.focus({ preventScroll: true }); win.classList.add("hot", "won");
  const wt = win.querySelector(".tilt");
  G.set([win, lose], { transformPerspective: 1300 });
  spark(win, col);
  G.timeline({ onComplete: commit })
    .addLabel("hit")
    .to(wt, { rotationX: 0, rotationY: 0, y: -14, duration: .3, ease: EASE, overwrite: "auto" }, "hit")
    .to(win.querySelector(".art"), { scale: 1.2, x: 0, y: 0, duration: .8, ease: EASE, overwrite: "auto" }, "hit")
    .to(win.querySelector(".ring"), { opacity: 1, duration: .2 }, "hit")
    .fromTo(win.querySelector(".tick"), { scale: .3, opacity: 0, rotation: -40 }, { scale: 1, opacity: 1, rotation: 0, duration: .55, ease: "back.out(3)" }, "hit")
    .to(wt, { scale: 1.075, duration: .17, yoyo: true, repeat: 1, ease: "sine.inOut" }, "hit+=.1")
    .to(win, { "--halo": 1, duration: .22, yoyo: true, repeat: 1, ease: "sine.out" }, "hit")
    .to(blobs.slice(0, 2), { color: col, opacity: .85, scale: 1.18, duration: .4, ease: "power2.out", overwrite: "auto" }, "hit")
    .to(lose, { x: dir * 170, rotationY: dir * 34, scale: .82, opacity: 0, filter: "blur(18px)", duration: .5, ease: "power3.in" }, "hit")
    .to(win, { y: -26, scale: 1.1, opacity: 0, filter: "blur(10px)", duration: .32, ease: "power2.in" }, "hit+=.42");
}
function enterCards(cards, first) {
  if (!G) return;
  G.set(cards, { transformPerspective: 1300 });
  if (first) { G.fromTo(cards, { opacity: 0, y: mv(80), scale: .92, rotationX: 14 }, { opacity: 1, y: 0, scale: 1, rotationX: 0, duration: 1.2, ease: EXPO, stagger: .1, clearProps: "transform,opacity" }); return; }
  G.fromTo(cards, { x: i => i ? mv(220) : -mv(220), rotationY: i => i ? -30 : 30, scale: .86 }, { x: 0, rotationY: 0, scale: 1, duration: .95, ease: "back.out(1.5)", stagger: .09, clearProps: "transform" });
  G.fromTo(cards, { opacity: 0, filter: "blur(16px)" }, { opacity: 1, filter: "blur(0px)", duration: .7, ease: "power2.out", stagger: .09, clearProps: "filter,opacity" });
}
let shown = 1;
function setCount(n, max) {
  $("#max").textContent = max; $("#track").setAttribute("aria-valuemax", max); $("#track").setAttribute("aria-valuenow", n);
  if (!G) { $("#cur").textContent = n; return; }
  const o = { v: shown }; shown = n;
  G.to(o, { v: n, duration: .7, ease: EASE, onUpdate: () => $("#cur").textContent = Math.round(o.v) });
  G.fromTo("#cur", { y: mv(10), opacity: .3 }, { y: 0, opacity: 1, duration: .6, ease: EXPO });
  G.to("#fill", { scaleX: n / max, duration: .9, ease: EASE, overwrite: true });
}

/* ---------- Classement : Bento ---------- */
function tile(i, rank, total) {
  const t = el("article", "tile t" + Math.min(rank, 5) + (rank === 1 ? " hero" : rank <= 4 ? " feat" : " sm"));
  t.dataset.rank = rank; t.style.setProperty("--g", glowOf(i));
  if (rank > 4) {
    const r = total - 4, k = rank - 5, rem = r % 4;
    if ((rem === 1 && k === r - 1) ) t.dataset.sd = 4;
    else if (rem === 2 && k >= r - 2) t.dataset.sd = 2;
    else if (rem === 3 && k === r - 1) t.dataset.sd = 2;
    if (r % 2 && k === r - 1) t.dataset.sm = 2;
  }
  if (rank === 1) t.append(el("span", "spin"));
  const f = face(i, "tile", { tag: rank === 1 ? "✦ Ton favori" : rank <= 4 ? "N°" + rank : pad(rank) });
  if (rank === 1) f.append(el("span", "rays"), el("span", "numeral", "01"), el("span", "flash"));
  t.append(f);
  interactive(t, t, f.querySelector(".art"), { max: rank === 1 ? 5 : 7, lift: 0 });
  return t;
}
const rowsIO = G && "IntersectionObserver" in window ? new IntersectionObserver(es => {
  es.filter(e => e.isIntersecting).forEach((e, k) => { rowsIO.unobserve(e.target); G.to(e.target, { opacity: 1, y: 0, scale: 1, duration: .95, ease: EXPO, delay: k * .07, clearProps: "opacity,y,scale" }); });
}, { rootMargin: "0px 0px -8% 0px" }) : null;
function revealResult(order) {
  if (!G) return;
  const tiles = $$("#bento .tile"), hero = tiles[0], feat = tiles.slice(1, 4), small = tiles.slice(4);
  ambient([glowOf(order[0]), glowOf(order[1] ?? order[0]), glowOf(order[2] ?? order[0])], { k: 1.25, scale: [1.25, 1.1, 1.1], d: 2.2 });
  G.set(feat, { opacity: 0 }); small.forEach(t => { G.set(t, { opacity: 0, y: mv(46), scale: .96 }); rowsIO && rowsIO.observe(t); });
  if (!rowsIO) G.set(small, { opacity: 1, y: 0, scale: 1 });
  G.timeline({ defaults: { ease: EXPO } })
    .from("#resTitle .ch", { yPercent: 118, rotation: 6, opacity: 0, duration: 1.3, stagger: .03 }, 0)
    .from(".result-head .eyebrow, .result-head .actions", { y: mv(20), opacity: 0, duration: 1, stagger: .14, clearProps: "opacity,transform" }, .25)
    .fromTo(hero, { opacity: 0, scale: .8, y: mv(100), filter: "blur(26px)" }, { opacity: 1, scale: 1, y: 0, filter: "blur(0px)", duration: 1.6, clearProps: "filter" }, .5)
    .fromTo(hero.querySelector(".flash"), { opacity: .9 }, { opacity: 0, duration: 1.4, ease: "power2.out" }, .95)
    .from(hero.querySelector(".numeral"), { yPercent: 40, opacity: 0, duration: 1.4 }, .9)
    .fromTo(feat, { opacity: 0, y: mv(80), scale: .92, rotationX: 10 }, { opacity: 1, y: 0, scale: 1, rotationX: 0, duration: 1.2, stagger: .13, ease: "back.out(1.35)", clearProps: "opacity,y,scale" }, 1.0)
    .add(() => { if (reduced.matches) return; G.to(hero.querySelector(".spin"), { rotation: 360, duration: 8, ease: "none", repeat: -1 }); G.fromTo(hero.querySelector(".rays"), { rotation: -7 }, { rotation: 7, duration: 6, ease: "sine.inOut", repeat: -1, yoyo: true }); }, .6);
}

/* ---------- Affichage ---------- */
function view(id) {
  const changed = current !== id; current = id;
  ["start", "duelView", "result"].forEach(s => $("#" + s).hidden = s !== id);
  $("#tools").hidden = id !== "duelView";
  document.body.dataset.view = id;
  return changed;
}
function render() {
  if (!st) { if (view("start")) { toTop(); ambient(ACCENT, { d: 2.4 }); homeIntro(); } return; }
  const r = run(st.order, st.answers), max = maxDuels(N);
  if (r.done) {
    const changed = view("result"); st.final = r.done;
    $$("#bento .spin,#bento .rays").forEach(e => G && G.killTweensOf(e));
    const b = $("#bento"); b.className = "bento n" + Math.min(N, 4);
    b.replaceChildren(...r.done.map((idx, k) => tile(idx, k + 1, N)));
    $("#resEyebrow").textContent = "Classement final · " + st.hist.length + " choix";
    toTop(); $("#resTitle").focus({ preventScroll: true });
    if (changed) revealResult(r.done);
    return;
  }
  const first = view("duelView"), n = st.answers.length, [a, b] = r.pending, pair = n % 2 ? [b, a] : [a, b];
  st.a = a;
  $("#undo").disabled = n === 0;
  if (first) { shown = 1; $("#cur").textContent = 1; if (G) { G.set("#fill", { scaleX: 0 }); G.from(".stage-head .ch", { yPercent: 118, rotation: 5, opacity: 0, duration: 1.1, stagger: .03, ease: EXPO }); G.from(".progress", { y: mv(14), opacity: 0, duration: .9, ease: EXPO, delay: .2, clearProps: "opacity,transform" }); } }
  setCount(n + 1, max);
  ambient([glowOf(pair[0]), glowOf(pair[1]), ACCENT[2]], { scale: [1 + Math.random() * .2, 1 + Math.random() * .2, 1], d: 1.6 });
  const cards = pair.map(card);
  cards.forEach((btn, i) => btn.onclick = () => choose(btn, cards[1 - i]));
  const side = [...$("#duel").children].indexOf(document.activeElement);
  $("#duel").replaceChildren(...cards);
  if (side >= 0) cards[side].focus({ preventScroll: true });
  enterCards(cards, first);
  if (G) G.from(".card .bar-track i", { scaleX: 0, duration: 1.3, ease: EXPO, delay: .25 });
}

/* ---------- Feuille « Classement de personnages » ---------- */
const panel = $("#panel"), brand = $("#brandBtn"), phone = matchMedia("(max-width:639px)");
let sheetLenis = null, tab = "roster", closing = false, filter = "all";
function standings() {
  const w = C.map((_, i) => stats(i).w), l = C.map((_, i) => stats(i).l);
  return C.map((_, i) => i).sort((x, y) => (w[y] - w[x]) || (l[x] - l[y]) || x - y);
}
function buildRoster() {
  const all = C.map((_, i) => i), cnt = { all: N, unbeaten: all.filter(i => { const s = stats(i); return s.n && !s.l; }).length, fresh: all.filter(i => !stats(i).n).length };
  $$(".chip-btn").forEach(b => { b.querySelector("em").textContent = cnt[b.dataset.f]; b.setAttribute("aria-pressed", String(b.dataset.f === filter)); });
  const ids = all.filter(i => filter === "all" || (filter === "unbeaten" && stats(i).n && !stats(i).l) || (filter === "fresh" && !stats(i).n));
  $("#mgrid").replaceChildren(...ids.map(i => { const li = el("li"); li.append(face(i, "mini")); return li; }));
  $("#mEmpty").hidden = !!ids.length;
}
function buildLive() {
  const live = $("#live"), note = $("#liveNote");
  if (!st || (!st.hist.length && !st.final)) {
    live.replaceChildren(); live.hidden = true; note.className = "empty"; note.textContent = "Lance une partie : ton classement se construit ici, choix après choix."; return;
  }
  live.hidden = false; note.className = "live-note";
  note.textContent = st.final ? "Classement final · " + st.hist.length + " choix" : "Provisoire · " + st.hist.length + (st.hist.length > 1 ? " choix faits" : " choix fait");
  live.replaceChildren(...standings().map((idx, k) => {
    const s = stats(idx), li = el("li", k < 3 ? "top3" : ""), m = meter(s); m.querySelector("em").textContent = s.n ? s.w + " V · " + s.l + " D" : "—";
    li.append(el("span", "rank", k + 1), face(idx, "thumb"), el("span", "label", nameOf(C[idx])), m); return li;
  }));
}
function setTab(name, animate) {
  tab = name; const roster = name === "roster", btn = $(roster ? "#tabRoster" : "#tabLive");
  [["roster", "#tabRoster"], ["live", "#tabLive"]].forEach(([k, s]) => { $(s).setAttribute("aria-selected", String(k === name)); $(s).tabIndex = k === name ? 0 : -1; });
  $("#paneRoster").hidden = !roster; $("#paneLive").hidden = roster;
  roster ? buildRoster() : buildLive();
  const to = { x: btn.offsetLeft, width: btn.offsetWidth };
  if (G) {
    animate ? G.to("#segThumb", Object.assign({ duration: .6, ease: EXPO, overwrite: true }, to)) : G.set("#segThumb", to);
    if (animate) G.from(roster ? "#mgrid > li, .chips" : "#live > li, #liveNote", { opacity: 0, y: mv(14), scale: .97, duration: .7, ease: EXPO, stagger: .04, clearProps: "opacity,transform" });
  } else { const t = $("#segThumb"); t.style.transform = "translateX(" + to.x + "px)"; t.style.width = to.width + "px"; }
  if (sheetLenis) { sheetLenis.scrollTo(0, { immediate: true, force: true }); sheetLenis.resize(); } else $("#sheetScroll").scrollTop = 0;
}
function openPanel() {
  if (panel.open) return;
  $("#panelFoot").hidden = !st; brand.setAttribute("aria-expanded", "true"); panel.showModal();
  if (pageLenis) pageLenis.stop();
  sheetLenis = smooth({ wrapper: $("#sheetScroll"), content: $("#sheetContent") });
  setTab(st && (st.hist.length || st.final) ? "live" : "roster", false);
  if (G) {
    G.fromTo(".sheet", phone.matches ? { yPercent: 100 } : { y: mv(50), opacity: 0, scale: sc(.95), filter: "blur(12px)" }, { yPercent: 0, y: 0, opacity: 1, scale: 1, filter: "blur(0px)", duration: .85, ease: EXPO, clearProps: "transform,opacity,filter" });
    G.from(".sheet-head > *, .seg, #sheetContent > div > *", { opacity: 0, y: mv(14), duration: .8, ease: EXPO, stagger: .05, delay: .12, clearProps: "opacity,transform" });
  }
}
function closePanel(after) {
  if (!panel.open || closing) return; closing = true;
  const done = () => {
    panel.close();
    if (sheetLenis) { sheetLenis.destroy(); lenises.delete(sheetLenis); sheetLenis = null; }
    if (pageLenis) pageLenis.start();
    if (G) G.set(".sheet", { clearProps: "opacity,transform,filter" });
    brand.setAttribute("aria-expanded", "false"); closing = false; if (after) after();
  };
  if (G) G.to(".sheet", phone.matches ? { yPercent: 100, duration: .45, ease: "power3.in", onComplete: done } : { y: mv(30), opacity: 0, scale: sc(.97), filter: "blur(8px)", duration: .3, ease: "power2.in", onComplete: done });
  else setTimeout(done, 150);
}
brand.onclick = openPanel;
$("#panelClose").onclick = () => closePanel();
panel.addEventListener("click", e => { if (e.target === panel) closePanel(); });
panel.addEventListener("cancel", e => { e.preventDefault(); closePanel(); });
$("#tabRoster").onclick = () => tab !== "roster" && setTab("roster", true);
$("#tabLive").onclick = () => tab !== "live" && setTab("live", true);
panel.addEventListener("keydown", e => {
  if ((e.key !== "ArrowLeft" && e.key !== "ArrowRight") || !e.target.closest(".seg-btn")) return;
  e.preventDefault(); const b = $(e.key === "ArrowLeft" ? "#tabRoster" : "#tabLive"); b.click(); b.focus();
});
$$(".chip-btn").forEach(b => b.onclick = () => {
  filter = b.dataset.f; buildRoster();
  if (G) G.from("#mgrid > li", { opacity: 0, y: mv(16), scale: .95, duration: .7, ease: EXPO, stagger: .035, clearProps: "opacity,transform" });
  if (sheetLenis) sheetLenis.resize();
});
$("#panelHome").onclick = async () => {
  if (st && !st.final && st.answers.length && !(await ask("Revenir à l’accueil ?", "Ta progression sera perdue.", "Quitter"))) return;
  closePanel(() => { st = null; render(); $("#goBtn").focus({ preventScroll: true }); });
};
$("#panelTitle").textContent = "Classement de personnages";
$("#panelCount").textContent = N + (N > 1 ? " personnages" : " personnage");

/* ---------- Confirmation ---------- */
const dlg = $("#confirm");
function ask(title, text, ok) {
  return new Promise(res => {
    $("#cTitle").textContent = title; $("#cText").textContent = text; $("#cYes").textContent = ok; dlg.showModal();
    if (G) G.fromTo(".alert", { scale: sc(.9), opacity: 0, filter: "blur(10px)" }, { scale: 1, opacity: 1, filter: "blur(0px)", duration: .7, ease: EXPO, clearProps: "filter" });
    const end = v => { dlg.close(); res(v); };
    $("#cYes").onclick = () => end(true); $("#cNo").onclick = () => end(false); dlg.oncancel = e => { e.preventDefault(); end(false); };
  });
}

/* ---------- Actions ---------- */
function begin() { st = { order: shuffle(C.map((_, i) => i)), answers: [], hist: [] }; current = null; render(); toTop(); $(".card")?.focus({ preventScroll: true }); }
function start() {
  if (G && current === "start" && !reduced.matches) {
    lock = true;
    G.to(".home-copy, .fan", { y: -30, opacity: 0, filter: "blur(12px)", duration: .45, ease: "power2.in", stagger: .05, onComplete: () => { G.set(".home-copy, .fan", { clearProps: "all" }); lock = false; begin(); } });
  } else begin();
}
$("#goBtn").onclick = start;
$("#again").onclick = begin;
$("#reset").onclick = async () => {
  if (lock) return;
  if (st && st.answers.length && !(await ask("Recommencer ?", "Ta progression actuelle sera perdue.", "Recommencer"))) return;
  begin();
};
$("#undo").onclick = () => { if (!lock && st && st.answers.length) { st.answers.pop(); st.hist.pop(); render(); } };

let copyTimer;
const copyLabel = (txt, msg) => { $("#copy").textContent = txt; $("#copyStatus").textContent = msg; };
$("#copy").onclick = async () => {
  const txt = (S.title || "Classement") + "\n" + st.final.map((i, k) => (k + 1) + ". " + nameOf(C[i])).join("\n");
  let ok = true;
  try { await navigator.clipboard.writeText(txt); }
  catch (e) { const t = el("textarea", "sr"); t.value = txt; document.body.append(t); t.select(); ok = document.execCommand("copy"); t.remove(); $("#copy").focus({ preventScroll: true }); }
  copyLabel(ok ? "Classement copié" : "Copie impossible", ok ? "Classement copié" : "Copie impossible");
  clearTimeout(copyTimer); copyTimer = setTimeout(() => copyLabel("Copier le classement", ""), 1800);
};
document.addEventListener("keydown", e => {
  if (panel.open || dlg.open || !st || $("#duelView").hidden || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
  const i = e.key === "ArrowLeft" ? 0 : e.key === "ArrowRight" ? 1 : -1;
  if (i >= 0) { e.preventDefault(); if (!e.repeat) $("#duel").children[i]?.click(); }
  else if (e.key === "Backspace") { e.preventDefault(); $("#undo").click(); }
});
document.addEventListener("touchstart", () => {}, { passive: true });

/* ---------- Init ---------- */
const sub = S.subtitle || "classement";
$("#brandText").textContent = sub.charAt(0).toUpperCase() + sub.slice(1);
split($("#title"), twoWeights(S.title || "Lequel préfères-tu ?"));
split($("#duelTitle"), [{ t: "Lequel", cls: "thin" }, { t: "préfères-tu ?", cls: "bold" }]);
split($("#resTitle"), [{ t: "Ton", cls: "thin" }, { t: "classement", cls: "bold" }]);
$("#intro").textContent = S.intro || "";
$("#eyebrow").textContent = N + (N > 1 ? " personnages" : " personnage") + " · " + maxDuels(N) + " choix";
document.title = S.title || "Classement";
if (N < 2) { $("#goBtn").hidden = true; $("#intro").textContent = "Ajoute au moins 2 personnages dans characters.js."; }
C.forEach(sampleGlow);
gallery(); atmosphere();
const preloaded = [];
(window.requestIdleCallback || setTimeout)(() => C.forEach(c => { if (c.image) { const i = new Image(); i.referrerPolicy = "no-referrer"; i.src = c.image; preloaded.push(i); } }));
Promise.race([document.fonts ? document.fonts.ready : 0, new Promise(r => setTimeout(r, 900))]).then(() => { document.body.classList.add("ready"); render(); });
