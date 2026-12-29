// Kräfte: Federn, Abstoßung, Platz für Namen und ein leichtes Schweben.
import { forceCollide, forceX, forceY } from 'd3-force'
import type ForceGraph from 'force-graph'
import type { Faden, Knoten } from './graph.ts'

export function stelleKraefteEin(g: ForceGraph<Knoten, Faden>, ruhig: boolean) {
  // Wenig Reibung: Gezogene Knoten schwingen nach.
  g.d3VelocityDecay(0.26).d3AlphaDecay(0.018)
  g.d3Force('charge')!.strength((k: Knoten) => (k.org ? -190 - k.r * 7 : -170)).distanceMax(700)
  g.d3Force('link')!
    .distance((f: Faden) => {
      const org = f.target as Knoten
      return org.r + (org.org?.erfasst ? 78 : 44)
    })
    .strength((f: Faden) => ((f.target as Knoten).org?.erfasst ? 0.22 : 0.34))
  g.d3Force('center', null)
  g.d3Force('platz', forceCollide<Knoten>((k) => k.r + (k.org ? 10 : 17)).strength(0.75).iterations(2) as never)
  if (!ruhig) g.d3Force('schweben', schweben(0.017))
}

/** Hält das Netz zusammen und passt es der Form des Bildschirms an: hochkant hoch, quer breit. */
export function passeFormAn(g: ForceGraph<Knoten, Faden>, breite: number, hoehe: number) {
  const v = Math.min(2.4, Math.max(0.42, breite / hoehe))
  g.d3Force('x', forceX<Knoten>(0).strength(0.05 / v) as never)
  g.d3Force('y', forceY<Knoten>(0).strength(0.05 * v) as never)
}

function schweben(staerke: number) {
  let knoten: Knoten[] = []
  let t = 0
  const kraft = () => {
    t += 1 / 60
    for (const k of knoten) {
      k.vx! += Math.sin(t * 0.62 + k.phase) * staerke
      k.vy! += Math.cos(t * 0.49 + k.phase * 1.7) * staerke
    }
  }
  kraft.initialize = (n: Knoten[]) => void (knoten = n)
  return kraft
}
