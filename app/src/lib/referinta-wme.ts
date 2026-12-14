import type { Dosar, TipDosar } from './types'

// Referința din WMe = subiectul mailului către autoînlocuire (procedura obligatorie din 14.12.2026):
// 1. RCA:               nr. auto păgubit / RCA / nr. dosar / asigurator vinovat          (B 100 ATM / RCA / U21204192312 / Groupama)
// 2. Decontare directă: nr. auto păgubit / DECONTARE DIRECTA / nr. dosar / asig. păgubit (B 100 ATM / DECONTARE DIRECTA / U21204192312 / Groupama)
// 3. Casco cu regres:   nr. auto păgubit / CASCO <asig. casco> REGRES <asig. RCA vinovat> / nr. dosar (B 100 ATM / CASCO Allianz REGRES Grawe / ZB521321)
// 4. Casco:             nr. auto păgubit / CASCO / nr. dosar / asigurator păgubit        (B 100 ATM / CASCO / K21204192312 / Groupama)
// Asiguratorul din dosar e mereu cel care deschide dosarul (vinovatul la RCA, păgubitul la decontare/casco).

export type { TipDosar }

export const TIPURI_DOSAR: { cheie: TipDosar; nume: string; scurt: string }[] = [
  { cheie: 'rca', nume: 'RCA vinovat', scurt: 'RCA' },
  { cheie: 'dd', nume: 'Decontare directă', scurt: 'Decontare directă' },
  { cheie: 'casco_regres', nume: 'Casco cu regres', scurt: 'Casco cu regres' },
  { cheie: 'casco', nume: 'Casco', scurt: 'Casco' },
]

export const numeTip = (t: TipDosar) => TIPURI_DOSAR.find((x) => x.cheie === t)?.nume ?? ''

/** Eticheta asiguratorului din dosar, după tip (cine e el în dosarul ăsta). */
export const rolAsigurator = (t: TipDosar) =>
  t === 'rca' ? 'Asigurator vinovat' : t === 'casco_regres' ? 'Asigurator casco' : 'Asigurator păgubit'

const MARE = (s?: string | null) => (s ?? '').trim().toLocaleUpperCase('ro-RO')

/** Nr. de dosar fără prefixele/sufixele pe care procedura le taie (fără să știm asiguratorul — pentru comparații). */
function curataGeneric(s: string): string {
  if (/^HDR/.test(s)) return s.replace(/-.*$/, '')
  s = s.replace(/\/\d{1,2}$/, '') // Generali: „/1” de la final
  const i = s.lastIndexOf('/')
  if (i >= 0) s = s.slice(i + 1)
  return s.replace(/^[A-Z]{1,2}[-.]+(?=\d)/, '') // Grawe: „TM-”
}

/** Numărul de dosar așa cum se scrie în referință:
 *  TM-10-00036151-2026 → 10-00036151-2026 (Grawe) · BU / ZB928326 → ZB928326 (Allianz) · HDR121198-04fgD → HDR121198 (Hellas)
 *  RA23/BH/26/33243085 → 33243085 (Asirom) · SB / 202650523186-R /1 → 202650523186-R (Generali)
 *  RCA/CS/26/10323505 → 10323505 (Omniasig) · Groupama (U…/K…) și Axeria (TM26R64506) rămân întregi. */
export function nrDosarReferinta(nr?: string | null, asigurator?: string | null): string {
  const s = MARE(nr).replace(/\s+/g, '')
  if (!s) return ''
  const a = (asigurator ?? '').toLowerCase()
  if (/groupama|axeria/.test(a)) return s.replace(/\/\d{1,2}$/, '')
  if (/grawe/.test(a)) return s.replace(/^[A-Z]{1,2}[-.]+(?=\d)/, '')
  return curataGeneric(s)
}

/** Același dosar chiar dacă unul e scris întreg și celălalt tăiat după procedură („RA23/BH/26/33243085” = „33243085”). */
export function acelasiNrReferinta(a?: string | null, b?: string | null): boolean {
  const n = (x?: string | null) => curataGeneric(MARE(x).replace(/\s+/g, '')).replace(/[^A-Z0-9]/g, '')
  const x = n(a)
  const y = n(b)
  return x.length >= 5 && x === y
}

/** Tipul propus din nr. de dosar (RCA dacă nu se vede altceva — decontarea directă nu se poate ghici). */
export function tipDosarPropus(d: (Pick<Dosar, 'nrDosar' | 'asigurator'> & { tipPropus?: TipDosar }) | null): TipDosar {
  if (d?.tipPropus) return d.tipPropus
  const nr = MARE(d?.nrDosar).replace(/\s+/g, '')
  const a = (d?.asigurator ?? '').toLowerCase()
  if (/groupama/.test(a) && /^K/.test(nr)) return 'casco'
  if (/generali/.test(a) && /-C(\/\d+)?$/.test(nr)) return 'casco'
  if (/omniasig/.test(a) && /^CA\//.test(nr)) return 'casco'
  return 'rca'
}

/** Tipul folosit: cel ales în dosar, altfel cel propus. */
export const tipDosar = (d: Dosar) => d.tipDosar ?? tipDosarPropus(d)

/** Nr. auto RO cu spații, ca în model: „B100ATM” → „B 100 ATM”, „BH27MLN” → „BH 27 MLN”. Altfel rămâne cum e. */
export function nrAutoReferinta(nr?: string | null): string {
  const s = MARE(nr)
  const m = s.replace(/[\s-]+/g, '').match(/^([A-Z]{1,2})(\d{2,3})([A-Z]{3})$/)
  return m ? `${m[1]} ${m[2]} ${m[3]}` : s
}

/** Numele asiguratorului ca în model („Groupama”, „Allianz”). */
function numeAsigurator(a?: string | null): string {
  const s = (a ?? '').trim()
  return s ? s.charAt(0).toLocaleUpperCase('ro-RO') + s.slice(1) : ''
}

export interface PartiReferinta {
  tip: TipDosar
  nrAuto: string
  nrDosar: string
  asigurator: string
  /** doar la Casco cu regres: asiguratorul RCA al vinovatului */
  regres: string
}

export function compuneReferinta(p: PartiReferinta): string {
  const auto = nrAutoReferinta(p.nrAuto)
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

export function partiDinDosar(d: Dosar): PartiReferinta {
  return {
    tip: tipDosar(d),
    nrAuto: MARE(d.nrAutoPagubit),
    nrDosar: nrDosarReferinta(d.nrDosar, d.asigurator),
    asigurator: d.asigurator ?? '',
    regres: d.asiguratorRegres ?? '',
  }
}

/** Referința WMe a dosarului (= subiectul mailului către autoînlocuire). */
export const referintaDosar = (d: Dosar) => (d.nrAutoPagubit || d.nrDosar ? compuneReferinta(partiDinDosar(d)) : '')

/** Ce lipsește ca referința să fie completă (ex. asiguratorul de regres). */
export function lipsuriReferinta(d: Dosar): string[] {
  const p = partiDinDosar(d)
  const l: string[] = []
  if (!p.nrAuto) l.push('nr. auto păgubit')
  if (!p.nrDosar) l.push('nr. dosar')
  if (!p.asigurator) l.push('asiguratorul')
  if (p.tip === 'casco_regres' && !p.regres) l.push('asiguratorul RCA al vinovatului')
  return l
}

/** Citește o referință în format nou (de pe contractul final sau lipită în căutare).
 *  „B 100 ATM / RCA / U21204192312 / Groupama”, „B 100 ATM / CASCO Allianz REGRES Grawe / ZB521321” … */
export function citesteReferinta(text: string): (Omit<PartiReferinta, 'nrAuto'> & { nrAuto: string }) | null {
  const t = text.replace(/\s+/g, ' ')
  const AUTO = String.raw`([A-Z]{1,2}\s?-?\s?\d{2,3}\s?-?\s?[A-Z]{3})`
  const NR = String.raw`([A-Z0-9](?:[A-Z0-9]|-(?=[A-Z0-9])){3,29})`
  const ASIG = String.raw`([A-Za-zĂÂÎȘȚăâîșț]{3,20})`
  const regres = t.match(new RegExp(`${AUTO}\\s*/\\s*CASCO\\s+${ASIG}\\s+REGRES\\s+${ASIG}\\s*/\\s*${NR}`, 'i'))
  if (regres) {
    return { tip: 'casco_regres', nrAuto: regres[1].replace(/[\s-]/g, '').toUpperCase(), asigurator: regres[2], regres: regres[3], nrDosar: regres[4].toUpperCase() }
  }
  const m = t.match(new RegExp(`${AUTO}\\s*/\\s*(RCA|DECONTARE\\s*DIRECT[AĂ]|CASCO)\\s*/\\s*${NR}(?:\\s*/\\s*${ASIG})?`, 'i'))
  if (!m) return null
  const cuv = m[2].toUpperCase()
  const tip: TipDosar = cuv === 'RCA' ? 'rca' : cuv.startsWith('CASCO') ? 'casco' : 'dd'
  return { tip, nrAuto: m[1].replace(/[\s-]/g, '').toUpperCase(), nrDosar: m[3].toUpperCase(), asigurator: m[4] ?? '', regres: '' }
}

// ── Afișare peste tot în formatul referinței (cererea utilizatorului, 14.12.2026: „peste tot la fel”) ──────────
// În dosar numerele rămân salvate cum sunt (nr. auto fără spații, nr. dosar întreg — trebuie pentru comparații,
// contract, Document intrare/ieșire); pe ecran și în exporturi apar ca în WMe.
/** Nr. auto de afișat: „BH19SNI” → „BH 19 SNI”. */
export const afisAuto = (nr?: string | null) => nrAutoReferinta(nr)
/** Nr. dosar de afișat, tăiat după procedură: „RA23/BH/26/33243085” → „33243085”. */
export const afisDosar = (d: Pick<Dosar, 'nrDosar' | 'asigurator'>) => nrDosarReferinta(d.nrDosar, d.asigurator)
