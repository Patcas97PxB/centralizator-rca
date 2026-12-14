import { afisAuto, afisDosar } from '@/lib/referinta-wme'
import { useEffect, useMemo, useState } from 'react'
import { Check, Minus, Search } from 'lucide-react'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { FEREASTRA_MARE, FereastraAntet, FereastraSubsol, BTN_PRIMAR } from '@/components/ui/fereastra'
import { useDosareContext } from '@/contexts/DosareContext'
import { DOCUMENT_LABELS_NUMARATE, ETICHETE_VECHI, docLabelText, docStatus } from '@/lib/documente'
import { cheiLocale, getEmailCurent, useFolderLocal, type StareFolder } from '@/lib/folder-local'
import { etapaDosar } from '@/lib/rca-calc'
import { corespundeCautarii } from '@/lib/dosare-filter'
import { ConflictSalvare } from '@/lib/dosare-storage'
import { ETAPA_META, type Dosar } from '@/lib/types'
import { hex } from '@/lib/color'
import { cn } from '@/lib/utils'

// „Documente lipsă” (Unelte, 04.12.2026 — cerut: „un buton să caut toate dosarele fără Deviz, să pot
// bifa ce documente lipsesc pe toate dosarele”). Un tabel: rânduri = dosare, coloane = documentele
// numărate; click pe o căsuță = lipsă → bifat ✓ → nu se aplică — → lipsă. Bifa de aici e un document
// fără fișier (doar numele „Bifat manual”), la fel ca o bifă din „Documente” — nu se urcă nimic.

export const NUME_BIFAT_MANUAL = 'Bifat manual'

const SCURT: Record<string, string> = {
  nc: 'NC',
  deviz: 'Deviz',
  doc_pagubit: 'Doc. păgubit',
  doc_vinovat: 'Doc. vinovat',
  amiabila: 'Amiabilă',
  cesiune: 'CC',
  cerere_despagubire: 'CD',
  contract: 'Contract',
  pv_predare: 'PV',
}

/** Ce document lipsește: o cheie din DOCUMENT_LABELS_NUMARATE sau „oricare”. */
type Fara = string
const ORICARE = 'oricare'
type Stare = 'fisier' | 'manual' | 'na' | 'lipsa'

const cheieDoc = (e: string) => ETICHETE_VECHI[e] ?? e

function stareDoc(d: Dosar, key: string, locale: string[]): Stare {
  const docs = Array.isArray(d.documente) ? d.documente : []
  const aleCheii = docs.filter((x) => cheieDoc(x.eticheta) === key)
  if (aleCheii.some((x) => x.nume !== NUME_BIFAT_MANUAL) || locale.includes(key)) return 'fisier'
  if (key === 'contract' && (d.contractFinalIncarcat || d.zileContractFinal)) return 'fisier'
  if (aleCheii.length) return 'manual'
  if (key !== 'contract' && (d.etichetaOptionale ?? []).includes(key)) return 'na'
  return 'lipsa'
}

function urmatoarea(d: Dosar, key: string, s: Stare): Partial<Dosar> | null {
  const docs = Array.isArray(d.documente) ? d.documente : []
  const opt = Array.isArray(d.etichetaOptionale) ? d.etichetaOptionale : []
  if (s === 'lipsa') {
    const nou = { id: 'doc' + Date.now() + Math.random().toString(36).slice(2, 6), nume: NUME_BIFAT_MANUAL, eticheta: key, adaugatDe: getEmailCurent() || undefined }
    return { documente: [...docs, nou], etichetaOptionale: opt.filter((k) => k !== key) }
  }
  if (s === 'manual') {
    const fara = docs.filter((x) => !(cheieDoc(x.eticheta) === key && x.nume === NUME_BIFAT_MANUAL))
    // contractul final nu poate fi „nu se aplică” → înapoi la lipsă
    return key === 'contract' ? { documente: fara } : { documente: fara, etichetaOptionale: [...opt, key] }
  }
  if (s === 'na') return { etichetaOptionale: opt.filter((k) => k !== key) }
  return null
}

function ii_lipseste(d: Dosar, f: StareFolder, fara: Fara): boolean {
  const locale = cheiLocale(f, d)
  return fara === ORICARE ? docStatus(d, locale).missing.length > 0 : stareDoc(d, fara, locale) === 'lipsa'
}

export function DocumenteLipsa({ open, onClose, onAlegeDosar }: { open: boolean; onClose: () => void; onAlegeDosar: (id: string) => void }) {
  const { dosare, salveazaDosar } = useDosareContext()
  const folder = useFolderLocal()
  const [fara, setFara] = useState<Fara>('deviz')
  const [siFinalizate, setSiFinalizate] = useState(false)
  const [cauta, setCauta] = useState('')
  const [eroare, setEroare] = useState('')
  // Rândurile se aleg la deschidere / la schimbarea filtrului și rămân pe loc: altfel un dosar
  // dispărea din listă imediat ce bifai Deviz.
  const [ids, setIds] = useState<string[]>([])
  // ultima versiune a fiecărui dosar schimbat aici (două click-uri repezi pe același dosar)
  const [local, setLocal] = useState<Record<string, Dosar>>({})

  const potrivite = (d: Dosar) => {
    if (!siFinalizate && etapaDosar(d) === 'finalizat') return false
    return ii_lipseste(d, folder, fara)
  }

  useEffect(() => {
    if (!open) {
      setLocal({})
      setEroare('')
      return
    }
    setIds(dosare.filter(potrivite).map((d) => d.id))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, fara, siFinalizate])

  const randuri = useMemo(() => {
    const dupaId = new Map(dosare.map((d) => [d.id, d]))
    return ids
      .map((id) => local[id] ?? dupaId.get(id))
      .filter((d): d is Dosar => !!d && corespundeCautarii(d, cauta))
  }, [ids, dosare, local, cauta])

  // câte dosare ar intra în fiecare filtru acum (numărul de pe butoane)
  const numar = useMemo(() => {
    const vizibile = dosare.filter((d) => siFinalizate || etapaDosar(d) !== 'finalizat')
    const n: Record<string, number> = {}
    for (const k of [ORICARE, ...DOCUMENT_LABELS_NUMARATE]) n[k] = vizibile.filter((d) => ii_lipseste(d, folder, k)).length
    return n
  }, [dosare, folder, siFinalizate])

  function schimba(d: Dosar, key: string, s: Stare) {
    const p = urmatoarea(d, key, s)
    if (!p) return
    const next = { ...d, ...p }
    setLocal((l) => ({ ...l, [d.id]: next }))
    setEroare('')
    salveazaDosar(next).catch((e) =>
      setEroare(
        e instanceof ConflictSalvare
          ? `Dosarul ${afisAuto(d.nrAutoPagubit) || afisDosar(d)} a fost modificat de altcineva între timp — închide fereastra, redeschide-o și refă bifa.`
          : 'Nu s-a putut salva: ' + (e instanceof Error ? e.message : 'eroare necunoscută'),
      ),
    )
  }

  const chip = (on: boolean) =>
    cn(
      'flex h-9 items-center gap-2 whitespace-nowrap rounded-full border px-3.5 text-[13px] font-semibold transition-colors',
      on ? 'border-primary bg-primary/15 text-foreground' : 'border-border bg-card text-tx-2 hover:bg-surface-hover',
    )

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent showCloseButton={false} className={cn(FEREASTRA_MARE, 'sm:max-w-[1040px]')}>
        <FereastraAntet
          titlu="Documente lipsă"
          subtitlu="Alege ce document lipsește și bifează-l pe toate dosarele dintr-un singur loc"
          onClose={onClose}
        />

        <div className="flex flex-col gap-3 px-5 py-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[13px] font-bold text-foreground">Fără:</span>
            {DOCUMENT_LABELS_NUMARATE.map((k) => (
              <button key={k} type="button" aria-pressed={fara === k} onClick={() => setFara(k)} title={'Dosarele fără ' + docLabelText(k)} className={chip(fara === k)}>
                {SCURT[k] ?? k} <b className={cn('font-extrabold tabular-nums', numar[k] ? 'text-foreground' : 'text-tx-3')}>{numar[k]}</b>
              </button>
            ))}
            <button type="button" aria-pressed={fara === ORICARE} onClick={() => setFara(ORICARE)} title="Dosarele cărora le lipsește cel puțin un document" className={chip(fara === ORICARE)}>
              Orice document <b className="font-extrabold tabular-nums text-foreground">{numar[ORICARE]}</b>
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex cursor-pointer items-center gap-2 text-[13px] text-tx-2">
              <input
                type="checkbox"
                checked={siFinalizate}
                onChange={(e) => setSiFinalizate(e.target.checked)}
                className="size-4 accent-[var(--primary)]"
              />
              și finalizate
            </label>
            <div className="relative ml-auto w-full sm:w-56">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-tx-3" aria-hidden="true" />
              <input
                value={cauta}
                onChange={(e) => setCauta(e.target.value)}
                placeholder="Caută nr. auto, dosar…"
                className="h-9 w-full rounded-lg border border-contur-camp bg-surface-2 pl-8 pr-3 text-[13.5px] text-foreground outline-none placeholder:text-tx-3 max-md:text-base"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-tx-3">
            <span>Click pe căsuță: lipsă → bifat → nu se aplică → lipsă.</span>
            <span className="flex items-center gap-1.5"><Casuta stare="fisier" /> fișier (folder / încărcat)</span>
            <span className="flex items-center gap-1.5"><Casuta stare="manual" /> bifat</span>
            <span className="flex items-center gap-1.5"><Casuta stare="na" /> nu se aplică</span>
            <span className="flex items-center gap-1.5"><Casuta stare="lipsa" /> lipsă</span>
          </div>

          {randuri.length === 0 ? (
            <div className="rounded-xl border border-border px-4 py-10 text-center text-[14px] text-tx-2">
              {cauta ? 'Niciun dosar nu se potrivește căutării.' : fara === ORICARE ? 'Niciun dosar cu documente lipsă.' : `Toate dosarele au ${SCURT[fara] ?? fara}.`}
            </div>
          ) : (
            <div className="scroll-fin overflow-x-auto rounded-xl border border-border">
              <table className="w-full min-w-[860px] border-collapse text-[13px]">
                <thead>
                  <tr className="bg-surface-2 text-left text-[11.5px] font-bold uppercase tracking-wide text-tx-3">
                    <th className="sticky left-0 z-[1] bg-surface-2 px-3 py-2.5">Dosar</th>
                    {DOCUMENT_LABELS_NUMARATE.map((k) => (
                      <th key={k} title={docLabelText(k)} className={cn('px-1 py-2.5 text-center', k === fara && 'bg-primary/15 text-foreground')}>
                        {SCURT[k] ?? k}
                      </th>
                    ))}
                    <th className="px-3 py-2.5 text-right">Lipsesc</th>
                  </tr>
                </thead>
                <tbody>
                  {randuri.map((d) => {
                    const locale = cheiLocale(folder, d)
                    const st = docStatus(d, locale)
                    const etapa = ETAPA_META[etapaDosar(d)]
                    return (
                      <tr key={d.id} className="border-t border-border hover:bg-surface-hover/50">
                        <td className="sticky left-0 z-[1] bg-card px-3 py-2">
                          <button
                            type="button"
                            onClick={() => {
                              onClose()
                              onAlegeDosar(d.id)
                            }}
                            title="Mergi la cardul dosarului"
                            className="block text-left"
                          >
                            <span className="flex items-center gap-2">
                              <b className="text-[13.5px] text-foreground hover:underline">{afisAuto(d.nrAutoPagubit) || '—'}</b>
                              <span
                                className="rounded-full px-1.5 py-px text-[10px] font-bold"
                                style={{ color: etapa.color, background: hex(etapa.color, '24') }}
                              >
                                {etapa.label}
                              </span>
                            </span>
                            <span className="block max-w-[220px] truncate text-[11.5px] text-tx-3">
                              {[d.asigurator, afisDosar(d)].filter(Boolean).join(' · ') || 'fără nr. dosar'}
                            </span>
                          </button>
                        </td>
                        {DOCUMENT_LABELS_NUMARATE.map((k) => {
                          const s = stareDoc(d, k, locale)
                          return (
                            <td key={k} className={cn('px-1 py-2 text-center', k === fara && 'bg-primary/[.07]')}>
                              <button
                                type="button"
                                disabled={s === 'fisier'}
                                onClick={() => schimba(d, k, s)}
                                title={`${docLabelText(k)}: ${TEXT[s]}${s === 'fisier' ? '' : ' — click pentru a schimba'}`}
                                aria-label={`${afisAuto(d.nrAutoPagubit)} ${docLabelText(k)}: ${TEXT[s]}`}
                                className="inline-flex size-9 items-center justify-center rounded-lg transition-colors enabled:hover:bg-surface-hover disabled:cursor-default"
                              >
                                <Casuta stare={s} />
                              </button>
                            </td>
                          )
                        })}
                        <td className="px-3 py-2 text-right text-[12.5px] font-bold tabular-nums" style={{ color: st.missing.length ? 'var(--st-amber)' : 'var(--st-green)' }}>
                          {st.missing.length ? st.missing.length : <Check className="ml-auto size-4" strokeWidth={2.6} aria-label="complet" />}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <FereastraSubsol className="gap-3">
          <span className={cn('min-w-0 text-[13px]', eroare ? 'font-bold text-st-red' : 'text-tx-3')}>
            {eroare || `${randuri.length} ${randuri.length === 1 ? 'dosar' : 'dosare'} · bifele se salvează pe loc`}
          </span>
          <button type="button" onClick={onClose} className={cn(BTN_PRIMAR, 'shrink-0')}>
            Gata
          </button>
        </FereastraSubsol>
      </DialogContent>
    </Dialog>
  )
}

const TEXT: Record<Stare, string> = { fisier: 'are fișier', manual: 'bifat', na: 'nu se aplică', lipsa: 'lipsă' }

function Casuta({ stare }: { stare: Stare }) {
  if (stare === 'fisier')
    return (
      <span className="inline-flex size-5 items-center justify-center rounded-md bg-st-green text-white">
        <Check className="size-3.5" strokeWidth={3} aria-hidden="true" />
      </span>
    )
  if (stare === 'manual')
    return (
      <span className="inline-flex size-5 items-center justify-center rounded-md border-2 border-st-green text-st-green">
        <Check className="size-3.5" strokeWidth={3} aria-hidden="true" />
      </span>
    )
  if (stare === 'na')
    return (
      <span className="inline-flex size-5 items-center justify-center rounded-md border border-border text-tx-3">
        <Minus className="size-3.5" aria-hidden="true" />
      </span>
    )
  return <span className="inline-block size-5 rounded-md border-2 border-st-amber/70 bg-st-amber/5" />
}
