import { ETICHETE_VECHI } from './documente'
import type { Dosar } from './types'

// Unealta „Creare mail” (04.11.2026, cererea utilizatorului): doar subiectul și textul mailului către asigurator,
// după modelul lui (destinatarii și CC-ul le pune el). Ce documente are dosarul → „Am atașat următoarele
// documente”, ce lipsește → „Necesar”. Fiecare rând se poate muta de mână (atașat / necesar / scos).

export type StareRand = 'atasat' | 'necesar' | 'scos'

/** Rândurile din mail, în ordinea din modelul utilizatorului, și tipul de document din aplicație de care țin.
 * RCA și talonul vinovatului sunt în aplicație la „Documente vinovat”; Termeni și condiții + GDPR se semnează
 * cu contractul, deci țin de contract. */
export const RANDURI_MAIL: { text: string; cheie: string }[] = [
  { text: 'NC', cheie: 'nc' },
  { text: 'DEVIZ', cheie: 'deviz' },
  { text: 'DOCUMENTE VINOVAT', cheie: 'doc_vinovat' },
  { text: 'DOCUMENTE PAGUBIT', cheie: 'doc_pagubit' },
  { text: 'RCA VINOVAT', cheie: 'doc_vinovat' },
  { text: 'TALON VINOVAT', cheie: 'doc_vinovat' },
  { text: 'AMIABILA', cheie: 'amiabila' },
  { text: 'CERERE DESPĂGUBIRE', cheie: 'cerere_despagubire' },
  { text: 'CESIUNE CREANTA', cheie: 'cesiune' },
  { text: 'DOCUMENT INTRARE - IEȘIRE', cheie: 'intrare_iesire' },
  { text: 'CONTRACT', cheie: 'contract' },
  { text: 'PV', cheie: 'pv_predare' },
  { text: 'TERMENI ȘI CONDIȚII', cheie: 'contract' },
  { text: 'GDPR', cheie: 'contract' },
]

/** Tipurile de documente prezente (bifate în dosar + găsite în folderul de pe laptop + contractul citit). */
export function tipuriPrezente(d: Dosar, locale: string[] = []): Set<string> {
  const docs = Array.isArray(d.documente) ? d.documente : []
  const s = new Set([...docs.map((x) => ETICHETE_VECHI[x.eticheta] ?? x.eticheta), ...locale])
  if (d.contractFinalIncarcat || d.zileContractFinal) s.add('contract')
  return s
}

/** Starea propusă pentru fiecare rând: prezent → atașat, „nu se aplică” → scos, altfel necesar. */
export function stariDinDosar(d: Dosar | null, locale: string[] = []): StareRand[] {
  if (!d) return RANDURI_MAIL.map(() => 'necesar')
  const prezente = tipuriPrezente(d, locale)
  const optionale = Array.isArray(d.etichetaOptionale) ? d.etichetaOptionale : []
  return RANDURI_MAIL.map((r) => (prezente.has(r.cheie) ? 'atasat' : r.cheie !== 'contract' && optionale.includes(r.cheie) ? 'scos' : 'necesar'))
}

// ── Subiectul mailului către autoînlocuire (procedura obligatorie din 14.12.2026) ──────────────────────────
// 1. RCA:               nr. auto păgubit / RCA / nr. dosar / asigurator vinovat          (B 100 ATM / RCA / U21204192312 / Groupama)
// 2. Decontare directă: nr. auto păgubit / DECONTARE DIRECTA / nr. dosar / asig. păgubit (B 100 ATM / DECONTARE DIRECTA / U21204192312 / Groupama)
// 3. Casco cu regres:   nr. auto păgubit / CASCO <asig. casco> REGRES <asig. RCA vinovat> / nr. dosar (B 100 ATM / CASCO Allianz REGRES Grawe / ZB521321)
// 4. Casco:             nr. auto păgubit / CASCO / nr. dosar / asigurator păgubit        (B 100 ATM / CASCO / K21204192312 / Groupama)
// Subiectul trebuie să fie identic cu nr. de referință din WMe.

export type TipDosar = 'rca' | 'dd' | 'casco_regres' | 'casco'

export const TIPURI_DOSAR: { cheie: TipDosar; nume: string }[] = [
  { cheie: 'rca', nume: 'RCA vinovat' },
  { cheie: 'dd', nume: 'Decontare directă' },
  { cheie: 'casco_regres', nume: 'Casco cu regres' },
  { cheie: 'casco', nume: 'Casco' },
]

const MARE = (s?: string | null) => (s ?? '').trim().toLocaleUpperCase('ro-RO')

/** Numărul de dosar fără prefixele/sufixele pe care procedura le taie:
 *  TM-10-00036151-2026 → 10-00036151-2026 (Grawe) · BU / ZB928326 → ZB928326 (Allianz) · HDR121198-04fgD → HDR121198 (Hellas)
 *  RA23/BH/26/33243085 → 33243085 (Asirom) · SB / 202650523186-R /1 → 202650523186-R (Generali)
 *  RCA/CS/26/10323505 → 10323505 (Omniasig) · Groupama (U…/K…) și Axeria (TM26R64506) rămân întregi. */
export function nrDosarSubiect(nr?: string | null, asigurator?: string | null): string {
  let s = MARE(nr).replace(/\s+/g, '')
  if (!s) return ''
  const a = (asigurator ?? '').toLowerCase()
  if (/hellas/.test(a) || /^HDR/.test(s)) return s.replace(/-.*$/, '')
  if (/grawe/.test(a)) return s.replace(/^[A-Z]{1,2}[-.]+(?=\d)/, '')
  s = s.replace(/\/\d{1,2}$/, '') // Generali: „/1” de la final
  if (/groupama|axeria/.test(a)) return s
  const i = s.lastIndexOf('/')
  return i >= 0 ? s.slice(i + 1) : s
}

/** Tipul probabil, din numărul de dosar (RCA dacă nu se vede altceva — decontarea directă nu se poate ghici). */
export function tipDosarSugerat(d: Dosar | null): TipDosar {
  const nr = MARE(d?.nrDosar).replace(/\s+/g, '')
  const a = (d?.asigurator ?? '').toLowerCase()
  if (/groupama/.test(a) && /^K/.test(nr)) return 'casco'
  if (/generali/.test(a) && /-C(\/\d+)?$/.test(nr)) return 'casco'
  if (/omniasig/.test(a) && /^CA\//.test(nr)) return 'casco'
  return 'rca'
}

/** Nr. auto RO cu spații, ca în model: „B100ATM” → „B 100 ATM”, „BH27MLN” → „BH 27 MLN”. Altfel rămâne cum e. */
export function nrAutoSubiect(nr?: string | null): string {
  const s = MARE(nr)
  const m = s.replace(/[\s-]+/g, '').match(/^([A-Z]{1,2})(\d{2,3})([A-Z]{3})$/)
  return m ? `${m[1]} ${m[2]} ${m[3]}` : s
}

/** Numele asiguratorului ca în model („Groupama”, „Allianz”). */
function numeAsigurator(a?: string | null): string {
  const s = (a ?? '').trim()
  return s ? s.charAt(0).toLocaleUpperCase('ro-RO') + s.slice(1) : ''
}

export interface PartiSubiect {
  tip: TipDosar
  nrAuto: string
  nrDosar: string
  asigurator: string
  /** doar la Casco cu regres: asiguratorul RCA al vinovatului */
  regres: string
}

export function subiectMail(p: PartiSubiect): string {
  const auto = nrAutoSubiect(p.nrAuto)
  const nr = p.nrDosar.trim()
  const asig = numeAsigurator(p.asigurator)
  const parti =
    p.tip === 'rca'
      ? [auto, 'RCA', nr, asig]
      : p.tip === 'dd'
        ? [auto, 'DECONTARE DIRECTA', nr, asig]
        : p.tip === 'casco'
          ? [auto, 'CASCO', nr, asig]
          : [auto, ['CASCO', asig, 'REGRES', numeAsigurator(p.regres)].filter(Boolean).join(' '), nr]
  return parti.filter(Boolean).join(' / ')
}

export interface CampuriMail extends PartiSubiect {
  subiect: string
  /** numărul de dosar întreg, pentru textul mailului */
  nrDosarText: string
  model: string
  proprietar: string
  stare: string
  lead: string
  obs: string
}

export function campuriDinDosar(d: Dosar | null, lead: string): CampuriMail {
  const parti: PartiSubiect = {
    tip: tipDosarSugerat(d),
    nrAuto: MARE(d?.nrAutoPagubit),
    nrDosar: nrDosarSubiect(d?.nrDosar, d?.asigurator),
    asigurator: d?.asigurator ?? '',
    regres: '',
  }
  return {
    ...parti,
    subiect: d ? subiectMail(parti) : '',
    nrDosarText: MARE(d?.nrDosar),
    model: MARE(d?.marcaModel),
    proprietar: MARE(d?.proprietarPagubit || d?.numeClient),
    stare: !d ? 'DEPLASABILA' : d.vehicul === 'nedeplasabil' ? 'NEDEPLASABILA' : 'DEPLASABILA',
    // Lead = service-ul ales în dosar (06.11.2026); fără service, valoarea obișnuită (WALK IN)
    lead: MARE(d?.service) || lead,
    obs: '',
  }
}

const SALUT = 'Buna,'
const CERERE = 'Va rog sa ne spuneți dacă sunt in regula documentele si dacă putem oferi masina de inlocuire pentru aceasta solicitare si pe ce perioada.'

function liste(stari: StareRand[]) {
  return {
    atasate: RANDURI_MAIL.filter((_, i) => stari[i] === 'atasat').map((r) => r.text),
    necesare: RANDURI_MAIL.filter((_, i) => stari[i] === 'necesar').map((r) => r.text),
  }
}

const RANDURI_DATE = (c: CampuriMail): [string, string][] => [
  ['Dosar daună nr.:', c.nrDosarText],
  ['Model masina:', c.model],
  ['Proprietar talon:', c.proprietar],
  ['Stare mașină:', c.stare],
  ['Lead:', c.lead],
  ['Obs.:', c.obs],
]

/** Textul simplu (și pentru previzualizare). */
export function textMail(c: CampuriMail, stari: StareRand[]): string {
  const { atasate, necesare } = liste(stari)
  const parti = [SALUT, CERERE, RANDURI_DATE(c).map(([e, v]) => `${e} ${v}`.trimEnd()).join('\n')]
  if (atasate.length) parti.push('Am atașat următoarele documente:\n' + atasate.map((x) => '• ' + x).join('\n'))
  if (necesare.length) parti.push('Necesar:\n' + necesare.map((x) => '• ' + x).join('\n'))
  return parti.join('\n\n')
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** Varianta formatată (bold, subliniat, liste), ca în mailurile utilizatorului — se lipește așa în Gmail. */
export function htmlMail(c: CampuriMail, stari: StareRand[]): string {
  const { atasate, necesare } = liste(stari)
  const ul = (xs: string[]) => '<ul>' + xs.map((x) => `<li>${esc(x)}</li>`).join('') + '</ul>'
  let h = `<div style="font-family:Arial,sans-serif;font-size:13px">`
  h += `<p>${SALUT}</p><p>${esc(CERERE)}</p>`
  // ca în modelul utilizatorului: la „Lead” e îngroșată și valoarea („Lead: WALK IN” tot bold)
  h += '<p>' + RANDURI_DATE(c).map(([e, v]) => (e === 'Lead:' ? `<b>${esc(e)} ${esc(v)}</b>` : `<b>${esc(e)}</b> ${esc(v)}`)).join('<br>') + '</p>'
  if (atasate.length) h += `<p><b><u>Am atașat următoarele documente</u></b>:</p>${ul(atasate)}`
  if (necesare.length) h += `<p><b><u>Necesar</u></b>:</p>${ul(necesare)}`
  return h + '</div>'
}
