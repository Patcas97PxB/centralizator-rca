import { useCallback, useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { CHEIE_SETEAZA_PAROLA, supabase } from '@/lib/supabase'
import { ESTE_DEMO, deblocheazaDemo, esteDeblocat, iesiDemo } from '@/lib/demo'
import { emailPermis } from '@/lib/autentificare'
import { setEmailCurent } from '@/lib/folder-local'

// Fiecare persoana are contul ei (email Autonom + parola), creat de administrator in Supabase.
export function useAuth() {
  return ESTE_DEMO ? useAuthDemo() : useAuthSupabase()
}

// Varianta de test: „login” = decriptarea copiei de dosare cu parola (vezi lib/demo.ts); fara email.
function useAuthDemo() {
  const [deblocat, setDeblocat] = useState<boolean | undefined>(undefined)
  useEffect(() => {
    esteDeblocat().then(setDeblocat, () => setDeblocat(false))
  }, [])
  const login = useCallback(async (_email: string, password: string) => {
    const eroare = await deblocheazaDemo(password)
    if (!eroare) setDeblocat(true)
    return eroare
  }, [])
  const logout = useCallback(async () => {
    await iesiDemo()
    setDeblocat(false)
    // Starea `deblocat` e locala fiecarui useAuth(): AuthGate nu afla de iesirea din antet → reincarcare.
    window.location.reload()
  }, [])
  const seteazaParola = useCallback(async (_p: string) => null as string | null, [])
  return { session: null as Session | null, email: '', isLoading: deblocat === undefined, isAuthenticated: !!deblocat, trebuieParola: false, seteazaParola, login, logout }
}

function useAuthSupabase() {
  const [session, setSession] = useState<Session | null | undefined>(undefined)
  // Venit din linkul de invitatie/resetare → isi alege parola inainte sa intre in aplicatie.
  const [trebuieParola, setTrebuieParola] = useState(() => {
    try {
      return !!sessionStorage.getItem(CHEIE_SETEAZA_PAROLA)
    } catch {
      return false
    }
  })

  useEffect(() => {
    // O sesiune ramasa de la un cont care nu e Autonom (ex. contul vechi, partajat) se inchide.
    const aplica = (s: Session | null) => {
      if (s && !emailPermis(s.user.email)) {
        void supabase.auth.signOut()
        setSession(null)
      } else {
        setEmailCurent(s?.user.email)
        setSession(s)
      }
    }
    supabase.auth.getSession().then(({ data }) => aplica(data.session))
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      if (event === 'PASSWORD_RECOVERY') setTrebuieParola(true)
      aplica(s)
    })
    return () => sub.subscription.unsubscribe()
  }, [])

  const login = useCallback(async (email: string, password: string) => {
    if (!emailPermis(email)) return 'domeniu'
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password })
    if (!error) return null
    // serverul nu răspunde (fără internet, proiect oprit) ≠ parolă greșită
    if (error.name === 'AuthRetryableFetchError' || !error.status || !navigator.onLine) return 'retea'
    return error.message
  }, [])

  const seteazaParola = useCallback(async (parola: string) => {
    const { error } = await supabase.auth.updateUser({ password: parola })
    if (error) {
      if (error.name === 'AuthRetryableFetchError' || !error.status || !navigator.onLine) return 'retea'
      return error.message
    }
    try {
      sessionStorage.removeItem(CHEIE_SETEAZA_PAROLA)
    } catch {
      /* ignorat */
    }
    setTrebuieParola(false)
    return null
  }, [])

  const logout = useCallback(async () => {
    try {
      sessionStorage.removeItem(CHEIE_SETEAZA_PAROLA)
    } catch {
      /* ignorat */
    }
    setTrebuieParola(false)
    await supabase.auth.signOut()
  }, [])

  return {
    session,
    trebuieParola: !!session && trebuieParola,
    seteazaParola,
    email: session?.user.email ?? '',
    isLoading: session === undefined,
    isAuthenticated: !!session,
    login,
    logout,
  }
}
