export type Rolle = 'vorsitz' | 'stellvertretung' | 'mitglied'

export type Org = {
  id: string
  name: string
  kurz: string
  sitz?: string
  art: 'firma' | 'organisation'
  boerse: boolean
  konzern?: string
  /** true: Das ganze Gremium ist erfasst. false: Nur die Personen, die über andere Firmen bekannt sind. */
  erfasst: boolean
}

export type Person = { id: string; name: string; titel?: string; beruf: string; berufQuelle: string }

export type Quelle = { titel: string; url: string; seite?: number; stand: string; abgerufen: string }

export type Kante = {
  id: string
  person: string
  org: string
  mandat?: { rolle: Rolle; quelle: string; seite?: 'anteilseigner' | 'arbeitnehmer'; seit?: string }
  beruf?: { quelle: string }
  /** Sitz oder Stelle bei einer Tochter, wenn die Person auch mit der Mutter verbunden ist. */
  intern: boolean
}

export type Netz = { orgs: Org[]; personen: Person[]; kanten: Kante[]; quellen: Record<string, Quelle> }
