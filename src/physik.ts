// Bewegung: Jeder Knoten hängt an einer Feder an seinem Platz, schwebt ein wenig und macht anderen Platz.
import { forceCollide } from 'd3-force'
import type ForceGraph from 'force-graph'
import type { Faden, Knoten } from './graph.ts'

const FEDER = 0.024
/** So stark gehen direkte und entfernte Nachbarn mit, wenn man an einem Knoten zieht. */
const MITGEHEN = [1, 0.55, 0.3]

export type Zug = { knoten: Knoten; stufe: Map<string, number> } | null

export function stelleKraefteEin(g: ForceGraph<Knoten, Faden>, ruhig: boolean, zug: () => Zug) {
  // Wenig Reibung: Knoten schwingen etwas über, bevor sie ankommen.
  g.d3VelocityDecay(0.17)
  g.d3Force('charge', null)
  g.d3Force('center', null)
  // Die Fäden selbst ziehen nicht, sonst verschöben sie die entwirrte Anordnung. force-graph braucht sie trotzdem.
  g.d3Force('link')!.strength(0)
  if (ruhig) return
  g.d3Force('heim', heim(zug))
  g.d3Force('platz', forceCollide<Knoten>((k) => (k.r + 6) * Math.max(0, Math.min(1, k.s))).strength(0.35) as never)
}

function heim(zug: () => Zug) {
  let knoten: Knoten[] = []
  let t = 0
  const kraft = () => {
    t += 1 / 60
    const z = zug()
    const dx = z ? z.knoten.x! - z.knoten.zx! : 0
    const dy = z ? z.knoten.y! - z.knoten.zy! : 0
    for (const k of knoten) {
      if (k.zx == null) continue
      const mit = z ? (MITGEHEN[z.stufe.get(k.id) ?? 9] ?? 0) : 0
      // Schweben wie auf Wasser: Nahe Knoten treiben fast gleich, so entstehen dabei keine neuen Kreuzungen.
      const wx = Math.sin(t * 0.75 + k.zy! / 210) * 7 + Math.sin(t * 0.41 + k.zx / 260) * 5
      const wy = Math.cos(t * 0.63 + k.zx / 230) * 7 + Math.sin(t * 0.37 + k.zy! / 280) * 5
      k.vx! += (k.zx + dx * mit + wx - k.x!) * FEDER
      k.vy! += (k.zy! + dy * mit + wy - k.y!) * FEDER
    }
  }
  kraft.initialize = (n: Knoten[]) => void (knoten = n)
  return kraft
}

/** Fäden sind in Ruhe gerade und biegen sich, wenn ihre Enden quer zueinander schwingen. */
export function biege(f: Faden, dt: number) {
  const a = f.source as Knoten, b = f.target as Knoten
  if (typeof a !== 'object' || a.x == null || b.x == null) return
  const dx = b.x - a.x, dy = b.y! - a.y!
  const l = Math.hypot(dx, dy) || 1
  const quer = ((b.vx ?? 0) - (a.vx ?? 0)) * -dy / l + ((b.vy ?? 0) - (a.vy ?? 0)) * dx / l
  const soll = Math.abs(quer) < 0.25 ? 0 : Math.max(-0.22, Math.min(0.22, quer * 0.035))
  f.bogen += (soll - f.bogen) * Math.min(1, dt / 110)
}
