import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { useDosareContext } from '@/contexts/DosareContext'
import { filtreImplicite, filtreazaSiSorteazaDosare, numaraEtape } from '@/lib/dosare-filter'
import { useStareTur } from '@/lib/tur'
import { ID_PANOU_TUR, dosareTur } from '@/lib/tur-demo'
import { ReminderModal } from './ReminderModal'
import { remindere } from '@/lib/reminder'
import { exportDosareXlsx } from '@/lib/xlsx-export'
import type { Dosar } from '@/lib/types'
import type { AnalizaDeviz } from '@/lib/deviz-analiza'
import { dosareDeSunat, etapaDosar, ordineDosar, zileLaTermen } from '@/lib/rca-calc'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { FilterBar } from './FilterBar'
import { DosarCard } from './DosarCard'
import { DosarFormModal } from './DosarFormModal'
import { DocumenteModal } from './DocumenteModal'
import { DosarPanou } from './DosarPanou'
import { DeFacutAzi } from './DeFacutAzi'
import { EtapeTabs } from './EtapeTabs'
import { DocumenteLipsa } from '@/components/unelte/DocumenteLipsa'
import { mergiLaCardDosar } from '@/lib/mergi-la-dosar'

/** Actiune ceruta din bara de jos de pe mobil (id nou la fiecare apasare). */
export type ActiuneRapida = { id: number; tip: 'nou' } | { id: number; tip: 'deviz'; an: AnalizaDeviz }

export function DosarePage({ actiune, onActiuneFolosita }: { actiune?: ActiuneRapida | null; onActiuneFolosita?: () => void }) {
  const ctx = useDosareContext()
  const { servicii, error, setFiltre, salveazaDosar, salveazaRapid, stergeDosar } = ctx
  // Tutorialul: cât rulează, pagina arată dosarele de exemplu în locul celor reale (doar pe ecran —
  // butoanele nu salvează nimic, vezi onPatch/onStatusChange), fără filtrele curente.
  const tur = useStareTur()
  const exemple = useMemo(() => (tur.activ ? dosareTur() : null), [tur.activ])
  const dosare = exemple ?? ctx.dosare
  const filtre = exemple ? filtreImplicite : ctx.filtre
  const filtrate = useMemo(() => (exemple ? filtreazaSiSorteazaDosare(exemple, filtreImplicite) : ctx.filtrate), [exemple, ctx.filtrate])
  const deSunat = useMemo(() => (exemple ? dosareDeSunat(exemple) : ctx.deSunat), [exemple, ctx.deSunat])
  const loading = exemple ? false : ctx.loading
  // Ferestrele pe care le deschide turul, pe primul dosar de exemplu (nimic nu se salvează).
  const deschisTur = exemple ? tur.deschis : null
  const exempluTur = exemple?.find((d) => d.id === ID_PANOU_TUR) ?? null
  const draftTur = useMemo<Partial<Dosar> | null>(() => {
    if (!exempluTur) return null
    const { id: _id, ...rest } = exempluTur
    void _id
    return { ...rest, predatBifat: false, notes: '' }
  }, [exempluTur])
  const faraSalvare = async (d: Dosar) => d.id
  const [lipsaDeschis, setLipsaDeschis] = useState(false)
  const [modalDeschis, setModalDeschis] = useState(false)
  const [dosarActiv, setDosarActiv] = useState<Dosar | null>(null)
  const [initialDraft, setInitialDraft] = useState<Partial<Dosar> | null>(null)
  const [docsId, setDocsId] = useState<string | null>(null)
  // Panoul lateral al dosarului (click pe card). Când din panou deschizi Editează/Documente, panoul se închide
  // și revine după ce închizi fereastra (două ferestre suprapuse se încurcă la click).
  const [panouAles, setPanouId] = useState<string | null>(null)
  const panouId = exemple ? (tur.panou ? ID_PANOU_TUR : null) : panouAles
  const [panouRevenire, setPanouRevenire] = useState<string | null>(null)
  function revinoLaPanou() {
    if (panouRevenire) setPanouId(panouRevenire)
    setPanouRevenire(null)
  }
  function dinPanou(id: string, deschide: (id: string) => void) {
    setPanouRevenire(id)
    setPanouId(null)
    deschide(id)
  }

  // Un dosar tocmai finalizat ramane pe loc cat dureaza animatia de finalizare (~1,4 s), apoi
  // coboara direct jos. Pana atunci se sorteaza cu statusul de dinainte.
  const [inCelebrare, setInCelebrare] = useState<Record<string, Dosar['status']>>({})
  const statusuriAnterioare = useRef<Map<string, Dosar['status']>>(new Map())
  useEffect(() => {
    const nou: Record<string, Dosar['status']> = {}
    for (const d of dosare) {
      const prev = statusuriAnterioare.current.get(d.id)
      if (prev && prev !== 'finalizat' && d.status === 'finalizat') nou[d.id] = prev
    }
    statusuriAnterioare.current = new Map(dosare.map((d) => [d.id, d.status]))
    const ids = Object.keys(nou)
    if (ids.length === 0) return
    setInCelebrare((c) => ({ ...c, ...nou }))
    const t = window.setTimeout(() => {
      setInCelebrare((c) => {
        const copie = { ...c }
        ids.forEach((id) => delete copie[id])
        return copie
      })
    }, 1500)
    return () => window.clearTimeout(t)
  }, [dosare])

  const ordonate = useMemo(() => {
    if (filtre.sortare !== 'actualizare') return filtrate
    const efectiv = (d: Dosar): Dosar => (inCelebrare[d.id] ? { ...d, status: inCelebrare[d.id] } : d)
    return filtrate
      .map((d, i) => ({ d, i, e: efectiv(d) }))
      .sort((a, b) => {
        const pa = ordineDosar(a.e)
        const pb = ordineDosar(b.e)
        if (pa !== pb) return pa - pb
        const za = zileLaTermen(a.e) ?? 999
        const zb = zileLaTermen(b.e) ?? 999
        if (za !== zb) return za - zb
        // De predat: cea mai apropiată predare prima (azi, mâine, …)
        const ra = etapaDosar(a.e) === 'rezervat'
        const rb = etapaDosar(b.e) === 'rezervat'
        if (ra && rb && a.e.start !== b.e.start) return (a.e.start || '9999').localeCompare(b.e.start || '9999')
        return a.i - b.i
      })
      .map((x) => x.d)
  }, [filtrate, filtre.sortare, inCelebrare])

  // Cand se schimba ordinea, cardurile "aluneca" la noul loc in loc sa sara.
  const carduri = useRef<Map<string, HTMLElement>>(new Map())
  const pozitii = useRef<Map<string, { x: number; y: number }>>(new Map())
  useLayoutEffect(() => {
    const noi = new Map<string, { x: number; y: number }>()
    carduri.current.forEach((el, id) => {
      const r = el.getBoundingClientRect()
      noi.set(id, { x: r.left + window.scrollX, y: r.top + window.scrollY })
    })
    noi.forEach((n, id) => {
      const p = pozitii.current.get(id)
      const el = carduri.current.get(id)
      if (p && el && (Math.abs(p.x - n.x) > 1 || Math.abs(p.y - n.y) > 1)) {
        el.animate(
          [{ transform: `translate(${p.x - n.x}px, ${p.y - n.y}px)` }, { transform: 'none' }],
          { duration: 300, easing: 'cubic-bezier(.2,.8,.2,1)' },
        )
      }
    })
    pozitii.current = noi
  })

  function deschideNou() {
    setDosarActiv(null)
    setInitialDraft(null)
    setModalDeschis(true)
  }
  function onDevizScanat(an: AnalizaDeviz) {
    setDosarActiv(null)
    setInitialDraft({ zileDeviz: String(an.total), zileDevizExplicatie: an.explicatie, zileDevizFormula: an.formulaCalcul })
    setModalDeschis(true)
  }
  // Actiunile din bara de jos de pe mobil (App → aici): se executa o singura data pe id, apoi App o sterge —
  // altfel, la revenirea pe Dosare (pagina se monteaza din nou), „Dosar nou” se deschidea iar singur.
  const ultimaActiune = useRef<number | null>(null)
  useEffect(() => {
    if (!actiune || ultimaActiune.current === actiune.id) return
    ultimaActiune.current = actiune.id
    if (actiune.tip === 'nou') deschideNou()
    else onDevizScanat(actiune.an)
    onActiuneFolosita?.()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actiune])

  function deschideEditare(id: string) {
    setInitialDraft(null)
    setDosarActiv(dosare.find((x) => x.id === id) ?? null)
    setModalDeschis(true)
  }
  async function onPatch(id: string, patch: Partial<Dosar>) {
    if (exemple) return
    const d = dosare.find((x) => x.id === id)
    if (d) await salveazaRapid({ ...d, ...patch })
  }
  async function onStatusChange(id: string, status: Dosar['status']) {
    if (exemple) return
    const d = dosare.find((x) => x.id === id)
    if (d) await salveazaRapid({ ...d, status })
  }

  return (
    <div className="mx-auto max-w-[1400px] px-4 py-3 md:px-6 md:py-6">
      {error && (
        <div className="animate-fade-up mb-4 rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
          {error}
        </div>
      )}

      <div>
        <div className="min-w-0 space-y-4">

          <div data-tur="filtre" className="rounded-[20px] border border-border bg-card p-3">
            <FilterBar filtre={filtre} onChange={setFiltre} servicii={servicii} onExport={() => exportDosareXlsx(filtrate)} nrAleMele={remindere(dosare).length} deschisTur={deschisTur === 'filtre'} onDocumenteLipsa={() => setLipsaDeschis(true)} />
          </div>
          <DocumenteLipsa
            open={lipsaDeschis}
            onClose={() => setLipsaDeschis(false)}
            onAlegeDosar={(id) => {
              setFiltre(filtreImplicite)
              mergiLaCardDosar(id)
            }}
          />

          <DeFacutAzi
            dosare={dosare}
            deSunat={deSunat}
            activ={filtre.deFacut}
            onAlege={(deFacut) => setFiltre({ ...filtre, deFacut })}
          />

          <EtapeTabs activ={filtre.status} numar={numaraEtape(dosare, filtre)} onAlege={(status) => setFiltre({ ...filtre, status })} />

          {filtre.doarAmintite && (
            <div className="flex items-center justify-between rounded-xl border border-st-orange/40 bg-st-orange/10 px-3 py-2 text-sm text-st-orange">
              <span>Arăt doar dosarele marcate „Amintește-mi”.</span>
              <Button variant="ghost" size="sm" className="h-7 gap-1 text-st-orange hover:text-st-orange" onClick={() => setFiltre({ ...filtre, doarAmintite: false })}>
                <X className="size-3.5" aria-hidden="true" />
                Arată toate
              </Button>
            </div>
          )}

          {filtre.doarDepasite && (
            <div className="flex items-center justify-between rounded-xl border border-warning/40 bg-warning/10 px-3 py-2 text-sm text-warning">
              <span>Arăt doar dosarele depășite.</span>
              <Button variant="ghost" size="sm" className="h-7 gap-1 text-warning hover:text-warning" onClick={() => setFiltre(filtreImplicite)}>
                <X className="size-3.5" aria-hidden="true" />
                Renunță
              </Button>
            </div>
          )}

          {exemple && (
            <p className="rounded-xl border border-dashed border-border-strong px-3 py-2 text-[12.5px] font-semibold text-tx-2">
              Dosare de exemplu — apar doar în tutorial și dispar când îl închizi.
            </p>
          )}

          {loading ? (
            <div className="grid gap-3 sm:grid-cols-2">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-56 rounded-2xl" />
              ))}
            </div>
          ) : filtrate.length === 0 ? (
            <div data-tur="gol" className="rounded-2xl border border-dashed border-border p-10 text-center text-sm text-muted-foreground">
              Niciun dosar nu corespunde filtrelor curente.
            </div>
          ) : (
            <div data-tur="lista" className="grid auto-rows-fr grid-cols-[repeat(auto-fill,minmax(min(100%,340px),1fr))] gap-3">
              {ordonate.map((d, i) => (
                <div
                  key={d.id}
                  ref={(el) => {
                    if (el) carduri.current.set(d.id, el)
                    else carduri.current.delete(d.id)
                  }}
                  id={`dosar-${d.id}`} data-tur={i === 0 ? 'card' : undefined} className="flex min-w-0 flex-col rounded-[14px]">
                  <DosarCard dosar={d} selectat={panouId === d.id} onStatusChange={onStatusChange} onDeschide={setPanouId} onPatch={onPatch} />
                </div>
              ))}
            </div>
          )}
        </div>

      </div>

      <DocumenteModal
        open={docsId !== null || deschisTur === 'documente'}
        dosar={deschisTur === 'documente' ? exempluTur : (dosare.find((x) => x.id === docsId) ?? null)}
        onClose={() => {
          setDocsId(null)
          revinoLaPanou()
        }}
        onSave={exemple ? faraSalvare : salveazaDosar}
      />

      {exempluTur && (
        <ReminderModal dosar={exempluTur} open={deschisTur === 'reminder'} onClose={() => {}} onPatch={() => {}} />
      )}

      <DosarPanou
        dosar={dosare.find((x) => x.id === panouId) ?? null}
        onClose={() => setPanouId(null)}
        inTur={!!exemple}
        onPatch={onPatch}
        onStatusChange={onStatusChange}
        onEditeaza={(id) => dinPanou(id, deschideEditare)}
        onDocumente={(id) => dinPanou(id, setDocsId)}
      />

      <DosarFormModal
        open={modalDeschis || deschisTur === 'form'}
        dosar={deschisTur === 'form' ? null : dosarActiv}
        initialDraft={deschisTur === 'form' ? draftTur : initialDraft}
        servicii={servicii}
        onClose={() => {
          setModalDeschis(false)
          revinoLaPanou()
        }}
        onSave={exemple ? faraSalvare : salveazaDosar}
        onDelete={stergeDosar}
      />
    </div>
  )
}
