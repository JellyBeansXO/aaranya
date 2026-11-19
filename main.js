/* ==========================================================================
   AARANYA — scroll film
   One fixed WebGL "camera" plays 13 shots as a single continuous take.
   Scroll sets a target time; the film glides toward it with inertia, so it
   always moves like footage (never jumps), and idles with a handheld drift.
   ========================================================================== */
(() => {
  'use strict';

  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;

  /* ---------------- shot list ----------------
     f → to : focus point (image coords 0..1, y down) the camera travels between
     z      : zoom from → to          r : roll from → to (radians)
     exp    : exposure from → to      sway : pendulum roll amplitude          */
  const SHOTS = [
    { f: [.34, .47], to: [.60, .53], z: [1.24, 1.04], r: [-.035, .02] },          // 01 bangle floats in space (opens left of it, for the title)
    { f: [.48, .34], to: [.48, .54], z: [1.10, 1.22], r: [0, 0] },                // 02 descends into her hand
    { f: [.64, .42], to: [.52, .46], z: [1.10, 1.30], r: [.012, -.008] },         // 03 slides onto the wrist
    { f: [.58, .70], to: [.58, .34], z: [1.14, 1.24], r: [0, 0] },                // 04 camera rises to the veil
    { f: [.60, .44], to: [.74, .40], z: [1.34, 1.10], r: [0, 0], exp: [.45, 1] }, // 05 veil shifts, eyes revealed
    { f: [.50, .50], to: [.50, .58], z: [1.06, 1.26], r: [0, 0], sway: .012 },    // 06 the jhumka sways
    { f: [.47, .36], to: [.47, .62], z: [1.12, 1.24], r: [-.012, .012] },         // 07 falls in slow motion
    { f: [.62, .36], to: [.62, .62], z: [1.22, 1.08], r: [0, 0] },                // 08 down to her feet
    { f: [.45, .50], to: [.45, .62], z: [1.04, 1.32], r: [0, 0] },                // 09 picks it up
    { f: [.55, .46], to: [.66, .40], z: [1.22, 1.10], r: [0, 0] },                // 10 wears it again
    { f: [.50, .56], to: [.50, .50], z: [1.80, 1.02], r: [0, 0] },                // 11 the full look (pull back)
    { f: [.50, .62], to: [.50, .55], z: [1.16, 1.04], r: [0, 0], exp: [.58, .58] }, // 12 collection (dimmed for cards)
    { f: [.62, .42], to: [.58, .50], z: [1.24, 1.04], r: [0, 0] },                // 13 arch & crescent moon
  ];
  /* how each shot hands off to the next — type 0 camera move, 1 light dissolve, 2 pull-back
     d = direction the picture travels on screen (x right, y up)                            */
  const CUTS = [
    { t: 0, d: [0, 1] },   // 01→02 follow the bangle down
    { t: 1 },              // 02→03
    { t: 0, d: [0, -1] },  // 03→04 tilt up from hand to face
    { t: 1 },              // 04→05
    { t: 0, d: [-1, 0] },  // 05→06 pan across to the ear
    { t: 0, d: [0, 1] },   // 06→07 it falls
    { t: 0, d: [0, 1] },   // 07→08 follow it to the floor
    { t: 1 },              // 08→09
    { t: 0, d: [0, -1] },  // 09→10 rise back to the ear
    { t: 2 },              // 10→11 pull back to the full look
    { t: 1 },              // 11→12
    { t: 1 },              // 12→13
  ];
  const N = SHOTS.length;
  const LAST = N - 1;
  const T_MAX = LAST + 0.55;   // hold on the final shot
  const CUT = 0.66;            // where in a shot the hand-off begins
  const shotLen = () => (innerWidth < 760 ? 1.7 : 2.1); // viewport heights of scroll per shot (longer = gentler)

  /* ---------------- DOM ---------------- */
  const $ = (s, r = document) => r.querySelector(s);
  const canvas = $('#film');
  const track = $('#track');
  const caps = [...document.querySelectorAll('.cap')];
  const overlays = [...document.querySelectorAll('.overlay')];
  const cue = $('.cue');
  const intro = $('.intro');
  const storyLink = $('.story-link');
  const bar = $('.progress span');
  const rail = $('.rail');
  const loader = $('#loader');
  const loaderLine = $('.line i');
  document.body.classList.add('loading');

  // verse captions: wrap each line so they can rise in one after another
  document.querySelectorAll('.cap .verse').forEach(v => {
    v.innerHTML = v.innerHTML.split(/<br\s*\/?>/i)
      .map((l, k) => `<span class="ln" style="--i:${k}">${l.trim()}</span>`).join('');
  });

  const railBtns = SHOTS.map((_, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('aria-label', 'Chapter ' + (i + 1) + ': ' + caps[i].getAttribute('aria-label'));
    b.addEventListener('click', () => jump(i));
    rail.appendChild(b);
    return b;
  });

  function layout() {
    track.style.height = (T_MAX * shotLen() * innerHeight + innerHeight) + 'px';
  }
  layout();

  function jump(i) {
    // instant scroll; the film itself glides there (a quick "fast-forward")
    window.scrollTo({ top: (i + (i === LAST ? 0.3 : 0.2)) * shotLen() * innerHeight, behavior: 'instant' });
  }
  document.querySelectorAll('[data-jump]').forEach(a => a.addEventListener('click', e => {
    e.preventDefault(); jump(+a.dataset.jump);
  }));

  /* enquiry — opens the visitor's email app with the enquiry filled in.
     Set ENQUIRY_EMAIL to the inbox that should receive enquiries. */
  const ENQUIRY_EMAIL = 'hello@example.com';
  const form = $('.enquiry');
  const note = form.querySelector('.form-note');
  form.addEventListener('submit', e => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(form));
    const bad = [];
    if (!f.name.trim()) bad.push('name');
    if (!f.message.trim()) bad.push('message');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())) bad.push('email');
    form.querySelectorAll('input, textarea').forEach(el => el.classList.toggle('err', bad.includes(el.name)));
    if (bad.length) {
      note.textContent = bad.includes('name') ? 'Please tell us your name.' : bad.includes('email') ? 'Please check your email address.' : 'Please write us a message.';
      form.querySelector('.err').focus();
      return;
    }
    const subject = `Enquiry from ${f.name.trim()}`;
    const body = [
      `Name: ${f.name}`, `Email: ${f.email}`, f.phone ? `Phone: ${f.phone}` : '',
      '', f.message,
    ].filter((l, k) => l || k > 2).join('\n');
    location.href = `mailto:${ENQUIRY_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    note.textContent = 'Thank you — your email app will open with your enquiry ready to send.';
    form.classList.add('done');
  });
  form.addEventListener('input', e => e.target.classList.remove('err'));

  /* ---------------- WebGL ---------------- */
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });

  const VERT = `#version 300 es
  in vec2 aPos; out vec2 vUv;
  void main(){ vUv = aPos * .5 + .5; gl_Position = vec4(aPos, 0., 1.); }`;

  const FRAG = `#version 300 es
  precision highp float;
  in vec2 vUv; out vec4 outColor;
  uniform sampler2D uA, uB;
  uniform vec4 uCamA, uCamB;      // centre.x, centre.y, zoom, roll
  uniform vec2 uRes, uDir;
  uniform float uImgAspect, uMinW, uMix, uType, uTime, uExpA, uExpB, uFade, uBlur;

  float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

  vec2 viewSize(float zoom){
    float va = uRes.x / uRes.y;
    vec2 s = va > uImgAspect ? vec2(1., uImgAspect / va) : vec2(va / uImgAspect, 1.);
    if (s.x < uMinW) s *= uMinW / s.x;          // portrait screens: keep the shot readable
    return s / zoom;
  }
  vec2 mapUV(vec2 p, vec4 cam){
    vec2 s = viewSize(cam.z);
    vec2 c = cam.xy;
    c.x = s.x < 1. ? clamp(c.x, s.x * .5, 1. - s.x * .5) : .5;
    c.y = s.y < 1. ? clamp(c.y, s.y * .5, 1. - s.y * .5) : .5;
    vec2 q = p - .5;
    float va = uRes.x / uRes.y;
    q.x *= va;
    float cs = cos(cam.w), sn = sin(cam.w);
    q = mat2(cs, -sn, sn, cs) * q;
    q.x /= va;
    return c + q * s;
  }
  vec3 shot(sampler2D t, vec2 p, vec4 cam){
    vec2 uv = mapUV(p, cam);
    vec3 col = texture(t, uv).rgb;
    float o = max(max(-uv.x, uv.x - 1.), max(-uv.y, uv.y - 1.));
    if (o > -.05) {                              // beyond the frame: soft, dark extension of the image
      vec3 bg = textureLod(t, clamp(uv, .0, 1.), 6.5).rgb * .42;
      col = mix(col, bg, smoothstep(-.05, .03, o));
    }
    return col;
  }
  vec3 shotBlur(sampler2D t, vec2 p, vec4 cam, vec2 dir, float amt){
    if (amt < .0008) return shot(t, p, cam);
    vec3 acc = vec3(0.); float w = 0.;
    float j = hash(p * uRes + uTime) - .5;       // jitter hides banding
    for (int i = 0; i < 12; i++){
      float k = (float(i) + j) / 11. - .5;
      float wi = 1. - abs(k) * 1.4;
      acc += shot(t, p + dir * k * amt, cam) * wi; w += wi;
    }
    return acc / w;
  }

  void main(){
    vec2 p = vUv;
    float m = uMix;
    float e = m * m * (3. - 2. * m);
    float bell = sin(3.14159265 * m);
    vec2 pa = p, pb = p, bd = vec2(0., 1.);
    float amt = uBlur;

    if (uType < .5) {                            // camera move: both shots travel, with motion blur
      bd = uDir;
      pa = p - uDir * .34 * e;
      pb = p + uDir * .34 * (1. - e);
      amt += bell * .1;
    } else if (uType > 1.5) {                    // pull back: A recedes, B settles from a push-in
      vec2 r = p - .5;
      pa = .5 + r * (1. + .55 * e);
      pb = .5 + r / (1. + .7 * (1. - e));
      bd = r; amt += bell * .18;
    } else {
      amt += bell * .012;
    }

    vec3 col = shotBlur(uA, pa, uCamA, bd, amt) * uExpA;
    if (m > 0.) {
      vec3 B = shotBlur(uB, pb, uCamB, bd, amt) * uExpB;
      float w;
      if (uType > .5 && uType < 1.5) {           // light-bleed dissolve: highlights arrive first
        float lb = dot(B, vec3(.299, .587, .114));
        w = smoothstep(0., 1., m * 1.7 - .35 + (lb - .3) * .75);
      } else {
        w = smoothstep(.2, .8, m);
      }
      col = mix(col, B, w);
      col += vec3(1., .7, .4) * bell * .09 * (.5 + dot(col, vec3(.4)));   // flare at the hand-off
    }

    // grade
    col = col * vec3(1.03, .99, .93);
    col = mix(col, smoothstep(0., 1., col), .18);
    // vignette
    vec2 q = p - .5; q.x *= uRes.x / uRes.y * .75;
    col *= mix(1., smoothstep(.95, .2, length(q)), .5);
    // drifting warm light leak
    vec2 lp = vec2(.82 + .12 * sin(uTime * .13), .78 + .1 * cos(uTime * .11));
    col += vec3(1., .5, .22) * (.035 + bell * .08) * smoothstep(.75, 0., distance(p, lp));
    // film grain
    col += (hash(p * uRes + fract(uTime * 7.3) * 91.) - .5) * .05;
    outColor = vec4(col * uFade, 1.);
  }`;

  let prog, U = {}, texA = [], ready = false, imgAspect = 16 / 9;

  function compile(type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  }

  function initGL() {
    prog = gl.createProgram();
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FRAG));
    gl.bindAttribLocation(prog, 0, 'aPos');
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    ['uA', 'uB', 'uCamA', 'uCamB', 'uRes', 'uDir', 'uImgAspect', 'uMinW', 'uMix', 'uType', 'uTime', 'uExpA', 'uExpB', 'uFade', 'uBlur']
      .forEach(n => (U[n] = gl.getUniformLocation(prog, n)));
    gl.uniform1i(U.uA, 0); gl.uniform1i(U.uB, 1);
    // placeholder texture until shots arrive
    const ph = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, ph);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([11, 6, 5, 255]));
    texA = SHOTS.map(() => ph);
  }

  const aniso = gl && (gl.getExtension('EXT_texture_filter_anisotropic'));
  function upload(i, img) {
    const tx = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tx);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
    texA[i] = tx;
    imgAspect = img.naturalWidth / img.naturalHeight;
  }

  function resize() {
    const dpr = Math.min(devicePixelRatio || 1, 1.75);
    let w = Math.round(innerWidth * dpr), h = Math.round(innerHeight * dpr);
    const k = Math.min(1, 2560 / Math.max(w, h));
    canvas.width = Math.round(w * k); canvas.height = Math.round(h * k);
    if (gl) gl.viewport(0, 0, canvas.width, canvas.height);
    layout();
  }

  /* ---------------- image loading ---------------- */
  const webp = document.createElement('canvas').toDataURL('image/webp').startsWith('data:image/webp');
  const src = i => `assets/film/${String(i + 1).padStart(2, '0')}.${webp ? 'webp' : 'jpg'}`;
  const images = [];
  const pending = [];           // decoded shots waiting to go to the GPU
  let gateLoaded = 0;

  function loadOne(i, urgent) {
    return new Promise(res => {
      const img = new Image();
      img.decoding = 'async';
      if ('fetchPriority' in img) img.fetchPriority = urgent ? 'high' : 'low';
      img.onload = () => {
        const done = () => { images[i] = img; pending.push(i); res(); };
        img.decode ? img.decode().then(done, done) : done();
      };
      img.onerror = () => res();
      img.src = src(i);
    });
  }

  // Upload at most one shot per frame (shots on screen first) so the film never stutters.
  function uploadPending(need) {
    if (!gl || !pending.length) return;
    let k = pending.findIndex(q => need.includes(q));
    if (k < 0) k = 0;
    const i = pending.splice(k, 1)[0];
    upload(i, images[i]);
  }

  /* Only the opening two shots hold the loader; the rest stream in behind the film,
     nearest-first, while the viewer is watching. */
  function loadAll(first) {
    const order = SHOTS.map((_, i) => i).sort((a, b) => Math.abs(a - first) - Math.abs(b - first) || a - b);
    const gate = order.slice(0, 2);
    const rest = order.slice(2);
    const opening = Promise.all(gate.map(i => loadOne(i, true).then(() => {
      gateLoaded++; loaderLine.style.transform = `scaleX(${gateLoaded / gate.length})`;
    }))).then(() => { while (pending.length) uploadPending([]); });
    opening.then(() => {
      let next = 0;
      const worker = async () => { while (next < rest.length) await loadOne(rest[next++], false); };
      worker(); worker(); worker();
    });
    return opening;
  }

  /* ---------------- camera ---------------- */
  function cam(i, s, time) {
    const S = SHOTS[i];
    const k = clamp((s + 0.34) / 1.34, 0, 1);        // shot motion spans its own hand-in and hand-off
    const ee = k * 0.6 + k * k * (3 - 2 * k) * 0.4;   // mostly constant speed, softened ends
    let x = lerp(S.f[0], S.to[0], ee), y = lerp(S.f[1], S.to[1], ee);
    let z = lerp(S.z[0], S.z[1], ee), r = lerp(S.r[0], S.r[1], ee);
    if (!reduce) {                                      // handheld breathing
      x += 0.004 * Math.sin(time * 0.31 + i);
      y += 0.004 * Math.cos(time * 0.27 + i * 1.7);
      z *= 1 + 0.008 * Math.sin(time * 0.42 + i);
      r += 0.003 * Math.sin(time * 0.23 + i * 2.1);
      if (S.sway) r += S.sway * Math.sin(time * 1.25);
    }
    const ex = S.exp ? lerp(S.exp[0], S.exp[1], clamp((s + 0.3) / 0.85, 0, 1)) : 1;
    return { v: [x, 1 - y, z, r], ex };
  }

  /* ---------------- state → DOM ---------------- */
  let capOn = -2, ovOn = -2, railOn = -1;
  function syncDOM(t, i, u, m) {
    const c = (i === LAST || u < 0.62) && u >= (i === 0 ? 0.2 : 0.03) ? i : -1;
    if (c !== capOn) { caps.forEach((el, k) => el.classList.toggle('on', k === c)); capOn = c; }
    const ov = (i === 11 && u > 0.05 && u < 0.62) ? 11 : (i === LAST && u > 0.06) ? LAST : -1;
    if (ov !== ovOn) { overlays.forEach(el => el.classList.toggle('on', +el.dataset.shot === ov)); ovOn = ov; }
    cue.classList.toggle('off', t > 10.9);
    storyLink.classList.toggle('off', t > 11.7);
    const r = m > 0.5 ? i + 1 : i;
    if (r !== railOn) { railBtns.forEach((b, k) => b.classList.toggle('on', k === r)); railOn = r; }
    bar.style.transform = `scaleX(${t / T_MAX})`;
    const out = clamp((t - 0.03) / 0.15, 0, 1);         // opening title lifts away as the film starts
    intro.style.setProperty('--out', out.toFixed(3));
    intro.style.visibility = out >= 1 ? 'hidden' : 'visible';
  }

  /* ---------------- main loop ---------------- */
  let t = 0, vel = 0, time = 0, last = performance.now(), fade = 0, started = 0;
  const fallback = $('#fallback');
  let fbShot = -1;

  /* When scrolling stops in the middle of a hand-off between two shots, glide the page
     gently to the nearest resting frame (in the direction you were going), so the film
     never freezes half-dissolved. Resting frames hold the caption on screen. */
  let lastScroll = 0, lastY = scrollY, dir = 1, settling = false;
  addEventListener('scroll', () => {
    const y = scrollY;
    if (y !== lastY) dir = y > lastY ? 1 : -1;
    lastY = y; lastScroll = performance.now();
  }, { passive: true });
  ['wheel', 'touchstart', 'keydown'].forEach(ev => addEventListener(ev, () => { settling = false; }, { passive: true }));

  function settle(now, target) {
    if (reduce || !ready) return;
    if (settling) { if (now - lastScroll > 900) settling = false; return; }
    if (now - lastScroll < 260 || target >= LAST) return;
    const k = Math.floor(target), u = target - k;
    let rest = null;
    if (u > CUT - 0.02) rest = dir > 0 ? k + 1.22 : k + 0.42;      // caught mid hand-off
    if (rest === null) return;
    rest = clamp(rest, 0, T_MAX);
    settling = true;
    window.scrollTo({ top: rest * shotLen() * innerHeight, behavior: 'smooth' });
  }

  function frame(now) {
    const dt = clamp((now - last) / 1000, 0, 0.05); last = now; time += dt;   // rAF can stamp slightly before init
    const target = clamp(scrollY / (shotLen() * innerHeight), 0, T_MAX);
    const prev = t;
    // Ease toward the scroll position like a camera on a dolly: soft inertia, and a
    // top speed so a hard flick plays through shots instead of skipping over them.
    // (Long jumps from the chapter rail / links are allowed to travel faster.)
    let step = (target - t) * (1 - Math.exp(-dt * (reduce ? 40 : 2.8)));
    if (!reduce) {
      const gap = Math.abs(target - t);
      const vmax = gap > 1.6 ? 4.5 : 0.85;              // shots per second
      step = clamp(step, -vmax * dt, vmax * dt);
    }
    t += step;
    if (Math.abs(target - t) < 1e-5) t = target;
    vel = lerp(vel, (t - prev) / Math.max(dt, 1e-3), 0.2);
    settle(now, target);

    const i = clamp(Math.floor(t), 0, LAST);
    const u = t - i;
    const m = i < LAST && u > CUT ? (u - CUT) / (1 - CUT) : 0;
    const j = Math.min(LAST, i + 1);

    if (ready && useGL) {
      uploadPending([i, j]);
      fade = started ? Math.min(1, (now - started) / 1800) : 0;
      const A = cam(i, u, time), B = cam(j, u - 1, time);
      const cut = CUTS[Math.min(i, CUTS.length - 1)];
      gl.uniform4fv(U.uCamA, A.v); gl.uniform4fv(U.uCamB, B.v);
      gl.uniform1f(U.uExpA, A.ex); gl.uniform1f(U.uExpB, B.ex);
      gl.uniform1f(U.uMix, m);
      gl.uniform1f(U.uType, cut.t);
      gl.uniform2fv(U.uDir, cut.d || [0, 1]);
      gl.uniform2f(U.uRes, canvas.width, canvas.height);
      gl.uniform1f(U.uImgAspect, imgAspect);
      gl.uniform1f(U.uMinW, innerWidth / innerHeight < 1 ? 0.44 : 0);
      gl.uniform1f(U.uTime, time);
      gl.uniform1f(U.uFade, fade * fade * (3 - 2 * fade));
      gl.uniform1f(U.uBlur, reduce ? 0 : Math.min(0.035, Math.abs(vel) * 0.012));
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texA[i]);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, texA[j]);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    } else if (ready) {
      const s = m > 0.5 ? j : i;
      if (s !== fbShot) { fallback.style.backgroundImage = `url(${src(s)})`; fbShot = s; }
    }

    syncDOM(t, i, u, m);
    dust(dt, vel);
    requestAnimationFrame(frame);
  }

  /* ---------------- gold dust (depth-layered bokeh) ---------------- */
  const dc = $('#dust');
  const dx = dc.getContext('2d');
  let dw = 0, dh = 0, ddpr = 1;
  const motes = [];
  function dustResize() {
    ddpr = Math.min(devicePixelRatio || 1, 2);
    dw = dc.width = innerWidth * ddpr; dh = dc.height = innerHeight * ddpr;
  }
  function spawn(any) {
    const z = Math.random();                          // depth: 0 far … 1 near
    return {
      x: Math.random() * dw, y: any ? Math.random() * dh : dh + 20, z,
      r: (0.5 + z * z * 3.2) * ddpr,
      vy: -(0.06 + Math.random() * 0.22) * ddpr * (0.4 + z),
      vx: (Math.random() - 0.5) * 0.12 * ddpr,
      p: Math.random() * 6.28, s: 0.006 + Math.random() * 0.02,
    };
  }
  function dust(dt, v) {
    if (reduce) return;
    if (!motes.length) for (let k = 0; k < (innerWidth < 760 ? 30 : 60); k++) motes.push(spawn(true));
    dx.clearRect(0, 0, dw, dh);
    const push = v * 220 * ddpr * dt;                 // scroll speed drags the dust (parallax)
    for (const q of motes) {
      q.p += q.s; q.x += q.vx; q.y += q.vy - push * (0.3 + q.z);
      if (q.y < -30) Object.assign(q, spawn(false));
      else if (q.y > dh + 30) Object.assign(q, spawn(false), { y: -20 });
      const a = (0.18 + 0.7 * Math.abs(Math.sin(q.p))) * (q.z > 0.8 ? 0.45 : 1) * fade;
      const R = q.r * (q.z > 0.8 ? 3 : 4);
      const g = dx.createRadialGradient(q.x, q.y, 0, q.x, q.y, R);
      g.addColorStop(0, `rgba(255,226,175,${a})`);
      g.addColorStop(q.z > 0.8 ? 0.6 : 0.25, `rgba(255,200,120,${a * 0.25})`);
      g.addColorStop(1, 'rgba(255,190,110,0)');
      dx.fillStyle = g;
      dx.beginPath(); dx.arc(q.x, q.y, R, 0, 6.283); dx.fill();
    }
  }

  /* ---------------- boot ---------------- */
  let useGL = !!gl;
  if (useGL) {
    try { initGL(); } catch (err) { console.warn('WebGL film disabled:', err); useGL = false; }
  }
  if (!useGL) { canvas.style.display = 'none'; fallback.style.display = 'block'; }

  resize(); dustResize();
  addEventListener('resize', () => { resize(); dustResize(); });
  requestAnimationFrame(frame);

  // Restore position on reload without a fast-forward
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  scrollTo(0, 0);
  // deep links from other pages: index.html#enquire, #collection
  const deep = { '#enquire': LAST, '#collection': 11 }[location.hash];
  if (deep !== undefined) { jump(deep); t = clamp(scrollY / (shotLen() * innerHeight), 0, T_MAX); }

  function reveal() {
    if (started) return;
    ready = true;
    if (!useGL) fade = 1;
    loader.classList.add('done');
    document.body.classList.remove('loading'); document.body.classList.add('ready');
    started = performance.now();
  }
  loadAll(deep !== undefined ? deep : 0).then(() => setTimeout(reveal, 150));
  // never hang on the loader
  setTimeout(reveal, 6000);
})();
