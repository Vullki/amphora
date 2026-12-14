// The Vessel: one silver thread per saved memory, drifting into the amphora, and a pour
// of light toward the format being saved. Drawing only; the words live in the page.
// After about ten seconds the scene slows to a still picture, so the popup never needs
// a pause button. With reduced motion it draws that still picture and never moves.
(() => {
  const MAX_THREADS = 24;
  const DRIFT_MS = 10000; // how long the threads drift before slowing to a still
  const AFTER_WORK_MS = 2500; // drift kept after an export, before slowing again
  const COUNT_MS = 1400;
  const FADE_IN_MS = 380;
  const POUR_FADE_MS = 600;

  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const main = document.querySelector('main');
  const panel = document.getElementById('look');
  const jar = panel.querySelector('.jar');
  const canvas = document.getElementById('threads');
  const ctx = canvas.getContext('2d');

  let threads = [];
  let pour = null; // { button, since, until }
  let clock = 0; // scene time, in seconds; it stops when the scene is still
  let speed = 1; // 1 drifting, 0 still, above 1 while working
  let calmAt = 0; // when the slow-down starts
  let frame = 0;
  let last = 0;

  // The same picture every time for the same count.
  function seeded(seed) {
    let s = seed >>> 0;
    return () => {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function thread(random) {
    return {
      // An S: in from the left, a dip, a rise above the rim, then down into the mouth.
      start: 0.36 + random() * 0.56, // height where it enters, as a share of the panel
      bend: 0.16 + random() * 0.26, // the dip, as a share of the width
      lift: 12 + random() * 30, // how deep the dip goes
      reach: 6 + random() * 22, // the rise, just back from the mouth, so it falls in from above
      drop: random() * 10,
      land: (random() - 0.5) * 8, // where it lands across the mouth
      width: 0.55 + random() * 0.55,
      pace: 1 / (3.2 + random() * 3), // glint trips per second
      offset: random(),
      f1: 0.5 + random() * 0.5,
      f2: 0.4 + random() * 0.5,
      p1: random() * Math.PI * 2,
      p2: random() * Math.PI * 2,
      shownAt: null,
    };
  }

  // A rectangle relative to main, which the canvas covers exactly.
  function box(element) {
    const a = element.getBoundingClientRect();
    const m = main.getBoundingClientRect();
    return { x: a.left - m.left, y: a.top - m.top, w: a.width, h: a.height };
  }

  function point(p, u) {
    const v = 1 - u;
    const a = v * v * v, b = 3 * v * v * u, c = 3 * v * u * u, d = u * u * u;
    return [a * p[0] + b * p[2] + c * p[4] + d * p[6], a * p[1] + b * p[3] + c * p[5] + d * p[7]];
  }

  function curve(p) {
    ctx.beginPath();
    ctx.moveTo(p[0], p[1]);
    ctx.bezierCurveTo(p[2], p[3], p[4], p[5], p[6], p[7]);
    ctx.stroke();
  }

  function glint(x, y, alpha) {
    if (alpha < 0.02) return;
    const halo = ctx.createRadialGradient(x, y, 0, x, y, 6);
    halo.addColorStop(0, `rgba(255, 255, 255, ${0.32 * alpha})`);
    halo.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(x, y, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = `rgba(255, 255, 255, ${alpha})`;
    ctx.beginPath();
    ctx.arc(x, y, 1.1, 0, Math.PI * 2);
    ctx.fill();
  }

  function fit() {
    const ratio = devicePixelRatio || 1;
    const w = Math.round(main.clientWidth * ratio);
    const h = Math.round(main.clientHeight * ratio);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  }

  function draw(now) {
    fit();
    ctx.clearRect(0, 0, main.clientWidth, main.clientHeight);
    if (!threads.length && !pour) return;

    const P = box(panel);
    const J = box(jar);
    const mouth = { x: J.x + J.w * 0.49, y: J.y + J.h * 0.03 };

    // Faint under the count, brighter as each thread nears the vessel.
    const shade = ctx.createLinearGradient(P.x, 0, mouth.x, 0);
    shade.addColorStop(0, 'rgba(220, 220, 220, 0)');
    shade.addColorStop(0.18, 'rgba(220, 220, 220, 0.08)');
    shade.addColorStop(0.62, 'rgba(220, 220, 220, 0.16)');
    shade.addColorStop(0.9, 'rgba(232, 232, 232, 0.36)');
    shade.addColorStop(1, 'rgba(244, 244, 244, 0.6)');
    ctx.strokeStyle = shade;

    for (const t of threads) {
      const shown = t.shownAt === null ? 0 : Math.min(1, (now - t.shownAt) / FADE_IN_MS);
      if (!shown) continue;
      const sway = (f, phase) => Math.sin(clock * f + phase);
      const y0 = P.y + P.h * t.start;
      const p = [
        P.x - 6, y0,
        P.x + P.w * t.bend, y0 + t.lift + sway(t.f1, t.p1) * 7,
        mouth.x - t.reach + sway(t.f2, t.p2) * 5, Math.max(P.y + 3, mouth.y - 30 - t.drop + sway(t.f2 * 0.8, t.p1) * 3),
        mouth.x + t.land, mouth.y + 4,
      ];
      ctx.globalAlpha = shown;
      ctx.lineWidth = t.width;
      curve(p);
      ctx.globalAlpha = 1;
      // A glint of light running along it, brightest as it reaches the vessel.
      const u = (t.offset + clock * t.pace) % 1;
      const [x, y] = point(p, u);
      glint(x, y, shown * Math.min(1, u / 0.25, (1 - u) / 0.06) * (0.3 + 0.7 * u));
    }

    if (pour) drawPour(now, J);
  }

  // Streams of light from the vessel to the button being saved.
  function drawPour(now, J) {
    const B = box(pour.button);
    const fade = pour.until ? Math.max(0, 1 - (now - pour.until) / POUR_FADE_MS) : Math.min(1, (now - pour.since) / 240);
    if (!fade) return;
    const sx = J.x + J.w * 0.5;
    const sy = J.y + J.h * 0.86;
    const ex = B.x + B.w * 0.5;
    const ey = B.y + 2;
    const time = (now - pour.since) / 1000;
    const streams = 5;
    for (let k = 0; k < streams; k += 1) {
      const s = k / (streams - 1) - 0.5;
      const p = [sx + s * 6, sy, sx + s * 12, sy + 28, ex + s * B.w * 0.3, ey - 34, ex + s * B.w * 0.42, ey];
      const line = ctx.createLinearGradient(0, sy, 0, ey);
      line.addColorStop(0, `rgba(240, 240, 240, ${0.05 * fade})`);
      line.addColorStop(1, `rgba(240, 240, 240, ${0.3 * fade})`);
      ctx.strokeStyle = line;
      ctx.lineWidth = 0.8;
      curve(p);
      for (let j = 0; j < 2; j += 1) {
        const u = (time * 1.1 + k * 0.19 + j * 0.5) % 1;
        const [x, y] = point(p, u);
        glint(x, y, fade * Math.min(1, u / 0.15, (1 - u) / 0.15));
      }
    }
  }

  function tick(now) {
    frame = 0;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const target = pour && !pour.until ? 2.2 : now < calmAt ? 1 : 0;
    speed += (target - speed) * Math.min(1, dt * 2.5);
    if (target === 0 && speed < 0.004) speed = 0;
    clock += dt * speed;
    if (pour && pour.until && now - pour.until > POUR_FADE_MS) pour = null;

    draw(now);

    const appearing = threads.some((t) => t.shownAt === null || now - t.shownAt < FADE_IN_MS);
    if (speed > 0 || pour || appearing) {
      frame = requestAnimationFrame(tick);
    } else {
      canvas.dataset.still = '';
    }
  }

  function wake() {
    delete canvas.dataset.still;
    if (frame) return;
    last = performance.now();
    frame = requestAnimationFrame(tick);
  }

  function still() {
    draw(performance.now());
    canvas.dataset.still = '';
  }

  // Shows `count` in `numberElement`, counting up from 0, as the threads arrive one by one.
  // Resolves when the number is final.
  function fill(count, numberElement) {
    const format = new Intl.NumberFormat('en');
    const random = seeded(count * 7919 + 17);
    const n = Math.max(1, Math.min(count, MAX_THREADS));
    threads = Array.from({ length: n }, () => thread(random));

    if (reduce || count === 0) {
      numberElement.textContent = format.format(count);
      threads.forEach((t) => { t.shownAt = -Infinity; });
      if (reduce) {
        still();
      } else {
        calmAt = performance.now() + DRIFT_MS;
        wake();
      }
      return Promise.resolve();
    }

    calmAt = performance.now() + DRIFT_MS;
    wake();
    return new Promise((done) => {
      const begin = performance.now();
      const step = (now) => {
        const k = Math.min(1, (now - begin) / COUNT_MS);
        const value = Math.round(count * (1 - (1 - k) ** 4));
        numberElement.textContent = format.format(value);
        threads.forEach((t, i) => {
          if (t.shownAt === null && value >= Math.ceil(((i + 1) * count) / n)) t.shownAt = now;
        });
        if (k < 1) requestAnimationFrame(step);
        else done();
      };
      requestAnimationFrame(step);
    });
  }

  // Starts the pour toward `button`; call the returned function when the work is done.
  function pourInto(button) {
    if (reduce) return () => {};
    const mine = { button, since: performance.now(), until: 0 };
    pour = mine;
    wake();
    return () => {
      if (pour !== mine) return;
      mine.until = performance.now();
      calmAt = mine.until + AFTER_WORK_MS;
      wake();
    };
  }

  // Redraw the still picture when the popup grows (formats shown, a status line added).
  new ResizeObserver(() => { if (!frame) draw(performance.now()); }).observe(main);

  globalThis.AmphoraVessel = { fill, pour: pourInto };
})();
