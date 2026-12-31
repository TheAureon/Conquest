'use strict';
// WebGL 3D renderer (Three.js): heightmap terrain, water, forests, 3D units & buildings, particles,
// shader-based fog of war & territory tint, 2D overlay for labels/health bars, and the minimap.
// World mapping: game pixels (x, y) -> three (x / TILE, height, y / TILE).

const HEX_GLSL = `
uniform sampler2D uHexTex; uniform vec2 uHexDims; uniform float uHexSize; uniform float uTerrOn; uniform sampler2D uZoneTex; uniform float uZoneOn;
vec2 hexCell(vec2 p) {
  float q = (0.5773503 * p.x - p.y / 3.0) / uHexSize, r = (0.6666667 * p.y) / uHexSize, s = -q - r;
  float rq = floor(q + 0.5), rr = floor(r + 0.5), rs = floor(s + 0.5);
  float dq = abs(rq - q), dr = abs(rr - r), ds = abs(rs - s);
  if (dq > dr && dq > ds) rq = -rr - rs; else if (dr > ds) rr = -rq - rs;
  return vec2(rq + (rr - mod(rr, 2.0)) / 2.0, rr);
}
vec2 hexCenter(vec2 c) { float q = c.x - (c.y - mod(c.y, 2.0)) / 2.0; return vec2(uHexSize * 1.7320508 * (q + c.y / 2.0), uHexSize * 1.5 * c.y); }
vec4 hexOwner(vec2 c) { return texture2D(uHexTex, (c + 0.5) / uHexDims); }
`;

// Shadow lookups are the most expensive thing on screen: 16 texture reads for every pixel. Two exact shortcuts:
// surfaces facing away from the sun get no sunlight anyway, and SHADOW_MIN holds the nearest caster around each
// block of the shadow map, so one read proves that a pixel is fully lit. Only pixels near a shadow do all 16.
const SHADOW_BLOCK = 8; // shadow-map texels per SHADOW_MIN texel
const fastShadows = (frag) => frag
  .replace('#include <shadowmap_pars_fragment>', 'uniform sampler2D uShadowMin;\n' + THREE.ShaderChunk.shadowmap_pars_fragment
    .replace('if ( frustumTest ) {', 'if ( frustumTest && unpackRGBAToDepth( texture2D( uShadowMin, shadowCoord.xy ) ) < shadowCoord.z ) {'))
  .replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin
    .replace('( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap', '( directLight.visible && receiveShadow && dot( geometry.normal, directLight.direction ) > 0.0 ) ? getShadow( directionalShadowMap'));

const TERRAIN_H = [-0.9, -0.35, 0.02, 0.08, 0.1, 0.45, 1.7, 0.05, 0.06];

const WALL_TOP = 0.66; // height of a wall segment (wall towers sit on top)

class Renderer {
  constructor(canvas, minimap, overlay) {
    this.canvas = canvas;
    this.mini = minimap; this.mctx = minimap.getContext('2d', { willReadFrequently: true });
    this.overlay = overlay; this.octx = overlay.getContext('2d');
    // phones and tablets: skip MSAA on high-density screens (the extra pixels already smooth edges) to save GPU time
    this.mobile = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: !(this.mobile && (window.devicePixelRatio || 1) >= 2), powerPreference: 'high-performance' });
    this.gl.shadowMap.enabled = true;
    this.gl.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene = new THREE.Scene();
    this.bg = new THREE.Color('#0b1622');
    this.scene.background = this.bg;
    this.scene.fog = new THREE.Fog(this.bg, 60, 140);
    this.camera = new THREE.PerspectiveCamera(42, 1, 0.3, 500);
    this.cam = { x: 0, y: 0, dist: 22, yaw: 0 };
    this.U = {
      uFogTex: { value: null }, uFogOn: { value: 0 }, uMapSize: { value: new THREE.Vector2(1, 1) },
      uTerrTex: { value: null }, uTime: { value: 0 },
      uHexTex: { value: null }, uHexDims: { value: new THREE.Vector2(1, 1) }, uHexSize: { value: 2.2 }, uTerrOn: { value: 0 },
      uZoneTex: { value: null }, uZoneOn: { value: 0 }, uShadowMin: { value: null },
    };
    this.makeLights();
    this.makeShadowMin();
    this.makeMaterials();
    this.makeFx();
    this.ray = new THREE.Raycaster();
    this.plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.08);
    this._v = new THREE.Vector3(); this._v2 = new THREE.Vector2();
    this.ents = new Map();
    this.models = new Map();
    this.shadows = true;
    this.game = null;
    this.resize();
  }

  // ================================================================ setup
  makeLights() {
    const hemi = new THREE.HemisphereLight('#c4dcff', '#2e2a20', 0.55);
    this.scene.add(hemi);
    const sun = new THREE.DirectionalLight('#fff0d0', 0.85);
    sun.castShadow = true;
    sun.shadow.mapSize.set(this.mobile ? 1024 : 2048, this.mobile ? 1024 : 2048);
    sun.shadow.bias = -0.0008;
    sun.shadow.normalBias = 0.02;
    this.scene.add(sun); this.scene.add(sun.target);
    this.sun = sun;
  }

  // After each shadow-map update, shrink it to the nearest depth around every block (see fastShadows).
  makeShadowMin() {
    const size = this.sun.shadow.mapSize.x, n = size / SHADOW_BLOCK;
    const rt = new THREE.WebGLRenderTarget(n, n, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false, stencilBuffer: false });
    this.U.uShadowMin.value = rt.texture;
    const mat = new THREE.ShaderMaterial({
      uniforms: { uMap: { value: null } },
      vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
      // the soft filter reads up to 2 texels away, so each block also looks 2 texels past its own edges
      fragmentShader: `#include <packing>
        uniform sampler2D uMap;
        void main() {
          vec2 o = floor(gl_FragCoord.xy) * ${SHADOW_BLOCK}.0;
          float best = 2.0; vec4 res = vec4(1.0);
          for (int y = -2; y < ${SHADOW_BLOCK + 2}; y++) for (int x = -2; x < ${SHADOW_BLOCK + 2}; x++) {
            vec4 c = texture2D(uMap, (o + vec2(float(x), float(y)) + 0.5) / ${size}.0);
            float d = unpackRGBAToDepth(c);
            if (d < best) { best = d; res = c; }
          }
          gl_FragColor = res;
        }`,
      depthTest: false, // depthWrite stays on: three.js clears the screen next, and that needs depth writes enabled
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    const tri = new THREE.Mesh(geo, mat), sm = this.gl.shadowMap, draw = sm.render;
    // draw it once the normal way: renderBufferDirect below doesn't send the triangle to the graphics card itself
    tri.frustumCulled = false;
    const once = new THREE.Scene(); once.add(tri);
    this.gl.setRenderTarget(rt); this.gl.render(once, new THREE.Camera()); this.gl.setRenderTarget(null);
    sm.render = (lights, scene, camera) => {
      draw.call(sm, lights, scene, camera);
      if (!lights.length || !this.sun.shadow.map) return;
      mat.uniforms.uMap.value = this.sun.shadow.map.texture;
      const prev = this.gl.getRenderTarget();
      this.gl.setRenderTarget(rt);
      this.gl.renderBufferDirect(camera, null, geo, mat, tri, null);
      this.gl.setRenderTarget(prev);
    };
  }

  patch(mat, terrain) {
    const U = this.U;
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = 'varying vec3 vGW;\n' + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
        vec4 gw = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          gw = instanceMatrix * gw;
        #endif
        vGW = (modelMatrix * gw).xyz;`);
      sh.fragmentShader = 'varying vec3 vGW;\nuniform sampler2D uFogTex;\nuniform sampler2D uTerrTex;\nuniform float uFogOn;\nuniform vec2 uMapSize;\n' + (terrain ? HEX_GLSL : '') +
        fastShadows(sh.fragmentShader).replace('#include <dithering_fragment>', `#include <dithering_fragment>
        vec2 guv = vGW.xz / uMapSize;
        ${terrain ? `vec2 hp = vGW.xz; vec2 hc = hexCell(hp);
        vec2 hd = hp - hexCenter(hc); float hl = max(length(hd), 0.001);
        bool outline = false;
        if (hl > uHexSize * 0.866 - 0.08) { vec2 hcO = hexCell(hp + hd / hl * 0.07); outline = hcO.x != hc.x || hcO.y != hc.y; } // only near an edge
        if (uTerrOn > 0.5) {
          vec4 ho = hexOwner(hc);
          vec2 hc2 = hexCell(hp + hd / hl * 0.2); vec4 ho2 = hexOwner(hc2);
          bool crossing = hc2.x != hc.x || hc2.y != hc.y;
          bool edge = crossing && (abs(ho2.a - ho.a) > 0.01 || distance(ho2.rgb, ho.rgb) > 0.01);
          if (ho.a > 0.0) gl_FragColor.rgb = mix(gl_FragColor.rgb, ho.rgb, 0.24);
          if (edge && ho.a > 0.0) gl_FragColor.rgb = mix(gl_FragColor.rgb, ho.rgb * 1.15 + 0.06, 0.85);
          else if (outline) gl_FragColor.rgb *= 0.82;
        } else if (outline && vGW.y > -0.4) gl_FragColor.rgb *= 0.84;
        if (uZoneOn > 0.5) { float zv = texture2D(uZoneTex, (hc + 0.5) / uHexDims).r; gl_FragColor.rgb = mix(gl_FragColor.rgb * 0.55, gl_FragColor.rgb * 1.05 + vec3(0.02, 0.07, 0.03), zv); }` : ''}
        if (uFogOn > 0.5) { float fv = texture2D(uFogTex, guv).r; gl_FragColor.rgb *= fv; }`);
    };
    mat.customProgramCacheKey = () => (terrain ? 'gscd-terrain' : 'gscd-fog');
    return mat;
  }

  makeMaterials() {
    this.matBody = this.patch(new THREE.MeshLambertMaterial({ vertexColors: true }));
    this.matGlow = this.patch(new THREE.MeshBasicMaterial({ vertexColors: true }));
    this.matBuild = this.patch(new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.55 }));
    this.matGhostOk = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.55, depthWrite: false });
    this.matTerrain = this.patch(new THREE.MeshLambertMaterial({ vertexColors: true }), true);
    this.matWater = this.patch(new THREE.MeshPhongMaterial({ color: '#2f78b0', transparent: true, opacity: 0.72, shininess: 90, specular: '#9fd0ff' }));
    this.matBorder = this.patch(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.95, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    this.matSel = new THREE.MeshBasicMaterial({ color: '#5dff8a', transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true });
    this.matSelEnemy = new THREE.MeshBasicMaterial({ color: '#ff5d5d', transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true });
    this.ringGeo = new THREE.RingGeometry(0.86, 1, 6, 1, Math.PI / 6); this.ringGeo.rotateX(-Math.PI / 2); // hexagonal rings match the hex map
    this.discGeo = new THREE.CircleGeometry(1, 24); this.discGeo.rotateX(-Math.PI / 2);
  }

  makeFx() {
    const mk = (n, additive) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
      g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
      g.setAttribute('size', new THREE.BufferAttribute(new Float32Array(n), 1).setUsage(THREE.DynamicDrawUsage));
      g.setAttribute('alpha', new THREE.BufferAttribute(new Float32Array(n), 1).setUsage(THREE.DynamicDrawUsage));
      const m = new THREE.ShaderMaterial({
        uniforms: { uPx: { value: 500 } },
        vertexShader: `attribute float size; attribute float alpha; attribute vec3 color; varying vec3 vC; varying float vA; uniform float uPx;
          void main(){ vC = color; vA = alpha; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = size * uPx / -mv.z; gl_Position = projectionMatrix * mv; }`,
        fragmentShader: `varying vec3 vC; varying float vA;
          void main(){ float r = length(gl_PointCoord - 0.5); if (r > 0.5) discard; float f = ${additive ? 'pow(1.0 - r * 2.0, 1.6)' : 'smoothstep(0.5, 0.15, r)'}; gl_FragColor = vec4(vC, vA * f); }`,
        transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      });
      const p = new THREE.Points(g, m);
      p.frustumCulled = false;
      p.renderOrder = additive ? 5 : 4;
      this.scene.add(p);
      return { pts: p, n, count: 0 };
    };
    this.glowPts = mk(5000, true);
    this.smokePts = mk(3000, false);
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(1200 * 6), 3).setUsage(THREE.DynamicDrawUsage));
    lg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(1200 * 6), 3).setUsage(THREE.DynamicDrawUsage));
    this.tracerLines = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.tracerLines.frustumCulled = false;
    this.scene.add(this.tracerLines);
    // pools (forceSinglePass above: three.js otherwise re-prepares double-sided see-through materials twice per object per frame)
    this.selPool = []; this.markPool = []; this.scorchPool = [];
    this.beamGeo = new THREE.CylinderGeometry(1, 1, 60, 16, 1, true); this.beamGeo.translate(0, 30, 0);
  }

  // ================================================================ sizing & camera
  resize() {
    // always the screen's own resolution: anything lower looks pixelated
    const dpr = window.devicePixelRatio || 1;
    this.dpr = dpr;
    this.vw = window.innerWidth; this.vh = window.innerHeight;
    this.gl.setPixelRatio(dpr);
    this.gl.setSize(this.vw, this.vh, false);
    this.canvas.style.width = this.vw + 'px'; this.canvas.style.height = this.vh + 'px';
    this.overlay.width = Math.floor(this.vw * dpr); this.overlay.height = Math.floor(this.vh * dpr);
    this.overlay.style.width = this.vw + 'px'; this.overlay.style.height = this.vh + 'px';
    this.camera.aspect = this.vw / this.vh;
    this.camera.updateProjectionMatrix();
    const px = this.vh * dpr / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2));
    this.glowPts.pts.material.uniforms.uPx.value = px;
    this.smokePts.pts.material.uniforms.uPx.value = px;
    this.updateCamera();
  }

  get zoom() { return 22 / this.cam.dist; }

  updateCamera() {
    const c = this.cam;
    const k = Util.clamp((c.dist - 7) / 63, 0, 1);
    const pitch = 0.68 + k * 0.5;
    const hd = c.dist * Math.cos(pitch), h = c.dist * Math.sin(pitch);
    const tx = c.x / TILE, tz = c.y / TILE;
    const gh = this.game ? Math.max(0, this.groundAt(tx, tz)) : 0;
    this.camera.position.set(tx + Math.sin(c.yaw) * hd, gh + h, tz + Math.cos(c.yaw) * hd);
    this.camera.lookAt(tx, gh, tz);
    this.camera.updateMatrixWorld();
    this.scene.fog.near = c.dist * 1.6; this.scene.fog.far = c.dist * 4 + 30;
    // shadow frustum follows the view
    const R = Util.clamp(c.dist * 1.1, 12, 45);
    const sc = this.sun.shadow.camera;
    if (sc.right !== R) { sc.left = -R; sc.right = R; sc.top = R; sc.bottom = -R; sc.near = 1; sc.far = 120; sc.updateProjectionMatrix(); }
    this.sun.position.set(tx - 18, 40, tz + 22);
    this.sun.target.position.set(tx, 0, tz);
    this.sun.target.updateMatrixWorld();
  }

  clampCam() {
    const g = this.game; if (!g) return;
    this.cam.x = Util.clamp(this.cam.x, 0, g.W * TILE);
    this.cam.y = Util.clamp(this.cam.y, 0, g.H * TILE);
    this.updateCamera();
  }
  centerOn(x, y) { this.cam.x = x; this.cam.y = y; this.clampCam(); }

  screenToWorld(sx, sy) {
    this._v2.set((sx / this.vw) * 2 - 1, -(sy / this.vh) * 2 + 1);
    this.ray.setFromCamera(this._v2, this.camera);
    const hit = this.ray.ray.intersectPlane(this.plane, this._v);
    if (!hit) { const d = this.ray.ray.direction; return { x: (this.camera.position.x + d.x * 200) * TILE, y: (this.camera.position.z + d.z * 200) * TILE }; }
    return { x: hit.x * TILE, y: hit.z * TILE };
  }
  project(x, y, z) {
    this._v.set(x, y, z).project(this.camera);
    return { x: (this._v.x + 1) / 2 * this.vw, y: (1 - this._v.y) / 2 * this.vh, behind: this._v.z > 1 };
  }
  worldToScreen(wx, wy, h = 0) {
    const tx = wx / TILE, tz = wy / TILE;
    return this.project(tx, (this.game ? this.groundAt(tx, tz) : 0) + h, tz);
  }
  zoomAt(sx, sy, f) {
    const before = this.screenToWorld(sx, sy);
    this.cam.dist = Util.clamp(this.cam.dist / f, 7, 75);
    this.updateCamera();
    const after = this.screenToWorld(sx, sy);
    this.cam.x += before.x - after.x; this.cam.y += before.y - after.y;
    this.clampCam();
  }
  // pan in screen-aligned world pixels
  panDir(dx, dy) {
    const c = Math.cos(this.cam.yaw), s = Math.sin(this.cam.yaw);
    this.cam.x += c * dx + s * dy; this.cam.y += -s * dx + c * dy;
    this.clampCam();
  }
  panScreen(dxPx, dyPx) {
    const wpp = this.cam.dist * 2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2) / this.vh * TILE;
    this.panDir(-dxPx * wpp, -dyPx * wpp * 1.3);
  }
  rotate(d) { this.cam.yaw += d; this.updateCamera(); }
  viewRect() {
    const a = this.screenToWorld(0, 0), b = this.screenToWorld(this.vw, this.vh);
    return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) };
  }

  // ================================================================ world construction
  disposeWorld() {
    if (!this.world) return;
    this.scene.remove(this.world);
    this.world.traverse((o) => { if (o.geometry && !o.userData.shared) o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); });
    this.world = null;
  }

  setGame(g) {
    this.disposeWorld();
    this.game = g;
    for (const e of this.ents.values()) this.scene.remove(e.group);
    this.ents.clear();
    for (const p of [...this.selPool, ...this.markPool, ...this.scorchPool]) this.scene.remove(p.mesh || p);
    this.selPool = []; this.markPool = []; this.scorchPool = [];
    this.particles = []; this.tracers = []; this.marks = []; this.scorches = []; this.warnings = []; this.beams = []; this.pings = [];
    this.floaters = []; this.popAt = new Map(); this.shake = 0;
    this.world = new THREE.Group();
    this.scene.add(this.world);
    const W = g.W, H = g.H;
    this.U.uMapSize.value.set(W, H);
    this.buildHeights();
    this.buildTerrain();
    this.buildWater();
    this.buildProps();
    this.buildDeposits();
    // territory & fog textures
    this.hexVer = -1; this.zoneVer = -1;
    this.zoneData = new Uint8Array(g.hexCols * g.hexRows * 4);
    this.zoneTex = new THREE.DataTexture(this.zoneData, g.hexCols, g.hexRows, THREE.RGBAFormat);
    this.zoneTex.magFilter = THREE.NearestFilter; this.zoneTex.minFilter = THREE.NearestFilter; this.zoneTex.needsUpdate = true;
    this.U.uZoneTex.value = this.zoneTex;
    this.U.uHexDims.value.set(g.hexCols, g.hexRows);
    this.U.uTerrOn.value = g.mode === 'territory' ? 1 : 0;
    this.U.uHexSize.value = HEX.size;
    this.terrData = new Uint8Array(W * H * 4);
    this.terrTex = new THREE.DataTexture(this.terrData, W, H, THREE.RGBAFormat);
    this.terrTex.magFilter = THREE.NearestFilter; this.terrTex.minFilter = THREE.NearestFilter; this.terrTex.needsUpdate = true;
    this.U.uTerrTex.value = this.terrTex;
    this.fogData = new Uint8Array(W * H * 4).fill(255);
    this.fogTex = new THREE.DataTexture(this.fogData, W, H, THREE.RGBAFormat);
    this.fogTex.magFilter = THREE.LinearFilter; this.fogTex.minFilter = THREE.LinearFilter; this.fogTex.needsUpdate = true;
    this.U.uFogTex.value = this.fogTex;
    this.terrVer = -1; this.fogVer = -1;
    this.borderMesh = null;
    this.ghost = null; this.ghostKey = '';
    // minimap base
    this.miniBase = document.createElement('canvas'); this.miniBase.width = W; this.miniBase.height = H;
    const mc = this.miniBase.getContext('2d'), img = mc.createImageData(W, H);
    for (let i = 0; i < W * H; i++) {
      const [r, gg, b] = Color.parse(TERRAIN[g.map.tiles[i]].color);
      const v = 0.9 + Util.hash2(i % W, (i / W) | 0, 3) * 0.2;
      img.data[i * 4] = r * v; img.data[i * 4 + 1] = gg * v; img.data[i * 4 + 2] = b * v; img.data[i * 4 + 3] = 255;
    }
    for (const d of g.map.deposits) { const i = d.y * W + d.x; img.data[i * 4] = 200; img.data[i * 4 + 1] = 120; img.data[i * 4 + 2] = 255; }
    mc.putImageData(img, 0, 0);
    this.terrCanvas = document.createElement('canvas'); this.terrCanvas.width = W; this.terrCanvas.height = H;
    this.fogCanvas = document.createElement('canvas'); this.fogCanvas.width = W; this.fogCanvas.height = H;
    this.miniT = 0; this.stepT = undefined;
    this.updateCamera();
  }

  // Hex terrain: every hexagon is a flat-topped prism whose height and colour come from its terrain type.
  buildHeights() {
    const g = this.game, m = g.map, cols = g.hexCols, rows = g.hexRows;
    const H = { [T.DEEP]: -0.55, [T.SHALLOW]: -0.28, [T.SAND]: 0.02, [T.GRASS]: 0.06, [T.FOREST]: 0.08, [T.HILL]: 0.3, [T.MOUNTAIN]: 0.55, [T.ROAD]: 0.04, [T.WASTE]: 0.05, [T.FORD]: -0.17 };
    this.hexH = new Float32Array(cols * rows).fill(-0.6);
    this.hexT = new Int8Array(cols * rows).fill(-1);
    for (let idx = 0; idx < cols * rows; idx++) {
      const ts = g.cellTiles[idx];
      if (!ts.length) continue;
      const t = m.tiles[ts[0]];
      this.hexT[idx] = t;
      const col = idx % cols, row = (idx / cols) | 0;
      this.hexH[idx] = H[t] + (TERRAIN[t].land ? Util.hash2(col, row, 77) * 0.025 : 0);
    }
  }

  groundAt(x, z) {
    const g = this.game;
    const [c, r] = HEX.cell(x, z);
    if (c < 0 || r < 0 || c >= g.hexCols || r >= g.hexRows) return -0.6;
    return this.hexH[r * g.hexCols + c];
  }
  // gameplay surface height (units float on water surface, sit on land)
  surfaceAt(x, z) { return Math.max(-0.12, this.groundAt(x, z)); }

  buildTerrain() {
    const g = this.game, cols = g.hexCols, rows = g.hexRows, S = HEX.size;
    // split into square chunks, so only the ones in view are drawn
    const CH = 12, chunks = new Map();
    let pos, nor, col;
    const tcol = TERRAIN.map((t) => new THREE.Color(t.color));
    tcol[T.FOREST] = new THREE.Color('#3e6a32');
    tcol[T.MOUNTAIN] = new THREE.Color('#6f6860');
    tcol[T.DEEP] = new THREE.Color('#2a4f6a'); tcol[T.SHALLOW] = new THREE.Color('#4f8a8a'); tcol[T.FORD] = new THREE.Color('#a89a6e');
    const corners = [];
    for (let k = 0; k < 6; k++) { const a = (60 * k - 30) * Math.PI / 180; corners.push([Math.cos(a) * S, Math.sin(a) * S]); }
    const c0 = new THREE.Color(), cs = new THREE.Color();
    const push = (x, y, z, nx, ny, nz, c) => { pos.push(x, y, z); nor.push(nx, ny, nz); col.push(c.r, c.g, c.b); };
    for (let idx = 0; idx < cols * rows; idx++) {
      const t = this.hexT[idx];
      if (t < 0) continue;
      const hc = idx % cols, hr = (idx / cols) | 0;
      const ck = ((hr / CH) | 0) * 1000 + ((hc / CH) | 0);
      let ch = chunks.get(ck);
      if (!ch) chunks.set(ck, ch = { pos: [], nor: [], col: [] });
      pos = ch.pos; nor = ch.nor; col = ch.col;
      const [cx, cz] = HEX.center(hc, hr);
      const h = this.hexH[idx];
      const v = 0.93 + Util.hash2(hc, hr, 9) * 0.14;
      c0.copy(tcol[t]).multiplyScalar(v);
      cs.copy(c0).multiplyScalar(0.62);
      for (let k = 0; k < 6; k++) {
        const [ax, az] = corners[k], [bx, bz] = corners[(k + 1) % 6];
        // top
        push(cx, h, cz, 0, 1, 0, c0); push(cx + bx, h, cz + bz, 0, 1, 0, c0); push(cx + ax, h, cz + az, 0, 1, 0, c0);
        // side: only the part that shows above the neighbour (plus a sliver, so no gap can open between them)
        const mx = (ax + bx) / 2, mz = (az + bz) / 2, ml = Math.hypot(mx, mz), nx = mx / ml, nz = mz / ml;
        const [nc, nr] = HEX.cell(cx + mx * 2, cz + mz * 2);
        const ni = nc >= 0 && nr >= 0 && nc < cols && nr < rows ? nr * cols + nc : -1;
        const nh = ni >= 0 && this.hexT[ni] >= 0 ? this.hexH[ni] : -1.1;
        if (nh > h) continue;
        const bot = Math.max(-1.1, nh - 0.03);
        push(cx + ax, h, cz + az, nx, 0, nz, cs); push(cx + bx, h, cz + bz, nx, 0, nz, cs); push(cx + bx, bot, cz + bz, nx, 0, nz, cs);
        push(cx + ax, h, cz + az, nx, 0, nz, cs); push(cx + bx, bot, cz + bz, nx, 0, nz, cs); push(cx + ax, bot, cz + az, nx, 0, nz, cs);
      }
    }
    for (const ch of chunks.values()) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(ch.pos), 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(ch.nor), 3));
      geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(ch.col), 3));
      geo.computeBoundingSphere();
      const mesh = new THREE.Mesh(geo, this.matTerrain);
      mesh.receiveShadow = true;
      mesh.renderOrder = 0.5; // after units, buildings and trees, so ground hidden behind them is never shaded
      this.world.add(mesh);
    }
    const skirt = new THREE.Mesh(new THREE.PlaneGeometry(g.W + 400, g.H + 400), new THREE.MeshBasicMaterial({ color: '#081624' }));
    skirt.rotation.x = -Math.PI / 2; skirt.position.set(g.W / 2, -1.2, g.H / 2);
    skirt.renderOrder = 0.6;
    this.world.add(skirt);
  }

  buildWater() {
    const g = this.game, W = g.W, H = g.H;
    const geo = new THREE.PlaneGeometry(W + 300, H + 300, 1, 1);
    geo.rotateX(-Math.PI / 2); geo.translate(W / 2, -0.12, H / 2);
    const water = new THREE.Mesh(geo, this.matWater);
    water.receiveShadow = true;
    water.renderOrder = 1;
    this.world.add(water);
  }

  buildProps() {
    const g = this.game, cols = g.hexCols, rows = g.hexRows, S = HEX.size;
    const trees = [], rocks = [], peaks = [];
    for (let idx = 0; idx < cols * rows; idx++) {
      const t = this.hexT[idx];
      if (t < 0) continue;
      const hc = idx % cols, hr = (idx / cols) | 0, [cx, cz] = HEX.center(hc, hr);
      const rnd = (k) => Util.hash2(hc, hr, k);
      if (t === T.FOREST) {
        const n = 3 + Math.floor(rnd(4) * 3);
        for (let k = 0; k < n; k++) { const a = rnd(10 + k) * 6.28, d = Math.sqrt(rnd(20 + k)) * S * 0.72; trees.push([cx + Math.cos(a) * d, cz + Math.sin(a) * d, 0.75 + rnd(30 + k) * 0.5, rnd(40 + k), idx]); }
      } else if (t === T.MOUNTAIN) {
        peaks.push([cx + (rnd(1) - 0.5) * 0.3, cz + (rnd(2) - 0.5) * 0.3, 0.8 + rnd(3) * 0.9, rnd(5), idx]);
      } else if ((t === T.GRASS || t === T.HILL) && rnd(5) > 0.93) {
        trees.push([cx + (rnd(6) - 0.5) * S, cz + (rnd(7) - 0.5) * S, 0.7 + rnd(8) * 0.4, rnd(9), idx]);
      } else if ((t === T.HILL || t === T.WASTE || t === T.SAND) && rnd(11) > 0.8) {
        rocks.push([cx + (rnd(12) - 0.5) * S, cz + (rnd(13) - 0.5) * S, 0.4 + rnd(14) * 0.5, rnd(15), idx]);
      }
    }
    const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), Sc = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), C = new THREE.Color();
    // one batch per map chunk, so only trees and rocks in view (or casting shadows into it) are drawn
    this.propMeshes = [];
    const CH = 16, Bx = new THREE.Box3();
    const inst = (geo, all, tint, flatScale) => {
      const chunks = new Map();
      for (const o of all) { const ck = ((o[1] / CH) | 0) * 1000 + ((o[0] / CH) | 0); if (!chunks.has(ck)) chunks.set(ck, []); chunks.get(ck).push(o); }
      geo.computeBoundingBox();
      for (const list of chunks.values()) {
        const cg = new THREE.BufferGeometry(); // shares the model's buffers, but has the bounds of the whole chunk
        for (const k in geo.attributes) cg.setAttribute(k, geo.attributes[k]);
        const bounds = new THREE.Box3();
        const im = new THREE.InstancedMesh(cg, this.matBody, list.length);
        im.userData.tiles = new Int32Array(list.length);
        im.userData.mats = [];
        im.userData.hidden = new Uint8Array(list.length);
        list.forEach(([x, z, sc, r, cell], i) => {
          P.set(x, this.hexH[cell], z); Q.setFromAxisAngle(Y, r * 6.28);
          if (flatScale) Sc.set(1, sc, 1); else Sc.set(sc, sc * (0.85 + r * 0.4), sc);
          M4.compose(P, Q, Sc); im.setMatrixAt(i, M4);
          bounds.union(Bx.copy(geo.boundingBox).applyMatrix4(M4));
          im.userData.mats.push(M4.clone());
          im.userData.tiles[i] = g.cellTiles[cell][0];
          C.setScalar(tint[0] + r * tint[1]); im.setColorAt(i, C);
        });
        cg.boundingSphere = bounds.getBoundingSphere(new THREE.Sphere());
        im.frustumCulled = true;
        im.castShadow = true; im.receiveShadow = true;
        this.world.add(im);
        this.propMeshes.push(im);
      }
    };
    inst(Models.treeGeometry(), trees, [0.8, 0.35]);
    inst(Models.rockGeometry(), rocks, [0.85, 0.25]);
    // mountain peaks: six-sided cones filling the hex, with a snowy tip
    const pk = new Models.Builder();
    pk.cone(S * 0.95, 1.0, '#7d766d', 0, 0.5, 0, 6);
    pk.cone(S * 0.35, 0.36, '#eef2f5', 0, 0.84, 0, 6);
    inst(pk.build(), peaks, [0.85, 0.2], true);
    this.propSig = '';
  }

  buildDeposits() {
    const g = this.game;
    const geos = { xen: Models.depositModel('xen'), gold: Models.depositModel('gold'), sea: Models.depositModel('sea') };
    this.depMeshes = g.map.deposits.map((d, i) => {
      const mesh = new THREE.Mesh(geos[d.kind] || geos.xen, this.matGlow);
      mesh.userData.shared = true;
      mesh.userData.sea = d.kind === 'sea';
      const [hx, hz] = HEX.center(d.col, d.row);
      mesh.userData.hx = hx; mesh.userData.hz = hz;
      mesh.position.set(hx, d.kind === 'sea' ? -0.1 : this.groundAt(hx, hz), hz);
      mesh.rotation.y = i * 1.7;
      this.world.add(mesh);
      return mesh;
    });
  }

  updateTerritory() {
    const g = this.game;
    if (this.terrVer === g.terrVersion) return;
    this.terrVer = g.terrVersion;
    const W = g.W, H = g.H;
    const tctx = this.terrCanvas.getContext('2d');
    tctx.clearRect(0, 0, W, H);
    if (g.mode !== 'territory' || !g.hexCells) return; // borders only exist in Territory mode
    const cols = g.players.map((p) => Color.parse(p.color));
    // hexagon owner texture for the terrain shader
    if (!this.hexTex || this.hexTex.image.width !== g.hexCols) {
      this.hexData = new Uint8Array(g.hexCols * g.hexRows * 4);
      this.hexTex = new THREE.DataTexture(this.hexData, g.hexCols, g.hexRows, THREE.RGBAFormat);
      this.hexTex.magFilter = THREE.NearestFilter; this.hexTex.minFilter = THREE.NearestFilter;
      this.U.uHexTex.value = this.hexTex;
      this.U.uHexDims.value.set(g.hexCols, g.hexRows);
    }
    const hd = this.hexData;
    for (let i = 0; i < g.hexCells.length; i++) {
      const o = g.hexCells[i];
      if (o < 0) { hd[i * 4] = hd[i * 4 + 1] = hd[i * 4 + 2] = hd[i * 4 + 3] = 0; continue; }
      const c = cols[o];
      hd[i * 4] = c[0]; hd[i * 4 + 1] = c[1]; hd[i * 4 + 2] = c[2]; hd[i * 4 + 3] = 255;
    }
    this.hexTex.needsUpdate = true;
    // minimap tint
    const img = tctx.createImageData(W, H);
    for (let i = 0; i < W * H; i++) {
      const o = g.terrOwner[i];
      if (o < 0) continue;
      const c = cols[o];
      img.data[i * 4] = c[0]; img.data[i * 4 + 1] = c[1]; img.data[i * 4 + 2] = c[2]; img.data[i * 4 + 3] = 120;
    }
    tctx.putImageData(img, 0, 0);
  }

  updateZone(ui) {
    const g = this.game;
    const on = !!ui.placement && g.humanId >= 0;
    this.U.uZoneOn.value = on ? 1 : 0;
    if (!on) return;
    const z = g.zoneOf(g.humanId);
    if (this.zoneVer === g.zoneVersion) return;
    this.zoneVer = g.zoneVersion;
    const d = this.zoneData;
    for (let idx = 0; idx < g.cellTiles.length; idx++) { const ts = g.cellTiles[idx]; d[idx * 4] = ts.length && z[ts[0]] ? 255 : 0; }
    this.zoneTex.needsUpdate = true;
  }

  isFriendly(owner) {
    const g = this.game;
    if (g.humanId < 0 || g.humanDefeated) return true;
    return owner >= 0 && g.allied(owner, g.humanId);
  }

  // enemy submarines show only when one of our units/buildings is close (destroyers see further)
  subVisible(u) {
    if (this.isFriendly(u.owner)) return true;
    const g = this.game;
    for (const o of g.units) {
      if (o.dead || !this.isFriendly(o.owner)) continue;
      const r = (o.def.detector ? 8 : 3.5) * TILE;
      if (Math.abs(o.x - u.x) < r && Math.abs(o.y - u.y) < r && Math.hypot(o.x - u.x, o.y - u.y) < r) return true;
    }
    return false;
  }

  fogActive() { const g = this.game; return g.fogOn && g.humanId >= 0 && !g.humanDefeated; }
  tileVisible(x, y) {
    if (!this.fogActive()) return true;
    const g = this.game, tx = Util.clamp(Math.floor(x / TILE), 0, g.W - 1), ty = Util.clamp(Math.floor(y / TILE), 0, g.H - 1);
    return g.visible[ty * g.W + tx] === 1;
  }
  tileExplored(x, y) {
    if (!this.fogActive()) return true;
    const g = this.game, tx = Util.clamp(Math.floor(x / TILE), 0, g.W - 1), ty = Util.clamp(Math.floor(y / TILE), 0, g.H - 1);
    return g.explored[ty * g.W + tx] === 1;
  }

  updateFog() {
    const g = this.game;
    const on = this.fogActive();
    this.U.uFogOn.value = on ? 1 : 0;
    if (!on || this.fogVer === g.fogVersion) return;
    this.fogVer = g.fogVersion;
    const W = g.W, H = g.H, d = this.fogData;
    const fctx = this.fogCanvas.getContext('2d'), img = fctx.createImageData(W, H);
    for (let i = 0; i < W * H; i++) {
      const v = g.visible[i] ? 255 : g.explored[i] ? 105 : 8;
      d[i * 4] = v;
      img.data[i * 4] = 6; img.data[i * 4 + 1] = 9; img.data[i * 4 + 2] = 14;
      img.data[i * 4 + 3] = g.visible[i] ? 0 : g.explored[i] ? 135 : 255;
    }
    this.fogTex.needsUpdate = true;
    fctx.putImageData(img, 0, 0);
  }

  // ================================================================ entity models
  getModel(key, build) {
    let m = this.models.get(key);
    if (!m) {
      const raw = build();
      m = {};
      for (const k of ['body', 'glow', 'turret', 'tglow', 'rotor', 'spin']) m[k] = raw[k] && !raw[k].empty() ? raw[k].build() : null;
      m.turretY = raw.turretY || 0; m.rotorY = raw.rotorY || 0; m.spinY = raw.spinY || 0; m.scale = raw.scale || 1;
      this.models.set(key, m);
    }
    return m;
  }

  makeGroup(m, building) {
    const group = new THREE.Group();
    const parts = {};
    const mesh = (geo, mat, parent, shadow = true) => {
      const me = new THREE.Mesh(geo, mat);
      me.castShadow = shadow; me.receiveShadow = building;
      parent.add(me);
      return me;
    };
    const inner = new THREE.Group();
    inner.scale.setScalar(m.scale);
    group.add(inner);
    parts.inner = inner;
    if (m.body) parts.body = mesh(m.body, this.matBody, inner);
    if (m.glow) parts.glow = mesh(m.glow, this.matGlow, inner, false);
    if (m.turret || m.tglow) {
      const t = new THREE.Group(); t.position.y = m.turretY; inner.add(t); parts.turret = t;
      if (m.turret) parts.tbody = mesh(m.turret, this.matBody, t);
      if (m.tglow) mesh(m.tglow, this.matGlow, t, false);
    }
    if (m.rotor) { const r = mesh(m.rotor, this.matBody, inner, false); r.position.y = m.rotorY; parts.rotor = r; }
    if (m.spin) { const r = mesh(m.spin, this.matBody, inner); r.position.y = m.spinY; parts.spin = r; }
    return { group, parts };
  }

  entityModel(e, owner, level) {
    const color = owner >= 0 ? this.game.players[owner].color : NEUTRAL_COLOR;
    const skin = owner >= 0 ? this.game.players[owner].skin || '' : '';
    const sk = (fn) => () => Models.withSkin(skin, fn);
    if (e.kind === 'unit') return { key: 'u|' + e.type + '|' + color + '|' + skin, build: sk(() => Models.unitModel(e.type, color)) };
    if (e.isCity) {
      const cap = e.capital && owner === e.owner;
      return { key: `c|${color}|${level}|${cap ? 1 : 0}|${skin}`, build: sk(() => Models.cityModel(color, level, cap, owner < 0)) };
    }
    return { key: 'b|' + e.type + '|' + color + '|' + skin + (e.wallTower ? '|wt' : ''), build: sk(() => Models.buildingModel(e.type, color, e.size)) };
  }

  syncEntities(t, ui) {
    const g = this.game;
    const seen = this._seen || (this._seen = new Set());
    seen.clear();
    const camX = this.cam.x / TILE, camZ = this.cam.y / TILE, far = this.cam.dist * 2.6 + 12;
    const near = (x, z) => Math.abs(x - camX) < far && Math.abs(z - camZ) < far;
    for (const u of g.units) {
      if (u.dead) continue;
      const x = u.x / TILE, z = u.y / TILE;
      if (!near(x, z) || !this.tileVisible(u.x, u.y)) continue;
      if (u.def.stealth && !this.subVisible(u)) continue;
      seen.add(u.id);
      const mk = this.entityModel(u, u.owner);
      let r = this.ents.get(u.id);
      if (!r || r.key !== mk.key) r = this.replaceEnt(u.id, mk, false);
      const gr = r.group;
      let y = this.surfaceAt(x, z);
      if (u.air) y = Math.max(y, 0) + 2.0 + Math.sin(u.bob * 2) * 0.08;
      else if (u.def.move === 'hover') y = Math.max(y, -0.12) + 0.12 + Math.sin(t * 3 + u.bob) * 0.03;
      else if (u.naval) y = (u.def.stealth ? -0.22 : -0.14) + Math.sin(t * 2 + u.bob) * 0.025;
      else if (u.mcls === 'foot') y += this.climbAt(u);
      gr.position.set(x, y, z);
      gr.rotation.y = -u.angle;
      // juice: new units pop in with an overshoot, and get squashed for a moment when hit
      let sx = 1, sy = 1;
      const born = this.popAt.get(u.id);
      if (born !== undefined) {
        const k = (t - born) / 0.35;
        // (drawing runs up to one step behind the simulation, so a brand new unit can be slightly in the future)
        if (k >= 1 || k < -0.2) this.popAt.delete(u.id); else sx = sy = Util.backOut(Math.max(0, k));
      }
      const hk = t - (u.lastHit ?? -9);
      if (hk >= 0 && hk < 0.14) { const q = 1 - hk / 0.14; sx *= 1 + 0.16 * q; sy *= 1 - 0.18 * q; }
      gr.scale.set(sx, sy, sx);
      if (r.parts.turret) r.parts.turret.rotation.y = -((u.def.turret ? u.tAngle : u.angle) - u.angle);
      if (r.parts.rotor) r.parts.rotor.rotation.y = t * 25;
      if (u.type === 'titan' && r.parts.inner) r.parts.inner.position.y = u.moving ? Math.abs(Math.sin(t * 5)) * 0.05 : 0;
      else if (!u.air && u.def.armor === 'inf' && r.parts.inner) r.parts.inner.position.y = u.moving ? Math.abs(Math.sin(t * 12 + u.id)) * 0.03 : 0;
      // recoil flash
      if (r.parts.tbody) r.parts.tbody.position.x = g.time - u.fireT < 0.12 ? -0.04 : 0;
    }
    for (const b of g.buildings) {
      if (b.dead) continue;
      const x = b.x / TILE, z = b.y / TILE;
      if (!near(x, z)) continue;
      const vis = this.tileVisible(b.x, b.y);
      if (!vis && !(b.seen && this.tileExplored(b.x, b.y))) continue;
      if (b.def.mine && !this.isFriendly(b.owner)) continue;
      seen.add(b.id);
      const owner = vis ? b.owner : b.seenOwner;
      const level = b.isCity ? (vis ? b.level : (b.seenLevel || b.level)) : 0;
      const mk = this.entityModel(b, owner, level);
      let r = this.ents.get(b.id);
      if (!r || r.key !== mk.key) r = this.replaceEnt(b.id, mk, true);
      const gr = r.group;
      if (b.wallTower && !r.wallChild) {
        // a turret mounted on a wall: the wall segment stays underneath
        const wk = this.entityModel({ kind: 'building', type: 'wall', def: BUILDINGS.wall, size: 1 }, owner, 0);
        const wg = this.makeGroup(this.getModel(wk.key, wk.build), true).group;
        gr.add(wg); r.wallChild = wg;
      }
      if (!r.placed) { gr.position.set(x, (b.def.onWater ? -0.12 : this.groundAt(x, z)) + (b.wallTower ? WALL_TOP : 0), z); r.placed = true; }
      if (b.def.gate || b.def.ramp) gr.rotation.y = this.gateAngle(b);
      if (b.burning && vis && Math.random() < 0.5 && this.particles.length < 4500) {
        const fx = x + (Math.random() - 0.5) * b.size * 0.7, fz = z + (Math.random() - 0.5) * b.size * 0.7, fy = gr.position.y + 0.4 + Math.random() * 0.3;
        this.particles.push({ x: fx, y: fy, z: fz, vx: 0, vy: 0.6 + Math.random() * 0.5, vz: 0, life: 0.6, max: 0.6, size: 0.25 + Math.random() * 0.2, c: Math.random() < 0.5 ? [1, 0.45, 0.1] : [1, 0.75, 0.2], glow: true, grow: -0.5 });
        if (Math.random() < 0.4) this.particles.push({ x: fx, y: fy + 0.3, z: fz, vx: 0.1, vy: 0.5, vz: 0, life: 1.6, max: 1.6, size: 0.35, c: [0.15, 0.15, 0.15], alpha: 0.5, grow: 1.5 });
      }
      const built = b.built;
      if (r.built !== built) {
        if (built && r.placed && r.built === false) r.popT = t; // finished while we watched: pop
        r.built = built;
        gr.traverse((o) => { if (o.isMesh && o.material === (built ? this.matBuild : this.matBody)) o.material = built ? this.matBody : this.matBuild; });
      }
      let bs = 1;
      if (r.popT !== undefined) { const k = (t - r.popT) / 0.45; if (k >= 1 || k < 0) r.popT = undefined; else bs = 0.75 + 0.25 * Util.backOut(k, 2.6); }
      const bh = t - (b.lastHit ?? -9), hq = bh >= 0 && bh < 0.12 ? 1 - bh / 0.12 : 0;
      gr.scale.x = gr.scale.z = bs * (1 + 0.05 * hq);
      gr.scale.y = (built ? bs : Math.max(0.06, b.progress)) * (1 - 0.06 * hq);
      if (r.wallChild) { r.wallChild.scale.y = 1 / gr.scale.y; r.wallChild.position.y = -WALL_TOP / gr.scale.y; }
      if (r.parts.turret) r.parts.turret.rotation.y = -(b.turretAngle || 0);
      if (r.parts.spin) r.parts.spin.rotation.y = t * (b.type === 'lab' ? (b.research ? 1.6 : 0.3) : 1.2);
    }
    for (const [id, r] of this.ents) if (!seen.has(id)) { this.scene.remove(r.group); this.ents.delete(id); }
    // hide trees/rocks standing where buildings are
    const sig = g.buildings.length + ':' + g.nextId;
    if (sig !== this.propSig) {
      this.propSig = sig;
      const zero = this._zeroM || (this._zeroM = new THREE.Matrix4().makeScale(0, 0, 0));
      for (const im of this.propMeshes) {
        const d = im.userData;
        let changed = false;
        for (let i = 0; i < d.tiles.length; i++) {
          const hide = g.bldAt[d.tiles[i]] ? 1 : 0;
          if (hide !== d.hidden[i]) { d.hidden[i] = hide; im.setMatrixAt(i, hide ? zero : d.mats[i]); changed = true; }
        }
        if (changed) im.instanceMatrix.needsUpdate = true;
      }
    }
    // deposits
    if (this.depMeshes) {
      g.map.deposits.forEach((d, i) => {
        const m = this.depMeshes[i];
        m.visible = !g.hexBld[d.cell];
        if (m.visible) m.position.y = (m.userData.sea ? -0.1 : this.groundAt(m.userData.hx, m.userData.hz)) + Math.sin(t * 1.5 + i) * 0.03;
      });
    }
    // selection rings
    let k = 0;
    const ring = (x, y, z, r, enemy) => {
      let m = this.selPool[k];
      if (!m) { m = new THREE.Mesh(this.ringGeo, this.matSel); m.renderOrder = 3; this.scene.add(m); this.selPool.push(m); }
      m.material = enemy ? this.matSelEnemy : this.matSel;
      m.visible = true; m.position.set(x, y + 0.04, z); m.scale.setScalar(r);
      k++;
    };
    for (const id of ui.selected) {
      const e = g.ent(id);
      if (!e || e.dead || !this.ents.has(id)) continue;
      const enemy = e.owner !== g.humanId;
      if (e.kind === 'unit') {
        const x = e.x / TILE, z = e.y / TILE;
        ring(x, e.air ? Math.max(0, this.groundAt(x, z)) : this.surfaceAt(x, z), z, (e.radius / TILE) * 1.6 + 0.12, enemy);
      } else ring(e.x / TILE, this.groundAt(e.x / TILE, e.y / TILE), e.y / TILE, HEX.size * 1.08, enemy);
    }
    for (; k < this.selPool.length; k++) this.selPool[k].visible = false;
  }

  // Extra height of an infantry unit standing on a wall top or partway up a ramp.
  climbAt(u) {
    const g = this.game, tx = g.tileOf(u.x), ty = g.tileOf(u.y);
    if (tx < 0 || ty < 0 || tx >= g.W || ty >= g.H) return 0;
    const i = ty * g.W + tx, lv = g.path.level(i, u.owner);
    if (lv === 1) return WALL_TOP;
    if (lv !== 2) return 0;
    const b = g.entities.get(g.bldAt[i]), a = b.gateRot || 0;
    const along = (u.x - b.x) / TILE * Math.sin(a) + (u.y - b.y) / TILE * Math.cos(a);
    return WALL_TOP * Util.clamp((along + 0.9) / 1.98, 0, 1);
  }

  // Gates turn so their posts line up with the wall segments next to them; ramps turn to climb onto one.
  gateAngle(b) {
    const g = this.game, dirs = [];
    for (const [c, rw] of HEX.neighbors(b.col, b.row)) {
      const i = g.cellIndex(c, rw);
      if (i < 0) continue;
      const n = g.entities.get(g.hexBld[i]);
      if (!n || n.dead || !(n.def.wall || n.wallTower) || n.owner !== b.owner || (b.def.ramp && n.def.gate)) continue;
      const [nx, nz] = HEX.center(c, rw), [bx, bz] = HEX.center(b.col, b.row);
      dirs.push(Math.atan2(nx - bx, nz - bz));
    }
    if (!dirs.length) return b.gateRot || 0;
    // prefer two neighbours on opposite sides (a straight run of wall)
    let a = dirs[0];
    outer: for (const d1 of dirs) for (const d2 of dirs) if (Math.abs(Math.abs(Util.angleDiff(d1, d2)) - Math.PI) < 0.2) { a = d1; break outer; }
    b.gateRot = a;
    return a;
  }

  replaceEnt(id, mk, building) {
    const old = this.ents.get(id);
    if (old) this.scene.remove(old.group);
    const m = this.getModel(mk.key, mk.build);
    const { group, parts } = this.makeGroup(m, building);
    this.scene.add(group);
    const r = { group, parts, key: mk.key, built: true, placed: false };
    this.ents.set(id, r);
    return r;
  }

  // ================================================================ effects
  onEvent(e) {
    if (e.t === 'unitSpawned') { if (e.u) this.popAt.set(e.u.id, this.game.time); return; }
    if (e.t !== 'fx') return;
    const P = this.particles;
    const add = (o) => { if (P.length < 4500) P.push(o); };
    const gz = (x, z, air) => (air ? Math.max(0, this.groundAt(x, z)) + 2 : this.surfaceAt(x, z) + 0.2);
    const X = (px) => px / TILE;
    switch (e.fx) {
      case 'tracer': {
        const x1 = X(e.x1), z1 = X(e.y1), x2 = X(e.x2), z2 = X(e.y2);
        this.tracers.push({ a: [x1, gz(x1, z1, e.a1) + 0.05, z1], b: [x2, gz(x2, z2, e.a2), z2], life: 0.08, max: 0.08 });
        add({ x: x2, y: gz(x2, z2, e.a2), z: z2, vx: 0, vy: 0, vz: 0, life: 0.1, max: 0.1, size: 0.18, c: [1, 0.85, 0.5], glow: true });
        break;
      }
      case 'muzzle': {
        const x = X(e.x), z = X(e.y);
        add({ x, y: gz(x, z, e.air) + 0.1, z, vx: 0, vy: 0, vz: 0, life: 0.09, max: 0.09, size: e.kind === 'cannon' ? 0.7 : 0.4, c: e.kind === 'plasma' ? [0.6, 0.95, 1] : [1, 0.85, 0.45], glow: true });
        break;
      }
      case 'explosion':
      case 'death': {
        const x = X(e.x), z = X(e.y), y = gz(x, z, e.air), s = e.size || 1;
        if (e.fx === 'death') {
          for (let i = 0; i < 5; i++) add({ x, y: y - 0.1, z, vx: (Math.random() - 0.5) * 1.5, vy: Math.random() * 1.5, vz: (Math.random() - 0.5) * 1.5, life: 0.5, max: 0.5, size: 0.08, c: [0.55, 0.08, 0.08], grav: 6 });
          this.addScorch(x, z, 0.18, 10, true);
          break;
        }
        add({ x, y: y + 0.1, z, vx: 0, vy: 0, vz: 0, life: 0.22, max: 0.22, size: 1.1 * s, c: [1, 0.95, 0.75], glow: true, grow: 1.4 });
        for (let i = 0; i < 9 * s; i++) {
          const a = Math.random() * 6.28, sp = (1 + Math.random() * 2.6) * s;
          add({ x, y: y + 0.1, z, vx: Math.cos(a) * sp, vy: 0.5 + Math.random() * 2.5 * s, vz: Math.sin(a) * sp, life: 0.4 + Math.random() * 0.4, max: 0.8, size: (0.25 + Math.random() * 0.3) * s, c: Math.random() < 0.5 ? [1, 0.55, 0.2] : [1, 0.8, 0.3], glow: true, drag: 3, grav: 3 });
        }
        for (let i = 0; i < 6 * s; i++) {
          const a = Math.random() * 6.28, sp = (0.3 + Math.random()) * s;
          add({ x, y: y + 0.2, z, vx: Math.cos(a) * sp, vy: 0.6 + Math.random() * 0.8, vz: Math.sin(a) * sp, life: 1.2 + Math.random() * 1.3, max: 2.5, size: (0.5 + Math.random() * 0.5) * s, c: [0.22, 0.22, 0.22], alpha: 0.55, grow: 1.3, drag: 1 });
        }
        if (e.air) for (let i = 0; i < 6; i++) add({ x, y, z, vx: (Math.random() - 0.5) * 2, vy: 1, vz: (Math.random() - 0.5) * 2, life: 1.2, max: 1.2, size: 0.12, c: [0.25, 0.25, 0.25], grav: 5 });
        if (s >= 1.3) {
          // chunky debris that tumbles out and falls back
          for (let i = 0; i < 4 + 3 * s; i++) {
            const a = Math.random() * 6.28, sp = (1.5 + Math.random() * 2.5) * Math.min(2, s);
            add({ x, y: y + 0.2, z, vx: Math.cos(a) * sp, vy: 2.5 + Math.random() * 3 * Math.min(2, s), vz: Math.sin(a) * sp, life: 0.7 + Math.random() * 0.5, max: 1.2, size: 0.1 + Math.random() * 0.12, c: [0.12, 0.1, 0.09], grav: 11, drag: 0.4 });
          }
          this.addMark(x, z, '#ffd9a0', 0.9 * s, 0.35);
        }
        if (s >= 1.4) this.addScorch(x, z, 0.35 * s, 25);
        this.addTrauma(s >= 1.4 ? 0.1 * s : 0.04 * s, x, z);
        break;
      }
      case 'plasmaHit': {
        const x = X(e.x), z = X(e.y), y = gz(x, z, e.air);
        add({ x, y, z, vx: 0, vy: 0, vz: 0, life: 0.3, max: 0.3, size: 0.8, c: [0.55, 0.95, 1], glow: true, grow: 1.5 });
        for (let i = 0; i < 7; i++) { const a = Math.random() * 6.28; add({ x, y, z, vx: Math.cos(a) * 2.5, vy: Math.random() * 2, vz: Math.sin(a) * 2.5, life: 0.35, max: 0.35, size: 0.12, c: [0.8, 1, 1], glow: true, drag: 4 }); }
        break;
      }
      case 'heal': {
        const x = X(e.x), z = X(e.y), y = this.surfaceAt(x, z) + 0.35;
        add({ x: x + (Math.random() - 0.5) * 0.2, y, z: z + (Math.random() - 0.5) * 0.2, vx: 0, vy: 0.7, vz: 0, life: 0.7, max: 0.7, size: 0.16, c: [0.35, 1, 0.5], glow: true });
        break;
      }
      case 'spark': {
        const x = X(e.x), z = X(e.y), y = this.groundAt(x, z) + 0.4;
        for (let i = 0; i < 3; i++) add({ x, y, z, vx: (Math.random() - 0.5) * 2, vy: 1 + Math.random() * 2, vz: (Math.random() - 0.5) * 2, life: 0.4, max: 0.4, size: 0.07, c: [1, 0.9, 0.45], glow: true, grav: 9 });
        break;
      }
      case 'rubble': this.addScorch(X(e.x), X(e.y), e.size * 0.9, 45); break;
      case 'capture':
      case 'levelup': {
        const p = this.game.players[e.owner], col = p ? p.color : '#ffffff', rgb = this.rgb(col);
        const x = X(e.x), z = X(e.y), y = this.groundAt(x, z) + 0.3;
        this.addMark(x, z, col, 2.4, 1.3);
        if (e.fx === 'capture') {
          // shockwave rings + a burst of confetti in the new owner's colour
          this.addMark(x, z, '#ffffff', 3.4, 0.6);
          add({ x, y: y + 0.4, z, vx: 0, vy: 0, vz: 0, life: 0.35, max: 0.35, size: 3.2, c: rgb, glow: true, grow: 1.2 });
          for (let i = 0; i < 46; i++) {
            const a = Math.random() * 6.28, sp = 1.5 + Math.random() * 4;
            add({ x, y: y + 0.3, z, vx: Math.cos(a) * sp, vy: 3 + Math.random() * 4, vz: Math.sin(a) * sp, life: 0.9 + Math.random() * 0.8, max: 1.7, size: 0.12 + Math.random() * 0.12, c: Math.random() < 0.7 ? rgb : [1, 1, 1], glow: true, grav: 6, drag: 1.2 });
          }
          this.addTrauma(0.3, x, z);
        } else {
          // a golden spiral of sparks rising out of the city
          for (let i = 0; i < 36; i++) {
            const a = i * 0.7, r = 0.6 + (i % 3) * 0.25;
            add({ x: x + Math.cos(a) * r, y: y + i * 0.03, z: z + Math.sin(a) * r, vx: -Math.sin(a) * 0.8, vy: 1.6 + Math.random() * 1.2, vz: Math.cos(a) * 0.8, life: 1 + Math.random() * 0.6, max: 1.6, size: 0.14 + Math.random() * 0.1, c: i % 2 ? [1, 0.85, 0.3] : rgb, glow: true, drag: 0.8 });
          }
          add({ x, y: y + 0.5, z, vx: 0, vy: 0, vz: 0, life: 0.5, max: 0.5, size: 2.4, c: [1, 0.9, 0.5], glow: true, grow: 1 });
        }
        break;
      }
      case 'built': {
        const x = X(e.x), z = X(e.y), y = this.groundAt(x, z) + 0.15, s = e.size || 1;
        if (!this.tileVisible(e.x, e.y)) break;
        const p = this.game.players[e.owner], col = p ? p.color : '#ffffff';
        this.addMark(x, z, col, 1.1 * s, 0.7);
        const n = e.wall ? 5 : 14;
        for (let i = 0; i < n; i++) {
          const a = Math.random() * 6.28, sp = 1 + Math.random() * 1.5;
          add({ x: x + Math.cos(a) * 0.4 * s, y, z: z + Math.sin(a) * 0.4 * s, vx: Math.cos(a) * sp, vy: 0.3 + Math.random() * 0.5, vz: Math.sin(a) * sp, life: 0.7 + Math.random() * 0.5, max: 1.2, size: 0.3 + Math.random() * 0.25, c: [0.62, 0.56, 0.46], alpha: 0.5, grow: 1.4, drag: 2.5 });
        }
        if (!e.wall) for (let i = 0; i < 8; i++) add({ x: x + (Math.random() - 0.5) * s, y: y + 0.4, z: z + (Math.random() - 0.5) * s, vx: 0, vy: 1.5 + Math.random(), vz: 0, life: 0.6, max: 0.6, size: 0.12, c: [1, 0.95, 0.6], glow: true, drag: 1 });
        break;
      }
      case 'orbitalWarn': this.warnings.push({ x: X(e.x), z: X(e.y), life: e.dur, max: e.dur }); break;
      case 'orbital': {
        const x = X(e.x), z = X(e.y), y = this.groundAt(x, z);
        add({ x, y: y + 0.5, z, vx: 0, vy: 0, vz: 0, life: 0.7, max: 0.7, size: ORBITAL.radius * 2.6, c: [0.85, 1, 1], glow: true, grow: 0.6 });
        this.beams.push({ x, z, life: 0.8, max: 0.8 });
        for (let i = 0; i < 70; i++) {
          const a = Math.random() * 6.28, sp = 2 + Math.random() * 6;
          add({ x, y: y + 0.3, z, vx: Math.cos(a) * sp, vy: 1 + Math.random() * 4, vz: Math.sin(a) * sp, life: 0.7 + Math.random() * 0.7, max: 1.4, size: 0.3 + Math.random() * 0.4, c: Math.random() < 0.5 ? [0.55, 0.95, 1] : [1, 1, 1], glow: true, drag: 2, grav: 2 });
        }
        for (let i = 0; i < 25; i++) { const a = Math.random() * 6.28, sp = Math.random() * 2; add({ x, y: y + 0.3, z, vx: Math.cos(a) * sp, vy: 0.8 + Math.random(), vz: Math.sin(a) * sp, life: 2 + Math.random() * 2, max: 4, size: 1 + Math.random(), c: [0.25, 0.25, 0.28], alpha: 0.6, grow: 1.4, drag: 0.6 }); }
        this.addScorch(x, z, ORBITAL.radius, 40);
        this.addTrauma(1, x, z);
        break;
      }
    }
  }

  rgb(hex) { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; }

  // Screen shake uses "trauma": events add to it, it decays over time and the shake grows with its square.
  // Things far from the view shake the camera less, and off-screen ones not at all.
  addTrauma(a, x, z) {
    const d = Math.hypot(x - this.cam.x / TILE, z - this.cam.y / TILE), range = this.cam.dist * 1.3 + 8;
    const k = Util.clamp(1 - d / range, 0, 1);
    if (k > 0) this.shake = Math.min(1, (this.shake || 0) + a * k * (this.shakeScale ?? 1));
  }

  // floating combat text, anchored in the world (game pixel coords)
  floatText(px, py, text, color = '#ffffff', size = 16, life = 1.2, h = 1.2) {
    if (this.floaters.length > 40) this.floaters.shift();
    this.floaters.push({ x: px / TILE, z: py / TILE, h, text, color, size, life, max: life, dx: (Math.random() - 0.5) * 14 });
  }

  drawFloaters(ctx) {
    if (!this.floaters.length) return;
    ctx.save();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    for (const f of this.floaters) {
      const k = 1 - f.life / f.max; // 0 → 1
      const p = this.project(f.x, this.groundAt(f.x, f.z) + f.h, f.z);
      if (p.behind) continue;
      const pop = k < 0.12 ? 0.4 + 0.9 * (k / 0.12) : k < 0.22 ? 1.3 - 0.3 * ((k - 0.12) / 0.1) : 1;
      const rise = (1 - Math.pow(1 - k, 3)) * 46;
      ctx.globalAlpha = k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1;
      ctx.font = `800 ${Math.round(f.size * pop)}px Orbitron, Rajdhani, sans-serif`;
      ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(5,10,16,0.85)';
      ctx.strokeText(f.text, p.x + f.dx * k, p.y - rise);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, p.x + f.dx * k, p.y - rise);
    }
    ctx.restore();
  }

  addScorch(x, z, r, life, blood) {
    let s = this.scorchPool.find((p) => p.life <= 0);
    if (!s) {
      if (this.scorchPool.length >= 80) s = this.scorchPool.reduce((a, b) => (a.life < b.life ? a : b));
      else {
        const mat = new THREE.MeshBasicMaterial({ color: '#16120f', transparent: true, opacity: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
        s = { mesh: new THREE.Mesh(this.discGeo, this.patch(mat)), life: 0, max: 1 };
        s.mesh.renderOrder = 2;
        this.scene.add(s.mesh); this.scorchPool.push(s);
      }
    }
    s.life = life; s.max = life;
    s.mesh.material.color.set(blood ? '#4a1010' : '#16120f');
    s.mesh.position.set(x, Math.max(-0.1, this.groundAt(x, z)) + 0.03, z);
    s.mesh.scale.setScalar(r);
    s.mesh.visible = true;
  }

  addMark(x, z, color, r, life) {
    let m = this.markPool.find((p) => p.life <= 0);
    if (!m) {
      const mat = new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true });
      m = { mesh: new THREE.Mesh(this.ringGeo, mat) };
      m.mesh.renderOrder = 3;
      this.scene.add(m.mesh); this.markPool.push(m);
    }
    m.life = life; m.max = life; m.r = r;
    m.mesh.material.color.set(color);
    m.mesh.position.set(x, Math.max(-0.1, this.groundAt(x, z)) + 0.06, z);
    m.mesh.visible = true;
  }

  addMoveMark(x, y, attack) { this.addMark(x / TILE, y / TILE, attack ? '#ff5050' : '#5dff8a', 0.45, 0.5); }
  ping(x, y) { this.pings.push({ x, y, life: 1 }); }

  updateFx(dt, t) {
    for (const p of this.particles) {
      p.life -= dt;
      if (p.drag) { const k = 1 - Math.min(1, p.drag * dt); p.vx *= k; p.vy *= k; p.vz *= k; }
      if (p.grav) p.vy -= p.grav * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    }
    this.particles = this.particles.filter((p) => p.life > 0);
    for (const a of [this.tracers, this.warnings, this.beams]) for (const o of a) o.life -= dt;
    this.tracers = this.tracers.filter((o) => o.life > 0);
    this.warnings = this.warnings.filter((o) => o.life > 0);
    this.beams = this.beams.filter((o) => o.life > 0);
    for (const s of this.scorchPool) {
      if (s.life <= 0) { s.mesh.visible = false; continue; }
      s.life -= dt; s.mesh.material.opacity = 0.5 * Math.min(1, s.life / 5);
    }
    for (const m of this.markPool) {
      if (m.life <= 0) { m.mesh.visible = false; continue; }
      m.life -= dt;
      const k = Math.max(0, m.life / m.max);
      m.mesh.material.opacity = k; m.mesh.scale.setScalar(m.r * (1.3 - k * 0.5));
    }
    this.shake = Math.max(0, (this.shake || 0) - dt * 1.6);
    for (const f of this.floaters) f.life -= dt;
    this.floaters = this.floaters.filter((f) => f.life > 0);
    // rocket smoke
    for (const pr of this.game.projectiles) {
      if (pr.kind === 'rocket' && Math.random() < 0.7 && this.particles.length < 4500) {
        const x = pr.x / TILE, z = pr.y / TILE;
        this.particles.push({ x, y: this.projHeight(pr), z, vx: 0, vy: 0.2, vz: 0, life: 0.6, max: 0.6, size: 0.18, c: [0.8, 0.8, 0.8], alpha: 0.35, grow: 1.5 });
      }
    }
    void t;
  }

  projHeight(pr) {
    const x = pr.x / TILE, z = pr.y / TILE;
    const base = this.surfaceAt(x, z);
    if (pr.kind === 'shell') {
      const k = Util.clamp(1 - Math.hypot(pr.tx - pr.x, pr.ty - pr.y) / (pr.total || 1), 0, 1);
      return base + 0.3 + Math.sin(k * Math.PI) * (pr.total || 100) / TILE * 0.35;
    }
    const sx = pr.sx / TILE, sz = pr.sy / TILE;
    const h0 = pr.sair ? Math.max(0, this.groundAt(sx, sz)) + 2 : this.surfaceAt(sx, sz) + 0.3;
    const h1 = pr.air ? Math.max(0, this.groundAt(x, z)) + 2 : base + 0.25;
    const tot = Math.hypot(pr.tx - pr.sx, pr.ty - pr.sy) || 1, rem = Math.hypot(pr.tx - pr.x, pr.ty - pr.y);
    const k = Util.clamp(1 - rem / tot, 0, 1);
    return h0 + (h1 - h0) * k;
  }

  // send only the first n entries of a buffer to the graphics card
  upload(attr, n) { attr.updateRange.count = n * attr.itemSize; attr.needsUpdate = true; }

  writePoints(sys, list, extra) {
    const g = sys.pts.geometry, pos = g.attributes.position.array, col = g.attributes.color.array, size = g.attributes.size.array, al = g.attributes.alpha.array;
    let n = 0;
    const push = (x, y, z, c, s, a) => {
      if (n >= sys.n) return;
      pos[n * 3] = x; pos[n * 3 + 1] = y; pos[n * 3 + 2] = z;
      col[n * 3] = c[0]; col[n * 3 + 1] = c[1]; col[n * 3 + 2] = c[2];
      size[n] = s; al[n] = a; n++;
    };
    for (const p of list) {
      const k = p.life / p.max;
      push(p.x, p.y, p.z, p.c, p.size * (p.grow ? 1 + (1 - k) * p.grow : 1), (p.alpha || 1) * Math.min(1, k * 1.5));
    }
    if (extra) extra(push);
    g.setDrawRange(0, n);
    if (n) for (const k of ['position', 'color', 'size', 'alpha']) this.upload(g.attributes[k], n);
  }

  drawFx(t) {
    const g = this.game;
    const glow = [], smoke = [];
    for (const p of this.particles) (p.glow ? glow : smoke).push(p);
    this.writePoints(this.glowPts, glow, (push) => {
      for (const pr of g.projectiles) {
        if (!this.tileVisible(pr.x, pr.y)) continue;
        const x = pr.x / TILE, z = pr.y / TILE, y = this.projHeight(pr);
        if (pr.kind === 'plasma') {
          const c = pr.owner >= 0 ? Color.parse(g.players[pr.owner].color).map((v) => 0.4 + v / 255 * 0.6) : [0.6, 1, 1];
          push(x, y, z, c, 0.55, 0.9); push(x, y, z, [1, 1, 1], 0.2, 1);
        } else if (pr.kind === 'shell') { push(x, y, z, [1, 0.85, 0.45], 0.3, 1); }
        else if (pr.kind === 'rocket') { push(x, y, z, [1, 0.7, 0.3], 0.3, 1); }
        else if (pr.kind === 'torpedo') { push(x, -0.1, z, [0.7, 0.9, 1], 0.28, 0.8); }
        else push(x, y, z, [1, 0.95, 0.7], 0.22, 1);
      }
    });
    this.writePoints(this.smokePts, smoke);
    // tracers
    const lg = this.tracerLines.geometry, lp = lg.attributes.position.array, lc = lg.attributes.color.array;
    let n = 0;
    for (const tr of this.tracers) {
      if (n >= 1200) break;
      const k = tr.life / tr.max;
      lp.set(tr.a, n * 6); lp.set(tr.b, n * 6 + 3);
      lc[n * 6] = lc[n * 6 + 3] = 1 * k; lc[n * 6 + 1] = lc[n * 6 + 4] = 0.85 * k; lc[n * 6 + 2] = lc[n * 6 + 5] = 0.5 * k;
      n++;
    }
    lg.setDrawRange(0, n * 2);
    if (n) { this.upload(lg.attributes.position, n * 2); this.upload(lg.attributes.color, n * 2); }
    // orbital warnings & beams
    this.beamMeshes = this.beamMeshes || [];
    let bi = 0;
    const beam = (x, z, r, color, op) => {
      let m = this.beamMeshes[bi];
      if (!m) {
        m = new THREE.Mesh(this.beamGeo, new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true }));
        this.scene.add(m); this.beamMeshes.push(m);
      }
      m.visible = true; m.position.set(x, this.groundAt(x, z), z); m.scale.set(r, 1, r);
      m.material.color.set(color); m.material.opacity = op;
      bi++;
    };
    for (const w of this.warnings) {
      const k = 1 - w.life / w.max;
      beam(w.x, w.z, 0.05 + k * 0.25, '#9ff3ff', 0.5);
      if (Math.random() < 0.3) this.addMark(w.x, w.z, '#ff4040', ORBITAL.radius, 0.35);
    }
    for (const b of this.beams) beam(b.x, b.z, 1.6 * (b.life / b.max), '#c8faff', b.life / b.max);
    for (; bi < this.beamMeshes.length; bi++) this.beamMeshes[bi].visible = false;
    void t;
  }

  // ================================================================ placement ghost
  updateGhost(ui) {
    const g = this.game;
    const pl = ui.placement;
    if (!pl) { if (this.ghost) this.ghost.visible = false; for (const gm of this.lineGhosts || []) gm.visible = false; return; }
    const key = pl.type + (pl.valid ? 1 : 0);
    if (this.ghostKey !== pl.type) {
      if (this.ghost) this.scene.remove(this.ghost);
      const color = g.players[g.humanId].color;
      const skin = g.players[g.humanId].skin || '';
      const m = this.getModel('b|' + pl.type + '|' + color + '|' + skin, () => Models.withSkin(skin, () => Models.buildingModel(pl.type, color, BUILDINGS[pl.type].size)));
      const grp = new THREE.Group();
      if (m.body) grp.add(new THREE.Mesh(m.body, this.matGhostOk));
      if (m.turret) { const tm = new THREE.Mesh(m.turret, this.matGhostOk); tm.position.y = m.turretY; grp.add(tm); }
      const sz = BUILDINGS[pl.type].size;
      const foot = new THREE.Mesh(new THREE.CircleGeometry(HEX.size * 0.98, 6, Math.PI / 6).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#50ff78', transparent: true, opacity: 0.4, depthWrite: false }));
      foot.position.y = 0.06; foot.renderOrder = 3;
      grp.add(foot); grp.userData.foot = foot;
      const def = BUILDINGS[pl.type];
      if (def.weapon) {
        const rr = new THREE.Mesh(this.ringGeo, new THREE.MeshBasicMaterial({ color: '#ff6060', transparent: true, opacity: 0.4, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true }));
        rr.scale.setScalar(def.weapon.range); rr.position.y = 0.08; grp.add(rr);
      }
      this.scene.add(grp);
      this.ghost = grp; this.ghostKey = pl.type;
    }
    const sz = BUILDINGS[pl.type].size;
    // wall lines: extra ghost blocks along the dragged line
    this.lineGhosts = this.lineGhosts || [];
    const tiles = pl.tiles || [];
    for (let i = 0; i < Math.max(tiles.length, this.lineGhosts.length); i++) {
      let gm = this.lineGhosts[i];
      if (i >= tiles.length) { if (gm) gm.visible = false; continue; }
      if (!gm) {
        gm = new THREE.Mesh(new THREE.CylinderGeometry(HEX.size * 0.95, HEX.size * 0.95, 0.6, 6), new THREE.MeshBasicMaterial({ color: '#50ff78', transparent: true, opacity: 0.4, depthWrite: false }));
        this.scene.add(gm); this.lineGhosts.push(gm);
      }
      const [lc, lr, ok] = tiles[i], [lx, lz] = HEX.center(lc, lr);
      gm.visible = true; gm.position.set(lx, Math.max(0, this.groundAt(lx, lz)) + 0.3, lz);
      gm.material.color.set(ok ? '#50ff78' : '#ff4040');
    }
    if (tiles.length) { this.ghost.visible = false; return; }
    const [x, z] = HEX.center(pl.col, pl.row);
    this.ghost.visible = true;
    this.ghost.position.set(x, BUILDINGS[pl.type].onWater ? -0.12 : Math.max(0, this.groundAt(x, z)), z);
    this.ghost.userData.foot.material.color.set(pl.valid ? '#50ff78' : '#ff4040');
    void key;
  }

  // ================================================================ main render
  // The simulation runs 30 steps a second, but screens draw 60 or more frames. remember() notes where everything
  // is before a step, and render() draws it part-way between the last two steps, so movement glides.
  remember() {
    const g = this.game, t = this.stepT = g.time;
    for (const u of g.units) { u.rT = t; u.rX = u.x; u.rY = u.y; u.rA = u.angle; u.rTA = u.tAngle; }
    for (const p of g.projectiles) { p.rT = t; p.rX = p.x; p.rY = p.y; }
    for (const b of g.buildings) if (b.def.weapon) { b.rT = t; b.rTA = b.turretAngle; }
  }

  // k = 0..1: how far between the previous simulation step and the current one to draw
  render(dt, ui, k = 1) {
    const g = this.game;
    if (!g) return;
    if (k >= 1 || this.stepT === undefined || this.stepT > g.time) { this.draw(dt, ui, g.time); return; }
    const T = this.stepT, moved = [], back = 1 - k;
    const pos = (o) => {
      const dx = o.x - o.rX, dy = o.y - o.rY;
      if (dx * dx + dy * dy < TILE * TILE * 4) { o.x -= dx * back; o.y -= dy * back; } // further than that is a jump, not movement
    };
    for (const u of g.units) {
      if (u.rT !== T) continue;
      moved.push(u, u.x, u.y, u.angle, u.tAngle);
      pos(u);
      u.angle -= Util.angleDiff(u.rA, u.angle) * back; u.tAngle -= Util.angleDiff(u.rTA, u.tAngle) * back;
    }
    const nu = moved.length;
    for (const p of g.projectiles) if (p.rT === T) { moved.push(p, p.x, p.y); pos(p); }
    const np = moved.length;
    for (const b of g.buildings) if (b.rT === T) { moved.push(b, b.turretAngle); b.turretAngle -= Util.angleDiff(b.rTA, b.turretAngle) * back; }
    try { this.draw(dt, ui, g.time - (g.time - T) * back); } finally {
      // put the exact simulation values back: drawing must never change the game
      let i = 0;
      for (; i < nu; i += 5) { const u = moved[i]; u.x = moved[i + 1]; u.y = moved[i + 2]; u.angle = moved[i + 3]; u.tAngle = moved[i + 4]; }
      for (; i < np; i += 3) { const p = moved[i]; p.x = moved[i + 1]; p.y = moved[i + 2]; }
      for (; i < moved.length; i += 2) moved[i].turretAngle = moved[i + 1];
    }
  }

  draw(dt, ui, t) {
    const g = this.game;
    this.U.uTime.value = t;
    this.updateTerritory();
    this.updateZone(ui);
    this.updateFog();
    this.updateFx(dt, t);
    this.updateCamera();
    if (this.shake > 0.005) {
      // smooth (not white-noise) shake: a few summed sines, scaled by trauma² and zoom
      const tr = this.shake * this.shake, T = performance.now() / 1000, amp = tr * (0.25 + this.cam.dist * 0.025);
      const n = (f, o) => Math.sin(T * f + o) * 0.6 + Math.sin(T * f * 2.3 + o * 1.7) * 0.4;
      this.camera.position.x += n(37, 1) * amp;
      this.camera.position.y += n(41, 2) * amp * 0.7;
      this.camera.position.z += n(43, 3) * amp;
      this.camera.rotateZ(n(29, 4) * tr * 0.025);
    }
    this.syncEntities(t, ui);
    this.drawFx(t);
    this.updateGhost(ui);
    this.sun.castShadow = this.shadows;
    this.gl.render(this.scene, this.camera);
    this.drawOverlay(ui);
    this.miniT -= dt;
    if (this.miniT <= 0) { this.miniT = 0.15; this.renderMinimap(); }
    else this.drawMiniCam();
  }

  // ================================================================ 2D overlay: bars, labels, selection box
  drawOverlay(ui) {
    const g = this.game, ctx = this.octx, dpr = this.dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, this.vw, this.vh);
    const sel = ui.selected;
    const showAll = ui.settings && ui.settings.alwaysBars;
    const z = this.zoom;
    const onScreen = (p) => !p.behind && p.x > -80 && p.y > -40 && p.x < this.vw + 80 && p.y < this.vh + 40;
    for (const u of g.units) {
      if (u.dead || !this.ents.has(u.id)) continue;
      if (!(sel.has(u.id) || u.hp < u.maxHp || showAll || ui.hover === u)) continue;
      const x = u.x / TILE, zz = u.y / TILE;
      const h = (u.air ? Math.max(0, this.groundAt(x, zz)) + 2.3 : this.surfaceAt(x, zz) + (u.type === 'titan' ? 1.4 : u.def.armor === 'inf' ? 0.55 : 0.55));
      const p = this.project(x, h, zz);
      if (!onScreen(p)) continue;
      this.bar(ctx, p.x, p.y, Math.max(16, (u.radius * 2.2) * Math.min(1.4, z)), u.hp / u.maxHp);
    }
    // veterancy chevrons (1 Veteran, 2 Elite, 3 Hero)
    for (const u of g.units) {
      if (!u.vet || u.dead || !this.ents.has(u.id)) continue;
      const x = u.x / TILE, zz = u.y / TILE;
      const h = u.air ? Math.max(0, this.groundAt(x, zz)) + 2.3 : this.surfaceAt(x, zz) + (u.type === 'titan' ? 1.4 : 0.55);
      const p = this.project(x, h, zz);
      if (!onScreen(p)) continue;
      ctx.fillStyle = u.vet >= 3 ? '#ffb020' : '#ffd34d'; ctx.strokeStyle = 'rgba(0,0,0,.75)'; ctx.lineWidth = 1;
      for (let i = 0; i < u.vet; i++) {
        const cx = p.x, cy = p.y - 9 - i * 4;
        ctx.beginPath(); ctx.moveTo(cx - 5, cy + 2); ctx.lineTo(cx, cy - 2); ctx.lineTo(cx + 5, cy + 2); ctx.lineTo(cx + 5, cy + 4); ctx.lineTo(cx, cy); ctx.lineTo(cx - 5, cy + 4); ctx.closePath();
        ctx.fill(); ctx.stroke();
      }
    }
    ctx.textAlign = 'center';
    for (const b of g.buildings) {
      if (b.dead || !this.ents.has(b.id)) continue;
      const x = b.x / TILE, zz = b.y / TILE;
      if (b.isCity) { this.cityLabel(ctx, b, x, zz); continue; }
      const vis = this.tileVisible(b.x, b.y);
      if (!vis || !(sel.has(b.id) || b.hp < b.maxHp || !b.built || ui.hover === b)) continue;
      const p = this.project(x, this.groundAt(x, zz) + 1.1, zz);
      if (!onScreen(p)) continue;
      const w = 30 + 20 * Math.min(1.4, z);
      this.bar(ctx, p.x, p.y, w, b.hp / b.maxHp);
      if (!b.built) this.bar(ctx, p.x, p.y + 6, w, b.progress, '#ffd23d');
      else if (b.queue.length) { const q = b.queue[0]; this.bar(ctx, p.x, p.y + 6, w, 1 - q.t / q.total, '#5ab4ff'); }
      else if (b.research) this.bar(ctx, p.x, p.y + 6, w, 1 - b.research.t / b.research.total, '#c08aff');
    }
    // transport cargo badges
    ctx.font = '700 12px Rajdhani, sans-serif';
    for (const u of g.units) {
      if (u.dead || !u.cargo || !u.cargo.length || !this.ents.has(u.id) || !this.isFriendly(u.owner)) continue;
      const x = u.x / TILE, zz = u.y / TILE;
      const p = this.project(x, (u.air ? Math.max(0, this.groundAt(x, zz)) + 2.6 : this.surfaceAt(x, zz) + 0.9), zz);
      if (!onScreen(p)) continue;
      const txt = this.game.cargoUsed(u) + '/' + u.def.cargo.cap;
      ctx.fillStyle = 'rgba(8,12,18,0.85)'; ctx.fillRect(p.x - 16, p.y - 20, 32, 15);
      ctx.fillStyle = '#9fdcff'; ctx.fillText(txt, p.x, p.y - 8);
    }
    // rally points
    for (const id of sel) {
      const b = g.ent(id);
      if (!b || b.kind !== 'building' || !b.rally || b.owner !== g.humanId) continue;
      const a = this.worldToScreen(b.x, b.y, 0.3), r = this.worldToScreen(b.rally.x, b.rally.y, 0.05);
      ctx.strokeStyle = 'rgba(93,255,138,0.7)'; ctx.setLineDash([6, 6]); ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(r.x, r.y); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = '#5dff8a'; ctx.fillRect(r.x - 1, r.y - 18, 2, 18);
      ctx.beginPath(); ctx.moveTo(r.x + 1, r.y - 18); ctx.lineTo(r.x + 12, r.y - 13); ctx.lineTo(r.x + 1, r.y - 8); ctx.fill();
    }
    if (ui.orbitalAim) {
      const c = ui.mouseWorld;
      ctx.strokeStyle = 'rgba(255,80,80,0.9)'; ctx.lineWidth = 2;
      ctx.beginPath();
      for (let i = 0; i <= 32; i++) {
        const a = i / 32 * Math.PI * 2;
        const p = this.worldToScreen(c.x + Math.cos(a) * ORBITAL.radius * TILE, c.y + Math.sin(a) * ORBITAL.radius * TILE, 0.1);
        if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
      }
      ctx.stroke();
    }
    if (ui.box) {
      const b = ui.box;
      ctx.strokeStyle = '#5dff8a'; ctx.lineWidth = 1; ctx.fillStyle = 'rgba(93,255,138,0.08)';
      ctx.fillRect(b.x, b.y, b.w, b.h); ctx.strokeRect(b.x + 0.5, b.y + 0.5, b.w, b.h);
    }
    this.drawFloaters(ctx);
  }

  bar(ctx, x, y, w, k, col) {
    const h = 4;
    ctx.fillStyle = 'rgba(0,0,0,0.75)'; ctx.fillRect(x - w / 2 - 1, y - 1, w + 2, h + 2);
    ctx.fillStyle = col || (k > 0.6 ? '#4ee07a' : k > 0.3 ? '#ffcf3d' : '#ff4d4d');
    ctx.fillRect(x - w / 2, y, w * Util.clamp(k, 0, 1), h);
  }

  cityLabel(ctx, c, x, zz) {
    const g = this.game;
    const vis = this.tileVisible(c.x, c.y);
    const owner = vis ? c.owner : c.seenOwner;
    const color = owner >= 0 ? g.players[owner].color : NEUTRAL_COLOR;
    const lvl = vis ? c.level : (c.seenLevel || c.level);
    const p = this.project(x, this.groundAt(x, zz) + 0.6 + lvl * 0.28 + (c.capital ? 0.9 : 0), zz);
    if (p.behind || p.x < -100 || p.x > this.vw + 100 || p.y < -30 || p.y > this.vh + 30) return;
    const fs = Util.clamp(11 + this.zoom * 2, 11, 15);
    ctx.font = `600 ${fs}px Rajdhani, "Segoe UI", sans-serif`;
    const name = c.name + (c.capital ? ' ★' : '');
    const w = ctx.measureText(name).width + 14 + lvl * 7;
    const y = p.y - 6;
    ctx.fillStyle = 'rgba(8,12,18,0.78)';
    { // chamfered label plate (cut top-right and bottom-left corners)
      const lx = p.x - w / 2, ly = y - fs - 2, lh = fs + 6, cc = 5;
      ctx.beginPath(); ctx.moveTo(lx, ly); ctx.lineTo(lx + w - cc, ly); ctx.lineTo(lx + w, ly + cc); ctx.lineTo(lx + w, ly + lh); ctx.lineTo(lx + cc, ly + lh); ctx.lineTo(lx, ly + lh - cc); ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = color; ctx.fillRect(p.x - w / 2, y - fs - 2, 3, fs + 1);
    ctx.fillStyle = '#eef3f8'; ctx.textAlign = 'left';
    ctx.fillText(name, p.x - w / 2 + 7, y);
    for (let i = 0; i < lvl; i++) { ctx.fillStyle = color; ctx.fillRect(p.x + w / 2 - 6 - (lvl - i) * 7 + 3, y - fs * 0.6, 5, 5); }
    ctx.textAlign = 'center';
    if (!vis) return;
    let by = y + 8;
    if (c.hp < c.maxHp && c.owner >= 0) { this.bar(ctx, p.x, by, 60, c.hp / c.maxHp, c.hp <= c.maxHp * 0.25 ? '#ff4d4d' : null); by += 7; }
    if (c.capture.progress > 0) {
      const need = c.owner < 0 ? 8 : 12, cc = g.players[c.capture.owner];
      this.bar(ctx, p.x, by, 60, c.capture.progress / need, cc ? cc.color : '#fff'); by += 7;
    }
    if (c.upgrade) { this.bar(ctx, p.x, by, 60, 1 - c.upgrade.t / c.upgrade.total, '#ffd23d'); by += 7; }
    else if (c.queue.length && c.owner === g.humanId) { const q = c.queue[0]; this.bar(ctx, p.x, by, 60, 1 - q.t / q.total, '#5ab4ff'); by += 7; }
    // Nation rules: restless cities show their unrest (orange, red near breaking away)
    if (g.nat && c.owner >= 0 && (c.unrest || 0) >= 30 && (c.owner === g.humanId || g.isHumanTeam(c.owner))) {
      this.bar(ctx, p.x, by, 60, c.unrest / 100, c.unrest >= 70 ? '#ff4d4d' : '#ff9d3d');
      ctx.fillStyle = c.unrest >= 70 ? '#ff4d4d' : '#ff9d3d';
      ctx.beginPath(); ctx.moveTo(p.x - 38, by - 2); ctx.lineTo(p.x - 33, by + 7); ctx.lineTo(p.x - 43, by + 7); ctx.closePath(); ctx.fill(); // warning marker
    }
  }

  // ================================================================ icons (rendered from the 3D models)
  icon(type, color, size = 44, skin = '') {
    this.iconCache = this.iconCache || new Map();
    const key = type + '|' + color + '|' + (skin || '');
    if (this.iconCache.has(key)) return this.iconCache.get(key);
    if (!this.iconGL) {
      const cv = document.createElement('canvas'); cv.width = cv.height = 112;
      this.iconGL = new THREE.WebGLRenderer({ canvas: cv, alpha: true, antialias: true, preserveDrawingBuffer: true });
      this.iconScene = new THREE.Scene();
      this.iconScene.add(new THREE.HemisphereLight('#dfeaff', '#3a3326', 0.85));
      const d = new THREE.DirectionalLight('#ffffff', 0.9); d.position.set(-3, 6, 4); this.iconScene.add(d);
      this.iconCam = new THREE.PerspectiveCamera(28, 1, 0.05, 100);
      this.iconMat = new THREE.MeshLambertMaterial({ vertexColors: true });
      this.iconGlowMat = new THREE.MeshBasicMaterial({ vertexColors: true });
    }
    let raw, scale = 1;
    Models.withSkin(skin, () => {
      if (UNITS[type]) { raw = Models.unitModel(type, color); scale = raw.scale || 1; }
      else if (type === 'city') raw = Models.cityModel(color, 3, false, false);
      else if (BUILDINGS[type]) raw = Models.buildingModel(type, color, BUILDINGS[type].size);
    });
    if (!raw) return '';
    const grp = new THREE.Group();
    const geos = [];
    const add = (b, mat, y = 0) => { if (!b || b.empty()) return; const geo = b.build(); geos.push(geo); const m = new THREE.Mesh(geo, mat); m.position.y = y; grp.add(m); };
    add(raw.body, this.iconMat); add(raw.glow, this.iconGlowMat);
    add(raw.turret, this.iconMat, raw.turretY); add(raw.tglow, this.iconGlowMat, raw.turretY);
    add(raw.rotor, this.iconMat, raw.rotorY); add(raw.spin, this.iconMat, raw.spinY);
    grp.scale.setScalar(scale);
    grp.rotation.y = -Math.PI / 4 + (UNITS[type] ? Math.PI / 2 : 0);
    this.iconScene.add(grp);
    const box = new THREE.Box3().setFromObject(grp);
    const c = box.getCenter(new THREE.Vector3()), sz = box.getSize(new THREE.Vector3());
    const r = Math.max(sz.x, sz.y, sz.z) * 0.62 + 0.02;
    const dist = r / Math.tan(THREE.MathUtils.degToRad(14));
    this.iconCam.position.set(c.x + dist * 0.55, c.y + dist * 0.62, c.z + dist * 0.56);
    this.iconCam.lookAt(c);
    this.iconGL.setClearColor(0x000000, 0);
    this.iconGL.render(this.iconScene, this.iconCam);
    const url = this.iconGL.domElement.toDataURL();
    this.iconScene.remove(grp);
    for (const g2 of geos) g2.dispose();
    this.iconCache.set(key, url);
    return url;
  }

  // ================================================================ picking
  pick(sx, sy) {
    const g = this.game;
    let best = null, bd = Infinity;
    for (const u of g.units) {
      if (u.dead || !this.ents.has(u.id)) continue;
      const x = u.x / TILE, z = u.y / TILE;
      const h = u.air ? Math.max(0, this.groundAt(x, z)) + 2 : this.surfaceAt(x, z) + (u.type === 'titan' ? 0.7 : 0.2);
      const p = this.project(x, h, z);
      if (p.behind) continue;
      const pr = this.project(x + u.radius / TILE * 1.6, h, z);
      const rad = Math.max(10 + (this.pickSlop || 0), Math.hypot(pr.x - p.x, pr.y - p.y) + 4);
      const d = Math.hypot(p.x - sx, p.y - sy);
      if (d < rad && d < bd) { bd = d; best = u; }
    }
    if (best) return best;
    // Buildings: a hit is the footprint under the cursor OR the building's projected body (tall
    // buildings cover the ground behind them). The one nearest the camera wins, so hovering the top of
    // your own factory never reports whatever stands on the ground behind it.
    const w = this.screenToWorld(sx, sy), cp = this.camera.position;
    let bb = null, bdep = Infinity;
    for (const b of g.buildings) {
      if (b.dead || !this.ents.has(b.id)) continue;
      const x = b.x / TILE, z = b.y / TILE, gy = this.groundAt(x, z);
      let hit = Math.hypot(w.x - b.x, w.y - b.y) < TILE * HEX.size * 0.9;
      if (!hit && !b.def.mine && !b.def.wall) {
        const mid = gy + (b.isCity ? 0.55 : 0.4);
        const p = this.project(x, mid, z);
        if (p.behind) continue;
        const pr = this.project(x + HEX.size * 0.7, mid, z);
        hit = Math.hypot(p.x - sx, p.y - sy) < Math.max(12 + (this.pickSlop || 0) * 0.5, Math.hypot(pr.x - p.x, pr.y - p.y));
      }
      if (!hit) continue;
      const dep = Math.hypot(cp.x - x, cp.y - gy, cp.z - z);
      if (dep < bdep) { bdep = dep; bb = b; }
    }
    if (bb) return bb;
    return null;
  }

  // ================================================================ minimap
  renderMinimap() {
    const g = this.game, ctx = this.mctx, mw = this.mini.width, mh = this.mini.height;
    const sc = Math.min(mw / g.W, mh / g.H);
    const ox = (mw - g.W * sc) / 2, oy = (mh - g.H * sc) / 2;
    this.miniScale = sc; this.miniOx = ox; this.miniOy = oy;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#05080c'; ctx.fillRect(0, 0, mw, mh);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.miniBase, ox, oy, g.W * sc, g.H * sc);
    ctx.drawImage(this.terrCanvas, ox, oy, g.W * sc, g.H * sc);
    const fog = this.fogActive();
    for (const b of g.buildings) {
      if (b.dead) continue;
      const vis = !fog || this.tileVisible(b.x, b.y);
      if (!vis && !(b.seen && this.tileExplored(b.x, b.y))) continue;
      const o = vis ? b.owner : b.seenOwner;
      ctx.fillStyle = o >= 0 ? g.players[o].color : '#c8ccd0';
      const s = b.isCity ? Math.max(3, 2.6 * sc) : Math.max(2, b.size * sc);
      ctx.fillRect(ox + b.x / TILE * sc - s / 2, oy + b.y / TILE * sc - s / 2, s, s);
      if (b.isCity) { ctx.strokeStyle = '#000'; ctx.lineWidth = 1; ctx.strokeRect(ox + b.x / TILE * sc - s / 2, oy + b.y / TILE * sc - s / 2, s, s); }
    }
    for (const u of g.units) {
      if (u.dead || (fog && !this.tileVisible(u.x, u.y))) continue;
      ctx.fillStyle = Color.shade(g.players[u.owner].color, 0.25);
      ctx.fillRect(ox + u.x / TILE * sc - 1, oy + u.y / TILE * sc - 1, 2, 2);
    }
    if (fog) { ctx.imageSmoothingEnabled = true; ctx.drawImage(this.fogCanvas, ox, oy, g.W * sc, g.H * sc); }
    for (const w of this.warnings) { ctx.strokeStyle = '#ff4040'; ctx.beginPath(); ctx.arc(ox + w.x * sc, oy + w.z * sc, 5, 0, 7); ctx.stroke(); }
    for (const p of this.pings) { ctx.strokeStyle = `rgba(255,80,80,${p.life})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(ox + p.x / TILE * sc, oy + p.y / TILE * sc, 4 + (1 - p.life) * 12, 0, 7); ctx.stroke(); }
    for (const p of this.pings) p.life -= 0.05;
    this.pings = this.pings.filter((p) => p.life > 0);
    this.miniSnapshot = ctx.getImageData(0, 0, mw, mh);
    this.drawMiniCam(true);
  }

  drawMiniCam(fresh) {
    const ctx = this.mctx;
    if (!this.miniSnapshot) return;
    const sc = this.miniScale, ox = this.miniOx, oy = this.miniOy;
    const pts = [[0, 0], [this.vw, 0], [this.vw, this.vh], [0, this.vh]].map(([x, y]) => this.screenToWorld(x, Math.max(y, this.vh * 0.08)));
    const key = pts.map((p) => p.x.toFixed(1) + ',' + p.y.toFixed(1)).join();
    if (!fresh && key === this.miniCamKey) return; // the view hasn't moved: what's there is still right
    this.miniCamKey = key;
    if (!fresh) ctx.putImageData(this.miniSnapshot, 0, 0);
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1;
    ctx.beginPath();
    pts.forEach((p, i) => { const mx = ox + p.x / TILE * sc, my = oy + p.y / TILE * sc; if (i === 0) ctx.moveTo(mx, my); else ctx.lineTo(mx, my); });
    ctx.closePath(); ctx.stroke();
  }

  miniToWorld(mx, my) {
    const sc = this.miniScale || 1;
    return { x: (mx - this.miniOx) / sc * TILE, y: (my - this.miniOy) / sc * TILE };
  }
}
