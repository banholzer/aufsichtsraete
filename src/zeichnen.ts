// Alles, was auf die Leinwand kommt: Blasen, Fäden, Namen.
import type { Faden, Knoten } from './graph.ts'

export type Farben = {
  grund: string; tinte: string; tinte2: string; firma: string; organisation: string; person: string
  aufFirma: string; firmaZart: string; organisationZart: string; faden: string
  /** Deckkraft: ruhende Fäden und alles, was beim Hervorheben zurücktritt */
  fadenRuhe: number; blass: number
}

export function leseFarben(): Farben {
  const s = getComputedStyle(document.documentElement)
  const f = (n: string) => s.getPropertyValue('--' + n).trim()
  return {
    grund: f('grund'), tinte: f('tinte'), tinte2: f('tinte2'), firma: f('firma'), organisation: f('organisation'),
    person: f('person'), aufFirma: f('auf-firma'), firmaZart: f('firma-zart'), organisationZart: f('organisation-zart'), faden: f('faden'),
    fadenRuhe: Number(f('faden-ruhe')), blass: Number(f('blass')),
  }
}

export const SCHRIFT = '"Hanken Grotesk Variable", system-ui, sans-serif'
const WEICH = '\u00ad'
export const ohneWeich = (t: string) => t.replaceAll(WEICH, '')

/** Bricht einen Namen so um, dass er mit möglichst großer Schrift in den Kreis passt. */
export function passeEin(ctx: CanvasRenderingContext2D, text: string, r: number): { zeilen: string[]; groesse: number } {
  const teile = text.split(' ').flatMap((w) => w.split(WEICH).map((s, i) => ({ s, davor: i ? '' : ' ' })))
  for (let groesse = Math.min(17, r * 0.5); groesse > 3; groesse -= 0.5) {
    ctx.font = `620 ${groesse}px ${SCHRIFT}`
    for (let n = 1; n <= Math.min(4, teile.length); n++) {
      const hoehe = groesse * 1.08
      const zeilen: string[] = []
      let i = 0
      for (let z = 0; z < n && i < teile.length; z++) {
        const rand = Math.abs(z - (n - 1) / 2) * hoehe + hoehe / 2
        const platz = 2 * Math.sqrt(Math.max(0, (r - 3) ** 2 - rand ** 2))
        let zeile = ''
        while (i < teile.length) {
          const neu = zeile ? zeile + teile[i].davor + teile[i].s : teile[i].s
          const trennt = teile[i + 1]?.davor === ''
          if (ctx.measureText(neu + (trennt ? '-' : '')).width > platz) break
          zeile = neu
          i++
        }
        if (!zeile) break
        if (i < teile.length && teile[i].davor === '') zeile += '-'
        zeilen.push(zeile)
      }
      if (i === teile.length) return { zeilen, groesse }
    }
  }
  return { zeilen: [], groesse: 0 }
}

const TAU = Math.PI * 2
/** Ab dieser Größe in Bildpunkten steht der Name in der Blase, sonst darunter. Scharfe Bildschirme vertragen kleinere Schrift. */
const LESBAR = devicePixelRatio >= 2 ? 6.3 : 7.4
const kreis = (ctx: CanvasRenderingContext2D, x: number, y: number, r: number) => {
  ctx.beginPath()
  ctx.arc(x, y, Math.max(0, r), 0, TAU)
}

export function maleKnoten(ctx: CanvasRenderingContext2D, k: Knoten, skala: number, c: Farben, gewaehlt: boolean, zeit: number) {
  const x = k.x!, y = k.y!, r = k.r * k.s
  if (r <= 0.2) return
  ctx.save()
  ctx.globalAlpha = k.hell
  if (k.person) {
    kreis(ctx, x, y, r)
    ctx.fillStyle = c.person
    ctx.fill()
  } else {
    const o = k.org!
    const farbe = o.art === 'firma' ? c.firma : c.organisation
    if (o.erfasst) {
      // Der Hof atmet: So findet man die Firmen, von denen man weiterwandern kann.
      ctx.globalAlpha = k.hell * 0.16
      kreis(ctx, x, y, r + 6 + Math.sin(zeit / 900 + k.phase) * 1.6)
      ctx.fillStyle = farbe
      ctx.fill()
      ctx.globalAlpha = k.hell
    }
    kreis(ctx, x, y, r)
    // Erst mit dem Grund füllen, damit abgedunkelte Blasen keine Fäden durchscheinen lassen.
    ctx.globalAlpha = 1
    ctx.fillStyle = c.grund
    ctx.fill()
    ctx.globalAlpha = k.hell
    ctx.fillStyle = o.erfasst ? farbe : o.art === 'firma' ? c.firmaZart : c.organisationZart
    ctx.fill()
    if (!o.erfasst) {
      ctx.strokeStyle = farbe
      ctx.lineWidth = 1.6
      ctx.stroke()
    }
    k.innen ??= passeEin(ctx, o.kurz, k.r)
    if (k.innen.groesse * skala * k.s >= LESBAR) {
      ctx.fillStyle = o.erfasst ? c.aufFirma : c.tinte
      ctx.font = `620 ${k.innen.groesse * k.s}px ${SCHRIFT}`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      const h = k.innen.groesse * 1.08 * k.s
      k.innen.zeilen.forEach((z, i) => ctx.fillText(z, x, y + (i - (k.innen!.zeilen.length - 1) / 2) * h + 0.5))
    }
    if (k.mehr) {
      const w = Math.SQRT1_2 * r
      const b = Math.max(6.5, 8 / skala)
      ctx.font = `700 ${b * 1.15}px ${SCHRIFT}`
      const lang = Math.max(b * 2, ctx.measureText('+' + k.mehr).width + b * 0.8)
      ctx.beginPath()
      ctx.roundRect(x + w - lang / 2, y - w - b, lang, b * 2, b)
      ctx.fillStyle = c.person
      ctx.fill()
      ctx.strokeStyle = c.grund
      ctx.lineWidth = 1.5
      ctx.stroke()
      ctx.fillStyle = c.grund
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText('+' + k.mehr, x + w, y - w + b * 0.06)
    }
  }
  if (gewaehlt) {
    kreis(ctx, x, y, r + 4 / Math.min(1, skala))
    ctx.strokeStyle = c.tinte
    ctx.lineWidth = 2 / Math.min(1.4, skala)
    ctx.stroke()
  }
  ctx.restore()
}

export function maleFaden(ctx: CanvasRenderingContext2D, f: Faden, skala: number, c: Farben) {
  const a = f.source as Knoten, b = f.target as Knoten
  if (typeof a !== 'object' || a.x == null || b.x == null) return
  const da = Math.min(a.s, b.s, 1)
  if (da <= 0.02) return
  const wach = f.wach
  const breite = f.kante.mandat?.rolle === 'vorsitz' ? 3.4 : 1.4
  ctx.save()
  ctx.globalAlpha = Math.min(a.hell, b.hell) * da * (c.fadenRuhe + (1 - c.fadenRuhe) * wach)
  ctx.strokeStyle = wach > 0.5 ? c.tinte2 : c.faden
  ctx.lineWidth = Math.max(breite + wach * 0.6, 0.8 / skala)
  if (!f.kante.mandat) ctx.setLineDash([5, 4])
  ctx.beginPath()
  ctx.moveTo(a.x!, a.y!)
  const p = f.__controlPoints
  if (p) ctx.quadraticCurveTo(p[0], p[1], b.x!, b.y!)
  else ctx.lineTo(b.x!, b.y!)
  ctx.stroke()
  ctx.restore()
}

/**
 * Namen in gleichbleibender Bildschirmgröße, der Wichtigkeit nach. Was einen anderen Namen
 * oder eine Blase verdecken würde, blendet aus und kommt beim Hineinzoomen von selbst.
 */
export function maleNamen(ctx: CanvasRenderingContext2D, knoten: Knoten[], skala: number, c: Farben, wichtig: (k: Knoten) => number, dt: number) {
  const belegt: [number, number, number, number, Knoten][] = knoten.map((k) => {
    const r = k.r * k.s * (k.person ? 1 : 0.9)
    return [k.x! - r, k.y! - r, k.x! + r, k.y! + r, k]
  })
  const reihe = knoten
    .filter((k) => k.person || (k.innen && k.innen.groesse * skala < LESBAR))
    .map((k) => ({ k, w: wichtig(k) + k.schrift * 0.4 + (k.org?.erfasst ? 100 : 0) }))
    .sort((a, b) => b.w - a.w)
  ctx.save()
  ctx.textAlign = 'center'
  ctx.textBaseline = 'top'
  ctx.lineJoin = 'round'
  for (const { k, w } of reihe) {
    const px = k.person ? 12 : 11
    const gr = px / skala
    ctx.font = `${k.person ? 520 : 620} ${gr}px ${SCHRIFT}`
    const text = k.person ? k.person.name : ohneWeich(k.org!.kurz)
    k.breite ??= ctx.measureText(text).width / gr
    const b = (k.breite * gr) / 2 + 2 / skala
    // Der Name steht unter dem Knoten oder, wenn dort etwas im Weg ist, darüber. Er wechselt nur, wenn er muss.
    const ort = (ueber: boolean): [number, number, number, number, Knoten] => {
      const y = ueber ? k.y! - k.r * k.s - 3 / skala - gr * 1.15 : k.y! + k.r * k.s + 3 / skala
      return [k.x! - b, y, k.x! + b, y + gr * 1.15, k]
    }
    const passt = (o: ReturnType<typeof ort>) => !belegt.some((q) => q[4] !== k && q[0] < o[2] && q[2] > o[0] && q[1] < o[3] && q[3] > o[1])
    let kasten = ort(!!k.ueber)
    let frei = passt(kasten)
    if (!frei && k.schrift < 0.1 && passt(ort(!k.ueber))) {
      k.ueber = !k.ueber
      kasten = ort(k.ueber)
      frei = true
    }
    const oben = kasten[1]
    // Die Auswahl und die erfassten Firmen haben immer einen Namen.
    const zeigen = (frei || w >= 200 || k.org?.erfasst) && k.s > 0.6
    if (zeigen) belegt.push(kasten)
    k.schrift += ((zeigen ? 1 : 0) - k.schrift) * Math.min(1, dt / 130)
    if (k.schrift < 0.03) continue
    ctx.globalAlpha = k.schrift * k.hell
    ctx.strokeStyle = c.grund
    ctx.lineWidth = 3.5 / skala
    ctx.strokeText(text, k.x!, oben)
    ctx.fillStyle = c.tinte
    ctx.fillText(text, k.x!, oben)
  }
  ctx.restore()
}
