import { expect, test, type Page } from '@playwright/test'

type Punkt = { x: number; y: number; r: number; name: number }
const lage = (page: Page) => page.evaluate(() => (window as any).__netz.bild.lage as Record<string, Punkt>)
const ruhe = (page: Page, ms = 4200) => page.waitForTimeout(ms) // bis die Kamera steht
/** Knoten sitzen auf einer Leinwand: Stelle ausrechnen und dorthin tippen. */
async function tippe(page: Page, id: string) {
  const [n, k] = [(await page.locator('#netz').boundingBox())!, (await lage(page))[id]]
  const x = n.x + k.x, y = n.y + k.y
  if (test.info().project.name === 'iphone') await page.touchscreen.tap(x, y)
  else {
    await page.mouse.move(x, y, { steps: 3 })
    await page.waitForTimeout(150)
    await page.mouse.click(x, y)
  }
  await page.waitForTimeout(250)
}

let fehler: string[]
test.beforeEach(({ page }) => {
  fehler = []
  page.on('console', (m) => m.type() === 'error' && fehler.push(m.text()))
  page.on('pageerror', (e) => fehler.push(String(e)))
  page.on('request', (r) => !/^(http:\/\/localhost|data:|blob:)/.test(r.url()) && fehler.push('fremder Abruf: ' + r.url()))
})
test.afterEach(() => expect(fehler).toEqual([]))

test('startet mit Munich Re, alles im Bild und in Bewegung', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('#inhalt h2')).toHaveText(/Münchener Rückversicherung/)
  await ruhe(page)
  const a = await lage(page)
  const { width: b, height: h } = (await page.locator('#netz').boundingBox())!
  expect(Object.keys(a).length).toBeGreaterThan(30)
  for (const [id, k] of Object.entries(a)) expect(k.x > 0 && k.x < b && k.y > 0 && k.y < h, id).toBe(true)
  await page.waitForTimeout(1200)
  const c = await lage(page)
  expect(Object.keys(a).filter((id) => Math.hypot(c[id].x - a[id].x, c[id].y - a[id].y) > 0.4).length).toBeGreaterThan(10)
})

test('wandert über eine Person zur nächsten Firma', async ({ page }) => {
  await page.goto('/')
  await ruhe(page)
  await tippe(page, 'p:roland-busch')
  await expect(page.locator('#inhalt h2')).toHaveText('Dr. Roland Busch')
  await ruhe(page, 1500)
  const vorher = Object.keys(await lage(page)).length
  await tippe(page, 'o:siemens')
  await expect(page.locator('#inhalt h2')).toHaveText('Siemens AG')
  await expect(page).toHaveURL(/firma=munich-re,siemens/)
  await ruhe(page, 1200)
  expect(Object.keys(await lage(page)).length).toBeGreaterThan(vorher + 20)
  await page.goBack()
  await expect(page.locator('#inhalt h2')).not.toHaveText('Siemens AG')
})

test('Suche findet auch ohne Umlaute und Sonderzeichen', async ({ page }) => {
  await page.goto('/')
  await page.locator('#suchfeld').fill('rorsted')
  await expect(page.locator('#treffer li')).toHaveCount(1)
  await page.keyboard.press('Enter')
  await expect(page.locator('#inhalt h2')).toHaveText('Kasper Rørsted')
  await expect(page.locator('#inhalt .belege a').first()).toHaveAttribute('href', /^https:\/\//)
})

test('Schalter blendet konzerninterne Sitze ein, die Adresse merkt sich alles', async ({ page }) => {
  await page.goto('/?firma=munich-re&wahl=p:roland-busch')
  await expect(page.locator('#inhalt h2')).toHaveText('Dr. Roland Busch')
  expect(await lage(page)).not.toHaveProperty('o:siemens-mobility')
  await page.locator('.schalter').click()
  await expect.poll(async () => Object.keys(await lage(page))).toContain('o:siemens-mobility')
  await expect(page).toHaveURL(/intern=1/)
  await page.reload()
  await expect(page.locator('#intern')).toBeChecked()
  await expect(page.locator('#inhalt h2')).toHaveText('Dr. Roland Busch')
})

test('Ziehen nimmt die Nachbarn mit', async ({ page }) => {
  test.skip(test.info().project.name === 'iphone', 'mit der Maus geprüft')
  await page.goto('/')
  await ruhe(page)
  const n = (await page.locator('#netz').boundingBox())!
  const a = await lage(page)
  const k = a['p:julia-jaekel']
  await page.mouse.move(n.x + k.x, n.y + k.y, { steps: 3 })
  await page.waitForTimeout(150)
  await page.mouse.down()
  await page.mouse.move(n.x + k.x - 90, n.y + k.y + 140, { steps: 12 })
  await page.waitForTimeout(500)
  const c = await lage(page)
  await page.mouse.up()
  const weg = (id: string) => Math.hypot(c[id].x - a[id].x, c[id].y - a[id].y)
  expect(weg('p:julia-jaekel')).toBeGreaterThan(120)
  expect(weg('o:dpa')).toBeGreaterThan(50)
  // Losgelassen schwingt alles an seinen Platz zurück.
  await page.waitForTimeout(2500)
  const d = await lage(page)
  expect(Math.hypot(d['p:julia-jaekel'].x - a['p:julia-jaekel'].x, d['p:julia-jaekel'].y - a['p:julia-jaekel'].y)).toBeLessThan(12)
})

const stoerungen = (page: Page) => page.evaluate(() => (window as any).__netz.bild.stoerungen as { kreuzungen: number; durchBlasen: number })
for (const [firma, erlaubt] of [['munich-re', 0], ['siemens', 1], ['mercedes-benz', 0], ['telekom', 0], ['allianz', 0]] as const)
  test(`${firma}: höchstens ${erlaubt} Kreuzungen im bewegten Bild`, async ({ page }) => {
    await page.goto('/?firma=' + firma)
    await ruhe(page)
    const s = await stoerungen(page)
    expect(s.kreuzungen + s.durchBlasen).toBeLessThanOrEqual(erlaubt)
  })

test('eine Tochter mit gleichem Gremium steht im Text und führt zur Mutter', async ({ page }) => {
  await page.goto('/?firma=mercedes-benz-ag&intern=1')
  await expect(page).toHaveURL(/firma=mercedes-benz&intern=1/)
  await expect(page.locator('#inhalt')).toContainText('Alle 20 sitzen auch im Aufsichtsrat der Tochter Mercedes-Benz AG')
})

test('beim Weiterwandern bleibt es bei höchstens vier Kreuzungen', async ({ page }) => {
  await page.goto('/?firma=munich-re')
  await ruhe(page, 2500)
  // Lufthansa ist nicht vorberechnet und bringt Grazia Vittadini mit.
  await tippe(page, 'o:lufthansa')
  await ruhe(page, 5000)
  expect(Object.keys(await lage(page))).toContain('p:grazia-vittadini')
  const s = await stoerungen(page)
  expect(s.kreuzungen + s.durchBlasen).toBeLessThanOrEqual(4)
})

test('hält still, wenn das System weniger Bewegung wünscht', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await page.waitForTimeout(1500)
  const a = await lage(page)
  await page.waitForTimeout(1000)
  const c = await lage(page)
  for (const id of Object.keys(a)) expect(Math.hypot(c[id].x - a[id].x, c[id].y - a[id].y), id).toBeLessThan(0.1)
})

test('Tafel klappt am iPhone auf, „Über die Daten“ öffnet sich', async ({ page }) => {
  await page.goto('/')
  if (test.info().project.name === 'iphone') {
    const vorher = (await page.locator('#tafel').boundingBox())!.height
    await page.locator('#griff').click()
    await expect.poll(async () => (await page.locator('#tafel').boundingBox())!.height).toBeGreaterThan(vorher + 200)
  }
  await page.locator('#ueber-auf').click()
  await expect(page.locator('#ueber')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('#ueber')).toBeHidden()
})
