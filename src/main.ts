import '@fontsource-variable/hanken-grotesk'
import './style.css'
import { Netzbild } from './graph.ts'
import { erfasste, gibtEs, haupt, istOrg, kantenVonOrg, kantenVonPerson, oid, orgs, pid, roh, sicht } from './netz.ts'
import { richteSucheEin } from './suche.ts'
import { el, fuelleTafel, orgName } from './tafel.ts'
import { SCHRIFT } from './zeichnen.ts'
import { ueberText } from './ueber.ts'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const tafel = $('tafel'), inhalt = $('inhalt'), internSchalter = $<HTMLInputElement>('intern')
const schmal = matchMedia('(max-width: 760px)')

// ---- Zustand, steht auch in der Adresse: ?firma=siemens,munich-re&wahl=p:roland-busch&intern=1
let offen = new Set<string>()
let auswahl: string | null = null
let bild: Netzbild

const knoten = (id: string) => (istOrg(id) ? oid(haupt(roh(id))) : id)

function liesAdresse() {
  const q = new URLSearchParams(location.search)
  const firmen = (q.get('firma') ?? '').split(',').filter((f) => orgs.has(f)).map(haupt)
  offen = new Set(firmen.length ? firmen : ['munich-re'])
  const w = q.get('wahl')
  auswahl = w && gibtEs(w) ? knoten(w) : null
  internSchalter.checked = q.get('intern') === '1'
  if (auswahl && !aktuelleSicht().knoten.has(auswahl)) auswahl = null
}

function schreibeAdresse(neuerSchritt: boolean) {
  const q = [`firma=${[...offen].join(',')}`, auswahl && `wahl=${auswahl}`, internSchalter.checked && 'intern=1'].filter(Boolean).join('&')
  if ('?' + q === location.search) return
  history[neuerSchritt ? 'pushState' : 'replaceState'](null, '', '?' + q)
}

const aktuelleSicht = () => sicht(offen, internSchalter.checked)

function male({ von = null as string | null, rahmen = true } = {}) {
  bild.zeige(aktuelleSicht(), von)
  bild.waehle(auswahl)
  fuelleTafel(inhalt, auswahl, offen)
  for (const b of $('firmen').querySelectorAll('button'))
    b.setAttribute('aria-pressed', String(b.dataset.firma === 'alle' ? offen.size > 1 && erfasste.every((o) => offen.has(o.id)) : offen.size === 1 && offen.has(b.dataset.firma!)))
  // Am iPhone läuft die Reihe aus dem Bild, die gewählte Firma soll zu sehen sein.
  $('firmen').querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  messeTafel()
  if (rahmen) bild.rahme()
}

function waehle(id: string | null) {
  const vorher = offen.size
  if (id) id = knoten(id)
  auswahl = id
  if (id && istOrg(id)) offen.add(roh(id))
  const gewachsen = offen.size > vorher
  // Eine Person, die noch nicht im Bild ist (Suche), bringt ihre erfasste Firma mit.
  if (id && !istOrg(id) && !aktuelleSicht().knoten.has(id)) offen.add(kantenVonPerson(roh(id)).find((k) => orgs.get(k.org)!.erfasst)!.org)
  if (id && schmal.matches && tafel.dataset.lage !== 'gross') tafel.dataset.lage = 'klein'
  male({ von: id, rahmen: gewachsen || offen.size > vorher })
  schreibeAdresse(offen.size > vorher)
  if (id && schmal.matches && offen.size === vorher) bild.rahme(bild.nachbarnVon(id), 1600)
}

function nur(firmen: string[], gewaehlt: string | null) {
  offen = new Set(firmen.map(haupt))
  auswahl = gewaehlt && knoten(gewaehlt)
  male({ von: gewaehlt })
  schreibeAdresse(true)
}

// ---- Tafel am iPhone: klein (Kopfzeile), gross (Liste)
function messeTafel() {
  bild.unten = schmal.matches ? tafel.offsetHeight : 0
}
function setzeLage(l: 'klein' | 'gross') {
  tafel.dataset.lage = l
  requestAnimationFrame(messeTafel)
}
let griffY: number | null = null
$('griff').addEventListener('click', () => setzeLage(tafel.dataset.lage === 'gross' ? 'klein' : 'gross'))
tafel.addEventListener('pointerdown', (e) => (griffY = inhalt.scrollTop <= 0 || tafel.dataset.lage !== 'gross' ? e.clientY : null), { passive: true })
tafel.addEventListener('pointermove', (e) => {
  if (griffY === null || !schmal.matches || e.pointerType === 'mouse') return
  const weg = e.clientY - griffY
  if (Math.abs(weg) < 36) return
  griffY = null
  setzeLage(weg < 0 ? 'gross' : 'klein')
})

// ---- Bedienung
inhalt.addEventListener('click', (e) => {
  const b = (e.target as Element).closest<HTMLElement>('[data-ziel], [data-allein]')
  if (b?.dataset.allein) nur([b.dataset.allein], oid(b.dataset.allein))
  else if (b) waehle(b.dataset.ziel!)
})
$('einpassen').addEventListener('click', () => bild.rahme(null, 1400))
internSchalter.addEventListener('change', () => {
  if (auswahl && !aktuelleSicht().knoten.has(auswahl)) auswahl = null
  male()
  schreibeAdresse(false)
})
addEventListener('popstate', () => {
  liesAdresse()
  male()
})
addEventListener('keydown', (e) => {
  if ($<HTMLDialogElement>('ueber').open) return
  if (e.key === '/' && !(e.target instanceof HTMLInputElement)) {
    e.preventDefault()
    $('suchfeld').focus()
  } else if (e.key === 'Escape') waehle(null)
})
$('ueber').innerHTML = ueberText()
$('ueber-auf').addEventListener('click', () => $<HTMLDialogElement>('ueber').showModal())
$('ueber').addEventListener('click', (e) => e.target === e.currentTarget && $<HTMLDialogElement>('ueber').close())

$('firmen').append(
  el('button', { type: 'button', 'data-firma': 'alle' }, 'Alle'),
  ...erfasste.map((o) => el('button', { type: 'button', 'data-firma': o.id }, orgName(o.id))),
)
$('firmen').addEventListener('click', (e) => {
  const f = (e.target as HTMLElement).closest<HTMLElement>('[data-firma]')?.dataset.firma
  if (f === 'alle') nur(erfasste.map((o) => o.id), null)
  else if (f) nur([f], null)
})
richteSucheEin($('suchfeld'), $('treffer'), (id) => {
  if (istOrg(id) && !aktuelleSicht().knoten.has(id)) nur([roh(id)], id)
  else waehle(id)
})

// ---- Los, sobald die Schrift da ist (sonst werden die Namen falsch umbrochen)
await Promise.race([document.fonts.load(`620 16px ${SCHRIFT}`), new Promise((r) => setTimeout(r, 1500))])
liesAdresse()
tafel.dataset.lage = 'klein'
bild = new Netzbild($('netz'), waehle)
male()
if (auswahl && schmal.matches) bild.rahme(bild.nachbarnVon(auswahl))
schreibeAdresse(false)
Object.assign(window, { __netz: { bild, kantenVonOrg, pid, oid } })
