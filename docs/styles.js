// Style forces live in the edge's original local frame.
// s is position along the edge and v is offset, both in edge lengths.
export function guide(p, c, s, v, stiffness) {
  const fade = Math.min(1, c.growth * 1.35)
  const a = (s - p.u) * p.span * fade
  const b = v * Math.min(p.span, 0.92) * p.sign * fade
  const dx = p.baseX + a * p.tx - b * p.ty - p.x
  const dy = p.baseY + a * p.ty + b * p.tx - p.y
  return [stiffness * dx, stiffness * dy]
}

export function coil(p, c) {
  // Ordinary shared-edge growth, with no extra bias.
  return [0, 0]
}
export function dendrite(p, c) {
  // Keep both sides of the stem apart, even for short cuts.
  if (p.junction || p.span < 0.38) return [0, 0]
  const fork = [
    [0,0], [.23,0], [.32,.1], [.32,.28],
    [.08,.45], [.08,.68], [.34,.54], [.38,.84],
    [.63,.9], [.67,.56], [.91,.73], [.94,.5],
    [.68,.26], [.68,.09], [.79,0], [1,0]
  ]
  const w = p.u * (fork.length - 1)
  const i = Math.floor(w), f = w - i
  const [x, y] = fork[i], [u, v] = fork[i + 1]
  const size = 0.63 + 0.32 * p.variation
  // Saturate the pull when a fork runs into another edge or a fixed cut.
  const [fx, fy] = guide(p, c, x + f * (u - x), size * (y + f * (v - y)), 3.7)
  const scale = 1 / Math.sqrt(1 + (fx * fx + fy * fy) / 0.0144)
  return [scale * fx, scale * fy]
}

export function amoeba(p, c) {
  // Start and finish on the original tangent. A half cosine leads
  // into the first finger, leaving the undercuts inside the shared edge.
  if (p.junction || p.span < .21) return [0, 0]
  const n = Math.max(2, Math.round((p.span + .12) * (4.7 + 1.6 * p.variation)))
  const t = n * p.u, d = Math.min(t, n - t)
  const a = Math.PI * t
  const side = t > n / 2 && n % 2 ? -1 : 1
  const lobe = d < 1
    ? side * (1 - Math.cos(Math.PI * d)) * .5 * Math.tanh(1.65)
    : -Math.tanh(1.65 * Math.cos(a))
  const offset = .178 * lobe * (.84 + p.variation * .45)
  const w = Math.min(1, Math.max(0, 2*d - 1))
  const neck = .31 * Math.sin(2*a) * w*w*(3 - 2*w)
  const lead = d < 1 ? .20 * (p.u < .5 ? 1 : -1) * Math.sin(Math.PI * d) : 0
  return guide(p, c, p.u + (neck + lead) / n, offset, 3.1 / Math.max(1, c.density))
}

export function maze(p, c) {
  // Let junctions wander. Stretch the rods around very small cores.
  const wave = 0.015 * Math.sin(3.6 * p.y + c.progress * 2)
  return [wave, 0.018 * Math.cos(3.6 * p.x)]
}

export function wave(p, c) {
  if (p.junction) return [0, 0]
  // A uniform cubic B-spline rolls back under a rounded crest. The
  // neighboring arcs have continuous tangent and curvature at every knot.
  const spiral = p.span > 0.65 + 0.13 * Math.abs(2*p.variation - 1)
  const crest = spiral ? [
    [-.21,0], [0,0], [.21,0], [.4,.04], [.54,.165],
    [.58,.36], [.49,.53], [.3,.565], [.16,.46],
    [.185,.335], [.295,.31], [.31,.17], [.11,.17],
    [-.045,.32], [-.028,.545], [.13,.73], [.35,.81],
    [.57,.77], [.75,.63], [.82,.405], [.78,.229],
    [.8,.09], [.89,0], [1,0], [1.11,0]
  ] : [
    [-.23,0], [0,0], [.23,0], [.425,.09], [.48,.29],
    [.32,.445], [.18,.29], [.01,.34], [.05,.575],
    [.29,.74], [.57,.71], [.78,.555], [.83,.32],
    [.81,.11], [.89,0], [1,0], [1.11,0]
  ]
  const flip = p.variation < 0.5
  const z = (flip ? 1 - p.u : p.u) * (crest.length - 3)
  const k = Math.floor(z), t = z - k, r = 1 - t
  const A = r ** 3, B = 4 - 6 * t*t + 3 * t**3
  const C = 4 - 6 * r*r + 3 * r**3, D = t ** 3
  const coord = j => (A*crest[k][j] + B*crest[k+1][j]
    + C*crest[k+2][j] + D*crest[k+3][j]) / 6
  const s = flip ? 1 - coord(0) : coord(0)
  const height = 0.88 + 0.18 * Math.abs(2 * p.variation - 1)
  const room = Math.min(1, Math.max(0, (p.span - 0.22) / 0.26))
  const [fx, fy] = guide(p, c, p.u + room * (s - p.u),
    room * height * coord(1), spiral ? 3.1 : 2.4)
  const scale = 1 / Math.sqrt(1 + (fx*fx + fy*fy) / 0.012)
  return [fx * scale, fy * scale]
}

export function coral(p, c) {
  // Broad arcs followed by a smaller reverse curve.
  if (p.junction) return [0, 0]
  const a = Math.PI * p.u
  const deep = 0.37 + 0.31 * p.variation
  const s = p.u + 0.16 * Math.sin(4 * a) + 0.15 * Math.sin(3 * a) * Math.sin(a)
  const h = deep * Math.tanh(1.9 * Math.sin(2 * a)) * Math.sin(a)
  return guide(p, c, s, h, 1.2)
}

export const styles = {
  Coil: {pattern:coil, growth:3,bend:1.7,curl:9.7,clearance:.137,head:.26,repel:3.90625,detail:32,description:'Long, curling arms with rounded centers.'},
  Dendrite: {pattern:dendrite,growth:3.2,bend:1.5,curl:4,clearance:.15,head:.24,repel:5.5,detail:34,description:'Forked, crystal-like branches.'},
  Amoeba: {pattern:amoeba,growth:2.5,bend:1.4,curl:6,clearance:.085,head:.29,repel:4,detail:29,description:'Rows of small, rounded fingers.'},
  Maze: {pattern:maze,growth:4.2,bend:2.6,curl:1.5,clearance:.12,head:.11,repel:5,detail:0,description:'Long, tightly packed paths that wind through each other.'},
  Wave: {pattern:wave,growth:2.7,bend:2.8,curl:2,clearance:.15,head:.2,repel:5,detail:34,description:'Smooth crests curl back into rounded waves.'},
  Matrix: {pattern:coil,growth:3.6,bend:2.2,curl:4,clearance:.14,head:.22,repel:5,detail:0,alignment:14,description:'Cuts grow freely, then turn toward horizontal and vertical as they settle.'},
  Coral: {pattern:coral,growth:2.3,bend:2.7,curl:5,clearance:.155,head:.29,repel:5,detail:18,description:'Rounded, alternating lobes and broad arcs.'}
}
export function styleParams(style){
  const {pattern,description,...p}=styles[style]
  return {alignment:0,...p,style}
}
