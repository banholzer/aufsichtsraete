import { istOrg, kantenVonOrg, kantenVonPerson, netz, oid, orgs, personen, pid, roh } from './netz.ts'
import { el, orgName } from './tafel.ts'
import { ohneWeich } from './zeichnen.ts'

const einfach = (t: string) =>
  ohneWeich(t).toLowerCase().replaceAll('ß', 'ss').replaceAll('ø', 'o').replaceAll('æ', 'ae').normalize('NFD').replace(/\p{M}/gu, '')

const eintraege = [
  ...netz.orgs.map((o) => ({ id: oid(o.id), titel: ohneWeich(o.kurz), text: einfach(o.kurz + ' ' + o.name), gewicht: (o.erfasst ? 50 : 0) + kantenVonOrg(o.id).length })),
  ...netz.personen.map((p) => ({ id: pid(p.id), titel: p.name, text: einfach(p.name), gewicht: kantenVonPerson(p.id).length })),
]

export function finde(anfrage: string) {
  const worte = einfach(anfrage).split(/\s+/).filter(Boolean)
  if (!worte.length) return []
  return eintraege
    .filter((e) => worte.every((w) => e.text.includes(w)))
    .map((e) => ({ ...e, rang: (worte.every((w) => (' ' + e.text).includes(' ' + w)) ? 1000 : 0) + e.gewicht }))
    .sort((a, b) => b.rang - a.rang)
    .slice(0, 8)
}

export function richteSucheEin(feld: HTMLInputElement, liste: HTMLElement, waehle: (id: string) => void) {
  let treffer: string[] = []
  let aktiv = 0
  const zu = () => {
    liste.hidden = true
    feld.setAttribute('aria-expanded', 'false')
    feld.removeAttribute('aria-activedescendant')
  }
  const markiere = () => {
    ;[...liste.children].forEach((li, i) => li.setAttribute('aria-selected', String(i === aktiv)))
    if (treffer.length) feld.setAttribute('aria-activedescendant', 'treffer-' + aktiv)
  }
  const zeige = () => {
    const f = finde(feld.value)
    treffer = f.map((t) => t.id)
    aktiv = 0
    if (!feld.value.trim()) return zu()
    liste.replaceChildren(
      ...(f.length
        ? f.map((t, i) => {
            const org = istOrg(t.id) && orgs.get(roh(t.id))!
            const art = !org ? 'person' : org.erfasst ? 'voll' : org.art === 'organisation' ? 'organisation' : 'teil'
            const bei = org ? org.sitz : kantenVonPerson(personen.get(roh(t.id))!.id).filter((k) => k.mandat?.seit).map((k) => orgName(k.org)).join(', ')
            return el('li', { role: 'option', id: 'treffer-' + i, 'data-i': String(i) }, el('i', { class: 'punkt ' + art }), el('span', {}, el('b', {}, t.titel), el('small', {}, bei)))
          })
        : [el('li', { class: 'leer' }, 'Nichts gefunden. Erfasst sind bisher nur die Pilotfirmen.')]),
    )
    liste.hidden = false
    feld.setAttribute('aria-expanded', 'true')
    markiere()
  }
  const nimm = (i: number) => {
    if (!treffer[i]) return
    waehle(treffer[i])
    feld.value = ''
    feld.blur()
    zu()
  }
  feld.addEventListener('input', zeige)
  feld.addEventListener('focus', zeige)
  feld.addEventListener('blur', () => setTimeout(zu, 150))
  feld.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      if (treffer.length) aktiv = (aktiv + (e.key === 'ArrowDown' ? 1 : -1) + treffer.length) % treffer.length
      markiere()
    } else if (e.key === 'Enter') nimm(aktiv)
    else if (e.key === 'Escape') {
      e.stopPropagation()
      feld.value = ''
      feld.blur()
      zu()
    }
  })
  liste.addEventListener('pointerdown', (e) => {
    const li = (e.target as Element).closest<HTMLElement>('[data-i]')
    e.preventDefault()
    if (li) nimm(Number(li.dataset.i))
  })
}
