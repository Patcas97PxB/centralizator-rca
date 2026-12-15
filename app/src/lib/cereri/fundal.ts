import { useEffect, useRef, useSyncExternalStore } from 'react'
import { citesteDocument } from '../citeste-document'
import { extractFromText } from '../extractie'
import { estePdf, pdfLibDisponibil, readPdfTextRanduri } from '../pdf-ocr'
import { fisiereLocale, useFolderLocal, type FisierLocal } from '../folder-local'
import type { Dosar } from '../types'
import { CESIUNE_GOALA, extrageDinText, imparteAdresa, parePJ, type DateCesiune } from './date'
import { cautaFirma } from './firme'

// Datele pentru cesiune/cerere se citesc singure, în fundal, din NC-ul dosarului (și din împuternicire,
// dacă e în folder) — cerut 15.12.2026: „să fie citite dinainte, ca fișele să fie completate când am nevoie”.
// Ca la contractele de pe laptop: doar în browser, nimic nu se urcă; un fișier se încearcă o dată pe sesiune,
// iar un dosar citit nu se mai recitește (`cesiune.citit`), decât din fereastră („Recitește documentele”).
// Completează doar câmpurile goale. Dacă proprietarul e firmă, CUI/J/sediul vin din firmele știute (firme.ts).

export const VERSIUNE_CITIRE = 1

export type StareCitire = { stare: 'citeste'; fisier: string } | { stare: 'citit'; din: string[] } | { stare: 'eroare'; mesaj: string }
let stari = new Map<string, StareCitire>()
const ascultatori = new Set<() => void>()
function seteaza(id: string, s: StareCitire) {
  stari = new Map(stari).set(id, s)
  ascultatori.forEach((f) => f())
}
export function useStareCitireCesiune(id: string): StareCitire | undefined {
  return useSyncExternalStore(
    (f) => {
      ascultatori.add(f)
      return () => ascultatori.delete(f)
    },
    () => stari.get(id),
  )
}

const IMPUTERNICIRE = /imputern|procura|delegat/i
const faraDiac = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '')

/** Fișierele din care se citesc datele: NC-ul întâi, apoi împuternicirea. */
export function fisiereDeCitit(f: FisierLocal[]): FisierLocal[] {
  const ok = f.filter((x) => x.deschide && !/de semnat/i.test(x.nume))
  return [...ok.filter((x) => x.chei.includes('nc')), ...ok.filter((x) => !x.chei.includes('nc') && IMPUTERNICIRE.test(faraDiac(x.nume)))]
}

/** „UNICREDIT LEASING … IFN SA - GRADINASPECT SRL” (proprietar - utilizator) → proprietarul. */
export function proprietarCurat(p: string): string {
  return (p || '').split(/\s+-\s+/)[0].replace(/\s+/g, ' ').trim().toLocaleUpperCase('ro-RO')
}

/** Citește fișierele și întoarce datele găsite, peste cele existente (doar golurile). */
export async function citesteCesiune(
  d: Dosar,
  fisiere: { nume: string; file: () => Promise<File> }[],
  onProgres?: (m: string) => void,
  /** În fundal: doar PDF-urile cu text (rapid). Pozele și scanările (OCR, greu pentru laptop) se citesc
   *  abia când se deschide fereastra dosarului. */
  doarText = false,
): Promise<{ cesiune: DateCesiune; proprietar: string; din: string[]; sarite: number }> {
  const c: DateCesiune = { ...CESIUNE_GOALA, ...(d.cesiune ?? {}) }
  let proprietar = ''
  const cnpuri: string[] = []
  const din: string[] = []
  let sarite = 0
  const pune = <K extends keyof DateCesiune>(k: K, v: DateCesiune[K] | undefined) => {
    if (v && !c[k]) c[k] = v
  }
  for (const [i, x] of fisiere.entries()) {
    onProgres?.(`${x.nume} (${i + 1}/${fisiere.length})`)
    const fisier = await x.file()
    // PDF cu text: pe rânduri (etichetele rămân la început de rând); poze/scanări: OCR ca la PRELUARE DATE
    let r: { text: string; extras: { proprietar: string } } | null = null
    if (estePdf(fisier) && pdfLibDisponibil()) {
      const text = await readPdfTextRanduri(fisier)
      if (text.replace(/\s/g, '').length > 80) r = { text, extras: extractFromText(text) }
    }
    if (!r && doarText) {
      sarite++
      continue
    }
    r ??= await citesteDocument([fisier], (m) => onProgres?.(`${x.nume}: ${m}`))
    const g = extrageDinText(r.text)
    if (r.extras.proprietar && !proprietar) proprietar = proprietarCurat(r.extras.proprietar)
    cnpuri.push(...g.cnp.filter((k) => !cnpuri.includes(k)))
    pune('dataEveniment', g.dataEveniment)
    pune('cui', g.cui)
    pune('j', g.j)
    pune('imputernicit', g.imputernicit)
    pune('ciSerie', g.ciSerie)
    pune('ciNr', g.ciNr)
    if (g.adresa && !c.adresa) Object.assign(c, { adresa: g.adresa, ...imparteAdresa(g.adresa) })
    din.push(x.nume)
  }
  if (!c.nume) {
    const n = d.proprietarPagubit || proprietar
    if (n) {
      c.nume = proprietarCurat(n)
      c.tip = parePJ(c.nume) ? 'PJ' : 'PF'
    }
  }
  if (cnpuri[0]) {
    if (c.tip === 'PF') pune('cnp', cnpuri[0])
    else pune('imputernicitCnp', cnpuri[0])
  }
  await completeazaFirma(c)
  return { cesiune: c, proprietar, din, sarite }
}

/** La firme: CUI, J și sediul din firmele știute, unde lipsesc. */
export async function completeazaFirma(c: DateCesiune) {
  if (c.tip !== 'PJ' || !c.nume || (c.cui && c.j && c.adresa)) return
  const f = await cautaFirma(c.nume)
  if (!f) return
  if (!c.cui && f.cui) c.cui = f.cui
  if (!c.j && f.j) c.j = f.j
  if (!c.adresa && f.adresa) Object.assign(c, { adresa: f.adresa, ...imparteAdresa(f.adresa) })
}

const incercate = new Set<string>()
const asteapta = (ms: number) => new Promise((r) => setTimeout(r, ms))
const deCitit = (d: Dosar) => d.status !== 'finalizat' && (d.cesiune?.citit ?? 0) < VERSIUNE_CITIRE

/** Rulează în DosareProvider: după fiecare citire a folderului, citește pe rând NC-urile dosarelor în lucru. */
export function useCitireCesiuneLaptop(dosare: Dosar[], salveaza: (d: Dosar) => Promise<unknown>) {
  const folder = useFolderLocal()
  const ultimele = useRef(dosare)
  ultimele.current = dosare
  const ruleaza = useRef(false)

  useEffect(() => {
    if (folder.permis !== 'granted' || !folder.scanatLa || ruleaza.current) return
    const coada = dosare.flatMap((d) => {
      if (!deCitit(d)) return []
      const f = fisiereDeCitit(fisiereLocale(folder, d))
      const cheie = d.id + '|' + f.map((x) => x.cale).join(',')
      if (!f.length || incercate.has(cheie)) return []
      return [{ id: d.id, f, cheie }]
    })
    if (coada.length === 0) return
    ruleaza.current = true
    void (async () => {
      for (const { id, f, cheie } of coada) {
        incercate.add(cheie)
        const d = ultimele.current.find((x) => x.id === id)
        if (!d || !deCitit(d)) continue
        try {
          // nu ține laptopul ocupat: câte un dosar, cu pauză, și doar cât fila e deschisă
          while (document.hidden) await asteapta(2000)
          await asteapta(1500)
          const r = await citesteCesiune(
            d,
            f.map((x) => ({ nume: x.nume, file: x.deschide! })),
            (m) => seteaza(id, { stare: 'citeste', fisier: m }),
            true,
          )
          if (!r.din.length) {
            // doar scanări/poze: rămân pentru când se deschide fereastra (dar firma se poate completa deja)
            stari.delete(id)
            continue
          }
          const acum = ultimele.current.find((x) => x.id === id) ?? d
          await salveaza({
            ...acum,
            ...(!acum.proprietarPagubit && r.cesiune.nume ? { proprietarPagubit: r.cesiune.nume } : {}),
            cesiune: { ...r.cesiune, ...pastreazaScrise(acum.cesiune ?? {}), citit: VERSIUNE_CITIRE, cititDin: r.din },
          })
          seteaza(id, { stare: 'citit', din: r.din })
        } catch (e) {
          console.error(e)
          seteaza(id, { stare: 'eroare', mesaj: e instanceof Error ? e.message : 'nu s-a putut citi' })
        }
      }
      ruleaza.current = false
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [folder.scanatLa, folder.permis, dosare.length > 0])
}

/** Ce a scris omul între timp (în fereastră) rămâne peste ce s-a citit. */
function pastreazaScrise(scrise: Partial<DateCesiune>): Partial<DateCesiune> {
  const out: Partial<DateCesiune> = {}
  for (const [k, v] of Object.entries(scrise) as [keyof DateCesiune, unknown][]) if (v) (out as Record<string, unknown>)[k] = v
  return out
}
