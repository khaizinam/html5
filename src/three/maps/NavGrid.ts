import * as THREE from 'three';
import type { BoxCollider, MapBounds } from './MapSchema';

export type { MapBounds };

const SQRT2 = Math.SQRT2;
const DIRS: readonly [number, number, number][] = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, SQRT2],
  [1, -1, SQRT2],
  [-1, 1, SQRT2],
  [-1, -1, SQRT2]
];

/**
 * Analytical 3D line-segment vs AABB check against all map BoxColliders.
 * Much faster than Three.js Raycaster over thousands of instanced floor tiles,
 * and immune to invisible helper meshes (such as hidden buy-phase barriers).
 */
export function hasLineOfSight3D(
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  colliders: readonly BoxCollider[]
): boolean {
  const dx = bx - ax;
  const dy = by - ay;
  const dz = bz - az;

  for (let i = 0; i < colliders.length; i++) {
    const box = colliders[i];
    let tmin = 0.001;
    let tmax = 0.999;

    // X slab
    if (Math.abs(dx) < 1e-8) {
      if (ax < box.minX || ax > box.maxX) continue;
    } else {
      const inv = 1 / dx;
      let t1 = (box.minX - ax) * inv;
      let t2 = (box.maxX - ax) * inv;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
      }
      if (t1 > tmin) tmin = t1;
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) continue;
    }

    // Z slab
    if (Math.abs(dz) < 1e-8) {
      if (az < box.minZ || az > box.maxZ) continue;
    } else {
      const inv = 1 / dz;
      let t1 = (box.minZ - az) * inv;
      let t2 = (box.maxZ - az) * inv;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
      }
      if (t1 > tmin) tmin = t1;
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) continue;
    }

    // Y slab (boxes rest on Y = 0..box.maxY)
    if (Math.abs(dy) < 1e-8) {
      if (ay < 0 || ay > box.maxY) continue;
    } else {
      const inv = 1 / dy;
      let t1 = (0 - ay) * inv;
      let t2 = (box.maxY - ay) * inv;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
      }
      if (t1 > tmin) tmin = t1;
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) continue;
    }

    // Segment intersects this solid collider
    return false;
  }

  return true;
}

/**
 * Smooth circle-vs-AABB collision push-out (2 iterations) so bots slide cleanly
 * along walls and corners without ever snagging.
 */
export function computeSupportY(
  x: number,
  z: number,
  radius: number,
  colliders: readonly BoxCollider[],
  currentY: number,
  stepHeight = 0.45
): number {
  let supportY = 0;
  for (let i = 0; i < colliders.length; i++) {
    const box = colliders[i];
    if (
      x + radius > box.minX &&
      x - radius < box.maxX &&
      z + radius > box.minZ &&
      z - radius < box.maxZ &&
      box.maxY <= currentY + stepHeight &&
      box.maxY > supportY
    ) {
      supportY = box.maxY;
    }
  }
  return supportY;
}

export function resolveCircleColliders(
  x: number,
  z: number,
  radius: number,
  colliders: readonly BoxCollider[],
  bounds: MapBounds,
  entityY = 0,
  stepHeight = 0.45
): { x: number; z: number; hitWall: boolean } {
  let rx = THREE.MathUtils.clamp(x, bounds.minX, bounds.maxX);
  let rz = THREE.MathUtils.clamp(z, bounds.minZ, bounds.maxZ);
  let hitWall = false;

  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < colliders.length; i++) {
      const box = colliders[i];
      if (entityY >= box.maxY - stepHeight) continue;
      const closestX = rx < box.minX ? box.minX : rx > box.maxX ? box.maxX : rx;
      const closestZ = rz < box.minZ ? box.minZ : rz > box.maxZ ? box.maxZ : rz;
      const dx = rx - closestX;
      const dz = rz - closestZ;
      const distSq = dx * dx + dz * dz;

      if (distSq < radius * radius) {
        hitWall = true;
        if (distSq > 1e-8) {
          const dist = Math.sqrt(distSq);
          const push = radius - dist + 0.002;
          rx += (dx / dist) * push;
          rz += (dz / dist) * push;
        } else {
          // Center is inside box: push out along shallowest axis
          const penLeft = Math.abs(rx - box.minX);
          const penRight = Math.abs(box.maxX - rx);
          const penTop = Math.abs(rz - box.minZ);
          const penBottom = Math.abs(box.maxZ - rz);
          const minPen = Math.min(penLeft, penRight, penTop, penBottom);
          if (minPen === penLeft) rx = box.minX - radius - 0.002;
          else if (minPen === penRight) rx = box.maxX + radius + 0.002;
          else if (minPen === penTop) rz = box.minZ - radius - 0.002;
          else rz = box.maxZ + radius + 0.002;
        }
      }
    }
    rx = THREE.MathUtils.clamp(rx, bounds.minX, bounds.maxX);
    rz = THREE.MathUtils.clamp(rz, bounds.minZ, bounds.maxZ);
  }

  return { x: rx, z: rz, hitWall };
}

/**
 * 2D Grid Pathfinder (A* + String Pulling) built directly from map BoxColliders.
 * Reuses flat typed arrays for zero-allocation queries at 60 FPS.
 */
export class NavGrid {
  public readonly cellSize: number;
  public readonly originX: number;
  public readonly originZ: number;
  public readonly cols: number;
  public readonly rows: number;
  public readonly agentRadius: number;

  private readonly colliders: readonly BoxCollider[];
  private readonly bounds: MapBounds;
  private readonly walkable: Uint8Array;
  private readonly cellPenalty: Float32Array;

  // Reusable A* buffers
  private readonly gScore: Float32Array;
  private readonly fScore: Float32Array;
  private readonly parent: Int32Array;
  private readonly openStamp: Int32Array;
  private readonly closedStamp: Int32Array;
  private readonly heap: Int32Array;
  private stamp = 0;

  constructor(
    colliders: readonly BoxCollider[],
    bounds: MapBounds,
    cellSize = 1.0,
    agentRadius = 0.68
  ) {
    this.colliders = colliders;
    this.bounds = bounds;
    this.cellSize = cellSize;
    this.agentRadius = agentRadius;

    this.originX = Math.floor(bounds.minX);
    this.originZ = Math.floor(bounds.minZ);
    this.cols = Math.max(1, Math.ceil((Math.ceil(bounds.maxX) - this.originX) / cellSize));
    this.rows = Math.max(1, Math.ceil((Math.ceil(bounds.maxZ) - this.originZ) / cellSize));

    const total = this.cols * this.rows;
    this.walkable = new Uint8Array(total);
    this.cellPenalty = new Float32Array(total);

    this.gScore = new Float32Array(total);
    this.fScore = new Float32Array(total);
    this.parent = new Int32Array(total);
    this.openStamp = new Int32Array(total);
    this.closedStamp = new Int32Array(total);
    this.heap = new Int32Array(total + 1);

    this.bakeWalkability();
  }

  private bakeWalkability(): void {
    const pad = this.agentRadius;
    for (let gz = 0; gz < this.rows; gz++) {
      const wz = this.originZ + (gz + 0.5) * this.cellSize;
      for (let gx = 0; gx < this.cols; gx++) {
        const wx = this.originX + (gx + 0.5) * this.cellSize;
        const idx = gz * this.cols + gx;

        if (
          wx < this.bounds.minX + 0.15 ||
          wx > this.bounds.maxX - 0.15 ||
          wz < this.bounds.minZ + 0.15 ||
          wz > this.bounds.maxZ - 0.15
        ) {
          this.walkable[idx] = 0;
          continue;
        }

        let blocked = false;
        for (let i = 0; i < this.colliders.length; i++) {
          const box = this.colliders[i];
          if (box.maxY <= 0.25) continue;
          if (
            wx >= box.minX - pad &&
            wx <= box.maxX + pad &&
            wz >= box.minZ - pad &&
            wz <= box.maxZ + pad
          ) {
            blocked = true;
            break;
          }
        }
        this.walkable[idx] = blocked ? 0 : 1;
      }
    }

    // Add gentle clearance cost next to walls so paths hug corridor centers
    for (let gz = 0; gz < this.rows; gz++) {
      for (let gx = 0; gx < this.cols; gx++) {
        const idx = gz * this.cols + gx;
        if (this.walkable[idx] === 0) continue;

        let cardinalBlocked = false;
        let diagBlocked = false;

        for (let d = 0; d < DIRS.length; d++) {
          const nx = gx + DIRS[d][0];
          const nz = gz + DIRS[d][1];
          const isOut = nx < 0 || nx >= this.cols || nz < 0 || nz >= this.rows;
          const isBlk = isOut || this.walkable[nz * this.cols + nx] === 0;
          if (isBlk) {
            if (d < 4) cardinalBlocked = true;
            else diagBlocked = true;
          }
        }
        this.cellPenalty[idx] = cardinalBlocked ? 0.9 : diagBlocked ? 0.4 : 0;
      }
    }
  }

  private worldToGridX(x: number): number {
    return THREE.MathUtils.clamp(
      Math.floor((x - this.originX) / this.cellSize),
      0,
      this.cols - 1
    );
  }

  private worldToGridZ(z: number): number {
    return THREE.MathUtils.clamp(
      Math.floor((z - this.originZ) / this.cellSize),
      0,
      this.rows - 1
    );
  }

  private gridToWorldX(gx: number): number {
    return this.originX + (gx + 0.5) * this.cellSize;
  }

  private gridToWorldZ(gz: number): number {
    return this.originZ + (gz + 0.5) * this.cellSize;
  }

  public isPointWalkable(x: number, z: number, pad = this.agentRadius): boolean {
    if (
      x < this.bounds.minX + 0.1 ||
      x > this.bounds.maxX - 0.1 ||
      z < this.bounds.minZ + 0.1 ||
      z > this.bounds.maxZ - 0.1
    ) {
      return false;
    }
    for (let i = 0; i < this.colliders.length; i++) {
      const box = this.colliders[i];
      if (box.maxY <= 0.25) continue;
      if (
        x >= box.minX - pad &&
        x <= box.maxX + pad &&
        z >= box.minZ - pad &&
        z <= box.maxZ + pad
      ) {
        return false;
      }
    }
    return true;
  }

  /**
   * 2D line-of-sight check against inflated colliders for path smoothing & strafe safety.
   */
  public hasClearLine2D(
    ax: number,
    az: number,
    bx: number,
    bz: number,
    pad = 0.62
  ): boolean {
    const dx = bx - ax;
    const dz = bz - az;

    for (let i = 0; i < this.colliders.length; i++) {
      const box = this.colliders[i];
      if (box.maxY <= 0.25) continue;

      const minX = box.minX - pad;
      const maxX = box.maxX + pad;
      const minZ = box.minZ - pad;
      const maxZ = box.maxZ + pad;

      let tmin = 0.0;
      let tmax = 1.0;

      if (Math.abs(dx) < 1e-8) {
        if (ax < minX || ax > maxX) continue;
      } else {
        const inv = 1 / dx;
        let t1 = (minX - ax) * inv;
        let t2 = (maxX - ax) * inv;
        if (t1 > t2) {
          const tmp = t1;
          t1 = t2;
          t2 = tmp;
        }
        if (t1 > tmin) tmin = t1;
        if (t2 < tmax) tmax = t2;
        if (tmin > tmax) continue;
      }

      if (Math.abs(dz) < 1e-8) {
        if (az < minZ || az > maxZ) continue;
      } else {
        const inv = 1 / dz;
        let t1 = (minZ - az) * inv;
        let t2 = (maxZ - az) * inv;
        if (t1 > t2) {
          const tmp = t1;
          t1 = t2;
          t2 = tmp;
        }
        if (t1 > tmin) tmin = t1;
        if (t2 < tmax) tmax = t2;
        if (tmin > tmax) continue;
      }

      return false;
    }

    return true;
  }

  public findNearestWalkableCell(gx: number, gz: number, maxRadius = 8): number {
    const startIdx = gz * this.cols + gx;
    if (this.walkable[startIdx] === 1) return startIdx;

    for (let r = 1; r <= maxRadius; r++) {
      let bestIdx = -1;
      let bestDistSq = Infinity;
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
          const nx = gx + dx;
          const nz = gz + dz;
          if (nx < 0 || nx >= this.cols || nz < 0 || nz >= this.rows) continue;
          const nIdx = nz * this.cols + nx;
          if (this.walkable[nIdx] === 1) {
            const dSq = dx * dx + dz * dz;
            if (dSq < bestDistSq) {
              bestDistSq = dSq;
              bestIdx = nIdx;
            }
          }
        }
      }
      if (bestIdx !== -1) return bestIdx;
    }
    return -1;
  }

  public snapToWalkable(x: number, z: number): THREE.Vector3 {
    if (this.isPointWalkable(x, z)) {
      return new THREE.Vector3(x, 0, z);
    }
    const cellIdx = this.findNearestWalkableCell(this.worldToGridX(x), this.worldToGridZ(z));
    if (cellIdx === -1) {
      return new THREE.Vector3(
        THREE.MathUtils.clamp(x, this.bounds.minX, this.bounds.maxX),
        0,
        THREE.MathUtils.clamp(z, this.bounds.minZ, this.bounds.maxZ)
      );
    }
    const gx = cellIdx % this.cols;
    const gz = Math.floor(cellIdx / this.cols);
    return new THREE.Vector3(this.gridToWorldX(gx), 0, this.gridToWorldZ(gz));
  }

  /**
   * Finds a smooth, obstacle-free path from (startX, startZ) to (goalX, goalZ).
   */
  public findPath(
    startX: number,
    startZ: number,
    goalX: number,
    goalZ: number
  ): THREE.Vector3[] {
    // Fast path: direct clear straight line
    if (
      this.isPointWalkable(goalX, goalZ, 0.58) &&
      this.hasClearLine2D(startX, startZ, goalX, goalZ, 0.62)
    ) {
      return [new THREE.Vector3(goalX, 0, goalZ)];
    }

    const startCell = this.findNearestWalkableCell(
      this.worldToGridX(startX),
      this.worldToGridZ(startZ)
    );
    const goalCell = this.findNearestWalkableCell(
      this.worldToGridX(goalX),
      this.worldToGridZ(goalZ)
    );
    if (startCell === -1 || goalCell === -1) {
      return [this.snapToWalkable(goalX, goalZ)];
    }

    if (startCell === goalCell) {
      return [this.snapToWalkable(goalX, goalZ)];
    }

    this.stamp += 1;
    if (this.stamp >= 0x7ffffff0) {
      this.openStamp.fill(0);
      this.closedStamp.fill(0);
      this.stamp = 1;
    }
    const stamp = this.stamp;
    const cols = this.cols;
    const rows = this.rows;
    const goalGx = goalCell % cols;
    const goalGz = Math.floor(goalCell / cols);

    const heuristic = (gx: number, gz: number): number => {
      const dx = Math.abs(gx - goalGx);
      const dz = Math.abs(gz - goalGz);
      return dx + dz + (SQRT2 - 2) * (dx < dz ? dx : dz);
    };

    const startGx = startCell % cols;
    const startGz = Math.floor(startCell / cols);

    let heapSize = 0;
    const heapPush = (nodeIdx: number) => {
      let i = ++heapSize;
      this.heap[i] = nodeIdx;
      const f = this.fScore[nodeIdx];
      while (i > 1) {
        const p = i >> 1;
        const pNode = this.heap[p];
        if (this.fScore[pNode] <= f) break;
        this.heap[i] = pNode;
        i = p;
      }
      this.heap[i] = nodeIdx;
    };

    const heapPop = (): number => {
      const top = this.heap[1];
      const last = this.heap[heapSize--];
      if (heapSize > 0) {
        let i = 1;
        const lastF = this.fScore[last];
        while (true) {
          const left = i << 1;
          if (left > heapSize) break;
          let smallest = left;
          const right = left + 1;
          if (right <= heapSize && this.fScore[this.heap[right]] < this.fScore[this.heap[left]]) {
            smallest = right;
          }
          if (this.fScore[this.heap[smallest]] >= lastF) break;
          this.heap[i] = this.heap[smallest];
          i = smallest;
        }
        this.heap[i] = last;
      }
      return top;
    };

    this.gScore[startCell] = 0;
    this.fScore[startCell] = heuristic(startGx, startGz);
    this.parent[startCell] = -1;
    this.openStamp[startCell] = stamp;
    heapPush(startCell);

    let found = false;
    let closestCell = startCell;
    let closestH = heuristic(startGx, startGz);

    while (heapSize > 0) {
      const curr = heapPop();
      if (this.closedStamp[curr] === stamp) continue;
      this.closedStamp[curr] = stamp;

      if (curr === goalCell) {
        found = true;
        break;
      }

      const cx = curr % cols;
      const cz = Math.floor(curr / cols);
      const currG = this.gScore[curr];

      for (let d = 0; d < DIRS.length; d++) {
        const dx = DIRS[d][0];
        const dz = DIRS[d][1];
        const nx = cx + dx;
        const nz = cz + dz;
        if (nx < 0 || nx >= cols || nz < 0 || nz >= rows) continue;
        const next = nz * cols + nx;
        if (this.walkable[next] === 0 || this.closedStamp[next] === stamp) continue;

        // Prevent diagonal corner-cutting through solid blocks
        if (dx !== 0 && dz !== 0) {
          if (
            this.walkable[cz * cols + nx] === 0 ||
            this.walkable[nz * cols + cx] === 0
          ) {
            continue;
          }
        }

        const tentativeG = currG + DIRS[d][2] + this.cellPenalty[next];
        if (this.openStamp[next] !== stamp || tentativeG < this.gScore[next]) {
          this.gScore[next] = tentativeG;
          const h = heuristic(nx, nz);
          this.fScore[next] = tentativeG + h;
          this.parent[next] = curr;
          this.openStamp[next] = stamp;
          heapPush(next);

          if (h < closestH) {
            closestH = h;
            closestCell = next;
          }
        }
      }
    }

    const endCell = found ? goalCell : closestCell;
    const rawCells: number[] = [];
    let cur = endCell;
    while (cur !== -1) {
      rawCells.push(cur);
      if (cur === startCell) break;
      cur = this.parent[cur];
    }
    rawCells.reverse();

    const rawPts: THREE.Vector3[] = rawCells.map((idx) => {
      const gx = idx % cols;
      const gz = Math.floor(idx / cols);
      return new THREE.Vector3(this.gridToWorldX(gx), 0, this.gridToWorldZ(gz));
    });

    if (rawPts.length === 0) {
      return [this.snapToWalkable(goalX, goalZ)];
    }

    // Replace start with actual bot position for accurate string-pulling
    rawPts[0].set(startX, 0, startZ);
    if (found && this.isPointWalkable(goalX, goalZ, 0.58)) {
      rawPts[rawPts.length - 1].set(goalX, 0, goalZ);
    }

    // String-pulling: keep only corner turning points
    const smoothed: THREE.Vector3[] = [];
    let anchor = 0;
    while (anchor < rawPts.length - 1) {
      let farthest = anchor + 1;
      for (let j = rawPts.length - 1; j > anchor + 1; j--) {
        if (
          this.hasClearLine2D(
            rawPts[anchor].x,
            rawPts[anchor].z,
            rawPts[j].x,
            rawPts[j].z,
            0.62
          )
        ) {
          farthest = j;
          break;
        }
      }
      smoothed.push(rawPts[farthest]);
      anchor = farthest;
    }

    return smoothed.length > 0 ? smoothed : [rawPts[rawPts.length - 1]];
  }

  /**
   * Finds a nearby walkable cell that breaks 3D line-of-sight from the threat.
   */
  public findCoverSpot(
    myX: number,
    myZ: number,
    threatX: number,
    threatZ: number,
    threatEyeY = 2.4,
    maxRadius = 14
  ): THREE.Vector3 | null {
    const startGx = this.worldToGridX(myX);
    const startGz = this.worldToGridZ(myZ);
    const rCells = Math.ceil(maxRadius / this.cellSize);

    let bestX = 0;
    let bestZ = 0;
    let bestScore = Infinity;

    for (let dz = -rCells; dz <= rCells; dz++) {
      const gz = startGz + dz;
      if (gz < 0 || gz >= this.rows) continue;
      const wz = this.gridToWorldZ(gz);

      for (let dx = -rCells; dx <= rCells; dx++) {
        const gx = startGx + dx;
        if (gx < 0 || gx >= this.cols) continue;
        const idx = gz * this.cols + gx;
        if (this.walkable[idx] === 0) continue;

        const wx = this.gridToWorldX(gx);
        const distMe = Math.hypot(wx - myX, wz - myZ);
        if (distMe < 1.2 || distMe > maxRadius) continue;

        const distThreat = Math.hypot(wx - threatX, wz - threatZ);
        if (distThreat < 3.5) continue;

        // Check crouched height (1.55m) is blocked from threat
        const crouchBlocked = !hasLineOfSight3D(
          threatX,
          threatEyeY,
          threatZ,
          wx,
          1.55,
          wz,
          this.colliders
        );
        if (!crouchBlocked) continue;

        // Bonus if standing height (2.35m) is also blocked (full wall cover)
        const standBlocked = !hasLineOfSight3D(
          threatX,
          threatEyeY,
          threatZ,
          wx,
          2.35,
          wz,
          this.colliders
        );

        const score = distMe - (standBlocked ? 2.2 : 0) - Math.min(distThreat, 20) * 0.08;
        if (score < bestScore) {
          bestScore = score;
          bestX = wx;
          bestZ = wz;
        }
      }
    }

    return bestScore < Infinity ? new THREE.Vector3(bestX, 0, bestZ) : null;
  }
}
