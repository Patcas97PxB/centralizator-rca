import { supabase } from './supabase'
import { emailPermis } from './autentificare'

// Administrarea conturilor (Setări → Conturi) și „Am uitat parola” (27.11.2026, cererea utilizatorului).
// Invitarea/ștergerea trec prin Edge Function „conturi” (supabase/functions/conturi), pentru că cer cheia
// service_role, care nu are voie în browser. Resetarea parolei merge direct din browser (cheia publică).

/** Doar ei văd „Conturi” în Setări (aceeași listă e și în funcția de pe server). */
export const ADMINI = ['bogdan.patcas@autonom.com']
export const esteAdmin = (email: string | null | undefined) => ADMINI.includes((email ?? '').trim().toLowerCase())

export interface Cont {
  email: string
  creat: string
  invitat: string | null
  ultimaIntrare: string | null
}

/** Adresa la care duce linkul din mail (invitație/resetare) — trebuie să fie în Redirect URLs din Supabase. */
export const adresaSite = () => location.origin + import.meta.env.BASE_URL

async function cheama<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('conturi', { body })
  if (error) {
    // mesajul nostru din funcție, dacă există; altfel: funcția lipsește / fără internet
    const ctx = (error as { context?: Response }).context
    let mesaj = ''
    try {
      mesaj = ctx ? ((await ctx.json()) as { eroare?: string }).eroare ?? '' : ''
    } catch {
      /* fără corp JSON */
    }
    if (mesaj) throw new Error(mesaj)
    if (ctx?.status === 404) throw new Error('Funcția „conturi” nu e instalată în Supabase (vezi pașii primiți).')
    throw new Error(navigator.onLine ? 'Nu am putut contacta serverul. Verifică dacă funcția „conturi” e instalată în Supabase.' : 'Fără internet.')
  }
  return data as T
}

export async function listaConturi(): Promise<Cont[]> {
  return (await cheama<{ conturi: Cont[] }>({ actiune: 'lista' })).conturi
}

export async function invitaCont(email: string): Promise<void> {
  await cheama({ actiune: 'invita', email: email.trim().toLowerCase() })
}

export async function stergeCont(email: string): Promise<void> {
  await cheama({ actiune: 'sterge', email })
}

/** Trimite linkul „Alege-ți parola” pe mail (folosit la „Am uitat parola” și de administrator). */
export async function trimiteLinkParola(email: string): Promise<string | null> {
  const e = email.trim().toLowerCase()
  if (!emailPermis(e)) return 'domeniu'
  const { error } = await supabase.auth.resetPasswordForEmail(e, { redirectTo: adresaSite() })
  if (!error) return null
  if (error.status === 429 || /rate limit|too many/i.test(error.message)) return 'limita'
  if (error.name === 'AuthRetryableFetchError' || !error.status || !navigator.onLine) return 'retea'
  return error.message
}
