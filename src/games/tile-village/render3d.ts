// 손으로 짓는 마을 3D 화면 (Three.js) — 판정은 rules.ts, 여기서는 그리기만 한다
// 비스듬히 내려다본 지도. 타일·집·정자·깃발은 모두 기본 도형으로 직접 만든다 (외부 모델·텍스처 없음).
// 좌표: 타일 한 칸 = 1, 지도 (x, y) → 3D (x, 0, y). 북쪽(방향 0)이 화면 위(-z).

import * as THREE from 'three';
import type { CONFIG as Cfg } from './config';
import type { Placed } from './rules';
import { TILE_BY_ID, type Seg, type TileDef } from './tiles';

type Config = typeof Cfg;

const BASE_H = 0.12;
/** 「이번 타일」 화면 크기 (카메라 거리 × 이 값) */
const TRAY_SCALE = 0.13;
const COL = {
  table: 0x2b3a2f, field: 0x8cc152, field2: 0x7fb547, road: 0xd2b48c, plaza: 0x9e9e9e,
  river: 0x3fa7e8, spring: 0x8fd3ff, village: 0xeadbb5, wall: 0x9c7b5b, roof: 0xd9480f, roof2: 0xb85c38,
  house: 0xfff4e0, tree: 0x2f9e44, trunk: 0x7a5230, pav: 0xc92a2a, pavBase: 0xd8c8a8, fish: 0xff922b,
  market: 0xfcc419, ok: 0x51cf66, bad: 0xff6b6b, hint: 0xffffff,
};

/** 방향 d 변의 가운데 (타일 안 좌표) */
const EDGE_MID: [number, number][] = [[0, -0.5], [0.5, 0], [0, 0.5], [-0.5, 0]];

/** 회전 r(시계 방향 90° 단위) 적용 */
function rotXZ(x: number, z: number, r: number): [number, number] {
  let a = x, b = z;
  for (let i = 0; i < r % 4; i++) [a, b] = [-b, a];
  return [a, b];
}

/** 깃발·버튼을 놓을 자리 (회전 전, 타일 안 좌표) */
export function segAnchor(def: TileDef, seg: number | 'pavilion'): [number, number] {
  if (seg === 'pavilion') return [0.22, 0.24];
  const s = def.segs[seg];
  const [ex, ez] = EDGE_MID[s.e[0]];
  if (s.t === 'village') return [ex * 0.62, ez * 0.62];
  return [ex * 0.5, ez * 0.5];
}

export function anchorWorld(p: { x: number; y: number; type: string; rot: number }, seg: number | 'pavilion'): THREE.Vector3 {
  const [ax, az] = segAnchor(TILE_BY_ID[p.type], seg);
  const [rx, rz] = rotXZ(ax, az, p.rot);
  return new THREE.Vector3(p.x + rx, BASE_H + 0.1, p.y + rz);
}

/** 같은 타일 종류는 같은 모양이 나오게 (집 위치 등) */
function hash(str: string, i: number): number {
  let h = 2166136261 ^ i;
  for (let k = 0; k < str.length; k++) h = Math.imul(h ^ str.charCodeAt(k), 16777619);
  return ((h >>> 0) % 1000) / 1000;
}

const geoCache = new Map<string, THREE.BufferGeometry>();
function geo(name: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let g = geoCache.get(name);
  if (!g) geoCache.set(name, (g = make()));
  return g;
}
const matCache = new Map<number, THREE.MeshStandardMaterial>();
function mat(c: number, rough = 0.85): THREE.MeshStandardMaterial {
  let m = matCache.get(c);
  if (!m) matCache.set(c, (m = new THREE.MeshStandardMaterial({ color: c, roughness: rough, metalness: 0 })));
  return m;
}

function box(w: number, h: number, d: number, c: number, x: number, y: number, z: number, parent: THREE.Object3D): THREE.Mesh {
  const m = new THREE.Mesh(geo(`b${w},${h},${d}`, () => new THREE.BoxGeometry(w, h, d)), mat(c));
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

function house(x: number, z: number, s: number, roof: number, parent: THREE.Object3D): void {
  box(0.13 * s, 0.1 * s, 0.13 * s, COL.house, x, BASE_H + 0.07 + 0.05 * s, z, parent);
  const r = new THREE.Mesh(geo(`roof${s}`, () => new THREE.ConeGeometry(0.115 * s, 0.09 * s, 4)), mat(roof));
  r.position.set(x, BASE_H + 0.07 + 0.1 * s + 0.045 * s, z);
  r.rotation.y = Math.PI / 4;
  r.castShadow = true;
  parent.add(r);
}

function tree(x: number, z: number, s: number, parent: THREE.Object3D): void {
  box(0.03, 0.06 * s, 0.03, COL.trunk, x, BASE_H + 0.03 * s, z, parent);
  const c = new THREE.Mesh(geo(`tree${s}`, () => new THREE.ConeGeometry(0.07 * s, 0.17 * s, 7)), mat(COL.tree));
  c.position.set(x, BASE_H + 0.06 * s + 0.085 * s, z);
  c.castShadow = true;
  parent.add(c);
}

/** 길·강 줄기 하나 (가운데를 조금 지나 → 변까지). 꺾인 길도 가운데에서 이어져 보이게 */
function strip(e: number, width: number, c: number, y: number, h: number, parent: THREE.Object3D): void {
  const len = 0.5 + width / 2;
  const [mx, mz] = EDGE_MID[e];
  const c0 = 0.25 - width / 4;
  const ew = e === 1 || e === 3; // 동·서 방향 줄기
  box(ew ? len : width, h, ew ? width : len, c, Math.sign(mx) * c0, y, Math.sign(mz) * c0, parent);
}

function villageSeg(seg: Seg, def: TileDef, si: number, parent: THREE.Object3D): void {
  const depth = 0.34;
  const y = BASE_H + 0.03;
  for (const e of seg.e) {
    const [mx, mz] = EDGE_MID[e];
    const horizontal = e === 0 || e === 2; // 북·남 변은 가로로 긴 판
    box(horizontal ? 1 : depth, 0.06, horizontal ? depth : 1, COL.village, mx * (1 - depth), y, mz * (1 - depth), parent);
    // 안쪽 성벽 (마을이 이 변 하나뿐일 때만 — 여러 변이 이어지면 가운데가 막혀 있음)
    if (seg.e.length === 1) {
      const wx = mx === 0 ? 0 : Math.sign(mx) * (0.5 - depth), wz = mz === 0 ? 0 : Math.sign(mz) * (0.5 - depth);
      box(horizontal ? 1 : 0.05, 0.1, horizontal ? 0.05 : 1, COL.wall, wx, BASE_H + 0.05, wz, parent);
    }
  }
  if (seg.e.length >= 2) box(0.5, 0.06, 0.5, COL.village, 0, y, 0, parent);
  // 집: 변마다 1~2채 + 가운데
  seg.e.forEach((e, k) => {
    const [mx, mz] = EDGE_MID[e];
    const n = 1 + Math.round(hash(def.id, si * 10 + k));
    for (let i = 0; i < n; i++) {
      const off = (i - (n - 1) / 2) * 0.3 + (hash(def.id, si * 31 + k * 7 + i) - 0.5) * 0.08;
      const along = e === 0 || e === 2 ? [off, 0] : [0, off];
      house(mx * 0.68 + along[0], mz * 0.68 + along[1], 0.9 + hash(def.id, i + k) * 0.4, i % 2 ? COL.roof2 : COL.roof, parent);
    }
  });
  if (seg.e.length >= 2) house(0, 0, 1.4, COL.roof, parent);
  if (seg.market) {
    const [mx, mz] = EDGE_MID[seg.e[0]];
    const px = mx * 0.45 + (mz ? 0.22 : 0), pz = mz * 0.45 + (mx ? 0.22 : 0);
    box(0.02, 0.3, 0.02, COL.wall, px, BASE_H + 0.2, pz, parent);
    box(0.14, 0.09, 0.015, COL.market, px + 0.07, BASE_H + 0.31, pz, parent);
  }
}

/** 타일 한 장 모델 (회전 전 모양 → group.rotation.y로 돌림) */
export function buildTile(type: string): { group: THREE.Group; base: THREE.MeshStandardMaterial } {
  const def = TILE_BY_ID[type];
  const g = new THREE.Group();
  const base = new THREE.MeshStandardMaterial({ color: hash(type, 1) > 0.5 ? COL.field : COL.field2, roughness: 0.95 });
  const b = new THREE.Mesh(geo('base', () => new THREE.BoxGeometry(0.98, BASE_H, 0.98)), base);
  b.position.y = BASE_H / 2;
  b.receiveShadow = true;
  b.castShadow = true;
  g.add(b);

  const roads = def.segs.filter((s) => s.t === 'road');
  def.segs.forEach((s, si) => {
    if (s.t === 'village') villageSeg(s, def, si, g);
    else if (s.t === 'river') {
      for (const e of s.e) strip(e, 0.26, COL.river, BASE_H + 0.004, 0.012, g);
      if (s.e.length === 1) {
        const sp = new THREE.Mesh(geo('spring', () => new THREE.CylinderGeometry(0.17, 0.17, 0.014, 20)), mat(COL.spring, 0.3));
        sp.position.set(0, BASE_H + 0.006, 0);
        g.add(sp);
      }
      if (s.fish) {
        const [mx, mz] = EDGE_MID[s.e[0]];
        const f = new THREE.Mesh(geo('fish', () => new THREE.SphereGeometry(0.05, 10, 6)), mat(COL.fish, 0.5));
        f.scale.set(1.6, 0.5, 0.8);
        f.position.set(mx * 0.45, BASE_H + 0.02, mz * 0.45);
        if (mz) f.rotation.y = Math.PI / 2;
        g.add(f);
      }
    } else {
      for (const e of s.e) strip(e, 0.17, COL.road, BASE_H + 0.012, 0.01, g);
    }
  });
  // 길이 가운데서 끝나면: 교차로·광장 (정자·마을 입구가 아닐 때)
  const deadEnds = roads.filter((s) => s.e.length === 1).length;
  if (deadEnds >= 2 || (deadEnds === 1 && !def.pavilion && !def.segs.some((s) => s.t === 'village'))) {
    const pl = new THREE.Mesh(geo('plaza', () => new THREE.CylinderGeometry(0.15, 0.15, 0.03, 16)), mat(COL.plaza));
    pl.position.set(0, BASE_H + 0.015, 0);
    pl.castShadow = true;
    g.add(pl);
  }
  // 다리: 길과 강이 가운데서 겹치면 길을 살짝 올린다
  if (roads.some((r) => r.e.length === 2) && def.segs.some((s) => s.t === 'river' && s.e.length === 2)) {
    const r = roads.find((x) => x.e.length === 2)!;
    const horizontal = r.e.includes(1);
    box(horizontal ? 0.46 : 0.22, 0.04, horizontal ? 0.22 : 0.46, COL.wall, 0, BASE_H + 0.03, 0, g);
  }
  if (def.pavilion) {
    box(0.34, 0.05, 0.34, COL.pavBase, 0, BASE_H + 0.025, 0, g);
    for (const [px, pz] of [[-0.12, -0.12], [0.12, -0.12], [-0.12, 0.12], [0.12, 0.12]]) box(0.03, 0.16, 0.03, COL.pav, px, BASE_H + 0.13, pz, g);
    const roof = new THREE.Mesh(geo('pavroof', () => new THREE.ConeGeometry(0.27, 0.16, 4)), mat(COL.pav, 0.6));
    roof.position.set(0, BASE_H + 0.29, 0);
    roof.rotation.y = Math.PI / 4;
    roof.castShadow = true;
    g.add(roof);
  }
  // 빈 모서리에 나무
  for (const [cx, cz, e1, e2] of [[-0.36, -0.36, 0, 3], [0.36, -0.36, 0, 1], [0.36, 0.36, 2, 1], [-0.36, 0.36, 2, 3]] as const) {
    const blocked = def.segs.some((s) => s.t === 'village' && (s.e.includes(e1) || s.e.includes(e2)));
    if (!blocked && hash(type, cx * 10 + cz * 100) > 0.35) tree(cx, cz, 0.8 + hash(type, cx * 7) * 0.5, g);
  }
  return { group: g, base };
}

function flagModel(color: string): THREE.Group {
  const g = new THREE.Group();
  const pole = new THREE.Mesh(geo('pole', () => new THREE.CylinderGeometry(0.012, 0.012, 0.42, 6)), mat(0x343a40));
  pole.position.y = 0.21;
  pole.castShadow = true;
  g.add(pole);
  const cloth = new THREE.Mesh(geo('cloth', () => new THREE.BoxGeometry(0.17, 0.11, 0.012)), new THREE.MeshStandardMaterial({ color, roughness: 0.6, emissive: color, emissiveIntensity: 0.15 }));
  cloth.position.set(0.09, 0.35, 0);
  cloth.castShadow = true;
  g.add(cloth);
  const knob = new THREE.Mesh(geo('knob', () => new THREE.SphereGeometry(0.025, 8, 6)), mat(0xffd43b, 0.4));
  knob.position.y = 0.43;
  g.add(knob);
  return g;
}

function squareOutline(color: number, inset = 0.04): THREE.LineLoop {
  const h = 0.5 - inset;
  const pts = [new THREE.Vector3(-h, 0, -h), new THREE.Vector3(h, 0, -h), new THREE.Vector3(h, 0, h), new THREE.Vector3(-h, 0, h)];
  return new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color, transparent: true, opacity: 1 }));
}

export class BoardView {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  private readonly cfg: Config;
  private readonly tiles = new Map<string, { group: THREE.Group; base: THREE.MeshStandardMaterial; flags: THREE.Group }>();
  private held: THREE.Group | null = null;
  private heldType = '';
  private heldRotShown = 0;
  private tray: THREE.Group | null = null;
  private trayType = '';
  private trayRot = 0;
  private readonly ghost: THREE.Group;
  private readonly ghostLine: THREE.LineLoop;
  private readonly ghostFill: THREE.Mesh;
  private readonly hints = new THREE.Group();
  private readonly flashes = new Map<string, { until: number; color: THREE.Color }>();
  private camTarget = new THREE.Vector3();
  private camDist = 6;
  private camNow = new THREE.Vector3();
  private camDistNow = 6;
  private readonly ray = new THREE.Raycaster();
  private readonly plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private colors: string[] = [];
  private last = performance.now();

  constructor(host: HTMLElement, cfg: Config) {
    this.cfg = cfg;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.className = 'tv-canvas';
    host.appendChild(this.renderer.domElement);

    this.scene.background = new THREE.Color(0x1d2b33);
    this.scene.fog = new THREE.Fog(0x1d2b33, 18, 40);
    this.camera = new THREE.PerspectiveCamera(cfg.camFov, 16 / 9, 0.1, 100);

    this.scene.add(new THREE.HemisphereLight(0xf1f8ff, 0x3b4b3f, 1.1));
    const sun = new THREE.DirectionalLight(0xfff1d6, 2.1);
    sun.position.set(-4, 9, 5);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12, near: 1, far: 30 });
    sun.shadow.bias = -0.0005;
    this.scene.add(sun);
    this.scene.add(sun.target);
    this.sun = sun;

    const table = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), new THREE.MeshStandardMaterial({ color: COL.table, roughness: 1 }));
    table.rotation.x = -Math.PI / 2;
    table.position.y = -0.001;
    table.receiveShadow = true;
    this.scene.add(table);
    const grid = new THREE.GridHelper(60, 60, 0x3e5547, 0x34493c);
    grid.position.set(0.5, 0.001, 0.5);
    this.scene.add(grid);

    this.ghost = new THREE.Group();
    this.ghostLine = squareOutline(COL.ok, 0.01);
    this.ghostLine.position.y = 0.02;
    this.ghostFill = new THREE.Mesh(new THREE.PlaneGeometry(0.98, 0.98), new THREE.MeshBasicMaterial({ color: COL.ok, transparent: true, opacity: 0.28, depthWrite: false }));
    this.ghostFill.rotation.x = -Math.PI / 2;
    this.ghostFill.position.y = 0.015;
    this.ghost.add(this.ghostLine, this.ghostFill);
    this.ghost.visible = false;
    this.scene.add(this.ghost);
    this.scene.add(this.hints);
  }
  private readonly sun: THREE.DirectionalLight;

  setColors(colors: string[]): void { this.colors = colors; }

  resize(w: number, h: number): void {
    if (w < 2 || h < 2) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  // ── 지도 ───────────────────────────────

  addTile(p: Placed): void {
    const { group, base } = buildTile(p.type);
    group.position.set(p.x, 0, p.y);
    group.rotation.y = -p.rot * Math.PI / 2;
    const flags = new THREE.Group();
    this.scene.add(group, flags);
    this.tiles.set(`${p.x},${p.y}`, { group, base, flags });
    group.userData.drop = 0.6; // 내려앉는 연출
  }

  /** 지도 비우기 (연습 판 → 진짜 게임) */
  clearTiles(): void {
    for (const k of [...this.tiles.keys()]) this.removeTile(k);
    this.flashes.clear();
  }

  removeTile(k: string): void {
    const t = this.tiles.get(k);
    if (!t) return;
    this.scene.remove(t.group, t.flags);
    this.tiles.delete(k);
  }

  /** 타일에 꽂힌 깃발을 다시 그린다 */
  syncFlags(board: Record<string, Placed>): void {
    for (const [k, t] of this.tiles) {
      const p = board[k];
      const want = p ? p.flags.map((f) => `${String(f.seg)}:${f.player}`).join('|') : '';
      if (t.flags.userData.sig === want) continue;
      t.flags.userData.sig = want;
      t.flags.clear();
      if (!p) continue;
      for (const f of p.flags) {
        const m = flagModel(this.colors[f.player] ?? '#fff');
        m.position.copy(anchorWorld(p, f.seg));
        m.position.y = BASE_H + 0.06;
        t.flags.add(m);
      }
    }
  }

  flash(keys: string[], color: string, ms: number): void {
    const c = new THREE.Color(color);
    const until = performance.now() + ms;
    for (const k of keys) this.flashes.set(k, { until, color: c });
  }

  /** 놓을 수 있는 빈칸 깜빡임 */
  setHints(cells: { x: number; y: number }[]): void {
    const sig = cells.map((c) => `${c.x},${c.y}`).join('|');
    if (this.hints.userData.sig === sig) return;
    this.hints.userData.sig = sig;
    this.hints.clear();
    for (const c of cells) {
      const l = squareOutline(COL.hint, 0.08);
      l.position.set(c.x, 0.02, c.y);
      this.hints.add(l);
    }
  }

  /** 그 칸에 놓기 미리보기 (null이면 숨김) */
  setGhost(cell: { x: number; y: number; ok: boolean } | null): void {
    this.ghost.visible = !!cell;
    if (!cell) return;
    this.ghost.position.set(cell.x, 0, cell.y);
    const c = cell.ok ? COL.ok : COL.bad;
    (this.ghostLine.material as THREE.LineBasicMaterial).color.setHex(c);
    (this.ghostFill.material as THREE.MeshBasicMaterial).color.setHex(c);
  }

  // ── 들고 있는 타일 / 이번 타일 ─────────────

  /** 「이번 타일」 (rot: 지금 돌아가 있는 방향 — 놓기에 실패해 돌아와도 방향이 그대로 보이게) */
  setTray(type: string | null, rot = 0): void {
    this.trayRot = rot;
    if (type === this.trayType) return;
    if (this.tray) this.scene.remove(this.tray);
    this.tray = null;
    this.trayType = type ?? '';
    if (!type) return;
    this.tray = buildTile(type).group;
    this.scene.add(this.tray);
  }

  /** 들고 있는 타일 (null이면 내려놓음). pos는 3D 위치, rot은 목표 회전 */
  setHeld(type: string | null, pos?: THREE.Vector3, rot = 0, snapRot = false): void {
    if (!type) {
      if (this.held) this.scene.remove(this.held);
      this.held = null;
      this.heldType = '';
      return;
    }
    if (type !== this.heldType || !this.held) {
      if (this.held) this.scene.remove(this.held);
      this.held = buildTile(type).group;
      this.heldType = type;
      this.heldRotShown = rot;
      this.scene.add(this.held);
    }
    if (pos) this.held.position.copy(pos);
    if (snapRot) this.heldRotShown = rot;
    // 회전은 가장 가까운 쪽으로 부드럽게
    let diff = rot - this.heldRotShown;
    diff = ((diff % 4) + 6) % 4 - 2;
    this.heldRotShown += diff * 0.35;
    if (Math.abs(diff) < 0.01) this.heldRotShown = rot;
    this.held.rotation.y = -this.heldRotShown * Math.PI / 2;
  }

  // ── 화면 ↔ 지도 ───────────────────────────

  /** 화면 비율 좌표(0~1) → 높이 h 평면 위 3D 점 */
  screenToWorld(nx: number, ny: number, h = 0): THREE.Vector3 | null {
    this.ray.setFromCamera(new THREE.Vector2(nx * 2 - 1, -(ny * 2 - 1)), this.camera);
    this.plane.constant = -h;
    const out = new THREE.Vector3();
    return this.ray.ray.intersectPlane(this.plane, out) ? out : null;
  }

  /** 3D 점 → 화면 비율 좌표 */
  worldToScreen(v: THREE.Vector3): { x: number; y: number } {
    const p = v.clone().project(this.camera);
    return { x: (p.x + 1) / 2, y: (1 - p.y) / 2 };
  }

  /** 지도 칸 가운데 → 화면 비율 좌표 */
  cellToScreen(x: number, y: number): { x: number; y: number } {
    return this.worldToScreen(new THREE.Vector3(x, 0, y));
  }

  /** 「이번 타일」 자리 (화면 비율 좌표) — 왼쪽 가운데 */
  readonly trayScreen = { x: 0.13, y: 0.55 };

  trayWorld(): THREE.Vector3 {
    return this.screenToWorld(this.trayScreen.x, this.trayScreen.y, 0.45) ?? new THREE.Vector3();
  }

  /** 놓인 타일 + 둘레 한 칸이 다 보이게 카메라 목표 설정 */
  fit(board: Record<string, Placed>): void {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const p of Object.values(board)) {
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
    }
    minX -= 1; maxX += 1; minY -= 1; maxY += 1;
    const w = maxX - minX + 1, h = maxY - minY + 1;
    const tilt = this.cfg.camTiltDeg * Math.PI / 180;
    const vfov = this.cfg.camFov * Math.PI / 180;
    const aspect = this.camera.aspect || 16 / 9;
    // 왼쪽 22%는 「이번 타일」 자리 → 지도는 나머지에
    const usableW = 0.74;
    const needH = (h * Math.sin(tilt) + 0.5) / (2 * Math.tan(vfov / 2));
    const needW = w / (2 * Math.tan(vfov / 2) * aspect * usableW);
    this.camDist = Math.max(4, Math.max(needH, needW) * this.cfg.camFitMargin);
    const visibleW = 2 * Math.tan(vfov / 2) * aspect * this.camDist;
    this.camTarget.set((minX + maxX) / 2 - visibleW * 0.11, 0, (minY + maxY) / 2 + 0.15);
  }

  private placeCamera(): void {
    const tilt = this.cfg.camTiltDeg * Math.PI / 180;
    this.camera.position.set(this.camNow.x, Math.sin(tilt) * this.camDistNow, this.camNow.z + Math.cos(tilt) * this.camDistNow);
    this.camera.lookAt(this.camNow);
    this.sun.position.set(this.camNow.x - 4, 9, this.camNow.z + 5);
    this.sun.target.position.copy(this.camNow);
  }

  snapCamera(): void {
    this.camNow.copy(this.camTarget);
    this.camDistNow = this.camDist;
    this.placeCamera();
  }

  render(now: number): void {
    const dt = Math.min(100, now - this.last);
    this.last = now;
    const k = Math.min(1, dt / this.cfg.camEaseMs);
    this.camNow.lerp(this.camTarget, k);
    this.camDistNow += (this.camDist - this.camDistNow) * k;
    this.placeCamera();

    // 이번 타일: 왼쪽에 떠서 천천히 흔들림
    if (this.tray) {
      this.tray.position.copy(this.trayWorld());
      this.tray.position.y += Math.sin(now / 500) * 0.04;
      this.tray.rotation.y = -this.trayRot * Math.PI / 2 + Math.sin(now / 1400) * 0.25;
      // 카메라가 가깝든 멀든 화면에서 같은 크기로 보이게
      this.tray.scale.setScalar(this.camera.position.distanceTo(this.tray.position) * TRAY_SCALE);
    }
    // 내려앉기 + 반짝임
    for (const [key, t] of this.tiles) {
      const drop = t.group.userData.drop as number;
      if (drop > 0) {
        t.group.userData.drop = Math.max(0, drop - dt / 260);
        t.group.position.y = (t.group.userData.drop as number) ** 2;
      }
      const f = this.flashes.get(key);
      if (f && now < f.until) {
        t.base.emissive.copy(f.color);
        t.base.emissiveIntensity = 0.35 + 0.3 * Math.sin(now / 90);
      } else {
        if (f) this.flashes.delete(key);
        t.base.emissiveIntensity = 0;
      }
    }
    const pulse = 0.35 + 0.35 * Math.sin(now / 260);
    this.hints.children.forEach((c) => { ((c as THREE.LineLoop).material as THREE.LineBasicMaterial).opacity = pulse; });
    if (this.ghost.visible) (this.ghostFill.material as THREE.MeshBasicMaterial).opacity = 0.2 + 0.12 * Math.sin(now / 150);
    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.renderer.dispose();
    this.renderer.domElement.remove();
    this.scene.clear();
  }
}

// ── 규칙 카드용 그림 (작은 3D 장면을 한 번 그려 이미지로) ─────────

export interface SnapTile { type: string; x: number; y: number; rot: number }
export interface SnapFlag { x: number; y: number; type: string; rot: number; seg: number | 'pavilion'; color: string }

let snapRenderer: THREE.WebGLRenderer | null = null;

/** 타일 몇 장 + 깃발을 비스듬히 내려다본 그림 (data URL) */
export function snapshotTiles(tiles: SnapTile[], flags: SnapFlag[] = [], w = 420, h = 240): string {
  if (!snapRenderer) {
    snapRenderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    snapRenderer.setPixelRatio(2);
    snapRenderer.shadowMap.enabled = true;
  }
  const r = snapRenderer;
  r.setSize(w, h, false);
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xf1f8ff, 0x3b4b3f, 1.2));
  const sun = new THREE.DirectionalLight(0xfff1d6, 2);
  sun.position.set(-3, 8, 4);
  sun.castShadow = true;
  scene.add(sun);
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const t of tiles) {
    const { group } = buildTile(t.type);
    group.position.set(t.x, 0, t.y);
    group.rotation.y = -t.rot * Math.PI / 2;
    scene.add(group);
    minX = Math.min(minX, t.x); maxX = Math.max(maxX, t.x); minY = Math.min(minY, t.y); maxY = Math.max(maxY, t.y);
  }
  for (const f of flags) {
    const m = flagModel(f.color);
    m.position.copy(anchorWorld(f, f.seg));
    m.position.y = BASE_H + 0.06;
    scene.add(m);
  }
  const cx = (minX + maxX) / 2, cz = (minY + maxY) / 2;
  const span = Math.max(maxX - minX + 1, (maxY - minY + 1) * 1.3);
  const cam = new THREE.PerspectiveCamera(30, w / h, 0.1, 50);
  const dist = span * 1.35 + 0.7;
  const tilt = 52 * Math.PI / 180;
  cam.position.set(cx, Math.sin(tilt) * dist, cz + Math.cos(tilt) * dist);
  cam.lookAt(cx, 0, cz);
  r.render(scene, cam);
  const url = r.domElement.toDataURL('image/png');
  scene.clear();
  return url;
}

export function disposeSnapshots(): void {
  snapRenderer?.dispose();
  snapRenderer = null;
}
