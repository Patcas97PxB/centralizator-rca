import { useEffect, useRef } from 'react'
import { supabase } from './supabase'
import { ESTE_DEMO } from './demo'

// Modificări live între colegi: Supabase Realtime anunță orice insert/update/delete din tabel
// (doar rândurile pe care contul le poate vedea — RLS „doar Autonom”), iar aplicația reîncarcă
// lista în liniște. Tabelele trebuie să fie în publicația `supabase_realtime`
// (migrarea 20261127120000_realtime_dosare.sql). Fără ea, totul merge ca înainte (reîmprospătare
// la revenirea în filă), doar fără live.
export function useSchimbariLive(tabel: 'dosare' | 'servicii', enabled: boolean, laSchimbare: () => void) {
  const cb = useRef(laSchimbare)
  cb.current = laSchimbare

  useEffect(() => {
    if (!enabled || ESTE_DEMO) return
    let timer: ReturnType<typeof setTimeout> | undefined
    // mai multe schimbări una după alta (ex. salvări automate) → o singură reîncărcare
    const programeaza = () => {
      clearTimeout(timer)
      timer = setTimeout(() => cb.current(), 400)
    }
    let conectatOdata = false
    const canal = supabase
      .channel(`live-${tabel}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: tabel }, programeaza)
      .subscribe((status) => {
        // după o reconectare (somn laptop, net picat) pot fi schimbări pierdute → reîncarcă o dată
        if (status === 'SUBSCRIBED') {
          if (conectatOdata) programeaza()
          conectatOdata = true
        }
      })
    return () => {
      clearTimeout(timer)
      void supabase.removeChannel(canal)
    }
  }, [tabel, enabled])
}
