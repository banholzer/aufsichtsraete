// Das bewegliche Netz: hält die Knoten am Leben, führt die Kamera und meldet, was angetippt wurde.
import ForceGraph from 'force-graph'
import { istOrg, kantenVonOrg, kantenVonPerson, oid, orgs, personen, pid, roh, verborgen, type Sicht } from './netz.ts'
import { passeFormAn, stelleKraefteEin } from './physik.ts'
import type { Kante, Org, Person } from './typen.ts'
import { leseFarben, maleFaden, maleKnoten, maleNamen } from './zeichnen.ts'

export type Knoten = {
  id: string; org?: Org; person?: Person; r: number; phase: number
  /** Größe 0…1 mit Schwung, damit neue Knoten aufspringen */
  s: number; vs: number
  hell: number; schrift: number; geht: boolean; mehr: number
  innen?: { zeilen: string[]; groesse: number }; breite?: number
  x?: number; y?: number; vx?: number; vy?: number
}
export type Faden = { id: string; kante: Kante; source: string | Knoten; target: string | Knoten; wach: number; bogen: number; __controlPoints?: number[] | null }

const ruhig = matchMedia('(prefers-reduced-motion: reduce)')
const grob = matchMedia('(pointer: coarse)')
const PAUSE_NACH = 60_000

const zufall = (id: string) => {
  let h = 2166136261
  for (const z of id) h = Math.imul(h ^ z.charCodeAt(0), 16777619)
  return ((h >>> 0) % 10_000) / 10_000
}

function neuerKnoten(id: string): Knoten {
  const z = zufall(id)
  const basis = { id, phase: z * Math.PI * 2, s: ruhig.matches ? 1 : 0, vs: 0, hell: 1, schrift: 0, geht: false, mehr: 0 }
  if (istOrg(id)) {
    const org = orgs.get(roh(id))!
    const n = kantenVonOrg(org.id).length
    return { ...basis, org, r: org.erfasst ? 46 : 29 + Math.min(12, (n - 1) * 4) }
  }
  const person = personen.get(roh(id))!
  return { ...basis, person, r: kantenVonPerson(person.id).filter((k) => !k.intern).length > 1 ? 8.5 : 5.5 }
}

export class Netzbild {
  private g: ForceGraph<Knoten, Faden>
  private farben = leseFarben()
  private knoten = new Map<string, Knoten>()
  private faeden = new Map<string, Faden>()
  private nachbarn = new Map<string, Set<string>>()
  private auswahl: string | null = null
  private schwebt: string | null = null
  private ziel: { ids: Set<string> | null; bis: number } = { ids: null, bis: 0 }
  private zuletzt = performance.now()
  private regung = performance.now()
  private schlaeft = false
  private uhr = 0
  /** Höhe, die unten von der Tafel verdeckt ist (iPhone) */
  unten = 0

  constructor(private el: HTMLElement, private beiKlick: (id: string | null) => void) {
    this.g = new ForceGraph<Knoten, Faden>(el)
      .nodeId('id')
      .nodeLabel(() => '')
      .nodeCanvasObject((k, ctx, skala) => maleKnoten(ctx, k, skala, this.farben, k.id === this.auswahl, ruhig.matches ? 0 : this.zuletzt))
      .nodePointerAreaPaint((k, farbe, ctx, skala) => {
        ctx.fillStyle = farbe
        ctx.beginPath()
        ctx.arc(k.x!, k.y!, Math.max(k.r + 2, (grob.matches ? 20 : 11) / skala), 0, Math.PI * 2)
        ctx.fill()
      })
      .linkCurvature('bogen')
      .linkCanvasObject((f, ctx, skala) => maleFaden(ctx, f, skala, this.farben))
      .linkPointerAreaPaint(() => {})
      .linkDirectionalParticles((f) => (this.imLicht(f) && !ruhig.matches ? 3 : 0))
      .linkDirectionalParticleWidth(4.6)
      .linkDirectionalParticleSpeed(0.0075)
      .linkDirectionalParticleColor(() => this.farben.person)
      .onNodeClick((k) => this.beiKlick(k.id))
      .onBackgroundClick(() => this.beiKlick(null))
      .onNodeHover((k) => {
        if (grob.matches) return
        this.schwebt = k?.id ?? null
        this.lichtNeu()
      })
      .onNodeDrag(() => this.halteKamera())
      .onRenderFramePost((ctx, skala) =>
        maleNamen(ctx, [...this.knoten.values()], skala, this.farben, (k) => this.wichtigkeit(k), ruhig.matches ? 1e4 : 16))
      .minZoom(0.15)
      .maxZoom(6)
      .autoPauseRedraw(false)
      .cooldownTime(Infinity)
      .cooldownTicks(Infinity)
    if (ruhig.matches) this.g.warmupTicks(320).cooldownTicks(0)
    stelleKraefteEin(this.g, ruhig.matches)
    this.passeGroesseAn()

    new ResizeObserver(() => this.passeGroesseAn()).observe(el)
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => (this.farben = leseFarben()))
    for (const e of ['wheel', 'pointerdown'] as const) el.addEventListener(e, () => this.halteKamera(), { capture: true, passive: true })
    for (const e of ['pointermove', 'pointerdown', 'keydown', 'wheel', 'focus'] as const)
      addEventListener(e, () => this.wecke(), { capture: true, passive: true })
    document.addEventListener('visibilitychange', () => (document.hidden ? this.schlafe() : this.wecke()))
    this.uhr = requestAnimationFrame(this.takt)
  }

  zeige(s: Sicht, von: string | null) {
    this.wecke()
    const alt = [...this.knoten.values()]
    for (const k of alt) if (!s.knoten.has(k.id)) k.geht = true

    this.nachbarn.clear()
    const verbinde = (a: string, b: string) => this.nachbarn.set(a, (this.nachbarn.get(a) ?? new Set()).add(b))
    for (const k of s.kanten) {
      verbinde(pid(k.person), oid(k.org))
      verbinde(oid(k.org), pid(k.person))
    }

    // Neues wächst aus dem Knoten, an dem es hängt: erst die Firma, dann ihre Personen, dann deren Firmen.
    const neu = [...s.knoten].filter((id) => !this.knoten.has(id) || this.knoten.get(id)!.geht)
    const start = von ?? neu.find((id) => orgs.get(roh(id))?.erfasst) ?? neu[0]
    const warten = [start, ...neu.filter((id) => id !== start)].filter((id) => neu.includes(id))
    for (let runde = 0; warten.length && runde < 6; runde++) {
      for (const id of [...warten]) {
        const an = [...(this.nachbarn.get(id) ?? [])].map((n) => this.knoten.get(n)).find((n) => n && !n.geht && n.x != null)
        if (!an && !(runde === 0 && id === start && !this.knoten.size) && runde < 5) continue
        const k = this.knoten.get(id) ?? neuerKnoten(id)
        k.geht = false
        if (k.x == null) {
          const w = zufall(id + '~') * Math.PI * 2
          k.x = (an?.x ?? 0) + Math.cos(w) * 6
          k.y = (an?.y ?? 0) + Math.sin(w) * 6
          if (!ruhig.matches) k.s = -0.22 * runde - zufall(id) * 0.35 // versetzt aufspringen
        }
        this.knoten.set(id, k)
        warten.splice(warten.indexOf(id), 1)
      }
    }
    for (const k of this.knoten.values()) k.mehr = k.org && !k.geht ? verborgen(k.org.id, s) : 0

    const gueltig = new Set(s.kanten.map((k) => k.id))
    for (const id of this.faeden.keys()) if (!gueltig.has(id)) this.faeden.delete(id)
    for (const k of s.kanten)
      if (!this.faeden.has(k.id))
        this.faeden.set(k.id, { id: k.id, kante: k, source: pid(k.person), target: oid(k.org), wach: 0, bogen: (zufall(k.id) - 0.5) * 0.36 })

    if (ruhig.matches) for (const k of [...this.knoten.values()]) if (k.geht) this.knoten.delete(k.id)
    this.gibWeiter()
    this.lichtNeu()
  }

  waehle(id: string | null) {
    this.auswahl = id
    this.lichtNeu()
  }

  /** Kamera gleitet mit, bis alles (oder die genannten Knoten) gut im Bild ist. Wer selbst zoomt oder zieht, hat Vorrang. */
  rahme(ids: Iterable<string> | null = null, dauer = 6500) {
    this.ziel = { ids: ids ? new Set(ids) : null, bis: performance.now() + dauer }
    if (ruhig.matches) requestAnimationFrame(() => this.kamera(1))
  }

  nachbarnVon(id: string) {
    return [id, ...(this.nachbarn.get(id) ?? [])]
  }

  /** Für Tests und die Konsole */
  get lage() {
    return Object.fromEntries([...this.knoten.values()].filter((k) => !k.geht).map((k) => [k.id, { ...this.g.graph2ScreenCoords(k.x!, k.y!), r: k.r * this.g.zoom(), name: k.schrift }]))
  }

  private gibWeiter() {
    this.g.graphData({ nodes: [...this.knoten.values()], links: [...this.faeden.values()] })
  }

  private passeGroesseAn() {
    const { clientWidth: b, clientHeight: h } = this.el
    if (!b || !h) return
    this.g.width(b).height(h)
    passeFormAn(this.g, b, h)
    if (this.knoten.size) this.rahme(this.ziel.ids, 900)
  }

  private get licht() {
    return this.schwebt ?? this.auswahl
  }

  private imLicht(f: Faden) {
    const l = this.licht
    if (!l) return false
    return l === pid(f.kante.person) || l === oid(f.kante.org)
  }

  private lichtNeu() {
    // Setzt die Lichtpunkte neu: force-graph liest die Zahl nur, wenn sie gesetzt wird.
    this.g.linkDirectionalParticles(this.g.linkDirectionalParticles())
  }

  private wichtigkeit(k: Knoten) {
    const l = this.licht
    if (l === k.id) return 200
    if (l && this.nachbarn.get(l)?.has(k.id)) return 100 - (this.nachbarn.get(l)!.size > 8 ? 50 : 0)
    return (k.org?.erfasst ? 20 : 0) + (this.nachbarn.get(k.id)?.size ?? 0)
  }

  private halteKamera() {
    this.ziel.bis = 0
  }

  private kamera(tempo: number) {
    const { clientWidth: b, clientHeight: h } = this.el
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
    for (const k of this.knoten.values()) {
      if (k.geht || k.x == null || (this.ziel.ids && !this.ziel.ids.has(k.id))) continue
      const seite = k.org ? k.r + 8 : 34
      x0 = Math.min(x0, k.x - seite); x1 = Math.max(x1, k.x + seite)
      y0 = Math.min(y0, k.y! - k.r - 8); y1 = Math.max(y1, k.y! + k.r + 18)
    }
    if (x0 > x1) return
    const rand = b < 700 ? 14 : 44
    // Oben liegen am iPhone die Schalter, unten am Desktop die Zeichenerklärung.
    const oben = b < 700 ? 58 : 20
    const hoehe = h - this.unten - oben - (b < 700 ? 10 : 52)
    const z = Math.min((b - 2 * rand) / (x1 - x0), hoehe / (y1 - y0), b < 700 ? 1.25 : 1.5)
    const jetzt = this.g.zoom()
    const neu = jetzt * (z / jetzt) ** tempo
    const mitte = this.g.centerAt()
    const zx = (x0 + x1) / 2
    const zy = (y0 + y1) / 2 + (h / 2 - (oben + hoehe / 2)) / neu
    this.g.zoom(neu)
    this.g.centerAt(mitte.x + (zx - mitte.x) * tempo, mitte.y + (zy - mitte.y) * tempo)
  }

  private takt = (jetzt: number) => {
    const dt = Math.min(50, jetzt - this.zuletzt)
    this.zuletzt = jetzt
    let weg = false
    const l = this.licht
    const nah = l ? this.nachbarn.get(l) : null
    for (const k of this.knoten.values()) {
      if (k.geht) {
        k.s -= dt / 220
        if (k.s <= 0) weg = !!this.knoten.delete(k.id)
      } else if (!ruhig.matches) {
        // Feder mit leichtem Überschwingen. Unter null wartet der Knoten noch.
        if (k.s < 0) k.s = Math.min(0, k.s + dt / 1000)
        else {
          k.vs += ((1 - k.s) * 190 - k.vs * 17) * (dt / 1000)
          k.s += k.vs * (dt / 1000)
        }
      }
      const hell = !l || k.id === l || nah?.has(k.id) ? 1 : 0.26
      k.hell += (hell - k.hell) * (ruhig.matches ? 1 : Math.min(1, dt / 140))
    }
    for (const f of this.faeden.values()) f.wach += ((this.imLicht(f) ? 1 : 0) - f.wach) * Math.min(1, dt / 140)
    if (weg) this.gibWeiter()
    if (jetzt < this.ziel.bis) this.kamera(1 - Math.exp(-dt / 260))
    if (jetzt - this.regung > PAUSE_NACH) this.schlafe()
    if (!this.schlaeft) this.uhr = requestAnimationFrame(this.takt)
  }

  private schlafe() {
    if (this.schlaeft) return
    this.schlaeft = true
    cancelAnimationFrame(this.uhr)
    this.g.pauseAnimation()
  }

  private wecke() {
    this.regung = performance.now()
    if (!this.schlaeft) return
    this.schlaeft = false
    this.zuletzt = performance.now()
    this.g.resumeAnimation()
    this.uhr = requestAnimationFrame(this.takt)
  }
}
