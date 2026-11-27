import { useEffect, useRef, useState } from 'react'
import { Download, FileSearch, FileText } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { dateDinDosar, descarcaOdt, type DateIntrareIesire } from '@/lib/doc-intrare-iesire'
import { citesteContractFinal } from '@/lib/contract-final-import'
import { fisiereLocale, marcajContract, useFolderLocal } from '@/lib/folder-local'
import { fmtDate } from '@/lib/rca-calc'
import type { Dosar } from '@/lib/types'
import { useDosareContext } from '@/contexts/DosareContext'
import { AlegeDosar } from '@/components/unelte/VerificareTarif'

const CAMPURI: { k: keyof DateIntrareIesire; label: string; placeholder?: string; lat?: boolean }[] = [
  { k: 'nrComanda', label: 'Comanda nr.' },
  { k: 'dataComanda', label: 'Din data de', placeholder: 'zz.ll.aaaa (opțional)' },
  { k: 'client', label: 'Client', placeholder: 'ex. proprietarul mașinii', lat: true },
  { k: 'tipAuto', label: 'Tip auto' },
  { k: 'nrAuto', label: 'Nr. înmatriculare' },
  { k: 'dataIntrare', label: 'Data intrare reparație', placeholder: 'zz.ll.aaaa' },
  { k: 'dataIesire', label: 'Data ieșire reparație', placeholder: 'zz.ll.aaaa' },
]

const GOL: DateIntrareIesire = { nrComanda: '', dataComanda: '', client: '', tipAuto: '', nrAuto: '', dataIntrare: '', dataIesire: '' }

// Fereastra butonului „Document intrare/ieșire" din Editează (sectiunea Contract final): campurile vin din dosar, se pot corecta,
// apoi se descarca documentul (sablonul service-ului). Numele clientului se tine in dosar.
// Fara `dosar` (Unelte → „Document intrare/ieșire”): campurile pornesc goale si se completeaza de mana,
// sau se alege optional un dosar care le completeaza.
export function DocIntrareIesireModal({
  dosar: dosarDat,
  open,
  onClose,
  onPatch: onPatchDat,
}: {
  dosar: Dosar | null
  open: boolean
  onClose: () => void
  onPatch?: (patch: Partial<Dosar>) => void
}) {
  const manual = !dosarDat
  const { dosare, salveazaRapid } = useDosareContext()
  const [alesId, setAlesId] = useState('')
  const ales = manual ? (dosare.find((x) => x.id === alesId) ?? null) : null
  const dosar = dosarDat ?? ales
  const onPatch = (patch: Partial<Dosar>) => {
    if (onPatchDat) onPatchDat(patch)
    else if (ales) void salveazaRapid({ ...ales, ...patch })
  }
  const [date, setDate] = useState<DateIntrareIesire>(() => (dosar ? dateDinDosar(dosar) : GOL))

  useEffect(() => {
    if (!open) return
    if (manual) setAlesId('')
    setDate(dosarDat ? dateDinDosar(dosarDat) : GOL)
    // doar la deschidere — altfel o salvare in fundal ar sterge ce scrie utilizatorul
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  function alegeDosar(id: string) {
    setAlesId(id)
    const d = dosare.find((x) => x.id === id)
    setDate(d ? dateDinDosar(d) : GOL)
    setCitire(null)
  }

  const [seFace, setSeFace] = useState(false)
  const [eroare, setEroare] = useState('')
  const [citire, setCitire] = useState<{ text: string; eroare: boolean } | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const folder = useFolderLocal()
  const contractLaptop = dosar ? fisiereLocale(folder, dosar).find((x) => x.deschide && x.chei.includes('contract')) : undefined

  // Clientul (si datele reale) direct din contract: din folderul de pe laptop sau dintr-un fisier ales.
  // Nu mai depinde de citirea din fundal sau de cand a fost incarcat contractul.
  async function citesteDinContract(file?: File) {
    if (!dosar) return
    setCitire({ text: 'Se citește contractul…', eroare: false })
    try {
      const f = file ?? (contractLaptop ? await contractLaptop.deschide!() : null)
      if (!f) {
        inputRef.current?.click()
        setCitire(null)
        return
      }
      const r = await citesteContractFinal(f, dosar, (text) => setCitire({ text, eroare: false }))
      if (!r.valid) {
        setCitire({ text: r.mesaj, eroare: true })
        return
      }
      const pt = r.patch
      setDate((s) => ({
        ...s,
        client: pt.numeClient || s.client,
        dataIntrare: pt.dataPlecareContract ? fmtDate(pt.dataPlecareContract) : s.dataIntrare,
        dataIesire: pt.dataPredareContract ? fmtDate(pt.dataPredareContract) : s.dataIesire,
      }))
      onPatch({ ...pt, ...marcajContract() })
      setCitire(
        pt.numeClient
          ? { text: 'Client citit din contract: ' + pt.numeClient, eroare: false }
          : { text: 'Nu am găsit clientul în contract — scrie-l de mână.', eroare: true },
      )
    } catch (e) {
      console.error(e)
      setCitire({ text: 'Nu am putut citi contractul: ' + (e instanceof Error ? e.message : 'eroare'), eroare: true })
    }
  }

  // la deschidere, fara client: incearca singur contractul de pe laptop
  useEffect(() => {
    setCitire(null)
    if (open && dosar && !dosar.numeClient && contractLaptop) void citesteDinContract()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  function tineMinteClient() {
    if (!dosar) return
    const client = date.client.trim().toLocaleUpperCase('ro-RO')
    if (client !== (dosar.numeClient ?? '')) onPatch({ numeClient: client })
  }

  async function descarcaPdf() {
    setSeFace(true)
    setEroare('')
    try {
      const { descarcaPdf: fa } = await import('@/lib/doc-intrare-iesire-pdf')
      await fa(date)
      tineMinteClient()
      onClose()
    } catch (e) {
      console.error(e)
      setEroare('Nu am putut face PDF-ul: ' + (e instanceof Error ? e.message : 'eroare'))
    } finally {
      setSeFace(false)
    }
  }

  function descarcaOdtEditabil() {
    descarcaOdt(date)
    tineMinteClient()
    onClose()
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent faraInchidereAfara className="sm:max-w-[460px]">
        <DialogHeader>
          <DialogTitle>Document intrare/ieșire service</DialogTitle>
          <DialogDescription>
            {manual
              ? 'Completează câmpurile de mână sau alege un dosar, apoi descarcă documentul PDF.'
              : 'Verifică datele luate din contract și din dosar, apoi descarcă documentul PDF.'}
          </DialogDescription>
        </DialogHeader>
        {manual && (
          <div className="grid gap-1">
            <Label className="text-xs">Din dosar (opțional)</Label>
            <AlegeDosar dosare={dosare} ales={alesId} onAlege={alegeDosar} />
          </div>
        )}
        <form
          className="grid grid-cols-2 gap-x-3 gap-y-2.5"
          onSubmit={(e) => {
            e.preventDefault()
            void descarcaPdf()
          }}
        >
          {CAMPURI.map((c) => (
            <div key={c.k} className={c.lat ? 'col-span-2 grid gap-1' : 'grid gap-1'}>
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor={`ii-${c.k}`} className="text-xs">{c.label}</Label>
                {c.k === 'client' && dosar && (
                  <button
                    type="button"
                    onClick={() => void citesteDinContract()}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline"
                    title={contractLaptop ? 'Citește din contractul din folderul de pe laptop' : 'Alege fișierul contractului final'}
                  >
                    <FileSearch className="size-3.5" aria-hidden="true" />
                    Citește din contract
                  </button>
                )}
              </div>
              <Input
                id={`ii-${c.k}`}
                value={date[c.k]}
                placeholder={c.placeholder}
                autoFocus={c.k === 'client' && !date.client}
                onChange={(e) => setDate((s) => ({ ...s, [c.k]: e.target.value }))}
              />
              {c.k === 'client' && citire && (
                <p className={'text-[11px] ' + (citire.eroare ? 'font-medium text-destructive' : 'text-muted-foreground')}>{citire.text}</p>
              )}
            </div>
          ))}
          <input
            ref={inputRef}
            type="file"
            accept="application/pdf,image/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) void citesteDinContract(f)
              e.target.value = ''
            }}
          />
          {eroare && <p className="col-span-2 text-xs font-medium text-destructive">{eroare}</p>}
          <DialogFooter className="col-span-2 mt-2 sm:items-center">
            <button
              type="button"
              onClick={descarcaOdtEditabil}
              className="mr-auto inline-flex items-center gap-1 text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
              title="Varianta care se poate modifica în LibreOffice/Word"
            >
              <FileText className="size-3.5" aria-hidden="true" />
              sau .odt (editabil)
            </button>
            <Button type="button" variant="outline" onClick={onClose}>Anulează</Button>
            <Button type="submit" disabled={seFace}>
              <Download className="size-4" aria-hidden="true" />
              {seFace ? 'Se face PDF-ul…' : 'Descarcă PDF'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
