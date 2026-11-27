import { createClient } from '@supabase/supabase-js'

// Implicit: proiectul Supabase de pe live. Pentru dezvoltare/teste se poate folosi un proiect
// separat, fara sa atingi dosarele reale: pune VITE_SUPABASE_URL si VITE_SUPABASE_ANON_KEY
// in `app/.env.development.local` (fisier ignorat de git).
const SUPABASE_LIVE_URL = 'https://dxksrbonqiajiobenwwr.supabase.co'
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || SUPABASE_LIVE_URL
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_2Z7wUiGIRkkgmRgZU-FDnA__oan3Sfr'

/** True cand aplicatia ruleaza pe un proiect Supabase de test (nu cel de pe live). */
export const MEDIU_DE_TEST = SUPABASE_URL !== SUPABASE_LIVE_URL

// Linkul din emailul de invitație (sau de resetare) vine cu `#access_token=…&type=invite`.
// supabase-js consumă și șterge adresa la pornire, așa că tipul se reține ÎNAINTE de createClient:
// după logare, persoana trebuie să-și aleagă parola (vezi AuthGate → „Alege-ți parola”).
export const CHEIE_SETEAZA_PAROLA = 'rca-seteaza-parola'
export const CHEIE_LINK_EXPIRAT = 'rca-link-expirat'
try {
  const h = new URLSearchParams(location.hash.slice(1))
  const tip = h.get('type')
  if (h.get('access_token') && (tip === 'invite' || tip === 'recovery')) sessionStorage.setItem(CHEIE_SETEAZA_PAROLA, tip)
  if (h.get('error_code') || h.get('error')) {
    sessionStorage.setItem(CHEIE_LINK_EXPIRAT, '1')
    history.replaceState(null, '', location.pathname + location.search)
  }
} catch {
  /* fara sessionStorage: ecranul de parola nu mai apare */
}

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
