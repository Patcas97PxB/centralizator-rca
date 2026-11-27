import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { KeyRound, Loader2, Send, Trash2, Users } from 'lucide-react'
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
import { Input } from '@/components/ui/input'
import { DOMENIU_PERMIS, emailPermis, numeDinEmail } from '@/lib/autentificare'
import { ADMINI, invitaCont, listaConturi, stergeCont, trimiteLinkParola, type Cont } from '@/lib/conturi'
import { fmtDate } from '@/lib/rca-calc'
import { cn } from '@/lib/utils'

// Setări → Conturi (doar administratorul): invită un coleg (primește mail → „Alege-ți parola”), vezi cine are
// cont și când a intrat ultima dată, trimite un link de parolă nouă, șterge un cont. Invitarea și ștergerea
// trec prin funcția „conturi” de pe Supabase (supabase/functions/conturi).

const BTN_MIC =
  'inline-flex h-8 items-center gap-1.5 rounded-lg border border-border-strong px-2.5 text-[12px] font-bold text-foreground transition-colors hover:bg-surface-hover disabled:opacity-50'

function stare(c: Cont): { text: string; cls: string } {
  if (c.ultimaIntrare) return { text: 'ultima intrare ' + fmtDate(c.ultimaIntrare.slice(0, 10)), cls: 'text-tx-3' }
  if (c.invitat) return { text: 'invitat ' + fmtDate(c.invitat.slice(0, 10)) + ' · n-a intrat încă', cls: 'text-st-amber-tx' }
  return { text: 'n-a intrat încă', cls: 'text-st-amber-tx' }
}

type CardProps = { icon: ReactNode; titlu: string; children: ReactNode }

export function ConturiCard({ Card, emailEu }: { Card: (p: CardProps) => ReactNode; emailEu: string }) {
  const [conturi, setConturi] = useState<Cont[] | null>(null)
  const [eroareLista, setEroareLista] = useState('')
  const [email, setEmail] = useState('')
  const [mesaj, setMesaj] = useState<{ text: string; eroare: boolean } | null>(null)
  const [lucreaza, setLucreaza] = useState<string | null>(null)
  const [deSters, setDeSters] = useState<string | null>(null)

  async function incarca() {
    setEroareLista('')
    try {
      setConturi(await listaConturi())
    } catch (e) {
      setEroareLista(e instanceof Error ? e.message : 'Lista conturilor nu s-a putut încărca.')
    }
  }
  useEffect(() => {
    void incarca()
  }, [])

  async function invita(ev: FormEvent) {
    ev.preventDefault()
    const e = email.trim().toLowerCase()
    setMesaj(null)
    if (!emailPermis(e)) return setMesaj({ text: `Adresa trebuie să fie ${DOMENIU_PERMIS}.`, eroare: true })
    if (conturi?.some((c) => c.email === e)) return setMesaj({ text: 'Există deja un cont cu adresa asta. Folosește „Link parolă” din listă.', eroare: true })
    setLucreaza('invita')
    try {
      await invitaCont(e)
      setEmail('')
      setMesaj({ text: `Invitația a plecat la ${e}. Linkul din mail e valabil o oră; colegul își alege singur parola.`, eroare: false })
      void incarca()
    } catch (err) {
      setMesaj({ text: err instanceof Error ? err.message : 'Invitația nu s-a putut trimite.', eroare: true })
    } finally {
      setLucreaza(null)
    }
  }

  async function linkParola(e: string) {
    setMesaj(null)
    setLucreaza('link:' + e)
    const r = await trimiteLinkParola(e)
    setLucreaza(null)
    if (!r) setMesaj({ text: `Am trimis la ${e} un link pentru parolă nouă.`, eroare: false })
    else if (r === 'limita') setMesaj({ text: 'S-au trimis prea multe mailuri în ultima vreme. Încearcă din nou peste o oră.', eroare: true })
    else setMesaj({ text: 'Linkul nu s-a putut trimite.', eroare: true })
  }

  async function sterge(e: string) {
    setDeSters(null)
    setMesaj(null)
    setLucreaza('sterge:' + e)
    try {
      await stergeCont(e)
      setMesaj({ text: `Contul ${e} a fost șters. Dosarele rămân neatinse.`, eroare: false })
      void incarca()
    } catch (err) {
      setMesaj({ text: err instanceof Error ? err.message : 'Contul nu s-a putut șterge.', eroare: true })
    } finally {
      setLucreaza(null)
    }
  }

  return (
    <div className="md:col-span-2">
    <Card icon={<Users className="size-4" aria-hidden="true" />} titlu="Conturi">
      <p className="text-[13px] leading-relaxed text-tx-2">
        Invită un coleg cu adresa lui {DOMENIU_PERMIS}: primește un mail, își alege singur parola și vede aceleași dosare ca toată echipa.
      </p>

      <form onSubmit={invita} className="mt-3.5 flex flex-col gap-2 sm:flex-row">
        <Input
          type="email"
          inputMode="email"
          placeholder={'prenume.nume' + DOMENIU_PERMIS}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="h-9 sm:max-w-[320px]"
          aria-label="Emailul colegului"
        />
        <button
          type="submit"
          disabled={lucreaza === 'invita'}
          className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-primary px-3.5 text-[13px] font-bold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-60"
        >
          {lucreaza === 'invita' ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Send className="size-4" aria-hidden="true" />}
          Trimite invitația
        </button>
      </form>

      {mesaj && (
        <p role={mesaj.eroare ? 'alert' : 'status'} className={cn('mt-2 text-[12.5px] font-semibold leading-snug', mesaj.eroare ? 'text-st-red-tx' : 'text-st-green-tx')}>
          {mesaj.text}
        </p>
      )}

      <div className="mt-4 border-t border-border pt-3">
        {eroareLista ? (
          <p className="text-[12.5px] font-semibold text-st-red-tx">{eroareLista}</p>
        ) : !conturi ? (
          <p className="flex items-center gap-1.5 text-[12.5px] text-tx-3">
            <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> Se încarcă conturile…
          </p>
        ) : (
          <ul className="flex flex-col">
            {conturi.map((c) => {
              const st = stare(c)
              const eu = c.email === emailEu
              const admin = ADMINI.includes(c.email)
              return (
                <li key={c.email} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-border/60 py-2 last:border-0">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13.5px] font-bold text-foreground">
                      {numeDinEmail(c.email)}
                      {eu && <span className="font-semibold text-tx-3"> (tu)</span>}
                      {admin && <span className="ml-1.5 rounded-full bg-surface-2 px-1.5 py-px text-[10px] font-extrabold text-tx-2">ADMIN</span>}
                    </div>
                    <div className="truncate text-[12px] text-tx-2">
                      {c.email} · <span className={st.cls}>{st.text}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      className={BTN_MIC}
                      disabled={!!lucreaza}
                      onClick={() => void linkParola(c.email)}
                      title="Trimite pe mail un link cu care își alege o parolă nouă"
                    >
                      {lucreaza === 'link:' + c.email ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : <KeyRound className="size-3.5" aria-hidden="true" />}
                      Link parolă
                    </button>
                    {!eu && !admin && (
                      <button
                        type="button"
                        className={cn(BTN_MIC, 'text-st-red-tx hover:bg-st-red/10')}
                        disabled={!!lucreaza}
                        onClick={() => setDeSters(c.email)}
                        aria-label={'Șterge contul ' + c.email}
                      >
                        {lucreaza === 'sterge:' + c.email ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : <Trash2 className="size-3.5" aria-hidden="true" />}
                        Șterge
                      </button>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </div>

      <AlertDialog open={!!deSters} onOpenChange={(o) => !o && setDeSters(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Ștergi contul {deSters}?</AlertDialogTitle>
            <AlertDialogDescription>
              Persoana nu se mai poate loga. Dosarele și ce a lucrat în ele rămân neatinse. Dacă te răzgândești, îl poți invita din nou.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Renunță</AlertDialogCancel>
            <AlertDialogAction onClick={() => deSters && void sterge(deSters)} className="bg-st-red text-white hover:bg-st-red/90">
              Șterge contul
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
    </div>
  )
}
