import {coil} from './styles.js'
// These are both the executable defaults and the source shown in the editor.
// Each function is self-contained. The worker supplies its arguments.
export function hex({ width, height, noise, random, warp, voronoi }) {
  // A triangular lattice of centers gives hexagonal cells.
  const dx = Math.sqrt(2 / Math.sqrt(3))
  const dy = 1 / dx
  const jitter = 0.46 * noise
  const sites = []
  for (let j = -3; j <= height / dy + 3; j++) {
    for (let i = -3; i <= width / dx + 3; i++) {
      const x = i + 0.5 * (j & 1) + (random() - 0.5) * jitter
      const y = j + (random() - 0.5) * jitter
      sites.push(warp([x * dx, y * dy]))
    }
  }
  return voronoi(sites)
}

export function brick({ width, height, warp }) {
  // Stagger vertical cuts by half a tile on alternate rows.
  const edges = []
  for (let y = -2; y <= height + 2; y++) {
    for (let i = -4; i <= 2 * width + 4; i++) {
      const x = i / 2
      const a = warp([x, y])
      edges.push([a, warp([x + 0.5, y])])
      if ((i + y) % 2 === 0) {
        edges.push([a, warp([x, y + 1])])
      }
    }
  }
  return edges
}

export function voronoiGrid({ width, height, noise, random, warp, voronoi }) {
  // Jitter one site per cell, then find their shared edges.
  const sites = []
  const jitter = 0.46 + 0.49 * noise
  for (let j = -3; j <= height + 3; j++) {
    for (let i = -3; i <= width + 3; i++) {
      const x = i + 0.5 * (j & 1) + (random() - 0.5) * jitter
      const y = j + (random() - 0.5) * jitter
      sites.push(warp([x, y]))
    }
  }
  return voronoi(sites)
}

export function warp([x, y], noise, seed, noiseScale = 1) {
  // Scale the wavelength while keeping amplitude and seed phase fixed.
  const k = 0.47 * noise
  const v = y / noiseScale
  x += k * (Math.sin(v * 1.7 + seed)
    + 0.45 * Math.sin(v * 3.1 + seed * 0.1))
  const u = x / noiseScale
  y += k * (Math.sin(u * 1.61 - seed * 0.13)
    + 0.47 * Math.sin(u * 2.6 + seed))
  return [x, y]
}

export function spring(length, rest, target, t, endDistance, params) {
  // Extra length near an Amoeba junction makes the short lead buckle.
  // Ease into full growth over the first 0.17 tile units from either end.
  if (params?.style === 'Amoeba') {
    const weight = Math.min(1, .08 + Math.max(0, endDistance - .10) / .075)
    target = 1 + (target - 1) * weight
  }
  // Positive tensions shorten the segment.
  const stiffness = 5
  return stiffness * (length - rest * target)
}

export function alignmentStrength(progress, value) {
  // Let the growing rods buckle first. Ease in the axis preference from 60% to 90%.
  const t = Math.max(0, Math.min(1, (progress - .6) / .3))
  return value * t * t * (3 - 2 * t)
}

export function alignment(dx, dy, strength) {
  // Segment energy = strength / 2 * dx² dy² / (dx² + dy²).
  // The displacement points from i to j. Return the force on i, with its opposite on j.
  const x2 = dx * dx, y2 = dy * dy, r2 = x2 + y2
  if (!r2) return [0, 0]
  return [strength * dx * (y2 / r2) ** 2, strength * dy * (x2 / r2) ** 2]
}

export function bow(amplitude, t) {
  // Initial kick normal to a cut, fading as it grows.
  return 0.027 * amplitude * Math.max(0, 1 - t / 0.36)
}

export function bending(h, turn2, distance, bend, curl, t, params) {
  // Preferred curvature increases farther from the body.
  const r2 = distance * distance
  if (params?.style === 'Coil') {
    // The original rod energy has two minima at equal and opposite curvature.
    // Early stiffness suppresses short ripples while the first broad bows form.
    const theta = h * curl * (1 / 6 + 5 / 6 * r2 / (.55 + r2))
    const stiffness = bend * (1 + 11 * Math.max(0, 1 - t / .7) ** 2)
    return .51 * h * stiffness * (turn2 - theta ** 2) / Math.max(1e-9, turn2 + theta ** 2)
  }
  const theta = h * curl * (0.22 + 0.78 * r2 / (0.45 + r2))
  const smooth = 0.51 * bend * (1 + 1.8 * (1 - t) ** 3)
  // Either sign of the bend is equally welcome.
  return h * smooth * (1 - 1.15 * theta ** 2 /
    (0.001 + turn2 + theta ** 2))
}

export function matching(change2, bend) {
  // Reduce the coupling at abrupt curvature changes.
  return 0.12 * bend / (1 + 65 * change2)
}

export function body(distance, radius) {
  // Push cuts away from the core of each neighboring piece.
  return 1.9 * Math.max(0, radius - distance)
}

export function repulsion(distance, clearance, strength, wall) {
  // Normal force between a sample and a nearby segment.
  const gap = Math.max(0, clearance - distance)
  return 0.19 * strength * gap * (wall ? 1.8 : 1)
}

export function junction(angle, target, span, probe) {
  // One-sided angular spring. All angles are in radians.
  // The span factor stabilizes very short branches.
  const stiffness = probe === 'tangent' ? 2.4 : 1.4
  return stiffness * span ** 2 * Math.max(0, target - angle)
}

export function field(x, y, context) {
  // Add an (x, y) force at each movable point.
  // Try replacing 0 with 0.018 to create a ripple.
  const amplitude = 0
  const phase = 3 * x + context.progress * Math.PI
  return [0, amplitude * Math.sin(phase)]
}

export function temperature(progress, initialPercent) {
  // Thermal variance falls quadratically. Leave the last fifth quiet.
  const remaining = Math.max(0, 1 - progress / .8)
  return Math.max(0, initialPercent / 100) * remaining ** 2
}

// The master function runs once per movable point, per iteration.
export function combine(forces, point, context) {
  // Change a weight, omit a force or add a new [fx, fy] term here.
  let fx = 0, fy = 0
  function add(vector, weight = 1) {
    fx += weight * vector[0]
    fy += weight * vector[1]
  }
  // Let Wave and dense Amoeba crests relax near the end.
  const wave = context.params.style === 'Wave'
  const fading = wave ? 16 : context.params.style === 'Amoeba' && context.density > 1 ? Math.min(28, context.steps * .18) : 0
  const drive = fading ? Math.min(1, (context.steps - context.step) / fading) : 1
  // Ease bending first, then spring tension, so rectangular turns can settle.
  // Keep both active. At zero alignment the original weights are unchanged.
  const amount = Math.max(0, Math.min(1, (context.params.alignment ?? 0) / 14))
  // Dense rods start with more bending stiffness. Release more of it near the end.
  const bend = 1 - (1 - .1 / context.density) * amount * Math.min(1, Math.max(0, (context.progress - .62) / .26))
  const tension = 1 - .9 * amount * Math.min(1, Math.max(0, (context.progress - .78) / .16))
  add(forces.spring, tension * drive)
  add(forces.alignment)
  add(forces.bending, bend)
  add(forces.matching, bend)
  add(forces.body)
  add(forces.bow)
  add(forces.repulsion)
  add(forces.junction)
  add(forces.pattern, drive)
  add(forces.field)
  add(forces.annealing)
  return [fx, fy]
}

export const defaults = {combine,temperature,alignmentStrength,alignment, pattern:coil, hex, brick, voronoi:voronoiGrid, warp, spring, bow, bending, matching, body, repulsion, junction, field}
