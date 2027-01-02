import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Draws the static opaque building blocks as one mesh per material, leaving the source objects intact for the assembly and ray casts. */
export class BuildingBatches {
  private sources: THREE.Mesh[] = [];
  private materials: (THREE.Material | null)[] = [];
  private batches: { geometry: THREE.BufferGeometry; mesh: THREE.Mesh; sources: THREE.Mesh[] }[] = [];
  private group = new THREE.Group();
  private initialized = false;

  constructor(parent: THREE.Object3D) {
    const children = parent.children;
    for (let i = 0; i + 1 < children.length; i++) {
      const o = children[i];
      if (o instanceof THREE.Mesh && o.geometry instanceof THREE.ExtrudeGeometry && children[i + 1] instanceof THREE.LineSegments) {
        this.sources.push(o);
        this.materials.push(null);
      }
    }
    parent.add(this.group);
  }

  private materialOf(o: THREE.Mesh): THREE.Material | null {
    if (!o.visible || Array.isArray(o.material) || o.material.transparent) return null;
    if (o.position.lengthSq() !== 0 || o.scale.x !== 1 || o.scale.y !== 1 || o.scale.z !== 1 || o.quaternion.x !== 0 || o.quaternion.y !== 0 || o.quaternion.z !== 0) return null;
    return o.material;
  }

  private rebuild(): boolean {
    for (const b of this.batches) b.geometry.dispose();
    this.group.clear();
    this.batches = [];
    const groups = new Map<THREE.Material, THREE.Mesh[]>();
    for (let i = 0; i < this.sources.length; i++) {
      const o = this.sources[i], m = this.materialOf(o);
      this.materials[i] = m;
      if (!m) continue;
      let list = groups.get(m);
      if (!list) groups.set(m, list = []);
      list.push(o);
    }
    for (const [material, sources] of groups) {
      const geometry = mergeGeometries(sources.map(o => o.geometry), false);
      if (!geometry) {
        for (const b of this.batches) b.geometry.dispose();
        this.group.clear();
        this.batches = [];
        return false;
      }
      geometry.clearGroups();
      const mesh = new THREE.Mesh(geometry, material);
      mesh.castShadow = sources[0].castShadow;
      mesh.receiveShadow = sources[0].receiveShadow;
      this.group.add(mesh);
      this.batches.push({ geometry, mesh, sources });
    }
    return true;
  }

  private failed = false;

  render(draw: () => void) {
    let changed = !this.initialized;
    for (let i = 0; i < this.sources.length && !changed; i++) {
      if (this.materialOf(this.sources[i]) !== this.materials[i]) changed = true;
    }
    if (changed) {
      this.initialized = true;
      this.failed = !this.rebuild();
    }
    if (this.failed) {
      this.group.visible = false;
      draw();
      return;
    }
    this.group.visible = true;
    for (const b of this.batches) for (const o of b.sources) o.visible = false;
    try { draw(); }
    finally { for (const b of this.batches) for (const o of b.sources) o.visible = true; }
  }
}
