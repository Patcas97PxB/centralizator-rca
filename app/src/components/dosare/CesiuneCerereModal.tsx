import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, Copy, Download, ExternalLink, FilePlus2, Loader2, Minus, Plus, RefreshCw, ScanText, Search } from 'lucide-react'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Lista } from '@/components/ui/lista'
import { BTN_PRIMAR, BTN_SECUNDAR, FEREASTRA_MARE, FereastraAntet, FereastraSubsol } from '@/components/ui/fereastra'
import { fisiereLocale, useFolderLocal, type FisierLocal } from '@/lib/folder-local'
import { pdfLibDisponibil, pdfToImageBlobs } from '@/lib/pdf-ocr'
import { afisAuto, afisDosar } from '@/lib/referinta-wme'
import { HARTI } from '@/lib/cereri/harti'
import { cesiuneDinDosar, cnpValid, hartaPentru, valori, type DateCesiune, type Optiuni } from '@/lib/cereri/date'
import { citesteCesiune, completeazaFirma, fisiereDeCitit, useStareCitireCesiune, VERSIUNE_CITIRE } from '@/lib/cereri/fundal'
import { cautaFirma, tineMinteFirma } from '@/lib/cereri/firme'
import { pregatesteOcr, textPagina, textSimplu, type Rand } from '@/lib/cereri/scan-text'
import { StratText } from './StratText'
import type { Dosar } from '@/lib/types'
import { cn } from '@/lib/utils'

// Cesiune de creanță + cerere de despăgubire pentru un dosar (cerut 15.12.2026). Datele vin din dosar și din
// NC/împuternicirea de pe laptop, citite deja în fundal (lib/cereri/fundal.ts) — fereastra doar le arată.
// În dreapta: documentul exact cum iese (formularul original al asigurătorului / cesiunea Autonom), actualizat
// pe loc; la cesiune, un loc gol se poate apăsa ca să ajungi la câmpul lui (cerut: „preview live cu spațiile
// unde se completează”). Fără sume, factură, dată și bife de plată — ca în exemplele utilizatorului.

type Stare = { text: string; eroare?: boolean } | null

/** Câmpul din stânga care completează fiecare loc din cesiune (cele „din dosar” se schimbă din Editează). */
const CAMP_PENTRU: Record<string, string> = {
  cedent_nume: 'nume', cedent_adresa: 'adresa', cedent_cnp: 'cnp', cedent_cui: 'cui', cedent_j: 'j', reprezentant: 'imputernicit',
  suma: 'suma', suma_debit: 'suma', factura_nr: 'factura', data: 'data',
}
/** Câmpul din stânga pentru fiecare loc din cerere (cheile din lib/cereri/harti.ts). */
function campCerere(k: string, PJ: boolean, caPF: boolean): string | null {
  if (/^(dosar_nr|dosar_nr_hdr|nr_auto|marca|model|marca_model|vehicul|vehicul_scurt|bun_avariat|vin|iban|banca|titular)$/.test(k)) return null
  if (/^(suma|suma_litere)$/.test(k)) return 'suma'
  if (k === 'factura_nr') return 'factura'
  if (/^(data|loc_data|azi_)/.test(k)) return 'data'
  if (/^(data_eveniment|ev_)/.test(k)) return 'dataEveniment'
  if (/^(adresa|adr_)/.test(k)) return 'adresa'
  if (k === 'reprezentant') return 'imputernicit'
  if (k === 'ci_serie') return 'ciSerie'
  if (k === 'ci_nr') return 'ciNr'
  if (k === 'telefon' || k === 'email') return 'telefon'
  if (k === 'pagubit' || k === 'firma') return 'nume'
  if (k === 'semnatar' || k === 'nume_clar') return PJ && !caPF ? 'imputernicit' : 'nume'
  if (k === 'cod_semnatar' || k === 'cnp_gp') return PJ ? (caPF && k === 'cod_semnatar' ? 'cui' : 'imputernicitCnp') : 'cnp'
  if (/^(cod|cod_box|cnp|cui)$/.test(k)) return PJ ? 'cui' : 'cnp'
  return null
}
const SCALA = 1.3

// Documentele dosarului afișate în fereastră (varianta aleasă 15.12.2026 în locul citirii automate, care
// nu găsea proprietarul: „trebuie să mut de pe un fișier pe altul”): NC, talon/CI, amiabilă, împuterniciri…
// — fără deviz, contract, PV, CC/CD.
const FARA = ['deviz', 'contract', 'pv_predare', 'intrare_iesire', 'cesiune', 'cerere_despagubire']
const ORDINE = ['nc', 'doc_pagubit', 'amiabila', '', 'doc_vinovat']
function documenteDosar(f: FisierLocal[]): FisierLocal[] {
  const ok = f.filter((x) => x.deschide && !/de semnat/i.test(x.nume) && !x.chei.some((k) => FARA.includes(k)) && /\.(pdf|jpe?g|png|webp|gif|bmp)$/i.test(x.nume))
  const loc = (x: FisierLocal) => {
    const i = ORDINE.findIndex((k) => k && x.chei.includes(k))
    return i === -1 ? 3 : i
  }
  return ok.sort((a, b) => loc(a) - loc(b))
}
function etichetaDoc(x: { nume: string; chei?: string[] }): string {
  const n = x.nume.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  if (x.chei?.includes('nc')) return 'NC'
  if (/talon|certificat.*inmatric/.test(n)) return 'Talon'
  if (/buletin|\bci\b|identitate/.test(n)) return 'CI'
  if (/imputern|procura|delegat/.test(n)) return 'Împuternicire'
  if (x.chei?.includes('amiabila')) return 'Amiabilă'
  if (x.chei?.includes('doc_vinovat')) return 'Vinovat'
  if (x.chei?.includes('doc_pagubit')) return 'Acte păgubit'
  return x.nume.replace(/\.[^.]+$/, '').slice(0, 18)
}

const DIN_DOSAR: Record<string, string> = { debitor: 'asigurătorul', marca: 'marca', model: 'modelul', nr_auto: 'nr. auto', dosar_nr: 'nr. dosar', dosar_nr_hdr: 'nr. dosar', marca_model: 'marca și modelul', vehicul: 'vehiculul', vehicul_scurt: 'vehiculul', bun_avariat: 'bunul avariat', vin: 'seria de șasiu' }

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
  const [seFace, setSeFace] = useState<'' | 'cc' | 'cd'>('')
  const [hartie, setHartie] = useState<'cd' | 'cc'>('cd')
  const [vedere, setVedere] = useState<string>('')
  const [adaugate, setAdaugate] = useState<{ nume: string; file: File }[]>([])
  const [zoom, setZoom] = useState(100)
  const [pagini, setPagini] = useState<Record<string, { urls: string[]; file: File } | 'eroare'>>({})
  const [texte, setTexte] = useState<Record<string, (Rand[] | 'scan' | 'eroare')[]>>({})
  const [editor, setEditor] = useState<{ camp: string; i: number } | null>(null)
  const [ultimCamp, setUltimCamp] = useState('')
  const [selectie, setSelectie] = useState<{ text: string; x: number; y: number } | null>(null)
  const [lista, setLista] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const folder = useFolderLocal()
  const fisiere = useMemo(() => fisiereDeCitit(fisiereLocale(folder, dosar)), [folder, dosar])
  const documente = useMemo(
    () => [
      ...documenteDosar(fisiereLocale(folder, dosar)).map((x) => ({ cheie: 'doc:' + x.cale, nume: x.nume, eticheta: etichetaDoc(x), deschide: x.deschide! })),
      ...adaugate.map((x, i) => ({ cheie: 'ales:' + i, nume: x.nume, eticheta: etichetaDoc(x), deschide: async () => x.file })),
    ],
    [folder, dosar, adaugate],
  )
  const fundal = useStareCitireCesiune(dosar.id)

  async function citeste(f: { nume: string; file: () => Promise<File> }[]) {
    try {
      setStare({ text: 'Citesc documentele…' })
      const r = await citesteCesiune({ ...dosar, cesiune: c }, f, (m) => setStare({ text: 'Citesc ' + m }))
      setC({ ...r.cesiune, citit: VERSIUNE_CITIRE, cititDin: r.din })
      setStare({ text: 'Citit din: ' + r.din.join(', ') })
    } catch (e) {
      setStare({ text: 'Nu am putut citi documentele: ' + (e instanceof Error ? e.message : 'eroare'), eroare: true })
    }
  }

  // La deschidere: ce e în dosar (citit deja în fundal); dacă n-a apucat, se citește acum, singur.
  useEffect(() => {
    if (!open) return
    const start = cesiuneDinDosar(dosar)
    setO({ sume: false, suma: '', factura: '', data: '' })
    setAdaugate([])
    setVedere(documente[0]?.cheie ?? '')
    setHartie('cd')
    setEditor(null)
    pregatesteOcr()
    setStare(start.cititDin?.length ? { text: 'Citit din: ' + start.cititDin.join(', ') } : null)
    void (async () => {
      await completeazaFirma(start)
      setC({ ...start })
      if ((start.citit ?? 0) < VERSIUNE_CITIRE && fisiere.length && fundal?.stare !== 'citeste') {
        await citeste(fisiere.map((x) => ({ nume: x.nume, file: x.deschide! })))
      }
    })()
    // doar la deschidere
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  // când termină citirea din fundal cât e fereastra deschisă
  useEffect(() => {
    if (open && fundal?.stare === 'citit' && dosar.cesiune) {
      setC((s) => ({ ...cesiuneDinDosar(dosar), ...Object.fromEntries(Object.entries(s).filter(([, v]) => v)) }) as DateCesiune)
      setStare({ text: 'Citit din: ' + fundal.din.join(', ') })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fundal?.stare])

  const harta = hartaPentru(dosar.asigurator, c.formular)
  const set = (p: Partial<DateCesiune>) => setC((s) => ({ ...s, ...p }))
  const PJ = c.tip === 'PJ'
  const nrAuto = (dosar.nrAutoPagubit || '').replace(/[^A-Z0-9]/gi, '').toUpperCase()

  function salveaza() {
    const { formular, ...rest } = c
    const nume = c.nume.toLocaleUpperCase('ro-RO')
    onPatch({ cesiune: { ...rest, ...(formular ? { formular } : {}), nume, imputernicit: c.imputernicit.toLocaleUpperCase('ro-RO') } })
    if (PJ) void tineMinteFirma({ nume, cui: c.cui, j: c.j, adresa: c.adresa })
  }

  async function descarca(ce: 'cc' | 'cd') {
    if (ce === 'cd' && !harta) {
      setStare({ text: 'Alege formularul asigurătorului.', eroare: true })
      return
    }
    setSeFace(ce)
    try {
      const g = await import('@/lib/cereri/genereaza')
      if (ce === 'cc') {
        const { v } = valori(dosar, c, o)
        g.descarca(await g.cesiuneDocx(c.tip, v), `CC ${nrAuto} - de semnat.docx`)
      } else {
        const { v, tipFormular } = valori(dosar, c, o, harta)
        g.descarca(await g.cererePdf(harta!, v, tipFormular), `CD ${nrAuto} - ${harta!.nume} - de semnat.pdf`)
      }
      salveaza()
    } catch (e) {
      setStare({ text: 'Nu am putut face documentul: ' + (e instanceof Error ? e.message : 'eroare'), eroare: true })
    } finally {
      setSeFace('')
    }
  }

  // ---------- previzualizarea ----------
  const [imagine, setImagine] = useState('')
  const [pagina, setPagina] = useState<{ w: number; h: number } | null>(null)
  const [nota, setNota] = useState('')
  const [paragrafe, setParagrafe] = useState<string[]>([])
  const [seDeseneaza, setSeDeseneaza] = useState(false)
  useEffect(() => {
    if (!open) return
    let anulat = false
    const t = setTimeout(async () => {
      try {
        const g = await import('@/lib/cereri/genereaza')
        if (hartie === 'cc') {
          const p = await g.cesiuneParagrafe(c.tip)
          if (!anulat) setParagrafe(p)
          return
        }
        if (!harta || !pdfLibDisponibil()) return
        setSeDeseneaza(true)
        const { v, tipFormular } = valori(dosar, c, o, harta)
        const bytes = await g.cererePdf(harta, v, tipFormular)
        const [img] = await pdfToImageBlobs(new File([bytes as BlobPart], 'cerere.pdf', { type: 'application/pdf' }), 1, SCALA)
        if (anulat || !img) return
        setImagine((vechi) => {
          if (vechi) URL.revokeObjectURL(vechi)
          return URL.createObjectURL(img)
        })
      } catch (e) {
        console.warn('previzualizare', e)
      } finally {
        if (!anulat) setSeDeseneaza(false)
      }
    }, 500)
    return () => {
      anulat = true
      clearTimeout(t)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, hartie, c, o, harta?.id])

  // documentul ales: PDF → pagini (max. 6), poză → direct; se țin minte cât e fereastra deschisă
  useEffect(() => {
    const d = documente.find((x) => x.cheie === vedere)
    if (!open || !d || pagini[d.cheie]) return
    let anulat = false
    void (async () => {
      try {
        const f = await d.deschide()
        let urls: string[]
        if (/\.pdf$/i.test(f.name) || f.type === 'application/pdf') {
          if (!pdfLibDisponibil()) throw new Error('pdf.js lipsă')
          urls = (await pdfToImageBlobs(f, 6, 2)).map((b) => URL.createObjectURL(b))
        } else urls = [URL.createObjectURL(f)]
        if (anulat) return
        setPagini((p) => ({ ...p, [d.cheie]: { urls, file: f } }))
        // textul fiecărei pagini (PDF cu text: instant; scanat/poză: OCR), pagină cu pagină — apoi se poate copia
        setTexte((t) => ({ ...t, [d.cheie]: urls.map(() => 'scan') }))
        for (let i = 0; i < urls.length; i++) {
          let r: Rand[] | 'eroare'
          try {
            r = await textPagina(f, i)
          } catch (e) {
            console.warn('scanare', e)
            r = 'eroare'
          }
          setTexte((t) => {
            const a = [...(t[d.cheie] ?? [])]
            a[i] = r
            return { ...t, [d.cheie]: a }
          })
        }
      } catch (e) {
        console.warn('document', e)
        if (!anulat) setPagini((p) => ({ ...p, [d.cheie]: 'eroare' }))
      }
    })()
    return () => {
      anulat = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, vedere, documente])
  useEffect(() => {
    if (open) return
    for (const v of Object.values(pagini)) if (v !== 'eroare') v.urls.forEach((u) => URL.revokeObjectURL(u))
    setPagini({})
    setTexte({})
    setSelectie(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const vCesiune = useMemo(() => valori(dosar, c, o).v, [dosar, c, o])
  const tipFormular = useMemo(() => (harta ? valori(dosar, c, o, harta).tipFormular : c.tip), [dosar, c, o, harta])
  // click pe o rubrică de pe hârtie → căsuța de scris apare chiar acolo
  const mergiLa = (camp: string, i = -1) => {
    setNota('')
    if (['suma', 'factura', 'data'].includes(camp) && !o.sume) setO((s) => ({ ...s, sume: true }))
    setUltimCamp(camp)
    setEditor({ camp, i })
  }

  // ---------- CUI și J pentru firme ----------
  // 1) firmele știute (leasing-uri + ce a scris cineva din echipă); 2) altfel: căutarea pe internet într-o filă nouă
  //    și textul paginii firmei lipit aici → CUI, J, sediu (se țin minte pentru data viitoare).
  const [firmaCautare, setFirmaCautare] = useState<'' | 'negasit' | 'gasit'>('')
  const [textFirma, setTextFirma] = useState('')
  async function cautaCuiJ() {
    const f = await cautaFirma(c.nume)
    if (f && f.cui && f.j) {
      // sediul social al firmei (ONRC) înlocuiește adresa citită din NC
      setC((s) => ({ ...s, cui: f.cui || s.cui, j: f.j || s.j, adresa: f.adresa || s.adresa }))
      setFirmaCautare('gasit')
    } else setFirmaCautare('negasit')
  }
  function extrageDinTextFirma() {
    const t = textFirma.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    const cui = t.match(/\b(?:CUI|C\.U\.I\.|CIF|cod (?:unic de inregistrare|fiscal))\s*[:.]?\s*((?:RO\s?)?\d{2,10})\b/i)
    const j = t.match(/\bJ\s?\d{13}\b/) || t.match(/\bJ\s?\d{1,2}\s?\/\s?\d{1,7}\s?\/\s?\d{4}\b/)
    const sediu = textFirma.match(/(?:Sediu(?:l)?(?: social)?|Adres[aă](?: sediu)?)\s*[:.]?\s*([^\n]{8,160})/i)
    if (!c.nume.trim()) {
      const den = textFirma.match(/Denumire\s*[:.]?\s*([^\n]{3,120})/i)
      if (den) setC((s) => ({ ...s, nume: den[1].trim().toLocaleUpperCase('ro-RO') }))
    }
    const n = {
      cui: cui ? cui[1].replace(/\s/g, '').toUpperCase() : '',
      j: j ? j[0].replace(/\s/g, '').toUpperCase() : '',
      adresa: sediu ? sediu[1].trim() : '',
    }
    if (!n.cui && !n.j) {
      setNota('Nu am găsit CUI sau J în textul lipit.')
      return
    }
    setC((s) => ({ ...s, cui: n.cui || s.cui, j: n.j || s.j, adresa: n.adresa || s.adresa }))
    void tineMinteFirma({ nume: c.nume.toLocaleUpperCase('ro-RO'), ...n })
    setTextFirma('')
    setFirmaCautare('gasit')
  }

  const cnpRau = !!c.cnp && !cnpValid(c.cnp)
  // la firme, după ce s-a scris denumirea: CUI/J/sediul din firmele știute
  const cautaDupaNume = () => {
    if (!PJ) return
    const n = { ...c }
    void completeazaFirma(n).then(() => setC((s) => ({ ...s, cui: s.cui || n.cui, j: s.j || n.j, adresa: s.adresa || n.adresa })))
  }
  const camp = (k: keyof DateCesiune, label: string, extra?: { lat?: boolean; ph?: string; rau?: boolean }) => (
    <div className={cn('grid gap-1', extra?.lat && 'col-span-2')}>
      <Label htmlFor={`cc-${k}`} className="text-xs">{label}</Label>
      <Input
        id={`cc-${k}`}
        value={String(c[k] ?? '')}
        placeholder={extra?.ph}
        aria-invalid={extra?.rau || undefined}
        onBlur={k === 'nume' ? cautaDupaNume : undefined}
        onChange={(e) =>
          set(k === 'adresa' ? { adresa: e.target.value, localitate: '', strada: '', nr: '', bl: '', sc: '', et: '', ap: '', judet: '' } : ({ [k]: e.target.value } as Partial<DateCesiune>))
        }
      />
    </div>
  )

  // ---------- rubricile de pe hârtie ----------
  const ETICHETA: Record<string, string> = {
    nume: PJ ? 'Denumirea firmei' : 'Nume și prenume', cnp: 'CNP', cui: 'CUI', j: 'Nr. Reg. Com.', adresa: PJ ? 'Sediul' : 'Domiciliul',
    ciSerie: 'CI seria', ciNr: 'CI nr.', imputernicit: 'Împuternicit', imputernicitCnp: 'CNP împuternicit',
    dataEveniment: 'Data accidentului', telefon: 'Telefon', suma: 'Suma', factura: 'Factura', data: 'Data',
  }
  const valoare = (k: string) => (['suma', 'factura', 'data'].includes(k) ? o[k as 'suma'] : String(c[k as keyof DateCesiune] ?? ''))
  const scrie = (k: string, val: string) => {
    if (['suma', 'factura', 'data'].includes(k)) setO((s) => ({ ...s, [k]: val }))
    else if (k === 'adresa') set({ adresa: val, localitate: '', strada: '', nr: '', bl: '', sc: '', et: '', ap: '', judet: '' })
    else set({ [k]: val } as Partial<DateCesiune>)
  }
  /** Căsuța de scris pusă direct pe rubrica apăsată (nu e componentă: ar pierde focusul la fiecare literă). */
  const casuta = (cls: string, style?: React.CSSProperties) =>
    editor && (
      <input
        autoFocus
        aria-label={ETICHETA[editor.camp] ?? editor.camp}
        placeholder={ETICHETA[editor.camp] ?? editor.camp}
        value={valoare(editor.camp)}
        onChange={(e) => scrie(editor.camp, e.target.value)}
        onBlur={() => {
          if (editor.camp === 'nume') cautaDupaNume()
          setEditor(null)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === 'Escape') {
            e.preventDefault()
            e.currentTarget.blur()
          }
        }}
        className={cn('rounded-[3px] border-2 border-primary bg-white px-1 font-sans text-[13px] font-semibold text-neutral-900 shadow-lg outline-none', cls)}
        style={style}
      />
    )

  // ---------- textul selectat din documente ----------
  const dreaptaRef = useRef<HTMLDivElement>(null)
  function laSelectie(e: React.MouseEvent) {
    const x = e.clientX
    const y = e.clientY
    setTimeout(() => {
      const sel = window.getSelection()
      const t = sel?.toString().replace(/[ \t]+/g, ' ').trim() ?? ''
      const box = dreaptaRef.current?.getBoundingClientRect()
      if (!t || !box || !sel?.anchorNode || !dreaptaRef.current?.contains(sel.anchorNode)) return setSelectie(null)
      setSelectie({ text: t, x: Math.min(x - box.left, box.width - 300), y: y - box.top + 14 })
    }, 0)
  }
  async function copiaza(t: string) {
    try {
      await navigator.clipboard.writeText(t)
      setNota('Copiat: ' + t.slice(0, 60))
    } catch {
      setNota('Copiază cu Ctrl+C.')
    }
  }
  function puneIn(k: string, t: string) {
    let v = t.replace(/\s*\n\s*/g, ' ').replace(/\s+/g, ' ').trim()
    if (k === 'cnp' || k === 'imputernicitCnp') v = v.match(/\d{13}/)?.[0] ?? v.replace(/\D/g, '')
    scrie(k, v)
    setUltimCamp(k)
    setSelectie(null)
    window.getSelection()?.removeAllRanges()
    setNota(`Pus la „${ETICHETA[k]}”.`)
  }
  const campuriRapide = [...new Set([ultimCamp, 'nume', PJ ? 'cui' : 'cnp', 'adresa', 'dataEveniment', PJ ? 'j' : 'imputernicit'].filter(Boolean))]

  const docAles = documente.find((x) => x.cheie === vedere)
  const paginiDoc = docAles ? pagini[docAles.cheie] : undefined
  const texteDoc = docAles ? texte[docAles.cheie] : undefined
  const seScaneaza = texteDoc?.findIndex((x) => x === 'scan') ?? -1

  return (
    <Dialog open={open} onOpenChange={(x) => !x && onClose()}>
      <DialogContent faraInchidereAfara showCloseButton={false} className={cn(FEREASTRA_MARE, 'max-h-[96vh] sm:max-w-[1500px]')}>
        <FereastraAntet
          titlu="Cesiune creanță și cerere de despăgubire"
          subtitlu={[afisAuto(dosar.nrAutoPagubit), dosar.marcaModel, dosar.asigurator, afisDosar(dosar) && 'dosar ' + afisDosar(dosar)].filter(Boolean).join(' · ')}
          onClose={() => {
            salveaza()
            onClose()
          }}
        />
        <div className="grid gap-4 px-4 py-3 lg:grid-cols-2">
          {/* ===== Stânga: hârtia care se completează ===== */}
          <div className="grid min-w-0 content-start gap-2 lg:max-h-[calc(96vh-150px)] lg:overflow-y-auto lg:pr-1">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex overflow-hidden rounded-lg border border-border-strong" role="tablist" aria-label="Documentul completat">
                {([['cd', 'Cerere' + (harta ? ' · ' + harta.nume : '')], ['cc', 'Cesiune']] as const).map(([k, et]) => (
                  <button
                    key={k}
                    type="button"
                    role="tab"
                    aria-selected={hartie === k}
                    onClick={() => setHartie(k)}
                    className={cn('h-9 px-3.5 text-[13px] font-bold transition-colors', hartie === k ? 'bg-primary text-primary-foreground' : 'text-foreground hover:bg-surface-hover')}
                  >
                    {et}
                  </button>
                ))}
              </div>
              <div className="inline-flex overflow-hidden rounded-lg border border-border-strong" role="group" aria-label="Tip păgubit">
                {(['PF', 'PJ'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    aria-pressed={c.tip === t}
                    onClick={() => {
                      const n = { ...c, tip: t }
                      setC(n)
                      if (t === 'PJ') void completeazaFirma(n).then(() => setC({ ...n }))
                    }}
                    className={cn('h-9 px-3 text-[13px] font-bold transition-colors', c.tip === t ? 'bg-st-blue text-white' : 'text-foreground hover:bg-surface-hover')}
                  >
                    {t === 'PF' ? 'Persoană fizică' : 'Firmă'}
                  </button>
                ))}
              </div>
              {PJ && (
                <button type="button" className={cn(BTN_SECUNDAR, 'h-9')} disabled={!c.nume.trim()} onClick={() => void cautaCuiJ()}>
                  <Search className="size-4" aria-hidden="true" />
                  Preluare date
                </button>
              )}
              {seDeseneaza && <Loader2 className="size-4 animate-spin text-tx-3" aria-label="Se actualizează" />}
            </div>
            {hartie === 'cd' && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[12.5px] text-tx-2">
                <span className="inline-flex items-center gap-2">
                  Formular:
                  <span className="w-48"><Lista aria-label="Formularul cererii" value={harta?.id ?? ''} onChange={(x) => set({ formular: x })} optiuni={HARTI.map((h) => ({ value: h.id, label: h.nume }))} /></span>
                </span>
                {PJ && (
                  <label className="inline-flex items-center gap-1.5" title="Denumirea la „Subsemnatul”, CUI-ul în locul CNP-ului">
                    <input type="checkbox" className="size-4" checked={c.caPF || !!harta?.pjCaPF} disabled={!!harta?.pjCaPF} onChange={(e) => set({ caPF: e.target.checked })} />
                    Firma ca persoană fizică{harta?.pjCaPF ? ' (la ' + harta.nume + ' mereu)' : ''}
                  </label>
                )}
                <label className="inline-flex items-center gap-1.5">
                  <input type="checkbox" className="size-4" checked={o.sume} onChange={(e) => setO((s) => ({ ...s, sume: e.target.checked }))} />
                  Scrie și suma, factura, data
                </label>
              </div>
            )}
            {PJ && firmaCautare === 'gasit' && <p className="text-[12.5px] text-st-green-tx">CUI, J și sediul completate.</p>}
            {PJ && firmaCautare === 'negasit' && (
              <div className="grid gap-2 rounded-lg border border-border bg-surface-2 p-3 text-[12.5px] text-tx-2">
                <p>
                  Firma nu e încă știută. Deschide-o pe banicurati.ro{c.cui.replace(/\D/g, '') ? '' : ' (caută „' + c.nume + '”)'}, copiază pagina firmei (Ctrl+A, Ctrl+C) și lipește-o aici — se completează și se țin minte pentru toată echipa.
                </p>
                <a
                  href={c.cui.replace(/\D/g, '') ? 'https://banicurati.ro/firma/' + c.cui.replace(/\D/g, '') : 'https://banicurati.ro/verificare-firma'}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex w-fit items-center gap-1 font-semibold text-primary hover:underline"
                >
                  <ExternalLink className="size-3.5" aria-hidden="true" />
                  Deschide banicurati.ro
                </a>
                <textarea
                  value={textFirma}
                  onChange={(e) => setTextFirma(e.target.value)}
                  placeholder="Lipește aici textul paginii firmei"
                  className="min-h-20 w-full rounded-md border border-contur-camp bg-card px-2.5 py-2 text-[13px] text-foreground"
                />
                <button type="button" className={cn(BTN_PRIMAR, 'w-fit')} disabled={!textFirma.trim()} onClick={extrageDinTextFirma}>
                  Preia CUI, J și sediul
                </button>
              </div>
            )}
            <p className="text-[12px] text-tx-3">{nota || 'Click pe o rubrică de pe hârtie și scrie direct acolo (sau Ctrl+V).'}</p>

            <div className="overflow-hidden rounded-lg border border-border bg-white">
              {hartie === 'cd' ? (
                imagine ? (
                  <div className="relative">
                    <img
                      src={imagine}
                      alt={'Cererea ' + (harta?.nume ?? '') + ' completată'}
                      className="block w-full select-none"
                      draggable={false}
                      onLoad={(e) => setPagina({ w: e.currentTarget.naturalWidth / SCALA, h: e.currentTarget.naturalHeight / SCALA })}
                    />
                    {pagina &&
                      harta?.campuri.map((k, i) => {
                        const cheie = k.t ?? k.b
                        if (!cheie || (k.only && k.only !== tipFormular)) return null
                        if (/^(suma|suma_litere|factura_nr)$/.test(cheie) && !o.sume) return null
                        const camp = campCerere(cheie, PJ, c.caPF || !!harta.pjCaPF)
                        const lat = k.b ? k.step! * k.n! : (k.w ?? 80)
                        const inalt = (k.s ?? 10) + 6
                        const loc = {
                          left: (k.x! / pagina.w) * 100 + '%',
                          top: ((k.y! - inalt + 3) / pagina.h) * 100 + '%',
                          width: (lat / pagina.w) * 100 + '%',
                          height: (inalt / pagina.h) * 100 + '%',
                        }
                        if (editor && editor.i === i) return <div key={i} className="absolute z-10" style={{ ...loc, minWidth: 240 }}>{casuta('h-full w-full min-h-7')}</div>
                        const gol = camp ? !valoare(camp).trim() : false
                        return (
                          <button
                            key={i}
                            type="button"
                            title={camp ? (ETICHETA[camp] ?? camp) + ' — click și scrie' : 'Vine din dosar — se schimbă din Editează'}
                            onClick={() => (camp ? mergiLa(camp, i) : setNota('„' + (DIN_DOSAR[cheie] ?? cheie.replace(/_/g, ' ')) + '” vine din dosar — se schimbă din Editează.'))}
                            className={cn(
                              'absolute rounded-[3px] outline-none ring-primary/70 transition-colors hover:bg-primary/15 hover:ring-2 focus-visible:ring-2',
                              camp && gol && 'bg-amber-300/25 ring-1 ring-amber-500/60',
                              camp && camp === ultimCamp && 'ring-2 ring-primary/60',
                            )}
                            style={loc}
                          />
                        )
                      })}
                  </div>
                ) : (
                  <p className="p-6 text-[13px] text-neutral-600">{harta ? (pdfLibDisponibil() ? 'Se pregătește formularul…' : 'Previzualizarea nu e disponibilă aici; descărcarea merge.') : 'Alege formularul asigurătorului.'}</p>
                )
              ) : (
                <div className="px-8 py-7 font-serif text-[13px] leading-relaxed text-neutral-900">
                  {paragrafe.map((p, i) =>
                    i === 0 ? (
                      <h3 key={i} className="mb-3 text-center text-[15px] font-bold">{p}</h3>
                    ) : (
                      <p key={i} className="mb-2 text-justify">
                        {p.split(/(\{\w+\})/).map((b, j) => {
                          const m = b.match(/^\{(\w+)\}$/)
                          if (!m) return <span key={j}>{b}</span>
                          const camp = CAMP_PENTRU[m[1]]
                          const idx = i * 1000 + j
                          if (editor && editor.i === idx) return <span key={j} className="inline-block align-middle">{casuta('h-7 w-64')}</span>
                          const val = String(vCesiune[m[1]] ?? '').trim()
                          const sume = ['suma', 'suma_debit', 'factura_nr', 'data'].includes(m[1])
                          if (!camp)
                            return val ? (
                              <mark key={j} className="rounded-sm bg-neutral-100 px-0.5 font-semibold text-neutral-900" title="Din dosar — se schimbă din Editează">{val}</mark>
                            ) : (
                              <span key={j} className="text-red-700">…… {DIN_DOSAR[m[1]] ?? m[1]}</span>
                            )
                          return (
                            <button
                              key={j}
                              type="button"
                              onClick={() => mergiLa(camp, idx)}
                              title={(ETICHETA[camp] ?? camp) + ' — click și scrie'}
                              className={cn(
                                'rounded-sm px-0.5 text-left',
                                val ? 'bg-emerald-100 font-semibold text-emerald-900 hover:ring-2 hover:ring-primary/50' : sume ? 'text-neutral-400 hover:bg-neutral-100' : 'bg-amber-100 text-amber-900 underline decoration-dotted hover:ring-2 hover:ring-primary/50',
                              )}
                            >
                              {val || '…… ' + (sume ? '' : ETICHETA[camp] ?? camp)}
                            </button>
                          )
                        })}
                      </p>
                    ),
                  )}
                </div>
              )}
            </div>

            {/* toate câmpurile ca listă (și cele care nu apar pe formularul ales) */}
            <button type="button" className="inline-flex w-fit items-center gap-1 text-[12.5px] font-semibold text-tx-2 hover:text-foreground" aria-expanded={lista} onClick={() => setLista((x) => !x)}>
              <ChevronDown className={cn('size-4 transition-transform', lista && 'rotate-180')} aria-hidden="true" />
              Toate câmpurile, ca listă
            </button>
            {lista && (
              <div className="grid grid-cols-2 gap-x-3 gap-y-2.5 rounded-lg border border-border p-3">
                {camp('nume', ETICHETA.nume, { lat: true })}
                {PJ ? (
                  <>
                    {camp('cui', 'CUI (cum e scris, cu/fără RO)')}
                    {camp('j', 'Nr. Registrul Comerțului')}
                  </>
                ) : (
                  <>
                    {camp('cnp', cnpRau ? 'CNP — nu trece verificarea' : 'CNP', { rau: cnpRau })}
                    <div className="grid grid-cols-[4.5rem_minmax(0,1fr)] gap-2">
                      {camp('ciSerie', 'CI seria')}
                      {camp('ciNr', 'CI nr.')}
                    </div>
                  </>
                )}
                {camp('adresa', ETICHETA.adresa, { lat: true })}
                {camp('imputernicit', 'Împuternicit (reprezentat prin)')}
                {camp('imputernicitCnp', 'CNP împuternicit')}
                {camp('dataEveniment', 'Data accidentului', { ph: 'zz.ll.aaaa' })}
                {camp('telefon', 'Telefon (opțional)')}
                {o.sume && (
                  <>
                    <div className="grid gap-1"><Label htmlFor="cc-suma" className="text-xs">Suma (lei)</Label><Input id="cc-suma" value={o.suma} onChange={(e) => setO((s) => ({ ...s, suma: e.target.value }))} /></div>
                    <div className="grid gap-1"><Label htmlFor="cc-factura" className="text-xs">Factura RCA nr.</Label><Input id="cc-factura" value={o.factura} onChange={(e) => setO((s) => ({ ...s, factura: e.target.value }))} /></div>
                    <div className="grid gap-1"><Label htmlFor="cc-data" className="text-xs">Data</Label><Input id="cc-data" value={o.data} placeholder="zz.ll.aaaa" onChange={(e) => setO((s) => ({ ...s, data: e.target.value }))} /></div>
                  </>
                )}
              </div>
            )}
          </div>

          {/* ===== Dreapta: documentele dosarului, scanate — selectezi textul și dai copy ===== */}
          <div ref={dreaptaRef} className="relative grid min-w-0 content-start gap-2 lg:max-h-[calc(96vh-150px)] lg:overflow-y-auto">
            <div className="flex flex-wrap items-center gap-2">
              {documente.length > 0 && (
                <div className="inline-flex flex-wrap overflow-hidden rounded-lg border border-border-strong" role="tablist" aria-label="Documentele dosarului">
                  {documente.map((d) => (
                    <button
                      key={d.cheie}
                      type="button"
                      role="tab"
                      title={d.nume}
                      aria-selected={vedere === d.cheie}
                      onClick={() => {
                        setVedere(d.cheie)
                        setSelectie(null)
                      }}
                      className={cn('h-9 px-3 text-[13px] font-bold transition-colors', vedere === d.cheie ? 'bg-st-blue text-white' : 'text-foreground hover:bg-surface-hover')}
                    >
                      {d.eticheta}
                    </button>
                  ))}
                </div>
              )}
              <button type="button" className="inline-flex h-9 items-center gap-1 rounded-lg border border-dashed border-border-strong px-2.5 text-[12.5px] font-semibold text-tx-2 hover:bg-surface-hover" onClick={() => inputRef.current?.click()}>
                <FilePlus2 className="size-3.5" aria-hidden="true" />
                Adaugă
              </button>
              <input
                ref={inputRef}
                type="file"
                multiple
                accept="application/pdf,image/*"
                className="hidden"
                onChange={(e) => {
                  const fs = [...(e.target.files ?? [])]
                  e.target.value = ''
                  if (!fs.length) return
                  setAdaugate((a) => [...a, ...fs.map((f) => ({ nume: f.name, file: f }))])
                  setVedere('ales:' + adaugate.length)
                }}
              />
              {docAles && (
                <span className="ml-auto inline-flex items-center gap-1">
                  <button type="button" aria-label="Micșorează" className="flex size-8 items-center justify-center rounded-md border border-border-strong hover:bg-surface-hover" onClick={() => setZoom((z) => Math.max(60, z - 20))}><Minus className="size-4" /></button>
                  <span className="w-11 text-center text-[12px] tabular-nums text-tx-2">{zoom}%</span>
                  <button type="button" aria-label="Mărește" className="flex size-8 items-center justify-center rounded-md border border-border-strong hover:bg-surface-hover" onClick={() => setZoom((z) => Math.min(300, z + 20))}><Plus className="size-4" /></button>
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-tx-3">
              {docAles && paginiDoc && paginiDoc !== 'eroare' && (
                seScaneaza >= 0 ? (
                  <span className="inline-flex items-center gap-1.5 text-tx-2">
                    <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                    Se scanează textul{paginiDoc.urls.length > 1 ? ` — pagina ${seScaneaza + 1} din ${paginiDoc.urls.length}` : ''}…
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-st-green-tx">
                    <ScanText className="size-3.5" aria-hidden="true" />
                    Text scanat — selectează cu mouse-ul și Ctrl+C
                  </span>
                )
              )}
              {fundal?.stare === 'citeste' && <span className="inline-flex items-center gap-1"><Loader2 className="size-3 animate-spin" />Se citește în fundal: {fundal.fisier}</span>}
              {stare?.eroare && <span className="text-destructive">{stare.text}</span>}
              {fisiere.length > 0 && (
                <button type="button" className="inline-flex items-center gap-1 font-semibold text-primary hover:underline" onClick={() => void citeste(fisiere.map((x) => ({ nume: x.nume, file: x.deschide! })))}>
                  <RefreshCw className="size-3" aria-hidden="true" />Completează automat din NC
                </button>
              )}
              {texteDoc && seScaneaza < 0 && texteDoc.some(Array.isArray) && (
                <button type="button" className="inline-flex items-center gap-1 font-semibold text-primary hover:underline" onClick={() => void copiaza(texteDoc.filter(Array.isArray).map((r) => textSimplu(r as Rand[])).join('\n\n'))}>
                  <Copy className="size-3" aria-hidden="true" />Copiază tot textul
                </button>
              )}
            </div>
            {documente.length === 0 && <p className="text-[12.5px] text-tx-3">Nu văd documentele dosarului pe laptop (NC, talon, CI). Adaugă-le cu „Adaugă”.</p>}
            {docAles && (
              <div className="overflow-auto rounded-lg border border-border bg-white" onMouseUp={laSelectie}>
                {paginiDoc === 'eroare' ? (
                  <p className="p-6 text-[13px] text-red-700">Nu am putut deschide {docAles.nume}.</p>
                ) : !paginiDoc ? (
                  <p className="flex items-center gap-2 p-6 text-[13px] text-neutral-600"><Loader2 className="size-4 animate-spin" />Se deschide {docAles.nume}…</p>
                ) : (
                  <div style={{ width: zoom + '%' }}>
                    {paginiDoc.urls.map((u, i) => {
                      const t = texteDoc?.[i]
                      return (
                        <div key={i} className="relative border-b border-neutral-200">
                          <img src={u} alt={docAles.nume + ' pagina ' + (i + 1)} className="block w-full select-none" draggable={false} />
                          {Array.isArray(t) && <StratText randuri={t} />}
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            )}
            {selectie && (
              <div
                className="absolute z-20 grid w-[300px] gap-1.5 rounded-lg border border-border-strong bg-card p-2 shadow-xl"
                style={{ left: Math.max(0, selectie.x), top: selectie.y }}
                onMouseDown={(e) => e.preventDefault()}
              >
                <p className="line-clamp-2 text-[12.5px] font-semibold text-foreground">„{selectie.text}”</p>
                <div className="flex flex-wrap gap-1">
                  <button type="button" className="inline-flex h-7 items-center gap-1 rounded-md bg-primary px-2 text-[12px] font-bold text-primary-foreground" onClick={() => void copiaza(selectie.text).then(() => setSelectie(null))}>
                    <Copy className="size-3" aria-hidden="true" />Copiază
                  </button>
                  {campuriRapide.map((k) => (
                    <button key={k} type="button" className="h-7 rounded-md border border-border-strong px-2 text-[12px] font-semibold text-foreground hover:bg-surface-hover" onClick={() => puneIn(k, selectie.text)}>
                      → {ETICHETA[k] ?? k}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
        <FereastraSubsol className="flex-wrap">
          <button
            type="button"
            className={BTN_SECUNDAR}
            onClick={() => {
              salveaza()
              onClose()
            }}
          >
            Salvează și închide
          </button>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={BTN_SECUNDAR} disabled={!!seFace} onClick={() => void descarca('cc')}>
              <Download className="size-4" aria-hidden="true" />
              {seFace === 'cc' ? 'Se face…' : 'Cesiune (.docx)'}
            </button>
            <button type="button" className={BTN_PRIMAR} disabled={!!seFace} onClick={() => void descarca('cd')}>
              <Download className="size-4" aria-hidden="true" />
              {seFace === 'cd' ? 'Se face…' : 'Cerere (.pdf)'}
            </button>
          </div>
        </FereastraSubsol>
      </DialogContent>
    </Dialog>
  )
}
