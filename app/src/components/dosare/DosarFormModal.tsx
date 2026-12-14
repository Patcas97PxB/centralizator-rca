import { useEffect, useState } from 'react'
import { Trash2 } from 'lucide-react'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import {
  Dialog,
  DialogContent,
  } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { KNOWN_INSURERS } from '@/lib/asiguratori'
import { afisAuto, afisDosar, lipsuriReferinta, referintaDosar, tipDosar, tipDosarPropus } from '@/lib/referinta-wme'
import { TipDosarAlegere } from './TipDosarAlegere'
import { imagineMasina } from '@/lib/cars'
import { suggestClasaFromModel, vehicleClasses } from '@/lib/clase-auto'
import { fmtDate, calculRCA, etapaDosar, todayStr } from '@/lib/rca-calc'
import { ConflictSalvare } from '@/lib/dosare-storage'
import { useDosareContext } from '@/contexts/DosareContext'
import { ETAPA_META, dosarGol, type Dosar, type Vehicul } from '@/lib/types'
import { formatCanonic, majuscule } from '@/lib/majuscule'
import { normDosar } from '@/lib/contract-final'
import { PreluareDateSection } from './PreluareDateSection'
import { DevizRecalculeazaButton } from './DevizRecalculeazaButton'
import { ServiceCombobox } from './ServiceCombobox'
import { ContractFinalSection } from './ContractFinalSection'
import { cn } from '@/lib/utils'
import { FEREASTRA_MARE, FereastraAntet, FereastraSubsol, BTN_PRIMAR, BTN_SECUNDAR, BTN_PERICOL } from '@/components/ui/fereastra'
import { CampData } from '@/components/ui/camp-data'

function Sectiune({ children }: { children: string }) {
  return (
    <h3 className="mt-3 flex items-center gap-2.5 text-[13px] font-bold text-tx-2 first:mt-0 sm:col-span-2">
      {children}
      <span className="h-px flex-1 bg-border" aria-hidden="true" />
    </h3>
  )
}

export function DosarFormModal({
  open,
  dosar,
  initialDraft,
  servicii,
  onClose,
  onSave,
  onDelete,
}: {
  open: boolean
  dosar: Dosar | null
  initialDraft?: Partial<Dosar> | null
  servicii: { id: string; nume: string; telefon: string }[]
  onClose: () => void
  onSave: (d: Dosar, forteaza?: boolean) => Promise<unknown>
  onDelete: (id: string) => Promise<void>
}) {
  const [draft, setDraft] = useState<Dosar>(() => dosar ?? dosarGol())
  const [saving, setSaving] = useState(false)
  const [eroare, setEroare] = useState('')
  const [campGresit, setCampGresit] = useState<string | null>(null)
  // „Anulează” / X întreabă înainte să piardă ce s-a scris (data preluării se completează singură, nu contează)
  const [amprentaInitiala, setAmprentaInitiala] = useState('')
  const [confirmRenunt, setConfirmRenunt] = useState(false)
  const amprenta = (d: Dosar) => JSON.stringify({ ...d, end: undefined, endManual: undefined })
  const gresit = (camp: string) => (campGresit === camp ? true : undefined)
  const mesajSub = (camp: string) =>
    campGresit === camp && eroare ? <p className="text-[12px] text-destructive">{eroare}</p> : null
  const [confirmStergere, setConfirmStergere] = useState(false)
  const [conflict, setConflict] = useState<Dosar | null>(null)
  // Alt dosar cu acelasi nr. (normalizat: spatii, cratime, sufixul Hellas) — avertizare, nu blocare.
  const { dosare } = useDosareContext()
  const [duplicat, setDuplicat] = useState<Dosar | null>(null)
  // Data preluare se completeaza automat din calcul (deviz + weekend + 1 zi) cat timp nu a fost
  // scrisa de mana. Se recalculeaza imediat si la un dosar existent cand se schimba zilele din deviz
  // (de mana, din „Calculează zile din deviz" sau dintr-un deviz nou incarcat la PRELUARE DATE).
  const [endAuto, setEndAuto] = useState(true)

  useEffect(() => {
    if (open) {
      // dosar nou: etapa „REZERVAT" (vine din bife), predarea azi
      const d0 = majuscule(dosar ?? { ...dosarGol(), ...initialDraft, id: 'd' + Date.now(), start: todayStr() })
      setDraft(d0)
      setAmprentaInitiala(amprenta(d0))
      setConfirmRenunt(false)
      setEndAuto(!dosar?.end)
      setClasaSugerata(false)
      setEroare('')
      setCampGresit(null)
    }
  }, [open, dosar, initialDraft])

  // orice schimbare în formular stinge marcajul de eroare (se verifică din nou la Salvează)
  useEffect(() => {
    setCampGresit((c) => {
      if (c) setEroare('')
      return null
    })
  }, [draft])

  function set<K extends keyof Dosar>(key: K, value: Dosar[K]) {
    if (key === 'zileDeviz') setEndAuto(true) // zile noi -> data preluarii se recalculeaza
    setDraft((d) => ({ ...d, ...majuscule({ [key]: value } as Partial<Dosar>), ...(key === 'zileDeviz' ? { endManual: false } : {}) }))
  }
  function patch(p: Partial<Dosar>) {
    // zile noi -> data preluarii se recalculeaza; o data de preluare venita din document (PRELUARE DATE) = de mana
    const extra: Partial<Dosar> = 'zileDeviz' in p ? { endManual: false } : 'end' in p ? { endManual: !!p.end } : {}
    if ('zileDeviz' in p) setEndAuto(true)
    else if ('end' in p) setEndAuto(!p.end)
    setDraft((d) => {
      const n = { ...d, ...majuscule(p), ...extra }
      // nr. dosar din PRELUARE DATE direct în formatul referinței WMe („MM/20260256502-R/1” → „20260256502-R”)
      if ('nrDosar' in p || 'asigurator' in p) return formatCanonic(n)
      return n
    })
  }

  // Clasa se sugereaza din marca/model chiar in timp ce scrii; o clasa aleasa de mana nu se mai schimba.
  const [clasaSugerata, setClasaSugerata] = useState(false)
  function onMarcaModelChange(v: string) {
    if (!draft.clasaAuto || clasaSugerata) {
      patch({ marcaModel: v, clasaAuto: suggestClasaFromModel(v) ?? '' })
      setClasaSugerata(true)
    } else set('marcaModel', v)
  }

  function onServiceChange(nume: string) {
    set('service', nume)
    const gasit = servicii.find((s) => s.nume === nume)
    if (gasit) set('telService', gasit.telefon)
  }

  async function salveaza(d: Dosar, forteaza = false) {
    setSaving(true)
    setEroare('')
    try {
      await onSave(d, forteaza)
      onClose()
    } catch (e) {
      if (e instanceof ConflictSalvare) setConflict(d)
      else setEroare(e instanceof Error ? e.message : 'Eroare la salvare.')
    } finally {
      setSaving(false)
    }
  }

  // Eroarea de validare: marcată pe câmp, mesaj sub el și lângă Salvează, câmpul adus în ecran.
  function greseala(camp: string, mesaj: string) {
    setEroare(mesaj)
    setCampGresit(camp)
    requestAnimationFrame(() => {
      const el = document.getElementById(camp)
      el?.scrollIntoView({ block: 'center', behavior: 'smooth' })
      if (camp !== 'fStart' && camp !== 'fEnd') el?.focus({ preventScroll: true })
    })
  }

  async function handleSubmit(fortat = false) {
    if (!draft.nrDosar.trim()) return greseala('fNrDosar', 'Introdu numărul dosarului.')
    if (!draft.asigurator) return greseala('fAsigurator', 'Alege asiguratorul.')
    const zileText = String(draft.zileDeviz ?? '').trim()
    if (zileText !== '') {
      const zile = Number(zileText)
      if (!Number.isInteger(zile) || zile < 0 || zile > 365)
        return greseala('fZileDeviz', 'Zilele din deviz trebuie să fie un număr întreg, între 0 și 365.')
    }
    if (!draft.dte && draft.start && draft.end && draft.end < draft.start)
      return greseala('fEnd', 'Data preluării nu poate fi înaintea predării.')
    if (!fortat) {
      const nr = normDosar(draft.nrDosar)
      const alt = dosare.find((x) => x.id !== draft.id && normDosar(x.nrDosar) === nr)
      if (alt) {
        setDuplicat(alt)
        return
      }
    }
    await salveaza(formatCanonic(majuscule(draft)))
  }

  function cereInchidere() {
    if (amprentaInitiala && amprenta(draft) !== amprentaInitiala) setConfirmRenunt(true)
    else onClose()
  }

  const etapa = ETAPA_META[etapaDosar(draft)]
  const rcaPreview = calculRCA(draft)
  // data calculată din deviz/contract, fără cea scrisă de mână
  const preluareCalculata = draft.dte ? null : calculRCA({ ...draft, endManual: false }).dataPreluare

  useEffect(() => {
    if (open && endAuto && preluareCalculata && preluareCalculata !== draft.end) {
      setDraft((d) => ({ ...d, end: preluareCalculata }))
    }
  }, [open, endAuto, preluareCalculata, draft.end])

  return (
    <Dialog open={open} onOpenChange={(o) => !o && cereInchidere()}>
      <DialogContent
        showCloseButton={false}
        faraInchidereAfara
        className={cn(FEREASTRA_MARE, 'sm:max-w-[760px]')}
      >
        <FereastraAntet titlu={dosar ? 'Editează dosar' : 'Dosar nou'} subtitlu={dosar ? [afisAuto(draft.nrAutoPagubit), afisDosar(draft)].filter(Boolean).join(' · ') : undefined} onClose={cereInchidere} />

        <div className="flex flex-col gap-4 px-5 pb-5 pt-4">
        <PreluareDateSection draft={draft} onPatch={patch} />

        {/* Câmpurile sunt grupate în ordinea pașilor: dosarul, mașina păgubită, mașina de înlocuire, client/service, termen. */}
        <div data-tur="f-campuri" className="grid gap-x-4 gap-y-3.5 sm:grid-cols-2">
          <Sectiune>Dosar</Sectiune>
          <div className="space-y-1.5">
            <Label htmlFor="fNrDosar">Nr. dosar *</Label>
            <Input id="fNrDosar" aria-invalid={gresit('fNrDosar')} value={draft.nrDosar} onChange={(e) => set('nrDosar', e.target.value)} onBlur={() => setDraft((d) => formatCanonic(d))} />
            {mesajSub('fNrDosar')}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="fAsigurator">Asigurator *</Label>
            <Select value={draft.asigurator} onValueChange={(v) => set('asigurator', v)}>
              <SelectTrigger id="fAsigurator" aria-invalid={gresit('fAsigurator')} className="w-full">
                <SelectValue placeholder="Alege asiguratorul" />
              </SelectTrigger>
              <SelectContent>
                {KNOWN_INSURERS.map((a) => (
                  <SelectItem key={a} value={a}>
                    {a}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {mesajSub('fAsigurator')}
          </div>
          <div className="space-y-1.5 sm:col-span-2" data-tur="f-tip">
            <Label>Tip dosar</Label>
            {!draft.tipDosar && (
              <p className="text-[12.5px] text-muted-foreground">
                Propus după nr. dosar — apasă tipul corect ca să confirmi. Dacă nu ești sigur, sună înainte să trimiți la autoînlocuire.
              </p>
            )}
            <TipDosarAlegere ales={draft.tipDosar} propus={tipDosarPropus(draft)} onAlege={(t) => set('tipDosar', t)} />
            {tipDosar(draft) === 'casco_regres' && (
              <div className="grid gap-x-4 gap-y-1.5 pt-1 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="fRegres">Asigurator RCA vinovat (regres)</Label>
                  <Select value={draft.asiguratorRegres || ''} onValueChange={(v) => set('asiguratorRegres', v)}>
                    <SelectTrigger id="fRegres" className="w-full">
                      <SelectValue placeholder="Alege asiguratorul vinovatului" />
                    </SelectTrigger>
                    <SelectContent>
                      {KNOWN_INSURERS.map((a) => (
                        <SelectItem key={a} value={a}>
                          {a}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            )}
            {referintaDosar(draft) && (
              <p className="text-[12.5px] text-muted-foreground">
                Referință WMe: <span className="font-semibold text-foreground">{referintaDosar(draft)}</span>
                {lipsuriReferinta(draft).length > 0 && <span className="text-st-amber-tx"> · lipsește {lipsuriReferinta(draft).join(', ')}</span>}
              </p>
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="fNrRezervare">Nr. rezervare (RBH)</Label>
            <Input id="fNrRezervare" value={draft.nrRezervare} onChange={(e) => set('nrRezervare', e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>Etapă</Label>
            <div
              className="flex h-9 items-center gap-2 rounded-md border border-input px-3 text-[12.5px] font-extrabold"
              style={{ color: etapa.color }}
              title="Se schimbă singură din pașii dosarului (Marchează predat → preluat → Finalizează)"
            >
              <span className="size-2 shrink-0 rounded-full" style={{ background: etapa.color }} />
              {etapa.label}
              <span className="ml-auto truncate text-[11px] font-medium text-muted-foreground">din pașii dosarului</span>
            </div>
          </div>
          <Sectiune>Mașina păgubită</Sectiune>
          <div className="space-y-1.5">
            <Label htmlFor="fNrAutoPagubit">Nr. auto păgubit</Label>
            <Input id="fNrAutoPagubit" value={draft.nrAutoPagubit} onChange={(e) => set('nrAutoPagubit', e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="fMarcaModel">Marcă / model</Label>
            <Input
              id="fMarcaModel"
              value={draft.marcaModel}
              onChange={(e) => onMarcaModelChange(e.target.value)}
            />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="fProprietar">Proprietar auto păgubit</Label>
            <Input
              id="fProprietar"
              value={draft.proprietarPagubit ?? ''}
              placeholder="se citește din NC/PV la Preluare date"
              onChange={(e) => set('proprietarPagubit', e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="fClasaAuto">Clasă auto</Label>
            <Select value={draft.clasaAuto || '__none__'} onValueChange={(v) => {
                setClasaSugerata(false)
                set('clasaAuto', v === '__none__' ? '' : v)
              }}>
              <SelectTrigger id="fClasaAuto" className="w-full">
                <SelectValue placeholder="—" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__none__">—</SelectItem>
                {vehicleClasses().map((vc) => (
                  <SelectItem key={vc.clasa} value={vc.clasa}>
                    {vc.clasa}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="fVehicul">Vehicul</Label>
            <Select value={draft.vehicul} onValueChange={(v) => set('vehicul', v as Vehicul)}>
              <SelectTrigger id="fVehicul" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="deplasabil">Deplasabil</SelectItem>
                <SelectItem value="nedeplasabil">Nedeplasabil</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <Sectiune>Mașina de înlocuire</Sectiune>
          <div className="space-y-1.5">
            <Label htmlFor="fNrAutoInlocuire">Nr. mașină înlocuire</Label>
            <Input id="fNrAutoInlocuire" value={draft.nrAutoInlocuire} onChange={(e) => set('nrAutoInlocuire', e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="fMarcaModelInlocuire">Marcă / model înlocuire</Label>
            <div className="relative">
              <Input
                id="fMarcaModelInlocuire"
                value={draft.marcaModelInlocuire ?? ''}
                onChange={(e) => set('marcaModelInlocuire', e.target.value)}
                className={imagineMasina(draft.marcaModelInlocuire ?? '') ? 'pr-[74px]' : undefined}
              />
              {imagineMasina(draft.marcaModelInlocuire ?? '') && (
                <img
                  src={imagineMasina(draft.marcaModelInlocuire ?? '') ?? undefined}
                  alt={draft.marcaModelInlocuire}
                  className="pointer-events-none absolute right-2 top-1/2 h-[30px] w-[60px] -translate-y-1/2 object-contain drop-shadow-[0_4px_6px_rgba(0,0,0,.6)]"
                />
              )}
            </div>
          </div>
          <Sectiune>Client și service</Sectiune>
          <div className="space-y-1.5 sm:col-span-2 sm:w-[calc(50%-.5rem)]">
            <Label htmlFor="fTelClient">Telefon client</Label>
            <Input id="fTelClient" value={draft.telClient} onChange={(e) => set('telClient', e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="fService">Service</Label>
            <ServiceCombobox id="fService" value={draft.service} servicii={servicii} onChange={onServiceChange} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="fTelService">Telefon service</Label>
            <Input id="fTelService" value={draft.telService} onChange={(e) => set('telService', e.target.value)} />
          </div>
          <Sectiune>Termen</Sectiune>
          <DevizRecalculeazaButton
            onPatch={(p) => {
              setEndAuto(true)
              patch(p)
            }}
            calcul={rcaPreview}
          >
            <div className="flex items-center gap-2">
              <Label htmlFor="fZileDeviz" className="whitespace-nowrap">Zile din deviz</Label>
              <Input id="fZileDeviz" type="number" min={0} step={1} aria-invalid={gresit('fZileDeviz')} value={draft.zileDeviz} onChange={(e) => set('zileDeviz', e.target.value)} className="h-8 w-20" />
            </div>
            {mesajSub('fZileDeviz')}
          </DevizRecalculeazaButton>
          <div className="space-y-1.5">
            <Label htmlFor="fStart">Data predare</Label>
            <CampData id="fStart" value={draft.start} onChange={(v) => setDraft((d) => ({ ...d, start: v }))} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="fEnd">Data preluare</Label>
            <CampData
              id="fEnd"
              value={draft.end}
              onChange={(v) => {
                // scrisă de mână = termenul de pe card; ștearsă = revine la data calculată
                setEndAuto(!v)
                setDraft((d) => ({ ...d, end: v, endManual: !!v }))
              }}
              disabled={draft.dte}
            />
            {mesajSub('fEnd')}
            {draft.endManual && draft.end && preluareCalculata && preluareCalculata !== draft.end && (
              <p className="text-[11.5px] text-tx-3">
                Scrisă de mână · din calcul: {fmtDate(preluareCalculata)} ·{' '}
                <button
                  type="button"
                  className="font-semibold text-accent-tx hover:underline"
                  onClick={() => {
                    setEndAuto(true)
                    setDraft((d) => ({ ...d, end: preluareCalculata, endManual: false }))
                  }}
                >
                  revino la calcul
                </button>
              </p>
            )}
          </div>
          <div className="flex items-center gap-2 sm:col-span-2">
            <Checkbox id="fDte" checked={draft.dte} onCheckedChange={(v) => set('dte', v === true)} />
            <Label htmlFor="fDte" className="font-normal">
              DTE — se calculează de la predare până la oferta de despăgubire
            </Label>
          </div>
          {draft.dte && (
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="fDataOferta">Data ofertei de despăgubire</Label>
              <CampData id="fDataOferta" value={draft.dataOferta} onChange={(v) => set('dataOferta', v)} />
            </div>
          )}
          <Sectiune>Note</Sectiune>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="fNotes" className="sr-only">Note</Label>
            <Textarea id="fNotes" rows={3} value={draft.notes} onChange={(e) => set('notes', e.target.value)} />
          </div>
        </div>

        <div data-tur="f-calcul" className="rounded-xl border border-border bg-muted/40 p-3 text-sm">
          <p className="font-medium text-foreground">
            {rcaPreview.zile != null ? `${rcaPreview.zile} zile decontabile` : 'Termen necunoscut încă'}
            {rcaPreview.dataPreluare && ` — preluare estimată ${rcaPreview.dataPreluare.split('-').reverse().join('.')}`}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">{rcaPreview.formula}</p>
          {rcaPreview.alerta && <p className="mt-1 text-xs text-warning">{rcaPreview.alerta}</p>}
        </div>

        <ContractFinalSection draft={draft} onPatch={patch} />

        </div>

        <FereastraSubsol>
          {dosar ? (
            <button
              type="button"
              onClick={() => setConfirmStergere(true)}
              className={BTN_PERICOL}
            >
              <Trash2 className="size-4" aria-hidden="true" />
              Șterge dosar
            </button>
          ) : (
            <span />
          )}
          <div className="flex items-center gap-2">
            {eroare && (
              <p role="alert" className="max-w-[260px] text-right text-[12.5px] leading-snug text-destructive">
                {eroare}
              </p>
            )}
            <button
              type="button"
              onClick={cereInchidere}
              className={BTN_SECUNDAR}
            >
              Anulează
            </button>
            <button
              type="button"
              onClick={() => handleSubmit()}
              disabled={saving}
              className={BTN_PRIMAR}
            >
              {saving ? 'Se salvează…' : 'Salvează'}
            </button>
          </div>
        </FereastraSubsol>
      </DialogContent>

      <AlertDialog open={!!conflict} onOpenChange={(o) => !o && setConflict(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Dosarul a fost modificat în altă parte</AlertDialogTitle>
            <AlertDialogDescription>
              După ce l-ai deschis, cineva (alt dispozitiv sau altă filă) a salvat o versiune nouă. Dacă salvezi acum, modificările
              acelea se înlocuiesc cu ce ai scris tu — dar rămân în „Recuperare", de unde le poți readuce.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Renunță</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                const d = conflict
                setConflict(null)
                if (d) void salveaza(d, true)
              }}
            >
              Salvează oricum
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirmRenunt} onOpenChange={setConfirmRenunt}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Renunți la modificări?</AlertDialogTitle>
            <AlertDialogDescription>Ce ai scris în acest formular nu se salvează.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Continuă editarea</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              onClick={() => {
                setConfirmRenunt(false)
                onClose()
              }}
            >
              Renunță
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirmStergere} onOpenChange={setConfirmStergere}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Ștergi acest dosar?</AlertDialogTitle>
            <AlertDialogDescription>Dosarul se poate recupera 180 de zile din „Recuperare” (butonul cu ceas din antet).</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Renunță</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              onClick={async () => {
                if (dosar) await onDelete(dosar.id)
                setConfirmStergere(false)
                onClose()
              }}
            >
              Șterge
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!duplicat} onOpenChange={(o) => !o && setDuplicat(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Există deja dosarul {duplicat && afisDosar(duplicat)}</AlertDialogTitle>
            <AlertDialogDescription>
              {[duplicat && afisAuto(duplicat.nrAutoPagubit), duplicat?.asigurator, duplicat && ETAPA_META[etapaDosar(duplicat)].label].filter(Boolean).join(' · ')}
              {' — '}dacă îl salvezi și pe acesta, sumele din Rapoarte se pot dubla. Salvezi totuși?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Anulează</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setDuplicat(null)
                void handleSubmit(true)
              }}
            >
              Salvează oricum
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Dialog>
  )
}
