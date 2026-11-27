import { type FormEvent, type ReactNode, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { useAuth } from '@/hooks/useAuth'
import { assetUrl } from '@/lib/asset-url'
import { Input } from '@/components/ui/input'
import { ESTE_DEMO, UTILIZATOR_DEMO } from '@/lib/demo'
import { SiteFooter } from '@/components/layout/SiteFooter'
import { DOMENIU_PERMIS } from '@/lib/autentificare'
import { CHEIE_LINK_EXPIRAT } from '@/lib/supabase'
import { trimiteLinkParola } from '@/lib/conturi'

function linkExpirat(): boolean {
  try {
    const da = !!sessionStorage.getItem(CHEIE_LINK_EXPIRAT)
    sessionStorage.removeItem(CHEIE_LINK_EXPIRAT)
    return da
  } catch {
    return false
  }
}

// Pagina de login (redesign F4): un card simplu în centru, pe fundalul aplicației — fără raza de lumină,
// halou, stele sau scântei (cererea utilizatorului: „fără efecte”). (Parcarea animată de dinainte e acum un
// proiect separat: autonom-oradea-game.)

const CHEIE_EMAIL = 'rca-ultim-email'
const CAMP_CLS =
  'h-11 rounded-xl border-border-strong bg-background text-[15px] text-foreground placeholder:text-tx-3 focus-visible:border-primary focus-visible:ring-[3px] focus-visible:ring-primary/25'
const PAROLA_MIN = 8
function emailSalvat(): string {
  try {
    return localStorage.getItem(CHEIE_EMAIL) ?? ''
  } catch {
    return ''
  }
}

export function AuthGate({ children }: { children: ReactNode }) {
  const { isLoading, isAuthenticated, trebuieParola, seteazaParola, email: emailCont, login } = useAuth()
  const [email, setEmail] = useState(emailSalvat)
  const [password, setPassword] = useState('')
  const [utilizator, setUtilizator] = useState('')
  const [error, setError] = useState(() =>
    linkExpirat() ? 'Linkul din email a expirat sau a fost deja folosit. Cere administratorului o invitație nouă.' : '',
  )
  const [submitting, setSubmitting] = useState(false)
  const [info, setInfo] = useState('')
  const [seTrimite, setSeTrimite] = useState(false)

  // „Am uitat parola”: link pe mail → ecranul „Alege-ți parola” (același ca la invitație)
  async function amUitatParola() {
    setError('')
    setInfo('')
    if (!email.trim()) {
      setError('Scrie mai întâi adresa de email, apoi apasă din nou „Am uitat parola”.')
      return
    }
    setSeTrimite(true)
    const msg = await trimiteLinkParola(email)
    setSeTrimite(false)
    if (msg === 'domeniu') setError(`Accesul e permis doar cu adresa de email ${DOMENIU_PERMIS}.`)
    else if (msg === 'retea') setError('Nu mă pot conecta la server. Verifică internetul și încearcă din nou.')
    else if (msg === 'limita') setError('S-au trimis prea multe mailuri în ultima vreme. Încearcă din nou peste o oră.')
    else if (msg) setError('Linkul nu s-a putut trimite. Încearcă din nou.')
    else setInfo(`Dacă există un cont pentru ${email.trim().toLowerCase()}, ți-am trimis pe mail un link ca să-ți alegi o parolă nouă. Verifică și Spam.`)
  }

  // La delogare formularul revine gol (parola nu ramane completata).
  const [eraLogat, setEraLogat] = useState(isAuthenticated)
  if (isAuthenticated !== eraLogat) {
    setEraLogat(isAuthenticated)
    if (!isAuthenticated) setPassword('')
  }

  if (isLoading) {
    return <div className="flex min-h-svh items-center justify-center bg-background" />
  }

  if (isAuthenticated && trebuieParola) return <AlegeParola email={emailCont} seteazaParola={seteazaParola} />

  if (isAuthenticated) return <>{children}</>

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (!ESTE_DEMO && !email.trim()) {
      setError('Introdu adresa de email.')
      return
    }
    if (UTILIZATOR_DEMO && !utilizator.trim()) {
      setError('Introdu utilizatorul.')
      return
    }
    if (!password) {
      setError('Introdu parola.')
      return
    }
    setSubmitting(true)
    setError('')
    const utilizatorGresit = !!UTILIZATOR_DEMO && utilizator.trim().toLowerCase() !== UTILIZATOR_DEMO.toLowerCase()
    const msg = utilizatorGresit ? 'utilizator' : await login(email, password)
    setSubmitting(false)
    if (msg === 'domeniu') {
      setError(`Accesul e permis doar cu adresa de email ${DOMENIU_PERMIS}.`)
    } else if (msg === 'retea') {
      setError('Nu mă pot conecta la server. Verifică internetul și încearcă din nou.')
    } else if (msg) {
      setError(UTILIZATOR_DEMO ? 'Utilizator sau parolă greșită.' : ESTE_DEMO ? 'Parolă greșită.' : 'Email sau parolă greșită.')
      setPassword('')
    } else {
      setPassword('')
      if (!ESTE_DEMO) {
        try {
          localStorage.setItem(CHEIE_EMAIL, email.trim().toLowerCase())
        } catch {
          /* fara localStorage: emailul nu se mai precompleteaza */
        }
      }
    }
  }

  const campCls = CAMP_CLS

  return (
    <div className="relative flex min-h-svh flex-col bg-background">
      <main className="relative flex flex-1 items-center justify-center px-4 py-10">
        <div className="animate-fade-up w-full max-w-[400px]">
        <form
          onSubmit={handleSubmit}
          noValidate
          className="rounded-[20px] border border-border bg-card p-7 shadow-[var(--shadow-ambient)] sm:p-9"
        >
          <div className="relative mb-7 flex flex-col items-center gap-3 text-center">
            <img src={assetUrl('/icons/logo.png')} alt="Centralizator RCA" className="h-14 w-auto light:hidden" />
            <img src={assetUrl('/icons/logo-light.png')} alt="Centralizator RCA" className="hidden h-14 w-auto light:block" />
            <div>
              <h1 className="text-xl font-extrabold tracking-[-.01em] text-foreground">Bine ai revenit</h1>
              <p className="mt-1 text-[13px] text-tx-3">
                {UTILIZATOR_DEMO ? 'Intră cu utilizatorul și parola primite.' : ESTE_DEMO ? 'Intră cu parola variantei de test.' : 'Intră cu contul tău Autonom.'}
              </p>
            </div>
            {ESTE_DEMO && (
              <span className="rounded-full border border-st-amber/45 bg-st-amber/15 px-2.5 py-0.5 text-[11px] font-extrabold text-st-amber-tx">
                VARIANTĂ DE TEST
              </span>
            )}
          </div>

          {!ESTE_DEMO && (
            <div className="mb-4">
              <label htmlFor="authEmail" className="mb-1.5 block text-[13px] font-semibold text-tx-2">
                Email
              </label>
              <Input
                id="authEmail"
                type="email"
                inputMode="email"
                autoComplete="username"
                autoFocus={!email}
                placeholder={'nume.prenume' + DOMENIU_PERMIS}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={campCls}
              />
            </div>
          )}
          {UTILIZATOR_DEMO && (
            <div className="mb-4">
              <label htmlFor="authUtilizator" className="mb-1.5 block text-[13px] font-semibold text-tx-2">
                Utilizator
              </label>
              <Input
                id="authUtilizator"
                type="text"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                autoFocus
                placeholder="Introdu utilizatorul"
                value={utilizator}
                onChange={(e) => setUtilizator(e.target.value)}
                className={campCls}
              />
            </div>
          )}
          <label htmlFor="authPassword" className="mb-1.5 block text-[13px] font-semibold text-tx-2">
            Parolă
          </label>
          <Input
            id="authPassword"
            type="password"
            autoComplete="current-password"
            autoFocus={UTILIZATOR_DEMO ? false : ESTE_DEMO || !!email}
            placeholder="Introdu parola"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={campCls}
          />
          {!ESTE_DEMO && (
            <div className="mt-1.5 flex justify-end">
              <button
                type="button"
                onClick={() => void amUitatParola()}
                disabled={seTrimite}
                className="text-[12.5px] font-semibold text-accent-tx hover:underline disabled:opacity-60"
              >
                {seTrimite ? 'Se trimite…' : 'Am uitat parola'}
              </button>
            </div>
          )}
          {info && !error ? (
            <p role="status" className="pt-2 text-[13px] font-medium leading-snug text-st-green-tx">
              {info}
            </p>
          ) : (
            <p role="alert" className="min-h-5 pt-2 text-[13px] font-medium text-st-red-tx">
              {error}
            </p>
          )}
          <button
            type="submit"
            disabled={submitting}
            className="btn-brand-gradient mt-1 flex h-11 w-full items-center justify-center gap-2 rounded-xl text-[15px] font-extrabold tracking-[.01em] disabled:cursor-wait disabled:opacity-80"
          >
            {submitting && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
            {submitting ? 'Se verifică…' : 'Intră'}
          </button>
        </form>
        </div>
      </main>
      <SiteFooter className="pb-4" />
    </div>
  )
}

// Prima intrare dintr-o invitatie (sau dintr-un link de resetare): persoana isi alege singura parola,
// o scrie de doua ori, apoi intra direct in aplicatie. Parola n-o vede nimeni altcineva.
function AlegeParola({ email, seteazaParola }: { email: string; seteazaParola: (p: string) => Promise<string | null> }) {
  const [parola, setParola] = useState('')
  const [confirmare, setConfirmare] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (parola.length < PAROLA_MIN) return setError(`Parola trebuie să aibă cel puțin ${PAROLA_MIN} caractere.`)
    if (parola !== confirmare) return setError('Parolele nu sunt la fel.')
    setSubmitting(true)
    setError('')
    const msg = await seteazaParola(parola)
    setSubmitting(false)
    if (msg === 'retea') setError('Nu mă pot conecta la server. Verifică internetul și încearcă din nou.')
    else if (msg && /different from the old/i.test(msg)) setError('Alege o parolă diferită de cea veche.')
    else if (msg && /weak|least/i.test(msg)) setError('Parola e prea slabă. Alege una mai lungă.')
    else if (msg) setError('Parola nu s-a putut salva. Încearcă din nou.')
    else {
      try {
        localStorage.setItem(CHEIE_EMAIL, email.trim().toLowerCase())
      } catch {
        /* ignorat */
      }
    }
  }

  return (
    <div className="relative flex min-h-svh flex-col bg-background">
      <main className="relative flex flex-1 items-center justify-center px-4 py-10">
        <div className="animate-fade-up w-full max-w-[400px]">
          <form
            onSubmit={handleSubmit}
            noValidate
            className="rounded-[20px] border border-border bg-card p-7 shadow-[var(--shadow-ambient)] sm:p-9"
          >
            <div className="relative mb-7 flex flex-col items-center gap-3 text-center">
              <img src={assetUrl('/icons/logo.png')} alt="Centralizator RCA" className="h-14 w-auto light:hidden" />
              <img src={assetUrl('/icons/logo-light.png')} alt="Centralizator RCA" className="hidden h-14 w-auto light:block" />
              <div>
                <h1 className="text-xl font-extrabold tracking-[-.01em] text-foreground">Alege-ți parola</h1>
                <p className="mt-1 text-[13px] text-tx-3">
                  Contul <span className="font-semibold text-tx-2">{email}</span>. Cu parola asta vei intra de acum înainte.
                </p>
              </div>
            </div>
            {/* campul ascuns ajuta managerul de parole sa salveze parola pe contul corect */}
            <input type="email" autoComplete="username" value={email} readOnly hidden />
            <label htmlFor="parolaNoua" className="mb-1.5 block text-[13px] font-semibold text-tx-2">
              Parolă nouă
            </label>
            <Input
              id="parolaNoua"
              type="password"
              autoComplete="new-password"
              autoFocus
              placeholder={`Cel puțin ${PAROLA_MIN} caractere`}
              value={parola}
              onChange={(e) => setParola(e.target.value)}
              className={CAMP_CLS}
            />
            <label htmlFor="parolaConfirmare" className="mb-1.5 mt-4 block text-[13px] font-semibold text-tx-2">
              Confirmă parola
            </label>
            <Input
              id="parolaConfirmare"
              type="password"
              autoComplete="new-password"
              placeholder="Scrie parola din nou"
              value={confirmare}
              onChange={(e) => setConfirmare(e.target.value)}
              className={CAMP_CLS}
            />
            <p role="alert" className="min-h-5 pt-2 text-[13px] font-medium text-st-red-tx">
              {error}
            </p>
            <button
              type="submit"
              disabled={submitting}
              className="btn-brand-gradient mt-1 flex h-11 w-full items-center justify-center gap-2 rounded-xl text-[15px] font-extrabold tracking-[.01em] disabled:cursor-wait disabled:opacity-80"
            >
              {submitting && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
              {submitting ? 'Se salvează…' : 'Salvează parola și intră'}
            </button>
          </form>
        </div>
      </main>
      <SiteFooter className="pb-4" />
    </div>
  )
}
