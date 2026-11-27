// Edge Function „conturi” (27.11.2026): administrarea conturilor din aplicație (Setări → Conturi).
// Invitarea și ștergerea cer cheia service_role, care NU are voie să ajungă în browser — de aceea stau aici,
// pe serverul Supabase (cheia e disponibilă automat ca variabilă de mediu, nu o pui nicăieri).
// Instalare: Supabase → Edge Functions → Deploy a new function → Via Editor → nume „conturi” → lipești fișierul.
import { createClient } from 'npm:@supabase/supabase-js@2'

// Doar aceste conturi pot invita/șterge colegi (aceeași listă e și în app/src/lib/conturi.ts).
const ADMINI = ['bogdan.patcas@autonom.com']
const DOMENIU = '@autonom.com'
const SITE = 'https://patcas97pxb.github.io/centralizator-rca/'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  // cine cere: din tokenul de logare trimis de aplicație
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
  const { data: eu } = await admin.auth.getUser(token)
  const emailEu = (eu?.user?.email ?? '').toLowerCase()
  if (!ADMINI.includes(emailEu)) return json({ eroare: 'Doar administratorul poate gestiona conturile.' }, 403)

  const { actiune, email } = await req.json().catch(() => ({}) as Record<string, unknown>)

  if (actiune === 'lista') {
    const { data, error } = await admin.auth.admin.listUsers({ perPage: 1000 })
    if (error) return json({ eroare: error.message }, 500)
    const conturi = data.users
      .filter((u) => (u.email ?? '').toLowerCase().endsWith(DOMENIU))
      .map((u) => ({
        email: (u.email ?? '').toLowerCase(),
        creat: u.created_at,
        invitat: u.invited_at ?? null,
        ultimaIntrare: u.last_sign_in_at ?? null,
      }))
      .sort((a, b) => a.email.localeCompare(b.email))
    return json({ conturi })
  }

  const e = String(email ?? '').trim().toLowerCase()
  if (!/^[^@\s]+@[^@\s]+$/.test(e) || !e.endsWith(DOMENIU)) return json({ eroare: `Adresa trebuie să fie ${DOMENIU}.` }, 400)

  if (actiune === 'invita') {
    const { error } = await admin.auth.admin.inviteUserByEmail(e, { redirectTo: SITE })
    if (error) {
      const exista = /already|registered|exists/i.test(error.message)
      return json({ eroare: exista ? 'Există deja un cont cu adresa asta. Trimite-i un link de parolă.' : error.message }, 400)
    }
    return json({ ok: true })
  }

  if (actiune === 'sterge') {
    if (ADMINI.includes(e)) return json({ eroare: 'Contul de administrator nu se poate șterge de aici.' }, 400)
    const { data, error: errLista } = await admin.auth.admin.listUsers({ perPage: 1000 })
    if (errLista) return json({ eroare: errLista.message }, 500)
    const u = data.users.find((x) => (x.email ?? '').toLowerCase() === e)
    if (!u) return json({ eroare: 'Contul nu există.' }, 404)
    const { error } = await admin.auth.admin.deleteUser(u.id)
    if (error) return json({ eroare: error.message }, 400)
    return json({ ok: true })
  }

  return json({ eroare: 'Acțiune necunoscută.' }, 400)
})
