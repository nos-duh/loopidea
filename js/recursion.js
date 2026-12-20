/*
 * The full Graphics Recursion Project animation, running live in the browser.
 * A scene-by-scene port of Hudson's GraphicsRecursionProjectDrawing.java (18 s, looping).
 *
 * Everything is drawn in the Java window's coordinate space, VW x VH units, and
 * scaled to the canvas's real pixel size, so it stays sharp at any size,
 * including full screen. Scene times are the same as in the Java version.
 */
(function () {
  "use strict";

  const stage = document.querySelector(".rp-stage");
  if (!stage) return;

  const VW = 1280, VH = 720, LOOP = 18;
  const PI = Math.PI;
  const clamp01 = (v) => Math.min(1, Math.max(0, v));
  const col = (r, g, b, a = 1) => `rgba(${Math.round(clamp01(r) * 255)},${Math.round(clamp01(g) * 255)},${Math.round(clamp01(b) * 255)},${clamp01(a)})`;
  const rgb255 = (r, g, b, a = 255) => `rgba(${r | 0},${g | 0},${b | 0},${clamp01(a / 255)})`;

  /* ---------- canvases ---------- */
  const canvas = stage.querySelector("canvas");
  const ctx = canvas.getContext("2d");
  const buf = document.createElement("canvas");   // the Java version's BufferedImage (explosions)
  const bctx = buf.getContext("2d");
  const small = document.createElement("canvas"); // for the pixelate effect
  const sctx = small.getContext("2d");
  let S = 1; // real pixels per Java pixel
  let rendering = false; // true while _render/ draws exact frames for a video file

  function resize() {
    if (rendering) return;
    const r = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const w = Math.max(2, Math.round(r.width * dpr));
    canvas.width = w;
    canvas.height = Math.round((w * VH) / VW);
    buf.width = canvas.width;
    buf.height = canvas.height;
    S = canvas.width / VW;
    if (!playing) draw(pausedAt);
  }

  /* ---------- icosahedron ---------- */
  const PHI = (1 + Math.sqrt(5)) / 2;
  const VERTS = [
    [-1, PHI, 0], [1, PHI, 0], [-1, -PHI, 0], [1, -PHI, 0],
    [0, -1, PHI], [0, 1, PHI], [0, -1, -PHI], [0, 1, -PHI],
    [PHI, 0, -1], [PHI, 0, 1], [-PHI, 0, -1], [-PHI, 0, 1],
  ];
  // Same 20 faces as the Java version; its skipped face 18 is replaced by the
  // correct {8, 6, 7}, so no line runs through the inside.
  const FACES = [
    [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
    [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
    [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
    [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
  ];
  const EDGES = (() => {
    const seen = new Set(), out = [];
    for (const [a, b, c] of FACES) for (const [p, q] of [[a, b], [b, c], [c, a]]) {
      const k = Math.min(p, q) + "-" + Math.max(p, q);
      if (!seen.has(k)) { seen.add(k); out.push([p, q]); }
    }
    return out;
  })();

  function icosahedron(time, cX, cY, color, width) {
    const scale = Math.min(Math.floor(VW / 20), Math.floor(VH / 20));
    const dist = 10, ax = time * 1.5, ay = time * 0.7 * 1.5;
    const proj = VERTS.map(([x, y, z]) => {
      const y1 = y * Math.cos(ax) - z * Math.sin(ax);
      const z1 = y * Math.sin(ax) + z * Math.cos(ax);
      const x1 = x * Math.cos(ay) + z1 * Math.sin(ay);
      const z2 = -x * Math.sin(ay) + z1 * Math.cos(ay);
      const f = dist / (dist - z2); // perspective projection
      return [VW / 2 + x1 * scale * f + cX, VH / 2 - y1 * scale * f + cY];
    });
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = "square";
    ctx.beginPath();
    for (const [p, q] of EDGES) { ctx.moveTo(proj[p][0], proj[p][1]); ctx.lineTo(proj[q][0], proj[q][1]); }
    ctx.stroke();
  }

  /* ---------- scene 1 (0–1.2 s): Mandelbrot zoom, on the graphics card ---------- */
  const FRAG = `
    precision highp float;
    uniform vec2 uRes;
    uniform vec2 uCS;
    vec3 shade(vec2 frag) {
      float dx = frag.x - uRes.x * 0.5;
      float dy = uRes.y * 0.5 - frag.y;
      vec2 c = vec2(uCS.x * dx + uCS.y * dy, -uCS.y * dx + uCS.x * dy);
      vec2 z = vec2(0.0);
      float n = 0.0;
      for (int i = 0; i < 30; i++) {
        if (dot(z, z) > 4.0) break;
        z = vec2(z.x * z.x - z.y * z.y, 2.0 * z.x * z.y) + c;
        n += 1.0;
      }
      if (n >= 30.0) return vec3(0.0);
      float t = n / 30.0;
      return vec3(min(1.0, 3.0 * t), min(1.0, 3.0 * t * t), t * t * t);
    }
    void main() {
      vec3 c = shade(gl_FragCoord.xy + vec2(-0.25, -0.25)) + shade(gl_FragCoord.xy + vec2(0.25, -0.25))
             + shade(gl_FragCoord.xy + vec2(-0.25, 0.25)) + shade(gl_FragCoord.xy + vec2(0.25, 0.25));
      gl_FragColor = vec4(c * 0.25, 1.0);
    }`;
  let gl = null;
  function initGL() {
    try {
      const c = document.createElement("canvas");
      const g = c.getContext("webgl", { antialias: false, alpha: false });
      if (!g) return false;
      const sh = (type, src) => {
        const s = g.createShader(type); g.shaderSource(s, src); g.compileShader(s);
        if (!g.getShaderParameter(s, g.COMPILE_STATUS)) throw new Error(g.getShaderInfoLog(s));
        return s;
      };
      const prog = g.createProgram();
      g.attachShader(prog, sh(g.VERTEX_SHADER, "attribute vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }"));
      g.attachShader(prog, sh(g.FRAGMENT_SHADER, FRAG));
      g.linkProgram(prog);
      g.useProgram(prog);
      g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer());
      g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW);
      const loc = g.getAttribLocation(prog, "p");
      g.enableVertexAttribArray(loc);
      g.vertexAttribPointer(loc, 2, g.FLOAT, false, 0, 0);
      return { c, g, uRes: g.getUniformLocation(prog, "uRes"), uCS: g.getUniformLocation(prog, "uCS") };
    } catch (e) { return false; }
  }
  function mandelbrot(t) {
    if (gl === null) gl = initGL();
    if (!gl) return; // no WebGL: this scene stays black
    const zoom = (Math.sin((t * PI) / 2) + 0.49) / 1.49;
    const w = canvas.width, h = canvas.height;
    if (gl.c.width !== w || gl.c.height !== h) { gl.c.width = w; gl.c.height = h; }
    gl.g.viewport(0, 0, w, h);
    const k = (2 * 3 * zoom * zoom) / w / 1.5;          // complex units per pixel, with the 1.5x scale
    const angle = ((180 - zoom * 180) * PI) / 180;
    gl.g.uniform2f(gl.uRes, w, h);
    gl.g.uniform2f(gl.uCS, Math.cos(angle) * k, Math.sin(angle) * k);
    gl.g.drawArrays(gl.g.TRIANGLES, 0, 3);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(gl.c, 0, 0);
    ctx.setTransform(S, 0, 0, S, 0, 0);
  }

  /* ---------- scene 2 (1.2–2.32 s): recursive rotating squares ---------- */
  function rectangles(t) {
    const timeR = t - 1.2, s = Math.sin((timeR * PI) / 2);
    ctx.lineWidth = 2;
    ctx.lineCap = "square";
    for (let iter = 1; iter < 31; iter++) {
      const r = Math.max(0, 255 - (Math.pow(1.3, iter) * s) / 6);
      const g = Math.max(0, 165 - (Math.pow(1.3, iter) * s) / 6);
      const size = Math.pow(1.3, iter) * s * 0.5;
      const angle = (PI * iter) / (2 + s * 0.64);
      ctx.save();
      ctx.strokeStyle = rgb255(r, g, 0);
      ctx.translate(VW / 2, VH / 2);
      ctx.rotate(angle);
      ctx.strokeRect(-size / 2, -size / 2, size, size);
      ctx.restore();
    }
  }

  /* ---------- scene 3 (2.32–3.38 s): recursive lava circles ---------- */
  function fillOval(x, y, w, h) {
    if (w <= 0 || h <= 0) return;
    ctx.beginPath();
    ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, 2 * PI);
    ctx.fill();
  }
  function ovals(time, zoom, cx, cy, r, depth) {
    if (depth === 0 || r < 4) return;
    const timeF = time * 4;
    const flow = Math.sin(timeF + depth * 0.6);
    const yOffset = Math.trunc(flow * r * 0.15);
    const heat = clamp01(0.3 + 0.5 * Math.sin(timeF * 1.5 + depth));
    ctx.save();
    ctx.rotate((zoom * PI) / 2 - PI / 2);   // around the top-left corner, as in Java
    ctx.fillStyle = col(0.4 + 0.4 * heat, heat * 0.25, 0.01 * heat);
    fillOval(cx * zoom - r * zoom, cy * zoom - r * zoom, r * 2 * zoom, r * 2 * zoom);
    ctx.fillStyle = "#000";
    const r3 = Math.trunc(r / 3);
    fillOval(cx * zoom - r3 * zoom, cy * zoom - r3 * zoom + yOffset * zoom,
             Math.trunc((r * 2) / 3) * zoom, Math.trunc((r * 2) / 3) * zoom);
    ctx.restore();
    const nr = Math.trunc(r / 2);
    ovals(time, zoom, cx, cy + r, nr, depth - 1);
    ovals(time, zoom, cx, cy - r, nr, depth - 1);
    ovals(time, zoom, cx + r, cy, nr, depth - 1);
    ovals(time, zoom, cx - r, cy, nr, depth - 1);
  }

  /* ---------- scene 4 (3.38–4.48 s): recursive arcs sweeping in from both sides ---------- */
  function fillArc(x, y, w, h, startDeg, arcDeg) {
    // Java angles are counterclockwise on screen; canvas angles are clockwise.
    const cx = x + w / 2, cy = y + h / 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.ellipse(cx, cy, w / 2, h / 2, 0, (-startDeg * PI) / 180, (-(startDeg + arcDeg) * PI) / 180, true);
    ctx.closePath();
    ctx.fill();
  }
  function arcs(t, move, x, y, size, startAngle, depth) {
    if (depth < 1 || size < 3) return;
    const heat = clamp01(0.3 + 0.5 * Math.sin((t - 3.38) * 1.5 + depth));
    ctx.fillStyle = col(0.4 + 0.4 * heat, heat * 0.25, 0.01 * heat);
    const place = move < 0 ? -1 : 1;
    const half = Math.trunc(size / 2);
    fillArc(x - half - Math.trunc(VW * place * 1.5 - 200 * place) + Math.trunc(move * VW * 1.5),
            y - half, size, size, startAngle + Math.trunc(360 * move), 180);
    const ns = Math.trunc(size * 0.7);
    arcs(t, move, x - half, y, ns, startAngle + 45, depth - 1);
    arcs(t, move, x + half, y, ns, startAngle - 45, depth - 1);
  }

  /* ---------- scene 5 (4.48–5.6 s): recursive heptagons ---------- */
  function hsv(h, s, v) {
    const i = Math.floor(h * 6), f = h * 6 - i;
    const p = v * (1 - s), q = v * (1 - f * s), u = v * (1 - (1 - f) * s);
    const [r, g, b] = [[v, u, p], [q, v, p], [p, v, u], [p, q, v], [u, p, v], [v, p, q]][i % 6];
    return col(r, g, b);
  }
  function polygons(cx, cy, radius, sides, rotation, depth, flow) {
    if (depth === 0) return;
    const xs = [], ys = [];
    ctx.beginPath();
    for (let i = 0; i < sides; i++) {
      const a = rotation + (2 * PI * i) / sides;
      xs.push(cx + Math.cos(a) * radius * flow * 1.2);
      ys.push(cy + Math.sin(a) * radius * flow * 1.2);
      i ? ctx.lineTo(xs[i], ys[i]) : ctx.moveTo(xs[i], ys[i]);
    }
    ctx.closePath();
    const tt = depth / 5;
    ctx.fillStyle = hsv(0.02 + 0.03 * tt, 1, 0.5 + 0.3 * tt);
    ctx.fill();
    const nr = radius * (0.52 - 0.15 * flow) * 1.1;
    for (let i = 0; i < sides; i++) polygons(xs[i], ys[i], nr, sides, rotation + flow * 0.6, depth - 1, flow);
  }

  /* ---------- scene 6 (5.6–8.7 s): 3D icosahedra, then the ∞ path ---------- */
  function third(t) {
    const width = t > 8 ? 0.3 * Math.min(VW, VH) * Math.sin(((t - 8) / 0.7) * (PI / 2)) : 1;
    const up = Math.trunc((-VH / 4) * Math.sin(PI / 6));
    if (t > 5.83 && t <= 6.88) icosahedron(t, VW / 4, up, col(0.6, 0, 0), width);
    if (t > 6.13 && t < 6.88) icosahedron(t, -VW / 4, up, col(0.8, 0.2, 0), width);
    if (t > 6.48 && t < 6.88) icosahedron(t, 0, Math.trunc((-VH / 4) * Math.sin((PI / 6) * 9)), col(1, 0.5, 0), width);
    if (t > 6.88 && t <= 8.7) {
      const thirdTime = t - 6.88;
      const shift = -Math.sin((PI / 2) * thirdTime) + 1;
      const fade = t > 8 ? (8.7 - t) / 0.7 : 1;
      for (let k = 0; k < 21; k++) {
        const i = (k * PI * 2) / 21;
        const heat = clamp01(0.3 + 0.5 * Math.sin(t * 4 * 1.5 + k));
        const color = col((0.4 + 0.4 * heat) * fade + 0.2, heat * 0.25 * fade + 0.1, 0.01 * heat * fade);
        const tt = thirdTime + i;
        const x = Math.trunc(Math.sin(tt) * (VW / 3) * (1 - shift));
        const y = Math.trunc(Math.sin(tt * 2) * (VH / 3));
        if (t > 7.88) icosahedron(t, x, y, color, width);
        else {
          icosahedron(t, x, y + Math.trunc(VH * shift), color, width);
          icosahedron(t, x, y - Math.trunc(VH * shift), color, width);
        }
      }
      if (t > 8) {
        ctx.fillStyle = `rgba(0,0,0,${clamp01((t - 8) / 0.6)})`;
        ctx.fillRect(0, 0, VW, VH);
      }
    }
  }

  /* ---------- scene 7 (8.7–9.4 s): waves of lava ---------- */
  function lava(t) {
    const s = Math.sin(((t - 8.7) * PI) / 2 / 0.7);
    const h = Math.trunc(s * VH - VH * 0.3), shift = Math.trunc(s * VW);
    for (let layer = 0; layer < 6; layer++) {
      const wave = 60 + layer * 20, speed = 0.8 + layer * 0.2;
      ctx.beginPath();
      ctx.moveTo(0, VH);
      for (let x = -200; x <= VW + 1000; x += 20) {
        ctx.lineTo(x + shift - VW, VH - wave - Math.sin(x * 0.02 + t * speed + layer) * 40 - h);
      }
      ctx.lineTo(VW + shift, VH);
      ctx.closePath();
      const g = ctx.createLinearGradient(0, VH - wave - h, 0, VH - h);
      g.addColorStop(0, rgb255(255, 200, 50, 180));
      g.addColorStop(1, rgb255(180, 20, 0, 220));
      ctx.fillStyle = g;
      ctx.fill();
    }
    if (t > 9.25) {
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, VW * (t - 9.25) / 0.15, VH * 2);
    }
  }

  /* ---------- scene 8 (9.7–11.6 s): four explosions, then pixelate and fade ---------- */
  const EXPLOSIONS = [ // [start time, x, y], from the Java version
    [9.7, VW / 2, VH / 2 + Math.trunc(VW * 0.3)],
    [9.9, VW / 2 - Math.trunc(VW * 0.3), VH / 2 - Math.trunc(VW * 0.1)],
    [10.1, VW / 2 + Math.trunc(VW * 0.2), VH / 2],
    [10.3, VW / 2, VH / 2],
  ];
  const BIG = Math.trunc(Math.max(VW, VH) / 4), SMALL = Math.trunc(Math.min(VW, VH) / 2);
  function explosions(t) {
    bctx.setTransform(1, 0, 0, 1, 0, 0);
    bctx.clearRect(0, 0, buf.width, buf.height);
    bctx.setTransform(S, 0, 0, S, 0, 0);
    EXPLOSIONS.forEach(([t0, cx, cy], n) => {
      if (t <= t0) return;
      // The 3rd and 4th explosions share a clock in the Java version.
      const tt = t - 9.7 - [0, 0.2, 0.4, 0.4][n];
      if (tt < 0) return;
      // flash (main screen)
      if (tt <= 0.2) {
        const f = 1 - tt / 0.2;
        const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, BIG);
        g.addColorStop(0, `rgba(255,255,255,${f})`);
        g.addColorStop(1, "rgba(255,200,0,0)");
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, VW, VH);
      }
      // fireball (main screen)
      const fr = BIG * 1.5 * Math.sin((tt / PI) * 4) * 2;
      if (fr > 0) {
        const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, fr);
        g.addColorStop(0, rgb255(255, 255, 180, 220));
        g.addColorStop(0.5, rgb255(255, 120, 0, 180));
        g.addColorStop(1, rgb255(120, 0, 0, 0));
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, VW, VH);
      }
      // shockwave ring (buffer)
      const f = 1 - tt * 0.47;
      const sr = BIG * 1.75 * tt * 2;
      if (sr > 0) {
        bctx.lineWidth = 6;
        bctx.strokeStyle = rgb255(255, 200, 100, 180 * f);
        bctx.beginPath();
        bctx.arc(cx, cy, sr, 0, 2 * PI);
        bctx.stroke();
      }
      // 120 sparks (buffer)
      bctx.lineWidth = 2;
      for (let d = 0; d < 120; d++) {
        const a = (2 * PI * d) / 120;
        const dist = SMALL * (0.3 + Math.random()) * tt * 2;
        bctx.strokeStyle = rgb255(255, 100 + Math.floor(Math.random() * 100), 0, Math.trunc(255 * f));
        bctx.beginPath();
        bctx.moveTo(cx, cy);
        bctx.lineTo(cx + Math.cos(a) * dist, cy + Math.sin(a) * dist);
        bctx.stroke();
      }
    });
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (t > 10.9) {
      // pixelate the buffer, covering the flash and fireballs, and fade to black
      const p = (t - 10.9) / 0.7;
      const px = 1 + Math.trunc(p * 80);
      small.width = Math.max(1, Math.trunc(VW / px));
      small.height = Math.max(1, Math.trunc(VH / px));
      sctx.imageSmoothingEnabled = true;
      sctx.drawImage(buf, 0, 0, small.width, small.height);
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(small, 0, 0, canvas.width, canvas.height);
      ctx.imageSmoothingEnabled = true;
      const a = clamp01(p);
      ctx.fillStyle = `rgba(0,0,0,${a})`;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    } else {
      ctx.drawImage(buf, 0, 0);
    }
    ctx.setTransform(S, 0, 0, S, 0, 0);
  }

  /* ---------- scene 9 (11.6–13.8 s): recursive circles zooming out, then in ---------- */
  function ringSet(timeR, sizeOf) {
    ctx.lineWidth = 1;
    for (let iter = 1; iter < 80; iter++) {
      const s = Math.trunc(sizeOf(iter));
      if (s <= 0 || s > 4000) continue; // too small to see, or entirely off screen
      const v = Math.sin((iter / 10) * (PI / 2) * 4);
      ctx.strokeStyle = rgb255(Math.max(0, 205 + 50 * v), Math.max(0, 105 + 50 * v), 0);
      ctx.beginPath();
      ctx.arc(VW / 2, VH / 2, s / 2, 0, 2 * PI);
      ctx.stroke();
    }
  }
  function circles(t) {
    const inv = 1 - (t - 12.6);
    ringSet(inv, (i) => Math.pow(1.3, i) * Math.sin((inv * PI) / 2));
    if (t > 12.6) {
      const tr = (t - 11.6) / 0.9;
      ringSet(tr, (i) => Math.pow(1.3, i) * Math.pow(tr, 5) * 11);
    }
  }

  /* ---------- scene 10 (13.8–18 s): the smiley ---------- */
  function smiley(t) {
    const a = Math.max(1 - (t - 13.8) / 3, 0);
    ctx.save();
    ctx.fillStyle = `rgba(255,0,0,${Math.trunc(a * 255) / 255})`;
    ctx.font = "bold 40px Arial, sans-serif";
    const m = ctx.measureText(":)");
    ctx.translate(VW / 2, VH / 2);
    ctx.rotate(Math.sin(t * 4) * (PI / 16) + PI / 2);
    ctx.fillText(":)", -m.width / 2, (m.actualBoundingBoxAscent || 30) / 2);
    ctx.restore();
  }

  /* ---------- one frame ---------- */
  function draw(t) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(S, 0, 0, S, 0, 0);
    if (t <= 1.2) mandelbrot(t);
    else if (t <= 2.32) rectangles(t);
    else if (t <= 3.38) ovals(t, (Math.sin(((t - 2.32) * PI) / 2) + 0.49) / 1.49, VW / 2, VH / 2, VW / 2, 6);
    else if (t <= 4.48) {
      const m = (Math.sin(((t - 3.38) * PI) / 2) + 0.49) / 1.49;
      for (let i = 0; i < VH + 150; i += 300) arcs(t, m, VW / 2, i, 350, 0, 9);
      for (let i = 150; i < VH + 150; i += 300) arcs(t, -m, VW / 2, i, 350, 0, 9);
    }
    else if (t <= 5.6) polygons(VW / 2, VH / 2, Math.max(VW, VH) / 5, 7, t * 1.2, 5, Math.sin(((t - 4.48) * PI) / 2));
    else if (t < 8.7) third(t);
    else if (t <= 9.4) lava(t);
    else if (t <= 9.7) { /* a beat of black */ }
    else if (t <= 11.6) explosions(t);
    else if (t <= 13.8) circles(t);
    else smiley(t);
    updateUI(t);
  }

  /* ---------- player: play/pause, restart, seek, full screen ---------- */
  const fig = stage.closest(".rp");
  const btnPlay = fig.querySelector(".rp-play");
  const btnBig = stage.querySelector(".rp-big");
  const timeEl = fig.querySelector(".rp-time");
  const scenes = [...document.querySelectorAll(".scenes li[data-t]")];
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let playing = false, start = 0, pausedAt = 0.5, visible = true, userPaused = reduced;

  function now() { return performance.now() / 1000; }
  function current() { return playing ? (now() - start) % LOOP : pausedAt; }
  function play() {
    if (playing || rendering) return;
    playing = true;
    start = now() - pausedAt;
    requestAnimationFrame(tick);
    sync();
  }
  function pause() {
    if (!playing) return;
    pausedAt = current();
    playing = false;
    sync();
  }
  function seek(t) {
    pausedAt = Math.max(0, Math.min(LOOP - 0.001, t));
    start = now() - pausedAt;
    if (!playing) draw(pausedAt);
  }
  function sync() {
    btnPlay.textContent = playing ? "❚❚ Pause" : "▶ Play";
    btnBig.hidden = playing;
  }
  let lastScene = -1;
  function updateUI(t) {
    timeEl.textContent = `${t.toFixed(1)} / ${LOOP}.0 s`;
    let idx = -1;
    scenes.forEach((li, i) => { if (t >= parseFloat(li.dataset.t)) idx = i; });
    if (idx !== lastScene) {
      scenes.forEach((li, i) => li.classList.toggle("on", i === idx));
      lastScene = idx;
    }
  }
  function tick() {
    if (!playing) return;
    if (visible) draw(current());
    requestAnimationFrame(tick);
  }

  btnPlay.addEventListener("click", () => { userPaused = playing; playing ? pause() : play(); });
  btnBig.addEventListener("click", () => { userPaused = false; play(); });
  canvas.addEventListener("click", () => { userPaused = playing; playing ? pause() : play(); });
  fig.querySelector(".rp-restart").addEventListener("click", () => { seek(0); userPaused = false; play(); });
  fig.querySelector(".rp-full").addEventListener("click", () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else if (stage.requestFullscreen) stage.requestFullscreen();
    else if (stage.webkitRequestFullscreen) stage.webkitRequestFullscreen();
  });
  scenes.forEach((li) => li.addEventListener("click", () => {
    if (document.documentElement.classList.contains("lpe-on")) return;
    seek(parseFloat(li.dataset.t) + 0.01);
    userPaused = false;
    play();
  }));
  addEventListener("keydown", (e) => {
    if (document.fullscreenElement !== stage) return;
    if (e.key === " ") { e.preventDefault(); playing ? pause() : play(); }
  });

  // Play while on screen (unless paused or reduced motion); stop drawing when scrolled away.
  new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    if (visible && !userPaused) play();
    else if (!visible && playing) pause();
  }, { threshold: 0.25 }).observe(stage);

  // Used by _render/render.html (not published) to draw exact frames for a video file.
  window.RPRender = {
    frame(t, width) {
      rendering = true;
      playing = false;
      if (canvas.width !== width) {
        canvas.width = buf.width = width;
        canvas.height = buf.height = Math.round((width * VH) / VW);
        S = width / VW;
      }
      draw(t);
      return canvas;
    },
  };

  new ResizeObserver(resize).observe(canvas);
  resize();
  sync();
  draw(pausedAt);
})();
