// Die Tafel neben (am iPhone: unter) dem Netz. Sie sagt in Text, was das Netz zeigt.
import { erfasste, istOrg, kantenVonOrg, kantenVonPerson, netz, oid, orgs, personen, pid, roh, zwillingeVon } from './netz.ts'
import type { Kante, Rolle } from './typen.ts'
import { ohneWeich } from './zeichnen.ts'

type Kind = Node | string | null | undefined | false
export function el(name: string, attr: Record<string, string> = {}, ...kinder: Kind[]) {
  const e = document.createElement(name)
  for (const [k, v] of Object.entries(attr)) e.setAttribute(k, v)
  e.append(...kinder.filter((k): k is Node | string => !!k))
  return e
}

const monat = new Intl.DateTimeFormat('de-DE', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const tag = new Intl.DateTimeFormat('de-DE', { dateStyle: 'long', timeZone: 'UTC' })
const seit = (d: string) => (d.length === 4 ? d : (d.length === 7 ? monat : tag).format(new Date(d)))
export const orgName = (id: string) => ohneWeich(orgs.get(id)!.kurz)

const rolleText: Record<Rolle, string> = { vorsitz: 'Vorsitz', stellvertretung: 'stellv. Vorsitz', mitglied: 'Mitglied' }
const was = (k: Kante) => [k.mandat && rolleText[k.mandat.rolle], k.beruf && 'Hauptberuf'].filter(Boolean).join(' · ')
const rang = (k: Kante) => (k.mandat ? { vorsitz: 0, stellvertretung: 1, mitglied: 2 }[k.mandat.rolle] : 3)

function belege(kennungen: Iterable<string>) {
  const liste = el('ul', { class: 'belege' })
  for (const id of new Set(kennungen)) {
    const q = netz.quellen[id]
    liste.append(
      el('li', {},
        el('a', { href: q.url + (q.seite ? `#page=${q.seite}` : ''), target: '_blank', rel: 'noopener' }, q.titel),
        `${q.seite ? `, S. ${q.seite}` : ''}, Stand ${monat.format(new Date(q.stand))}`,
      ),
    )
  }
  return el('section', {}, el('h3', {}, 'Quellen'), liste)
}

const zeile = (ziel: string, titel: string, unter: Kind[], art: string) =>
  el('li', {}, el('button', { type: 'button', 'data-ziel': ziel }, el('i', { class: 'punkt ' + art }), el('span', {}, el('b', {}, titel), ...unter.map((u) => u && el('small', {}, u)))))

const punktArt = (org: string) => {
  const o = orgs.get(org)!
  return o.erfasst ? 'voll' : o.art === 'organisation' ? 'organisation' : 'teil'
}

function orgTafel(id: string, nurDiese: boolean, hinweis: boolean) {
  const o = orgs.get(id)!
  const kanten = [...kantenVonOrg(id)].sort(
    (a, b) => rang(a) - rang(b) || kantenVonPerson(b.person).length - kantenVonPerson(a.person).length || personen.get(a.person)!.name.localeCompare(personen.get(b.person)!.name, 'de'),
  )
  const n = kanten.length
  const stand = o.erfasst
    ? `Ganzer Aufsichtsrat erfasst, ${kanten.filter((k) => k.mandat).length} Mitglieder.`
    : `Nur teilweise bekannt: ${n === 1 ? 'eine Person ist' : `${n} Personen sind`} über andere Firmen erfasst. Das ist nicht das ganze Gremium.`
  return el('article', {},
    el('p', { class: 'art' }, [o.art === 'firma' ? 'Firma' : 'Organisation', o.sitz, o.boerse && 'börsennotiert'].filter(Boolean).join(' · ')),
    el('h2', {}, o.name),
    el('p', { class: 'stand' }, stand),
    ...zwillingeVon(id).map((t) => el('p', { class: 'stand' }, `Alle ${n} sitzen auch im Aufsichtsrat der Tochter ${orgName(t)}. Das ist im Netz nicht eingezeichnet.`)),
    hinweis && el('p', { class: 'stand' }, 'Tippe eine Blase an, um weiterzuwandern. Ein kleines Plus heißt: Hier kommen weitere Personen dazu.'),
    !nurDiese && el('button', { type: 'button', class: 'knopf', 'data-allein': id }, `Nur ${orgName(id)} zeigen`),
    el('ul', { class: 'liste' }, ...kanten.map((k) => {
      const auch = kantenVonPerson(k.person).filter((w) => w.org !== id && !w.intern).map((w) => orgName(w.org))
      return zeile(pid(k.person), personen.get(k.person)!.name, [was(k), auch.length > 0 && 'auch: ' + auch.join(', ')], 'person')
    })),
    belege(kanten.flatMap((k) => [k.mandat?.quelle, k.beruf?.quelle]).filter((q) => q !== undefined)),
  )
}

function personTafel(id: string) {
  const p = personen.get(id)!
  const kanten = [...kantenVonPerson(id)].sort((a, b) => Number(a.intern) - Number(b.intern) || Number(!!b.mandat?.seit) - Number(!!a.mandat?.seit) || rang(a) - rang(b))
  return el('article', {},
    el('p', { class: 'art' }, 'Person'),
    el('h2', {}, [p.titel, p.name].filter(Boolean).join(' ')),
    el('p', { class: 'stand' }, p.beruf),
    el('ul', { class: 'liste' }, ...kanten.map((k) => zeile(oid(k.org), orgName(k.org), [
      [was(k), k.mandat?.seite && (k.mandat.seite === 'arbeitnehmer' ? 'Arbeitnehmerseite' : 'Anteilseignerseite'), k.intern && 'konzernintern'].filter(Boolean).join(' · '),
      k.mandat?.seit && 'seit ' + seit(k.mandat.seit),
    ], punktArt(k.org)))),
    belege([p.berufQuelle, ...kanten.flatMap((k) => [k.mandat?.quelle, k.beruf?.quelle]).filter((q) => q !== undefined)]),
  )
}

function uebersicht() {
  return el('article', {},
    el('p', { class: 'art' }, 'Überblick'),
    el('h2', {}, `${erfasste.length} Firmen, ${netz.personen.length} Personen`),
    el('p', { class: 'stand' }, 'Tippe eine Blase an, um ihre Verbindungen zu sehen. Ein kleines Plus heißt: Hier kommen weitere Personen dazu.'),
    el('ul', { class: 'liste' }, ...erfasste.map((o) => zeile(oid(o.id), orgName(o.id), [`${kantenVonOrg(o.id).filter((k) => k.mandat).length} Mitglieder`], 'voll'))),
  )
}

export function fuelleTafel(ziel: HTMLElement, auswahl: string | null, offen: ReadonlySet<string>) {
  // Ohne Auswahl zeigt die Tafel die eine Firma im Fokus oder, bei mehreren, den Überblick.
  const [erste] = offen
  const inhalt = auswahl
    ? istOrg(auswahl) ? orgTafel(roh(auswahl), offen.size === 1, false) : personTafel(roh(auswahl))
    : offen.size === 1 ? orgTafel(erste, true, true) : uebersicht()
  ziel.replaceChildren(inhalt)
  ziel.scrollTop = 0
}
