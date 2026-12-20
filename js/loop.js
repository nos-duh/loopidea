/*
 * loopidea: opening intro + live ∞ hero animation.
 * Ported to JavaScript canvas from Hudson's Java GraphicsRecursionProjectDrawing
 * (Mandelbrot zoom, recursive squares, recursive heptagons, icosahedra on an ∞ path).
 */
(function () {
  "use strict";

  const PHI = (1 + Math.sqrt(5)) / 2;
  const VERTS = [
    [-1, PHI, 0], [1, PHI, 0], [-1, -PHI, 0], [1, -PHI, 0],
    [0, -1, PHI], [0, 1, PHI], [0, -1, -PHI], [0, 1, -PHI],
    [PHI, 0, -1], [PHI, 0, 1], [-PHI, 0, -1], [-PHI, 0, 1],
  ];
  // Face 18 is {8, 6, 7}. The Java version had {3, 6, 7}, which drew the
  // edge 3–7 straight through the inside of the icosahedron.
  const FACES = [
    [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
    [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
    [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
    [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
  ];
  // the 30 unique edges, so each line is drawn once
  const EDGES = (() => {
    const seen = new Set(), out = [];
    for (const [a, b, c] of FACES) {
      for (const [p, q] of [[a, b], [b, c], [c, a]]) {
        const k = Math.min(p, q) + "-" + Math.max(p, q);
        if (!seen.has(k)) { seen.add(k); out.push([p, q]); }
      }
    }
    return out;
  })();

  const HERO_ALPHA = 0.9; // brightness of the ∞, shared by the intro and the title screen
  const clamp01 = (v) => Math.min(1, Math.max(0, v));
  const ease = (t) => Math.sin(clamp01(t) * Math.PI / 2);
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- canvas helper (sharp on hi-DPI screens) ---------- */
  function setupCanvas(canvas) {
    const ctx = canvas.getContext("2d");
    const state = { ctx, W: 0, H: 0 };
    function resize() {
      const r = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      state.W = Math.max(1, r.width);
      state.H = Math.max(1, r.height);
      canvas.width = Math.round(state.W * dpr);
      canvas.height = Math.round(state.H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    resize();
    new ResizeObserver(resize).observe(canvas);
    return state;
  }

  /* ---------- icosahedra on the ∞ path ---------- */
  // x = sin(t), y = sin(2t) traces a sideways figure 8, the ∞ shape.
  // box (optional) = the area to fit the ∞ into, in canvas coordinates. The
  // intro passes the title screen's area so the two line up exactly.
  function drawInfinity(ctx, cw, ch, time, shift, alpha, box) {
    const { x: bx = 0, y: by = 0, w: W = cw, h: H = ch } = box || {};
    // keep the path wider than tall so it reads as ∞ on any window shape
    const ampX = Math.min(W * (W < 700 ? 0.42 : 0.36), H * 0.8);
    const ampY = Math.min(ampX * 0.5, H * 0.33);
    const scale = Math.min(Math.min(W, H) / 20, ampX / 10);
    const dist = 10;
    const ax = time * 1.5, ay = time * 1.05;
    const proj = VERTS.map(([x, y, z]) => {
      const y1 = y * Math.cos(ax) - z * Math.sin(ax);
      const z1 = y * Math.sin(ax) + z * Math.cos(ax);
      const x1 = x * Math.cos(ay) + z1 * Math.sin(ay);
      const z2 = -x * Math.sin(ay) + z1 * Math.cos(ay);
      const f = dist / (dist - z2); // perspective projection
      return [x1 * scale * f, -y1 * scale * f];
    });
    const timeF = time * 4;
    ctx.lineWidth = 1.5;
    ctx.globalAlpha = alpha;
    for (let k = 0; k < 21; k++) {
      const tt = time * 0.6 + (k * Math.PI * 2) / 21;
      const heat = clamp01(0.3 + 0.5 * Math.sin(timeF * 1.5 + k));
      const r = 0.6 + 0.4 * heat, g = 0.1 + 0.25 * heat, b = 0.01 * heat;
      ctx.strokeStyle = `rgb(${(clamp01(r) * 255) | 0},${(g * 255) | 0},${(b * 255) | 0})`;
      const cx = bx + W / 2 + Math.sin(tt) * ampX * (1 - shift);
      const cy = by + H / 2 + Math.sin(2 * tt) * ampY;
      const offsets = shift > 0.001 ? [H * shift, -H * shift] : [0];
      ctx.beginPath();
      for (const off of offsets) {
        for (const [p, q] of EDGES) {
          ctx.moveTo(cx + proj[p][0], cy + off + proj[p][1]);
          ctx.lineTo(cx + proj[q][0], cy + off + proj[q][1]);
        }
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  /* ---------- intro scene 1: Mandelbrot zoom ---------- */
  const mandel = document.createElement("canvas");
  const mctx = mandel.getContext("2d");
  // GPU version (WebGL): the graphics card runs this small program once for
  // every screen pixel, all in parallel, so it can use the full screen
  // resolution and average 4 samples per pixel for smooth edges.
  const FRAG = `
    precision highp float;
    uniform vec2 uRes;   // canvas size in real pixels
    uniform vec2 uCS;    // (cos, sin) of the rotation, times complex units per pixel
    vec3 shade(vec2 frag) {
      float dx = frag.x - uRes.x * 0.5;
      float dy = uRes.y * 0.5 - frag.y;          // screen y points down
      vec2 c = vec2(uCS.x * dx + uCS.y * dy, -uCS.y * dx + uCS.x * dy);
      vec2 z = vec2(0.0);
      float n = 0.0;
      for (int i = 0; i < 30; i++) {
        if (dot(z, z) > 4.0) break;
        z = vec2(z.x * z.x - z.y * z.y, 2.0 * z.x * z.y) + c;
        n += 1.0;
      }
      if (n >= 30.0) return vec3(0.0);           // inside the set: black
      float t = n / 30.0;                        // same colors as the Java version
      return vec3(min(1.0, 3.0 * t), min(1.0, 3.0 * t * t), t * t * t);
    }
    void main() {
      vec3 col = shade(gl_FragCoord.xy + vec2(-0.25, -0.25))
               + shade(gl_FragCoord.xy + vec2( 0.25, -0.25))
               + shade(gl_FragCoord.xy + vec2(-0.25,  0.25))
               + shade(gl_FragCoord.xy + vec2( 0.25,  0.25));
      gl_FragColor = vec4(col * 0.25, 1.0);
    }`;
  let glMandel = null; // null = not tried yet, false = unavailable
  function initGL() {
    try {
      const canvas = document.createElement("canvas");
      const gl = canvas.getContext("webgl", { antialias: false, alpha: false });
      if (!gl) return false;
      const compile = (type, src) => {
        const s = gl.createShader(type);
        gl.shaderSource(s, src);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
        return s;
      };
      const prog = gl.createProgram();
      gl.attachShader(prog, compile(gl.VERTEX_SHADER,
        "attribute vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }"));
      gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FRAG));
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
      gl.useProgram(prog);
      // one big triangle that covers the whole canvas
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      const loc = gl.getAttribLocation(prog, "p");
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
      return { canvas, gl, uRes: gl.getUniformLocation(prog, "uRes"), uCS: gl.getUniformLocation(prog, "uCS") };
    } catch (e) {
      return false;
    }
  }
  function drawMandelbrotGL(ctx, W, H, zoom) {
    const { canvas, gl, uRes, uCS } = glMandel;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const w = Math.round(W * dpr), h = Math.round(H * dpr);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    gl.viewport(0, 0, w, h);
    // complex units per real pixel, including the Java version's 1.5x scale
    const k = (2 * 3 * zoom * zoom) / w / 1.5;
    const angle = ((180 - zoom * 180) * Math.PI) / 180;
    gl.uniform2f(uRes, w, h);
    gl.uniform2f(uCS, Math.cos(angle) * k, Math.sin(angle) * k);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    ctx.drawImage(canvas, 0, 0, W, H);
  }

  // CPU fallback, used only if the browser has WebGL turned off.
  // Fraction of the screen's real pixels to compute. It starts at full
  // resolution and drops automatically if a frame takes too long.
  let mandelQuality = 1;
  function drawMandelbrot(ctx, W, H, t) {
    const zoom = (Math.sin(t * Math.PI / 2) + 0.49) / 1.49;
    if (glMandel === null) glMandel = initGL();
    if (glMandel) return drawMandelbrotGL(ctx, W, H, zoom);
    const started = performance.now();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const mw = Math.max(160, Math.round(W * dpr * mandelQuality));
    const mh = Math.max(1, Math.round(mw * H / W));
    if (mandel.width !== mw || mandel.height !== mh) { mandel.width = mw; mandel.height = mh; }
    const img = mctx.createImageData(mw, mh);
    // Same view as the Java version (zoom, 1.5x scale, rotation), but computed
    // for each screen pixel directly instead of drawing a stretched, rotated image.
    // Screen offset (dx, dy) from the center maps to the complex point
    // (k/1.5) * R(-angle) * (dx, dy), where k is complex units per CSS pixel.
    const halfR = 3 * zoom * zoom;
    const k = (2 * halfR) / W / 1.5;
    const angle = ((180 - zoom * 180) * Math.PI) / 180;
    const cos = Math.cos(angle) * k, sin = Math.sin(angle) * k;
    const sx = W / mw, sy = H / mh;
    const maxCount = 30;
    let i = 0;
    for (let py = 0; py < mh; py++) {
      const dy = (py + 0.5) * sy - H / 2;
      for (let px = 0; px < mw; px++, i += 4) {
        const dx = (px + 0.5) * sx - W / 2;
        const real = cos * dx + sin * dy;
        const imag = -sin * dx + cos * dy;
        // Shortcut: points in the main cardioid or the period-2 circle are
        // in the set, so skip the 30 iterations and leave them black.
        const xq = real - 0.25, q = xq * xq + imag * imag;
        if (q * (q + xq) <= 0.25 * imag * imag ||
            (real + 1) * (real + 1) + imag * imag <= 0.0625) {
          img.data[i + 3] = 255;
          continue;
        }
        let zr = 0, zi = 0, n = 0;
        while (zr * zr + zi * zi <= 4 && n < maxCount) {
          const zr2 = zr * zr - zi * zi + real;
          zi = 2 * zr * zi + imag;
          zr = zr2;
          n++;
        }
        if (n < maxCount) {
          const c = n / maxCount;
          img.data[i] = Math.min(1, 3 * c) * 255;
          img.data[i + 1] = Math.min(1, 3 * c * c) * 255;
          img.data[i + 2] = c * c * c * 255;
        }
        img.data[i + 3] = 255;
      }
    }
    mctx.putImageData(img, 0, 0);
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(mandel, 0, 0, W, H);
    ctx.restore();

    // Keep it smooth: aim for about 14 ms of math per frame. Work grows with
    // the square of the quality, so adjust by the square root of the ratio.
    const ms = performance.now() - started;
    if (ms > 18) mandelQuality = Math.max(0.35, mandelQuality * Math.sqrt(14 / ms));
  }

  /* ---------- intro scene 2: recursive rotating squares ---------- */
  function drawSquares(ctx, W, H, t, iter = 1) {
    if (iter === 31) return;
    const s = Math.sin(t * Math.PI / 2);
    const k = Math.max(W, H) / 900;
    const r = Math.max(0, 255 - (Math.pow(1.3, iter) * s) / 6);
    const g = Math.max(0, 165 - (Math.pow(1.3, iter) * s) / 6);
    const size = Math.pow(1.3, iter) * s * 0.5 * k;
    const angle = (Math.PI * iter) / (2 + s * 0.64);
    ctx.save();
    ctx.strokeStyle = `rgb(${r | 0},${g | 0},0)`;
    ctx.lineWidth = 2;
    ctx.translate(W / 2, H / 2);
    ctx.rotate(angle);
    ctx.strokeRect(-size / 2, -size / 2, size, size);
    ctx.restore();
    drawSquares(ctx, W, H, t, iter + 1);
  }

  /* ---------- intro scene 3: recursive heptagons ---------- */
  function hsv(h, s, v) {
    const i = Math.floor(h * 6), f = h * 6 - i;
    const p = v * (1 - s), q = v * (1 - f * s), u = v * (1 - (1 - f) * s);
    const [r, g, b] = [[v, u, p], [q, v, p], [p, v, u], [p, q, v], [u, p, v], [v, p, q]][i % 6];
    return `rgb(${(r * 255) | 0},${(g * 255) | 0},${(b * 255) | 0})`;
  }
  function drawPolygons(ctx, cx, cy, radius, sides, rotation, depth, flow) {
    if (depth === 0) return;
    const xs = [], ys = [];
    ctx.beginPath();
    for (let i = 0; i < sides; i++) {
      const a = rotation + (2 * Math.PI * i) / sides;
      xs.push(cx + Math.cos(a) * radius * flow * 1.2);
      ys.push(cy + Math.sin(a) * radius * flow * 1.2);
      i ? ctx.lineTo(xs[i], ys[i]) : ctx.moveTo(xs[i], ys[i]);
    }
    ctx.closePath();
    const t = depth / 5;
    ctx.fillStyle = hsv(0.02 + 0.03 * t, 1, 0.5 + 0.3 * t);
    ctx.fill();
    const newR = radius * (0.52 - 0.15 * flow) * 1.1;
    for (let i = 0; i < sides; i++) {
      drawPolygons(ctx, xs[i], ys[i], newR, sides, rotation + flow * 0.6, depth - 1, flow);
    }
  }

  /* ---------- opening intro ---------- */
  // Scene timings (seconds), close to the Java version's beat timing.
  const T_SQUARES = 1.2, T_POLY = 2.32, T_INF = 3.42, T_SETTLED = 4.42, T_END = 5.0;

  function runIntro(clock) {
    const root = document.documentElement;
    const intro = document.getElementById("intro");
    if (!intro || !root.classList.contains("play-intro")) return;
    const st = setupCanvas(intro.querySelector("canvas")); // st.W / st.H stay current on resize
    const { ctx } = st;
    let finished = false, removed = false;

    // Ignore scrolling while the intro plays, without hiding the scrollbar.
    const block = (e) => e.preventDefault();
    const blockKeys = (e) => {
      if (["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End"].includes(e.key)) e.preventDefault();
    };
    addEventListener("wheel", block, { passive: false });
    addEventListener("touchmove", block, { passive: false });
    addEventListener("keydown", blockKeys);
    const unblock = () => {
      removeEventListener("wheel", block);
      removeEventListener("touchmove", block);
      removeEventListener("keydown", blockKeys);
    };

    // The reveal: the intro keeps animating while it fades out (no frozen frame),
    // the title fades in, and the top bar slides down. Timings live in style.css.
    function finish() {
      if (finished) return;
      finished = true;
      unblock();
      removeEventListener("keydown", skipKey);
      try { sessionStorage.setItem("loopidea-intro", "1"); } catch (e) {}
      root.classList.add("intro-reveal");
      intro.classList.add("done");
      setTimeout(() => {
        removed = true;
        root.classList.remove("play-intro", "intro-reveal");
        intro.remove();
      }, 3400);
    }
    intro.querySelector(".skip-intro").addEventListener("click", finish);
    intro.addEventListener("click", finish);
    function skipKey(e) { if (e.key === "Escape" || e.key === " " || e.key === "Enter") finish(); }
    addEventListener("keydown", skipKey);

    const start = clock();
    function frame() {
      if (removed) return;
      const t = clock() - start;
      const { W, H } = st;
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, W, H);
      if (t < T_SQUARES) drawMandelbrot(ctx, W, H, t);
      else if (t < T_POLY) drawSquares(ctx, W, H, t - T_SQUARES);
      else if (t < T_INF) drawPolygons(ctx, W / 2, H / 2, Math.max(W, H) / 5, 7, t * 1.2, 5, ease(t - T_POLY));
      else {
        // Draw in exactly the title screen's spot, size and brightness, so the
        // ∞ underneath is hidden behind this one and the fade shows one animation.
        const hero = document.getElementById("hero-canvas");
        const r = hero ? hero.getBoundingClientRect() : null;
        const box = r && r.width > 0 ? { x: r.left, y: r.top, w: r.width, h: r.height } : null;
        drawInfinity(ctx, W, H, clock(), 1 - ease(t - T_INF), HERO_ALPHA, box);
      }
      if (t >= T_END) finish();
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }
  /* ---------- live hero ∞ ---------- */
  // Also used for any <canvas class="infinity-canvas"> (e.g. the Code page's recursion row).
  function runHero(clock, canvas) {
    if (!canvas) return;
    const st = setupCanvas(canvas);
    const { ctx } = st;
    const small = canvas.id !== "hero-canvas"; // smaller frames get a margin so the ∞ isn't cut off
    const draw = (time) => {
      ctx.clearRect(0, 0, st.W, st.H);
      const m = small ? st.W * 0.07 : 0;
      drawInfinity(ctx, st.W, st.H, time, 0, HERO_ALPHA,
        small ? { x: m, y: m, w: st.W - 2 * m, h: st.H - 2 * m } : null);
    };
    if (reducedMotion) {
      draw(1.0);
      new ResizeObserver(() => draw(1.0)).observe(canvas);
      return;
    }
    let visible = true, running = false;
    function frame() {
      if (!visible) { running = false; return; }
      draw(clock());
      requestAnimationFrame(frame);
    }
    new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      if (visible && !running) { running = true; requestAnimationFrame(frame); }
    }).observe(canvas);
  }

  // One shared clock so the intro's last scene lines up exactly with the hero.
  const t0 = performance.now();
  const clock = () => (performance.now() - t0) / 1000;

  /* ---------- replay button (bottom corner of the title screen) ---------- */
  function replayIntro() {
    const root = document.documentElement;
    if (root.classList.contains("play-intro")) return; // already playing
    const old = document.getElementById("intro"); // unused placeholder from page load
    if (old) old.remove();
    const intro = document.createElement("div");
    intro.id = "intro";
    intro.setAttribute("aria-hidden", "true");
    intro.innerHTML = '<canvas></canvas><button class="skip-intro" type="button">Skip intro</button>';
    document.body.prepend(intro);
    scrollTo({ top: 0, behavior: "instant" });
    root.classList.remove("intro-reveal");
    root.classList.add("play-intro");
    runIntro(clock);
  }
  const replayBtn = document.querySelector(".replay-intro");
  if (replayBtn) replayBtn.addEventListener("click", replayIntro);

  runHero(clock, document.getElementById("hero-canvas"));
  document.querySelectorAll("canvas.infinity-canvas").forEach((c) => runHero(clock, c));
  runIntro(clock);
})();
