// Opening of 00 Overview: every block of the massing is cut into storey slabs (large footprints also into bays), and the
// pieces drop into place bottom to top until the finished model stands. It only reads the blocks MapModel has already
// built, hides them while the pieces fly, and shows them again at the end, so the final model is always the real one.
// The technique (start / duration / travel baked into each vertex, one shared clock, the same motion in the shadow pass)
// follows lhlGitHub/threejs-architecture-effects (MIT); the code here is our own.
import * as THREE from 'three';

type P2 = [number, number]; // plan coordinates: x east, n north (world z = -n)
type Tri = [P2, P2, P2];
interface Cell { x0: number; x1: number; y0: number; y1: number }
interface Block { mesh: THREE.Mesh; edges: THREE.LineSegments; outer: P2[]; holes: P2[][]; y0: number; y1: number; c: P2; start: number; step: number; layers: number }

const BUILD_S = 6.4; // the last piece has landed
const FADE_S = 0.6; // then the joint lines between pieces fade out
const DROP_S = 0.9; // flight time of one piece
const LIFT_M = 70; // drop height of the pieces of a tall block
const SLAB_M = 8, MAX_LAYERS = 28; // about two storeys per slab
const BAY_M = 48; // footprints longer than 1.5 bays are also cut in plan

// ---------- plan geometry ----------
const signedArea = (r: P2[]) => r.reduce((s, [x, y], i) => { const [a, b] = r[(i + 1) % r.length]; return s + x * b - a * y; }, 0) / 2;
const toRing = (v: THREE.Vector2[], ccw: boolean): P2[] => { const r = v.map((p) => [p.x, p.y] as P2); return signedArea(r) > 0 === ccw ? r : r.reverse(); };
function inRing([x, y]: P2, r: P2[]) { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c; } return c; }

/** Clip a convex polygon to a cell. */
function clipPoly(poly: P2[], c: Cell): P2[] {
  for (const [axis, lim, sign] of [[0, c.x0, 1], [0, c.x1, -1], [1, c.y0, 1], [1, c.y1, -1]] as const) {
    const out: P2[] = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length]; const da = (a[axis] - lim) * sign, db = (b[axis] - lim) * sign;
      if (da >= 0) out.push(a);
      if (da >= 0 !== db >= 0) { const t = da / (da - db); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
    }
    poly = out; if (poly.length < 3) return [];
  }
  return poly;
}
/** Part of segment ab inside a cell, as parameters [t0, t1] along it (null when outside). */
function clipSeg(a: P2, b: P2, c: Cell): [number, number] | null {
  let t0 = 0, t1 = 1;
  for (const [axis, lo, hi] of [[0, c.x0, c.x1], [1, c.y0, c.y1]] as const) {
    const d = b[axis] - a[axis];
    if (Math.abs(d) < 1e-9) { if (a[axis] < lo || a[axis] >= hi) return null; continue; }
    const p = (lo - a[axis]) / d, q = (hi - a[axis]) / d; t0 = Math.max(t0, Math.min(p, q)); t1 = Math.min(t1, Math.max(p, q));
  }
  return t1 - t0 > 1e-6 ? [t0, t1] : null;
}
/** Where the line x = at (axis 0) or y = at (axis 1) runs inside the footprint, limited to [lo, hi]. */
function cutSpans(rings: P2[][], axis: 0 | 1, at: number, lo: number, hi: number): P2[] {
  const o = axis === 0 ? 1 : 0; const hits: number[] = [];
  for (const r of rings) for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length]; if (a[axis] > at !== b[axis] > at) hits.push(a[o] + ((b[o] - a[o]) * (at - a[axis])) / (b[axis] - a[axis])); }
  hits.sort((a, b) => a - b); const out: P2[] = [];
  for (let i = 0; i + 1 < hits.length; i += 2) { const s = Math.max(lo, hits[i]), e = Math.min(hi, hits[i + 1]); if (e - s > 0.01) out.push([s, e]); }
  return out;
}

// ---------- piece batches: one mesh and one line set per source material ----------
class Batch {
  pos: number[] = []; nor: number[] = []; build: number[] = []; centre: number[] = [];
  lpos: number[] = []; lbuild: number[] = []; lcentre: number[] = []; lseam: number[] = [];
  private start = 0; private lift = 0; private at: [number, number, number] = [0, 0, 0];
  begin(start: number, lift: number, at: [number, number, number]) { this.start = start; this.lift = lift; this.at = at; }
  private v(p: P2, y: number, n: [number, number, number]) { this.pos.push(p[0], y, -p[1]); this.nor.push(...n); this.build.push(this.start, DROP_S, this.lift); this.centre.push(...this.at); }
  /** Vertical face over a -> b, facing right of that direction (outwards for counter-clockwise footprints). */
  wall(a: P2, b: P2, y0: number, y1: number) {
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy); if (l < 1e-4) return; const n: [number, number, number] = [dy / l, 0, dx / l];
    this.v(a, y0, n); this.v(b, y0, n); this.v(b, y1, n); this.v(a, y0, n); this.v(b, y1, n); this.v(a, y1, n);
  }
  cap(poly: P2[], y: number, up: boolean) { for (let i = 1; i + 1 < poly.length; i++) for (const p of up ? [poly[0], poly[i], poly[i + 1]] : [poly[0], poly[i + 1], poly[i]]) this.v(p, y, [0, up ? 1 : -1, 0]); }
  /** seam = 1: a joint that is not an edge of the finished block */
  line(a: P2, ya: number, b: P2, yb: number, seam: 0 | 1) { for (const [p, y] of [[a, ya], [b, yb]] as const) { this.lpos.push(p[0], y, -p[1]); this.lbuild.push(this.start, DROP_S, this.lift); this.lcentre.push(...this.at); this.lseam.push(seam); } }
}

const MOVE_PARS = 'attribute vec3 aBuild; attribute vec3 aCentre; uniform float uClock;\n';
// a piece grows from its centre as it appears (an unstarted piece is a point, so nothing is drawn) and falls into place
const MOVE = `#include <begin_vertex>
  float bk = clamp((uClock - aBuild.x) / aBuild.y, 0.0, 1.0);
  transformed = mix(aCentre, transformed, smoothstep(0.0, 0.35, bk));
  transformed.y += aBuild.z * pow(1.0 - bk, 2.2);`;

const hash = (i: number) => { const s = Math.sin(i * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); }; // fixed seed: same order every time

export class Assembly {
  static readonly DURATION_S = BUILD_S + FADE_S;
  readonly group = new THREE.Group();
  /** pieces in the build */
  pieces = 0;
  done = false;
  private clock = { value: 0 }; private seam = { value: 1 };
  private blocks: Block[] = [];
  private synced: { from: THREE.Material & { color: THREE.Color }; to: THREE.Material & { color: THREE.Color } }[] = [];
  private depth = new THREE.MeshDepthMaterial();

  constructor(private model: THREE.Object3D) {
    this.collect(); this.schedule();
    const batches = new Map<THREE.Material, Map<THREE.Material, Batch>>();
    for (const b of this.blocks) {
      const mat = b.mesh.material as THREE.Material, em = b.edges.material as THREE.Material;
      const byEdge = batches.get(mat) ?? new Map<THREE.Material, Batch>(); batches.set(mat, byEdge);
      const batch = byEdge.get(em) ?? new Batch(); byEdge.set(em, batch);
      this.cut(b, batch);
    }
    this.animate(this.depth, false);
    for (const [mat, byEdge] of batches) for (const [em, b] of byEdge) this.addBatch(b, mat as THREE.MeshLambertMaterial, em as THREE.LineBasicMaterial);
    for (const b of this.blocks) b.mesh.visible = b.edges.visible = false;
    model.add(this.group);
  }

  /** Advance the build; returns true once it has finished and the real model is back. */
  step(dt: number) {
    if (this.done) return true;
    this.clock.value += dt; this.seam.value = 1 - THREE.MathUtils.smoothstep(this.clock.value, BUILD_S, BUILD_S + FADE_S);
    for (const { from, to } of this.synced) { to.color.copy(from.color); to.opacity = from.opacity; } // the theme can change meanwhile
    if (this.clock.value >= Assembly.DURATION_S) this.finish();
    return this.done;
  }
  get progress() { return this.done ? 1 : this.clock.value / Assembly.DURATION_S; }
  /** Show the finished model now and free the pieces. */
  finish() {
    if (this.done) return; this.done = true;
    for (const b of this.blocks) b.mesh.visible = b.edges.visible = true;
    this.group.removeFromParent();
    this.group.traverse((o) => { if (o instanceof THREE.Mesh || o instanceof THREE.LineSegments) o.geometry.dispose(); });
    for (const { to } of this.synced) to.dispose(); this.depth.dispose(); this.blocks = []; this.synced = [];
  }

  /** The blocks of the model: every visible extruded footprint with its edge lines right after it. */
  private collect() {
    this.model.traverseVisible((o) => {
      if (!(o instanceof THREE.Mesh) || !(o.geometry instanceof THREE.ExtrudeGeometry) || !o.parent) return;
      const sib = o.parent.children; const edges = sib[sib.indexOf(o) + 1]; if (!(edges instanceof THREE.LineSegments)) return;
      const shape = o.geometry.parameters.shapes as THREE.Shape; o.geometry.computeBoundingBox(); const bb = o.geometry.boundingBox!;
      const pts = shape.extractPoints(1);
      const open = (v: THREE.Vector2[]) => (v.length > 1 && v[0].distanceTo(v[v.length - 1]) < 1e-6 ? v.slice(0, -1) : v);
      const outer = toRing(open(pts.shape), true);
      const c = outer.reduce<P2>((s, p) => [s[0] + p[0] / outer.length, s[1] + p[1] / outer.length], [0, 0]);
      this.blocks.push({ mesh: o, edges, outer, holes: pts.holes.map((h) => toRing(open(h), false)), y0: bb.min.y, y1: bb.max.y, c, start: 0, step: 0, layers: Math.max(1, Math.min(MAX_LAYERS, Math.round((bb.max.y - bb.min.y) / SLAB_M))) });
    });
  }
  /** Start times: the build spreads from the middle of the site, tall blocks take longer, and a block that stands on
   *  another one waits until the part under it has landed. */
  private schedule() {
    const far = Math.max(1, ...this.blocks.map((b) => Math.hypot(...b.c)));
    this.blocks.forEach((b, i) => { b.start = 0.15 + 2 * (Math.hypot(...b.c) / far) + 0.5 * hash(i); b.step = (3.6 * Math.pow((b.y1 - b.y0) / 240, 0.7)) / b.layers; });
    for (const b of this.blocks.filter((k) => k.y0 > 1).sort((p, q) => p.y0 - q.y0)) {
      const under = this.blocks.filter((k) => k !== b && k.y0 < b.y0 && k.y1 >= b.y0 - 1 && inRing(b.c, k.outer));
      for (const k of under) b.start = Math.max(b.start, k.start + k.step * Math.ceil(((b.y0 - k.y0) / (k.y1 - k.y0)) * k.layers));
    }
    const end = Math.max(...this.blocks.map((b) => b.start + b.step * b.layers)); const s = (BUILD_S - DROP_S) / end;
    for (const b of this.blocks) { b.start *= s; b.step *= s; }
  }
  private cut(b: Block, out: Batch) {
    const rings = [b.outer, ...b.holes];
    const pts = [b.outer, ...b.holes].flat();
    const tris: Tri[] = THREE.ShapeUtils.triangulateShape(b.outer.map((p) => new THREE.Vector2(...p)), b.holes.map((h) => h.map((p) => new THREE.Vector2(...p)))).map(([i, j, k]) => { const t: Tri = [pts[i], pts[j], pts[k]]; return signedArea(t) > 0 ? t : [t[0], t[2], t[1]]; });
    const xs = b.outer.map((p) => p[0]), ys = b.outer.map((p) => p[1]); const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const bays = (d: number) => (d > BAY_M * 1.5 ? Math.round(d / BAY_M) : 1); const nx = bays(x1 - x0), ny = bays(y1 - y0);
    const gx = (i: number) => (i <= 0 ? x0 - 1 : i >= nx ? x1 + 1 : x0 + ((x1 - x0) * i) / nx), gy = (j: number) => (j <= 0 ? y0 - 1 : j >= ny ? y1 + 1 : y0 + ((y1 - y0) * j) / ny);
    // corners sharp enough to carry a vertical edge line (same 25° rule as the finished model)
    const sharp = rings.map((r) => r.map((p, i) => { const a = r[(i + r.length - 1) % r.length], c = r[(i + 1) % r.length]; const t = Math.atan2(c[1] - p[1], c[0] - p[0]) - Math.atan2(p[1] - a[1], p[0] - a[0]); return Math.abs(Math.atan2(Math.sin(t), Math.cos(t))) > (25 * Math.PI) / 180; }));
    const h = (b.y1 - b.y0) / b.layers; const lift = Math.min(LIFT_M, 18 + (b.y1 - b.y0) * 0.6);
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
      const cell: Cell = { x0: gx(i), x1: gx(i + 1), y0: gy(j), y1: gy(j + 1) };
      const caps = tris.map((t) => clipPoly(t, cell)).filter((p) => p.length > 2); if (!caps.length) continue;
      const walls = rings.flatMap((r, ri) => r.flatMap((a, k) => { const e = r[(k + 1) % r.length]; const s = clipSeg(a, e, cell); if (!s) return []; const at = (t: number): P2 => [a[0] + (e[0] - a[0]) * t, a[1] + (e[1] - a[1]) * t]; return [{ a: at(s[0]), b: at(s[1]), corner: s[0] === 0 && sharp[ri][k] }]; }));
      // faces along the cuts between bays, turned outwards
      const cuts: [P2, P2][] = [];
      if (i > 0) for (const [s, e] of cutSpans(rings, 0, cell.x0, cell.y0, cell.y1)) cuts.push([[cell.x0, e], [cell.x0, s]]);
      if (i < nx - 1) for (const [s, e] of cutSpans(rings, 0, cell.x1, cell.y0, cell.y1)) cuts.push([[cell.x1, s], [cell.x1, e]]);
      if (j > 0) for (const [s, e] of cutSpans(rings, 1, cell.y0, cell.x0, cell.x1)) cuts.push([[s, cell.y0], [e, cell.y0]]);
      if (j < ny - 1) for (const [s, e] of cutSpans(rings, 1, cell.y1, cell.x0, cell.x1)) cuts.push([[e, cell.y1], [s, cell.y1]]);
      const all = caps.flat(); const cx = all.reduce((s, p) => s + p[0], 0) / all.length, cy = all.reduce((s, p) => s + p[1], 0) / all.length;
      const order = (i + j * nx) / (nx * ny); // bays of one slab land one after the other
      for (let l = 0; l < b.layers; l++) {
        const lo = b.y0 + h * l, hi = lo + h; const top = l === b.layers - 1;
        out.begin(b.start + b.step * (l + order), lift, [cx, (lo + hi) / 2, -cy]); this.pieces++;
        for (const c of caps) { out.cap(c, hi, true); out.cap(c, lo, false); }
        for (const w of walls) { out.wall(w.a, w.b, lo, hi); out.line(w.a, hi, w.b, hi, top ? 0 : 1); if (l === 0) out.line(w.a, lo, w.b, lo, 0); if (w.corner) out.line(w.a, lo, w.a, hi, 0); }
        for (const [p, q] of cuts) { out.wall(p, q, lo, hi); out.line(p, hi, q, hi, 1); }
      }
    }
  }
  private animate(m: THREE.Material, line: boolean) {
    m.onBeforeCompile = (s) => {
      s.uniforms.uClock = this.clock; s.vertexShader = MOVE_PARS + s.vertexShader.replace('#include <begin_vertex>', MOVE);
      if (!line) return;
      s.uniforms.uSeam = this.seam;
      s.vertexShader = 'attribute float aSeam; varying float vSeam;\n' + s.vertexShader.replace(MOVE, `${MOVE}\n  vSeam = aSeam;`);
      s.fragmentShader = 'uniform float uSeam; varying float vSeam;\n' + s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n  diffuseColor.a *= mix(1.0, uSeam, vSeam);');
    };
    m.customProgramCacheKey = () => (line ? 'assembly-line' : 'assembly');
  }
  private addBatch(b: Batch, mat: THREE.MeshLambertMaterial, em: THREE.LineBasicMaterial) {
    const geo = (attrs: Record<string, [number[], number]>) => { const g = new THREE.BufferGeometry(); for (const [k, [a, n]] of Object.entries(attrs)) g.setAttribute(k, new THREE.Float32BufferAttribute(a, n)); return g; };
    const m = mat.clone(), e = em.clone(); this.animate(m, false); this.animate(e, true); this.synced.push({ from: mat, to: m }, { from: em, to: e });
    const mesh = new THREE.Mesh(geo({ position: [b.pos, 3], normal: [b.nor, 3], aBuild: [b.build, 3], aCentre: [b.centre, 3] }), m);
    mesh.castShadow = mesh.receiveShadow = true; mesh.customDepthMaterial = this.depth;
    const lines = new THREE.LineSegments(geo({ position: [b.lpos, 3], aBuild: [b.lbuild, 3], aCentre: [b.lcentre, 3], aSeam: [b.lseam, 1] }), e);
    mesh.frustumCulled = lines.frustumCulled = false; // pieces fly outside the resting bounds
    this.group.add(mesh, lines);
  }
}
