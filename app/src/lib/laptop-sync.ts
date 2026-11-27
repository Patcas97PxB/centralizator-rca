import { useEffect, useRef } from 'react'
import { fisiereLocale, folderCitit, getEmailCurent, useFolderLocal } from './folder-local'
import type { Dosar } from './types'

// Documentele de pe PC-ul fiecăruia, vizibile și colegilor (27.11.2026, cererea utilizatorului): după fiecare
// citire a folderului de pe acest PC, numele fișierelor găsite pentru fiecare dosar se salvează în dosar
// (`laptopuri[email]`). Fișierele NU se urcă — doar numele. Colegii le văd cu „(pe PC-ul lui …)” și contează
// ca prezente (cheiLocale). Se salvează doar dosarele la care lista s-a schimbat.

const egale = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i])

export function useSincronizareLaptop(dosare: Dosar[], salveaza: (d: Dosar) => Promise<unknown>) {
  const folder = useFolderLocal()
  const ultimele = useRef(dosare)
  ultimele.current = dosare
  const ruleaza = useRef(false)

  useEffect(() => {
    const email = getEmailCurent()
    if (!email || !folderCitit(folder) || dosare.length === 0) return
    if (ruleaza.current) return
    const deSalvat = (d: Dosar): string[] | null => {
      if (!d.nrAutoPagubit) return null
      const acum = [...new Set(fisiereLocale(folder, d).map((f) => f.nume))].sort()
      const salvat = d.laptopuri?.[email]?.fisiere ?? []
      return egale(acum, salvat) ? null : acum
    }
    const coada = dosare.filter((d) => deSalvat(d) !== null).map((d) => d.id)
    if (coada.length === 0) return
    ruleaza.current = true
    void (async () => {
      for (const id of coada) {
        const d = ultimele.current.find((x) => x.id === id)
        const fisiere = d ? deSalvat(d) : null
        if (!d || !fisiere) continue
        const laptopuri = { ...(d.laptopuri ?? {}) }
        if (fisiere.length) laptopuri[email] = { la: new Date().toISOString(), fisiere }
        else delete laptopuri[email]
        try {
          await salveaza({ ...d, laptopuri })
        } catch (e) {
          // conflict (un coleg tocmai l-a modificat) → se reîncearcă la următoarea citire a folderului
          console.warn('Lista de pe laptop nu s-a salvat pentru', d.nrAutoPagubit, e)
        }
      }
      ruleaza.current = false
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [folder.scanatLa, folder.permis, dosare.length > 0])
}
