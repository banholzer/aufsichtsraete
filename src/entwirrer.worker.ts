import type { Auftrag } from './anordnung.ts'
import { entwirre } from './entwirren.ts'

// Meldet jede Verbesserung sofort: Die erste brauchbare Anordnung steht nach etwa einer Zehntelsekunde.
onmessage = ({ data }: MessageEvent<Auftrag>) => {
  let note = Infinity
  const beginn = performance.now()
  for (let saat = 1; saat <= data.saaten && note > 0 && performance.now() - beginn < 2200; saat++)
    entwirre(data.punkte, data.striche, data.verhaeltnis, {
      saat,
      melde: (e) => {
        if (e.rest >= note) return
        note = e.rest
        postMessage(e.orte)
      },
    })
}
