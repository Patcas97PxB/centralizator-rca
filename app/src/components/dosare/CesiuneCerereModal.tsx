import { useEffect, useMemo, useRef, useState } from 'react'
import { Download, FileSearch, FolderOpen, Laptop } from 'lucide-react'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Lista } from '@/components/ui/lista'
import { BTN_PRIMAR, BTN_SECUNDAR, FEREASTRA_MARE, FereastraAntet, FereastraSubsol } from '@/components/ui/fereastra'
import { fisiereLocale, useFolderLocal, type FisierLocal } from '@/lib/folder-local'
import { citesteDocument } from '@/lib/citeste-document'
import { afisAuto, afisDosar } from '@/lib/referinta-wme'
import { HARTI } from '@/lib/cereri/harti'
import {
  cesiuneDinDosar, cnpValid, extrageDinText, hartaPentru, imparteAdresa, parePJ, valori,
  type DateCesiune, type Optiuni,
} from '@/lib/cereri/date'
import type { Dosar } from '@/lib/types'
import { cn } from '@/lib/utils'

// Cesiune de creanță + cerere de despăgubire pentru un dosar (cerut 15.12.2026): datele vin din dosar
// (nr. dosar, nr. auto, marca/model, asigurător, proprietar) și din documentele dosarului de pe laptop
// (NC, talon/CI, împuternicire), citite cu același OCR ca PRELUARE DATE. Utilizatorul verifică, apoi
// descarcă cesiunea (Word, cu antetul Autonom) și cererea (formularul original al asigurătorului).
// Ce se scrie pe ele urmează exemplele completate de utilizator: fără sume, factură, dată și bife de plată.

const RELEVANT = /nc|constat|talon|certificat|inmatricul|buletin|\bci\b|identitate|imputern|procura|delegat|doc|pagubit|onrc|cui/i

function utile(f: FisierLocal) {
  const n = f.nume.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  if (/de semnat/.test(n)) return false
  if (f.chei.some((c) => ['deviz', 'contract', 'pv_predare', 'intrare_iesire', 'cesiune', 'cerere_despagubire', 'doc_vinovat'].includes(c))) return false
  return f.chei.includes('nc') || f.chei.includes('doc_pagubit') || RELEVANT.test(n)
}

type Stare = { text: string; eroare?: boolean } | null

export function CesiuneCerereModal({
  dosar,
  open,
  onClose,
  onPatch,
}: {
  dosar: Dosar
  open: boolean
  onClose: () => void
  onPatch: (patch: Partial<Dosar>) => void
}) {
  const [c, setC] = useState<DateCesiune>(() => cesiuneDinDosar(dosar))
  const [o, setO] = useState<Optiuni>({ sume: false, suma: '', factura: '', data: '' })
  const [stare, setStare] = useState<Stare>(null)
  const [citite, setCitite] = useState<string[]>([])
  const [seFace, setSeFace] = useState<'' | 'cc' | 'cd'>('')
  const inputRef = useRef<HTMLInputElement>(null)
  const folder = useFolderLocal()
  const fisiere = useMemo(() => fisiereLocale(folder, dosar).filter((f) => f.deschide && utile(f)), [folder, dosar])

  useEffect(() => {
    if (!open) return
    setC(cesiuneDinDosar(dosar))
    setO({ sume: false, suma: '', factura: '', data: '' })
    setStare(null)
    setCitite([])
    // doar la deschidere
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const harta = hartaPentru(dosar.asigurator, c.formular)
  const set = (p: Partial<DateCesiune>) => setC((s) => ({ ...s, ...p }))

  /** Completează doar câmpurile goale (ce a scris utilizatorul nu se suprascrie). */
  function completeaza(p: Partial<DateCesiune>) {
    setC((s) => {
      const n = { ...s }
      for (const [k, val] of Object.entries(p) as [keyof DateCesiune, unknown][]) {
        if (val && !n[k]) (n as Record<string, unknown>)[k] = val
      }
      return n
    })
  }

  async function citeste(files: { nume: string; file: () => Promise<File> }[]) {
    if (!files.length) {
      setStare({ text: 'Nu am găsit documente de citit. Alege fișierele de mână.', eroare: true })
      return
    }
    const gasite: string[] = []
    let proprietar = ''
    const cnpuri: string[] = []
    try {
      for (const [i, x] of files.entries()) {
        setStare({ text: `Citesc ${x.nume} (${i + 1} din ${files.length})…` })
        const f = await x.file()
        const r = await citesteDocument([f], (m) => setStare({ text: `${x.nume}: ${m}` }))
        const d = extrageDinText(r.text)
        if (r.extras.proprietar && !proprietar) proprietar = r.extras.proprietar
        cnpuri.push(...d.cnp.filter((k) => !cnpuri.includes(k)))
        const ce: string[] = []
        if (r.extras.proprietar) ce.push('proprietar')
        if (d.cnp.length) ce.push('CNP')
        if (d.cui) ce.push('CUI')
        if (d.j) ce.push('J')
        if (d.dataEveniment) ce.push('data accidentului')
        if (d.imputernicit) ce.push('împuternicit')
        if (d.adresa) ce.push('adresă')
        gasite.push(x.nume + (ce.length ? ': ' + ce.join(', ') : ': nimic util'))
        const adr = d.adresa ? { adresa: d.adresa, ...imparteAdresa(d.adresa) } : {}
        completeaza({ cui: d.cui, j: d.j, dataEveniment: d.dataEveniment, imputernicit: d.imputernicit, ciSerie: d.ciSerie, ciNr: d.ciNr, ...adr })
      }
      setC((s) => {
        const n = { ...s }
        if (!n.nume && proprietar) {
          n.nume = proprietar.toLocaleUpperCase('ro-RO')
          n.tip = parePJ(proprietar) ? 'PJ' : 'PF'
        }
        // primul CNP valid = al păgubitului (PF) sau al împuternicitului (PJ)
        if (cnpuri[0]) {
          if (n.tip === 'PF' && !n.cnp) n.cnp = cnpuri[0]
          if (n.tip === 'PJ' && !n.imputernicitCnp) n.imputernicitCnp = cnpuri[0]
        }
        return n
      })
      setCitite(gasite)
      setStare({ text: 'Gata. Verifică datele înainte de descărcare.' })
    } catch (e) {
      console.error(e)
      setStare({ text: 'Nu am putut citi documentele: ' + (e instanceof Error ? e.message : 'eroare'), eroare: true })
    }
  }

  function salveaza() {
    const { formular, ...rest } = c
    onPatch({ cesiune: { ...rest, ...(formular ? { formular } : {}), nume: c.nume.toLocaleUpperCase('ro-RO'), imputernicit: c.imputernicit.toLocaleUpperCase('ro-RO') } })
  }

  const nrAuto = (dosar.nrAutoPagubit || '').replace(/[^A-Z0-9]/gi, '').toUpperCase()

  async function descarcaCC() {
    setSeFace('cc')
    setStare(null)
    try {
      const g = await import('@/lib/cereri/genereaza')
      const { v } = valori(dosar, c, o)
      g.descarca(await g.cesiuneDocx(c.tip, v), `CC ${nrAuto} - de semnat.docx`)
      salveaza()
    } catch (e) {
      setStare({ text: 'Nu am putut face cesiunea: ' + (e instanceof Error ? e.message : 'eroare'), eroare: true })
    } finally {
      setSeFace('')
    }
  }

  async function descarcaCD() {
    if (!harta) {
      setStare({ text: 'Alege formularul asigurătorului.', eroare: true })
      return
    }
    setSeFace('cd')
    setStare(null)
    try {
      const g = await import('@/lib/cereri/genereaza')
      const { v, tipFormular } = valori(dosar, c, o, harta)
      g.descarca(await g.cererePdf(harta, v, tipFormular), `CD ${nrAuto} - ${harta.nume} - de semnat.pdf`)
      salveaza()
    } catch (e) {
      setStare({ text: 'Nu am putut face cererea: ' + (e instanceof Error ? e.message : 'eroare'), eroare: true })
    } finally {
      setSeFace('')
    }
  }

  const PJ = c.tip === 'PJ'
  const cnpRau = !!c.cnp && !cnpValid(c.cnp)
  const camp = (k: keyof DateCesiune, label: string, extra?: { lat?: boolean; ph?: string; rau?: boolean }) => (
    <div className={cn('grid gap-1', extra?.lat && 'col-span-2')}>
      <Label htmlFor={`cc-${k}`} className="text-xs">{label}</Label>
      <Input
        id={`cc-${k}`}
        value={String(c[k] ?? '')}
        placeholder={extra?.ph}
        aria-invalid={extra?.rau || undefined}
        onChange={(e) => set({ [k]: e.target.value } as Partial<DateCesiune>)}
      />
    </div>
  )

  return (
    <Dialog open={open} onOpenChange={(x) => !x && onClose()}>
      <DialogContent faraInchidereAfara showCloseButton={false} className={cn(FEREASTRA_MARE, 'sm:max-w-[620px]')}>
        <FereastraAntet
          titlu="Cesiune creanță și cerere de despăgubire"
          subtitlu={[afisAuto(dosar.nrAutoPagubit), dosar.marcaModel, dosar.asigurator, afisDosar(dosar) && 'dosar ' + afisDosar(dosar)].filter(Boolean).join(' · ')}
          onClose={onClose}
        />
        <div className="grid gap-5 px-5 py-4">
          {/* Documentele dosarului */}
          <section className="grid gap-2 rounded-xl border border-border bg-surface-2 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[13.5px] font-bold text-foreground">Citește din documentele dosarului</p>
              <div className="flex gap-2">
                {fisiere.length > 0 && (
                  <button
                    type="button"
                    className={BTN_PRIMAR}
                    onClick={() => void citeste(fisiere.map((f) => ({ nume: f.nume, file: f.deschide! })))}
                  >
                    <FileSearch className="size-4" aria-hidden="true" />
                    Citește ({fisiere.length})
                  </button>
                )}
                <button type="button" className={BTN_SECUNDAR} onClick={() => inputRef.current?.click()}>
                  <FolderOpen className="size-4" aria-hidden="true" />
                  Alege fișiere
                </button>
              </div>
            </div>
            {fisiere.length > 0 ? (
              <ul className="grid gap-0.5 text-[12.5px] text-tx-2">
                {fisiere.map((f) => (
                  <li key={f.cale} className="flex items-center gap-1.5 truncate">
                    <Laptop className="size-3.5 shrink-0 text-st-blue" aria-hidden="true" />
                    {f.nume}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[12.5px] text-tx-3">
                În folderul de pe laptop nu am găsit NC, talon, CI sau împuternicire pentru {afisAuto(dosar.nrAutoPagubit) || 'acest dosar'}. Le poți alege de mână.
              </p>
            )}
            {stare && <p className={cn('text-[12.5px]', stare.eroare ? 'font-medium text-destructive' : 'text-tx-2')} role="status">{stare.text}</p>}
            {citite.length > 0 && (
              <ul className="grid gap-0.5 text-[12px] text-tx-3">
                {citite.map((x) => <li key={x}>{x}</li>)}
              </ul>
            )}
            <input
              ref={inputRef}
              type="file"
              multiple
              accept="application/pdf,image/*"
              className="hidden"
              onChange={(e) => {
                const fs = [...(e.target.files ?? [])]
                e.target.value = ''
                void citeste(fs.map((f) => ({ nume: f.name, file: async () => f })))
              }}
            />
          </section>

          {/* Cedentul */}
          <section className="grid gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[13.5px] font-bold text-foreground">Păgubitul (cedentul)</p>
              <div className="inline-flex overflow-hidden rounded-lg border border-border-strong" role="group" aria-label="Tip păgubit">
                {(['PF', 'PJ'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    aria-pressed={c.tip === t}
                    onClick={() => set({ tip: t })}
                    className={cn('h-9 px-3.5 text-[13px] font-bold transition-colors', c.tip === t ? 'bg-primary text-primary-foreground' : 'text-foreground hover:bg-surface-hover')}
                  >
                    {t === 'PF' ? 'Persoană fizică' : 'Firmă'}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-x-3 gap-y-2.5">
              {camp('nume', PJ ? 'Denumirea firmei' : 'Nume și prenume', { lat: true })}
              {PJ ? (
                <>
                  {camp('cui', 'CUI (cu sau fără RO, cum e scris)')}
                  {camp('j', 'Nr. Registrul Comerțului (J)')}
                </>
              ) : (
                <>
                  {camp('cnp', cnpRau ? 'CNP — nu trece verificarea' : 'CNP', { rau: cnpRau })}
                  <div className="grid grid-cols-[5rem_minmax(0,1fr)] gap-2">
                    {camp('ciSerie', 'CI seria')}
                    {camp('ciNr', 'CI nr.')}
                  </div>
                </>
              )}
              {camp('adresa', PJ ? 'Sediul social (rândul întreg)' : 'Domiciliul (rândul întreg)', { lat: true })}
              <details className="col-span-2 text-[12.5px] text-tx-2">
                <summary className="cursor-pointer select-none py-1">Adresa pe rubrici (pentru formularele care o cer așa)</summary>
                <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-2 sm:grid-cols-4">
                  {camp('localitate', 'Localitate')}
                  {camp('strada', 'Stradă')}
                  {camp('nr', 'Nr.')}
                  {camp('bl', 'Bl.')}
                  {camp('sc', 'Sc.')}
                  {camp('et', 'Et.')}
                  {camp('ap', 'Ap.')}
                  {camp('judet', 'Județ / sector')}
                </div>
                <button type="button" className="mt-2 text-[12px] font-semibold text-primary hover:underline" onClick={() => set(imparteAdresa(c.adresa))}>
                  Împarte din rândul întreg
                </button>
              </details>
              {camp('imputernicit', 'Împuternicit (reprezentat prin)')}
              {camp('imputernicitCnp', 'CNP împuternicit')}
              {camp('dataEveniment', 'Data accidentului', { ph: 'zz.ll.aaaa' })}
              {camp('telefon', 'Telefon (opțional)')}
            </div>
          </section>

          {/* Cererea */}
          <section className="grid gap-2.5">
            <p className="text-[13.5px] font-bold text-foreground">Cererea de despăgubire</p>
            <div className="grid gap-1">
              <Label className="text-xs">Formularul asigurătorului</Label>
              <Lista
                aria-label="Formularul asigurătorului"
                value={harta?.id ?? ''}
                onChange={(x) => set({ formular: x })}
                optiuni={HARTI.map((h) => ({ value: h.id, label: h.nume }))}
              />
              {!harta && <p className="text-[12px] text-st-amber-tx">Pentru {dosar.asigurator || 'acest asigurător'} nu am formular — alege-l din listă.</p>}
            </div>
            {PJ && (
              <label className="flex items-start gap-2 text-[13px] text-tx-2">
                <input type="checkbox" className="mt-0.5 size-4" checked={c.caPF || !!harta?.pjCaPF} disabled={!!harta?.pjCaPF} onChange={(e) => set({ caPF: e.target.checked })} />
                <span>
                  Firma apare pe cerere ca persoană fizică: denumirea la „Subsemnatul”, CUI-ul în locul CNP-ului
                  {harta?.pjCaPF && <span className="text-tx-3"> (la {harta.nume} mereu așa)</span>}
                </span>
              </label>
            )}
            <label className="flex items-start gap-2 text-[13px] text-tx-2">
              <input type="checkbox" className="mt-0.5 size-4" checked={o.sume} onChange={(e) => setO((s) => ({ ...s, sume: e.target.checked }))} />
              <span>Scrie și suma, factura și data (în dosarele voastre rămân goale)</span>
            </label>
            {o.sume && (
              <div className="grid grid-cols-3 gap-2">
                <div className="grid gap-1"><Label className="text-xs">Suma (lei)</Label><Input value={o.suma} onChange={(e) => setO((s) => ({ ...s, suma: e.target.value }))} /></div>
                <div className="grid gap-1"><Label className="text-xs">Factura RCA nr.</Label><Input value={o.factura} onChange={(e) => setO((s) => ({ ...s, factura: e.target.value }))} /></div>
                <div className="grid gap-1"><Label className="text-xs">Data</Label><Input value={o.data} placeholder="zz.ll.aaaa" onChange={(e) => setO((s) => ({ ...s, data: e.target.value }))} /></div>
              </div>
            )}
          </section>
        </div>
        <FereastraSubsol className="flex-wrap">
          <button type="button" className={BTN_SECUNDAR} onClick={() => { salveaza(); onClose() }}>
            Salvează și închide
          </button>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={BTN_SECUNDAR} disabled={!!seFace} onClick={() => void descarcaCC()}>
              <Download className="size-4" aria-hidden="true" />
              {seFace === 'cc' ? 'Se face…' : 'Cesiune (.docx)'}
            </button>
            <button type="button" className={BTN_PRIMAR} disabled={!!seFace} onClick={() => void descarcaCD()}>
              <Download className="size-4" aria-hidden="true" />
              {seFace === 'cd' ? 'Se face…' : 'Cerere (.pdf)'}
            </button>
          </div>
        </FereastraSubsol>
      </DialogContent>
    </Dialog>
  )
}
