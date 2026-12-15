// Datele firmelor (CUI, J, sediu) pentru cesiune/cerere, ca să nu se caute de fiecare dată.
// Proprietarul de pe NC e des o firmă de leasing, iar NC-ul nu are CUI-ul ei. Două surse:
// 1) firmele de leasing frecvente, cu date verificate din documentele lor publice (15.12.2026);
// 2) ce a scris cineva din echipă o dată — se ține minte în app_storage („firma:<nume>”), vizibil tuturor
//    (în demo, în localStorage). Nu se urcă nimic altceva.
import { supabase } from '../supabase'
import { ESTE_DEMO } from '../demo'

export interface Firma {
  nume: string
  cui?: string
  j?: string
  adresa?: string
}

// Date de pe banicurati.ro (ONRC), verificate 15.12.2026; J în formatul nou al registrului.
const CUNOSCUTE: Firma[] = [
  { nume: 'BT LEASING TRANSILVANIA IFN SA', cui: '7424119', j: 'J1995001096127', adresa: 'Cluj-Napoca, Bd. 21 Decembrie 1989 nr. 77, jud. Cluj' },
  { nume: 'BCR LEASING IFN SA', cui: '13795308', j: 'J2001003213400', adresa: 'București, Str. Orhideelor nr. 15D, Sector 6' },
  { nume: 'PORSCHE LEASING ROMANIA IFN SA', cui: '12064199', j: 'J2004000493231', adresa: 'Voluntari, Bd. Pipera nr. 2, jud. Ilfov' },
  { nume: 'BRD SOGELEASE IFN SA', cui: '14080565', j: 'J2001006764404', adresa: 'București, Bd. Ion Mihalache nr. 1-7, Sector 1' },
]

/** Cheia de căutare: fără diacritice, punctuație, forma juridică și cuvinte de umplutură. */
export function cheieFirma(nume: string): string {
  return (nume || '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/\b(S\.?C\.?|S\.?A\.?|S\.?R\.?L\.?|I\.?F\.?N\.?|SOCIETATE[A]?|ROMANIA)\b/g, ' ')
    .replace(/[^A-Z0-9]+/g, '')
}

const PREFIX = 'firma:'
const LOCAL = 'rca-firme'
let memorie: Map<string, Firma> | null = null

async function incarca(): Promise<Map<string, Firma>> {
  if (memorie) return memorie
  const m = new Map<string, Firma>()
  for (const f of CUNOSCUTE) m.set(cheieFirma(f.nume), f)
  try {
    if (ESTE_DEMO) {
      for (const f of JSON.parse(localStorage.getItem(LOCAL) || '[]') as Firma[]) m.set(cheieFirma(f.nume), { ...m.get(cheieFirma(f.nume)), ...f })
    } else {
      const { data } = await supabase.from('app_storage').select('key, value').like('key', PREFIX + '%')
      for (const r of (data ?? []) as { key: string; value: string | null }[]) {
        try {
          const f = JSON.parse(r.value ?? '') as Firma
          if (f?.nume) m.set(cheieFirma(f.nume), { ...m.get(cheieFirma(f.nume)), ...f })
        } catch {
          // rând stricat — îl sărim
        }
      }
    }
  } catch (e) {
    console.warn('Firmele salvate nu s-au putut citi', e)
  }
  memorie = m
  return m
}

/** Firma după nume (și „GRADINASPECT SRL - BT LEASING…”: se încearcă și fiecare bucată). */
export async function cautaFirma(nume: string): Promise<Firma | undefined> {
  if (!nume) return undefined
  const m = await incarca()
  const k = cheieFirma(nume)
  if (m.has(k)) return m.get(k)
  for (const bucata of nume.split(/\s+-\s+|\//)) {
    const kb = cheieFirma(bucata)
    if (kb.length >= 4 && m.has(kb)) return m.get(kb)
  }
  // nume tăiat de OCR: o cheie cunoscută care începe la fel (min. 10 litere comune)
  for (const [kk, f] of m) if (k.length >= 10 && (kk.startsWith(k) || k.startsWith(kk))) return f
  return undefined
}

/** Ține minte CUI/J/sediul unei firme, după ce au fost scrise sau corectate. */
export async function tineMinteFirma(f: Firma) {
  if (!f.nume || !(f.cui || f.j || f.adresa)) return
  const m = await incarca()
  const k = cheieFirma(f.nume)
  const vechi = m.get(k)
  const nou = { ...vechi, ...Object.fromEntries(Object.entries(f).filter(([, v]) => v)), nume: f.nume } as Firma
  if (vechi && vechi.cui === nou.cui && vechi.j === nou.j && vechi.adresa === nou.adresa) return
  m.set(k, nou)
  try {
    if (ESTE_DEMO) {
      localStorage.setItem(LOCAL, JSON.stringify([...m.values()].filter((x) => !CUNOSCUTE.includes(x))))
    } else {
      await supabase.from('app_storage').upsert({ key: PREFIX + k, value: JSON.stringify(nou), updated_at: new Date().toISOString() })
    }
  } catch (e) {
    console.warn('Firma nu s-a putut salva', e)
  }
}
