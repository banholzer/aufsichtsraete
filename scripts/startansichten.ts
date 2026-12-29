import type { Format } from '../src/anordnung.ts'
import { erfasste, sicht } from '../src/netz.ts'

/** Alles, womit man einsteigen kann: jede erfasste Firma und „Alle“, in beiden Formaten, mit und ohne Konzernsitze. */
export const startansichten = () =>
  [...erfasste.map((o) => [o.id]), erfasste.map((o) => o.id)].flatMap((firmen) =>
    (['quer', 'hoch'] as Format[]).flatMap((format) =>
      [false, true].map((intern) => ({
        name: [firmen.length > 1 ? 'alle' : firmen[0], format, intern ? 'intern' : 'extern'].join('/'),
        format,
        sicht: sicht(new Set(firmen), intern),
      })),
    ),
  )
