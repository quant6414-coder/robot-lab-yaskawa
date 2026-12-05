// ============================================================================
// engine.js - Bộ vẽ 3D WebGL2 tự viết (không thư viện ngoài).
//  * Hình khối cơ bản: hộp, trụ, cầu, lăng trụ tam giác, nón (đều có pháp tuyến).
//  * Chiếu sáng đơn giản: ánh sáng bán cầu (trời/đất) + một đèn có hướng + chói nhẹ.
//  * Mặt phẳng có chữ/ảnh (canvas 2D làm texture) cho nhãn khớp, biển tên, áp phích.
//  * Camera quỹ đạo (xoay/kéo/zoom) có chuyển cảnh mượt giữa các góc nhìn 1-5.
//  * Tự hạ độ phân giải khi máy yếu (chỉ đổi kích thước bộ đệm, không tạo lại
//    ngữ cảnh nên hình không bị chớp).
// Hệ tọa độ: z hướng lên (trùng hệ đế robot).
// ============================================================================

import { identity, mul, translate, scale, rotZ, perspective, lookAt, norm, cross, sub, add, mulS, len, DEG, clamp } from './math.js';

const VS = `#version 300 es
in vec3 aPos; in vec3 aNor; in vec2 aUV;
uniform mat4 uVP; uniform mat4 uM;
out vec3 vN; out vec3 vW; out vec2 vUV;
void main(){ vec4 w = uM*vec4(aPos,1.0); vW=w.xyz; vN=mat3(uM)*aNor; vUV=aUV; gl_Position=uVP*w; }`;

const FS = `#version 300 es
precision highp float;
in vec3 vN; in vec3 vW; in vec2 vUV;
uniform vec3 uColor; uniform float uEmis; uniform float uSpec;
uniform vec3 uLight; uniform vec3 uEye; uniform vec3 uSky; uniform vec3 uGround;
uniform sampler2D uTex; uniform float uUseTex; uniform float uAlpha;
out vec4 oc;
void main(){
  vec3 n = normalize(vN); if(!gl_FrontFacing) n=-n;
  vec3 base = uColor; float a = uAlpha;
  if(uUseTex>0.5){ vec4 t = texture(uTex,vUV); base = t.rgb; a = t.a*uAlpha; }
  float h = n.z*0.5+0.5;
  vec3 amb = mix(uGround,uSky,h);
  vec3 L = normalize(uLight);
  float d = max(dot(n,L),0.0);
  vec3 V = normalize(uEye-vW); vec3 Hh = normalize(V+L);
  float s = pow(max(dot(n,Hh),0.0),48.0)*uSpec;
  vec3 c = base*(amb*0.78 + d*0.62) + vec3(s) + base*uEmis;
  if(uUseTex>1.5) c = base*(0.97+0.1*d)+base*uEmis;
  oc = vec4(c,a);
}`;

function compile(gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
  return s;
}

// ---- tạo lưới hình khối -----------------------------------------------------
function boxData() {
  const P = [], I = [];
  const faces = [
    [[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
    [[0, 1, 0], [0, 0, 1], [1, 0, 0]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
    [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [0, 1, 0], [1, 0, 0]],
  ];
  const uvs = [[0, 0], [1, 0], [1, 1], [0, 1]];
  for (const [n, u, v] of faces) {
    const base = P.length / 8;
    const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    c.forEach(([a, b], k) => {
      P.push(n[0] * 0.5 + u[0] * 0.5 * a + v[0] * 0.5 * b, n[1] * 0.5 + u[1] * 0.5 * a + v[1] * 0.5 * b, n[2] * 0.5 + u[2] * 0.5 * a + v[2] * 0.5 * b, n[0], n[1], n[2], uvs[k][0], uvs[k][1]);
    });
    I.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  return { P, I };
}
function cylData(n = 36, capRatio = 1) {
  const P = [], I = [];
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    P.push(c, s, -0.5, c, s, 0, i / n, 0, c, s, 0.5, c, s, 0, i / n, 1);
  }
  for (let i = 0; i < n; i++) { const b = i * 2; I.push(b, b + 2, b + 1, b + 1, b + 2, b + 3); }
  for (const z of [-0.5, 0.5]) {
    const ci = P.length / 8;
    P.push(0, 0, z, 0, 0, Math.sign(z), 0.5, 0.5);
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2;
      P.push(Math.cos(a), Math.sin(a), z, 0, 0, Math.sign(z), 0.5 + 0.5 * Math.cos(a), 0.5 + 0.5 * Math.sin(a));
    }
    for (let i = 0; i < n; i++) z > 0 ? I.push(ci, ci + 1 + i, ci + 2 + i) : I.push(ci, ci + 2 + i, ci + 1 + i);
  }
  return { P, I };
}
function sphereData(nu = 28, nv = 16) {
  const P = [], I = [];
  for (let j = 0; j <= nv; j++) {
    const v = (j / nv) * Math.PI;
    for (let i = 0; i <= nu; i++) {
      const u = (i / nu) * Math.PI * 2;
      const x = Math.sin(v) * Math.cos(u), y = Math.sin(v) * Math.sin(u), z = Math.cos(v);
      P.push(x, y, z, x, y, z, i / nu, j / nv);
    }
  }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = j * (nu + 1) + i, b = a + nu + 1;
    I.push(a, b, a + 1, a + 1, b, b + 1);
  }
  return { P, I };
}
function prismData() {
  // lăng trụ tam giác đều, bán kính ngoại tiếp 1, z từ -0.5 .. 0.5
  const P = [], I = [];
  const pts = [0, 1, 2].map((k) => [Math.cos(Math.PI / 2 + (k * 2 * Math.PI) / 3), Math.sin(Math.PI / 2 + (k * 2 * Math.PI) / 3)]);
  for (let k = 0; k < 3; k++) {
    const a = pts[k], b = pts[(k + 1) % 3];
    const nx = (a[0] + b[0]) / 2, ny = (a[1] + b[1]) / 2;
    const l = Math.hypot(nx, ny);
    const base = P.length / 8;
    P.push(a[0], a[1], -0.5, nx / l, ny / l, 0, 0, 0, b[0], b[1], -0.5, nx / l, ny / l, 0, 1, 0, b[0], b[1], 0.5, nx / l, ny / l, 0, 1, 1, a[0], a[1], 0.5, nx / l, ny / l, 0, 0, 1);
    I.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  for (const z of [-0.5, 0.5]) {
    const base = P.length / 8;
    pts.forEach((p) => P.push(p[0], p[1], z, 0, 0, Math.sign(z), 0.5 + p[0] / 2, 0.5 + p[1] / 2));
    z > 0 ? I.push(base, base + 1, base + 2) : I.push(base, base + 2, base + 1);
  }
  return { P, I };
}
function coneData(n = 24) {
  const P = [], I = [];
  const apex = P.length / 8;
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    P.push(0, 0, 0.5, c * 0.7, s * 0.7, 0.7, i / n, 1, c, s, -0.5, c * 0.7, s * 0.7, 0.7, i / n, 0);
  }
  for (let i = 0; i < n; i++) { const b = i * 2; I.push(b, b + 1, b + 3); }
  const ci = P.length / 8;
  P.push(0, 0, -0.5, 0, 0, -1, 0.5, 0.5);
  for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI * 2; P.push(Math.cos(a), Math.sin(a), -0.5, 0, 0, -1, 0.5, 0.5); }
  for (let i = 0; i < n; i++) I.push(ci, ci + 2 + i, ci + 1 + i);
  return { P, I };
}
function quadData() {
  return { P: [-0.5, -0.5, 0, 0, 0, 1, 0, 0, 0.5, -0.5, 0, 0, 0, 1, 1, 0, 0.5, 0.5, 0, 0, 0, 1, 1, 1, -0.5, 0.5, 0, 0, 0, 1, 0, 1], I: [0, 1, 2, 0, 2, 3] };
}

export const THEMES = {
  light: { clear: [0.84, 0.87, 0.9], sky: [0.95, 0.96, 0.98], ground: [0.62, 0.63, 0.66], light: [0.4, -0.5, 0.78] },
  dark: { clear: [0.09, 0.1, 0.12], sky: [0.5, 0.55, 0.64], ground: [0.2, 0.2, 0.24], light: [0.4, -0.5, 0.78] },
};

export class Engine {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, preserveDrawingBuffer: false });
    if (!gl) throw new Error('Trình duyệt không hỗ trợ WebGL2');
    this.gl = gl;
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, VS));
    gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, FS));
    gl.bindAttribLocation(p, 0, 'aPos'); gl.bindAttribLocation(p, 1, 'aNor'); gl.bindAttribLocation(p, 2, 'aUV');
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    this.prog = p;
    this.u = {};
    for (const n of ['uVP', 'uM', 'uColor', 'uEmis', 'uSpec', 'uLight', 'uEye', 'uSky', 'uGround', 'uTex', 'uUseTex', 'uAlpha']) this.u[n] = gl.getUniformLocation(p, n);
    this.meshes = {
      box: this._mesh(boxData()), cyl: this._mesh(cylData()), sphere: this._mesh(sphereData()),
      prism: this._mesh(prismData()), cone: this._mesh(coneData()), quad: this._mesh(quadData()),
    };
    this.texCache = new Map();
    this.theme = 'light';
    this.cam = { target: [60, 0, 90], yaw: -55 * DEG, pitch: 27 * DEG, dist: 1150, fov: 38 * DEG };
    this.camGoal = null;
    this.renderScale = 1;
    this.frameMs = 16;
    this.lowCount = 0; this.highCount = 0;
    this.W = 1; this.H = 1;
    this.view = identity(); this.proj = identity(); this.eye = [0, 0, 0];
    this.right = [1, 0, 0]; this.up = [0, 0, 1];
    this.drawCalls = 0;
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  }

  _mesh({ P, I }) {
    const gl = this.gl;
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const vb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vb);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(P), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 32, 12);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 32, 24);
    const ib = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(I), gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { vao, n: I.length };
  }

  // ---- texture từ canvas 2D -----------------------------------------------------
  /** Tạo (hoặc lấy lại) texture từ hàm vẽ draw(ctx, w, h). key phải duy nhất. */
  texture(key, w, h, draw) {
    if (this.texCache.has(key)) return this.texCache.get(key);
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    draw(ctx, w, h);
    const gl = this.gl;
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.texCache.set(key, t);
    return t;
  }
  /** Xóa mọi texture (khi đổi ngôn ngữ/giao diện để vẽ lại chữ). */
  clearTextures() {
    for (const t of this.texCache.values()) this.gl.deleteTexture(t);
    this.texCache.clear();
  }

  // ---- khung hình ---------------------------------------------------------------
  resize() {
    const c = this.canvas;
    const dpr = (window.devicePixelRatio || 1) * this.renderScale;
    const w = Math.max(2, Math.round(c.clientWidth * dpr));
    const h = Math.max(2, Math.round(c.clientHeight * dpr));
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    this.W = w; this.H = h;
  }

  begin() {
    const gl = this.gl;
    this.resize();
    gl.viewport(0, 0, this.W, this.H);
    const th = THEMES[this.theme];
    gl.clearColor(th.clear[0], th.clear[1], th.clear[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    this._cameraStep();
    const cam = this.cam;
    const cp = Math.cos(cam.pitch);
    this.eye = [cam.target[0] + cam.dist * cp * Math.cos(cam.yaw), cam.target[1] + cam.dist * cp * Math.sin(cam.yaw), cam.target[2] + cam.dist * Math.sin(cam.pitch)];
    this.view = lookAt(this.eye, cam.target, [0, 0, 1]);
    this.proj = perspective(cam.fov, this.W / this.H, 20, 9000);
    this.vp = mul(this.proj, this.view);
    // hướng phải / lên của màn hình, dùng cho biển hiệu luôn quay mặt về người xem
    this.right = [this.view[0], this.view[4], this.view[8]];
    this.up = [this.view[1], this.view[5], this.view[9]];
    gl.useProgram(this.prog);
    gl.uniformMatrix4fv(this.u.uVP, false, new Float32Array(this.vp));
    gl.uniform3fv(this.u.uLight, th.light);
    gl.uniform3fv(this.u.uEye, this.eye);
    gl.uniform3fv(this.u.uSky, th.sky);
    gl.uniform3fv(this.u.uGround, th.ground);
    gl.uniform1i(this.u.uTex, 0);
    this.drawCalls = 0;
  }

  /** Vẽ một khối: mesh = 'box'|'cyl'|'sphere'|'prism'|'cone'; M = ma trận mô hình. */
  draw(mesh, M, color, o = {}) {
    const gl = this.gl;
    const m = this.meshes[mesh];
    gl.bindVertexArray(m.vao);
    gl.uniformMatrix4fv(this.u.uM, false, new Float32Array(M));
    gl.uniform3fv(this.u.uColor, color);
    gl.uniform1f(this.u.uEmis, o.emis || 0);
    gl.uniform1f(this.u.uSpec, o.spec === undefined ? 0.18 : o.spec);
    gl.uniform1f(this.u.uUseTex, 0);
    gl.uniform1f(this.u.uAlpha, o.alpha === undefined ? 1 : o.alpha);
    gl.drawElements(gl.TRIANGLES, m.n, gl.UNSIGNED_SHORT, 0);
    this.drawCalls++;
  }

  /** Vẽ mặt phẳng có texture (nằm trong mặt xy cục bộ của M, mặt trước +z). */
  drawTex(tex, M, o = {}) {
    const gl = this.gl;
    const m = this.meshes.quad;
    gl.bindVertexArray(m.vao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniformMatrix4fv(this.u.uM, false, new Float32Array(M));
    gl.uniform3fv(this.u.uColor, o.tint || [1, 1, 1]);
    gl.uniform1f(this.u.uEmis, o.emis || 0);
    gl.uniform1f(this.u.uSpec, 0);
    gl.uniform1f(this.u.uUseTex, o.lit ? 1 : 2);
    gl.uniform1f(this.u.uAlpha, o.alpha === undefined ? 1 : o.alpha);
    if (o.noDepth) gl.disable(gl.DEPTH_TEST);
    gl.drawElements(gl.TRIANGLES, m.n, gl.UNSIGNED_SHORT, 0);
    if (o.noDepth) gl.enable(gl.DEPTH_TEST);
    this.drawCalls++;
  }

  /** Biển hiệu luôn quay mặt về người xem, kích thước (w, h) mm, tâm tại p. */
  drawBillboard(tex, p, w, h, o = {}) {
    const r = this.right, u = this.up;
    const M = [r[0] * w, r[1] * w, r[2] * w, 0, u[0] * h, u[1] * h, u[2] * h, 0, 0, 0, 1, 0, p[0], p[1], p[2], 1];
    // trục z phải hướng về người xem để mặt trước hiện ra
    const f = norm(sub(this.eye, p));
    M[8] = f[0]; M[9] = f[1]; M[10] = f[2];
    this.drawTex(tex, M, o);
  }

  /** Đoạn thẳng dày thickness từ a tới b (dùng cho mũi tên cung quay). */
  drawSegment(a, b, thick, color, o = {}) {
    const d = sub(b, a);
    const l = len(d);
    if (l < 1e-6) return;
    const z = mulS(d, 1 / l);
    const ref = Math.abs(z[2]) < 0.95 ? [0, 0, 1] : [1, 0, 0];
    const x = norm(cross(ref, z));
    const y = cross(z, x);
    const mid = mulS(add(a, b), 0.5);
    const M = [x[0] * thick, x[1] * thick, x[2] * thick, 0, y[0] * thick, y[1] * thick, y[2] * thick, 0, z[0] * l, z[1] * l, z[2] * l, 0, mid[0], mid[1], mid[2], 1];
    this.draw('cyl', M, color, o);
  }

  end(dtMs) {
    // tự điều chỉnh độ phân giải theo thời gian khung hình (trung bình trượt)
    this.frameMs = this.frameMs * 0.92 + dtMs * 0.08;
    if (this.frameMs > 30) { this.lowCount++; this.highCount = 0; } else if (this.frameMs < 17) { this.highCount++; this.lowCount = 0; } else { this.lowCount = 0; this.highCount = 0; }
    if (this.lowCount > 45 && this.renderScale > 0.5) { this.renderScale = Math.max(0.5, this.renderScale - 0.25); this.lowCount = 0; this.frameMs = 20; }
    if (this.highCount > 600 && this.renderScale < 1) { this.renderScale = Math.min(1, this.renderScale + 0.25); this.highCount = 0; }
  }

  // ---- camera --------------------------------------------------------------------
  setView(n, immediate = false) {
    const V = {
      1: { target: [60, 0, 90], yaw: -55 * DEG, pitch: 27 * DEG, dist: 1150 },   // Toàn cảnh
      2: { target: [60, 0, 200], yaw: -50 * DEG, pitch: 20 * DEG, dist: 800 },   // Robot
      3: { target: [-80, -250, -30], yaw: -90 * DEG, pitch: 40 * DEG, dist: 650 }, // Băng tải
      4: { target: [230, 0, 160], yaw: -90 * DEG, pitch: 30 * DEG, dist: 800 },   // Khay + camera
      5: { target: [-330, 260, 100], yaw: -5 * DEG, pitch: 22 * DEG, dist: 650 }, // Bảng điều khiển
      6: { target: [-20, 40, 0], yaw: -90 * DEG, pitch: 86 * DEG, dist: 1500 },   // Từ trên xuống (làm tài liệu)
    }[n];
    if (!V) return;
    if (immediate) { Object.assign(this.cam, V, { target: V.target.slice() }); this.camGoal = null; } else this.camGoal = V;
  }
  _cameraStep() {
    const g = this.camGoal;
    if (!g) return;
    const c = this.cam, k = 0.14;
    let dyaw = g.yaw - c.yaw;
    dyaw = Math.atan2(Math.sin(dyaw), Math.cos(dyaw));
    c.yaw += dyaw * k; c.pitch += (g.pitch - c.pitch) * k; c.dist += (g.dist - c.dist) * k;
    for (let i = 0; i < 3; i++) c.target[i] += (g.target[i] - c.target[i]) * k;
    if (Math.abs(dyaw) < 1e-3 && Math.abs(g.pitch - c.pitch) < 1e-3 && Math.abs(g.dist - c.dist) < 0.5) this.camGoal = null;
  }
  orbit(dx, dy) {
    this.camGoal = null;
    this.cam.yaw -= dx * 0.008;
    this.cam.pitch = clamp(this.cam.pitch + dy * 0.008, 3 * DEG, 88 * DEG);
  }
  pan(dx, dy) {
    this.camGoal = null;
    const s = this.cam.dist * 0.0012;
    const r = this.right, u = this.up;
    for (let i = 0; i < 3; i++) this.cam.target[i] += (-r[i] * dx + u[i] * dy) * s;
  }
  zoom(f) {
    this.camGoal = null;
    this.cam.dist = clamp(this.cam.dist * f, 250, 3000);
  }
  /** Từ tọa độ trên màn hình (px CSS) ra điểm thế giới trên mặt phẳng z = zPlane (dùng cho di chuột). */
  project(p) {
    const v = this.vp;
    const x = v[0] * p[0] + v[4] * p[1] + v[8] * p[2] + v[12];
    const y = v[1] * p[0] + v[5] * p[1] + v[9] * p[2] + v[13];
    const w = v[3] * p[0] + v[7] * p[1] + v[11] * p[2] + v[15];
    return [(x / w * 0.5 + 0.5) * this.canvas.clientWidth, (0.5 - y / w * 0.5) * this.canvas.clientHeight, w];
  }
}

export { translate, scale, rotZ };
