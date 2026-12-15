// Cesiune de creanță (CC) + cerere de despăgubire (CD): datele cedentului, ținute în dosar (`cesiune`),
// valorile derivate pentru formulare și citirea lor din documentele dosarului (NC, talon, CI, împuternicire).
// Reguli din exemplele completate de utilizator (15.12.2026):
// - se completează: păgubitul, CNP/CUI, nr. auto, marca/modelul, nr. dosar, data accidentului, asigurătorul, împuternicitul;
// - sumele, factura, data contractului și bifele de plată rămân goale (opțional se pot scrie);
// - CUI-ul se scrie exact cum e (cu sau fără „RO”);
// - la firme, după „în calitate de CEDENT” se trece împuternicitul; la unele cereri (Asirom) firma apare
//   ca persoană fizică: denumirea la „Subsemnatul”, CUI-ul în locul CNP-ului.
import type { Dosar } from '../types'
import { nrAutoReferinta } from '../referinta-wme'
import { HARTI, type HartaCerere } from './harti'

export type TipCedent = 'PF' | 'PJ'

export interface DateCesiune {
  tip: TipCedent
  nume: string
  adresa: string
  localitate: string
  strada: string
  nr: string
  bl: string
  sc: string
  et: string
  ap: string
  judet: string
  cnp: string
  ciSerie: string
  ciNr: string
  telefon: string
  cui: string
  j: string
  imputernicit: string
  imputernicitCnp: string
  dataEveniment: string
  /** Firma apare pe cerere ca persoană fizică (denumirea la „Subsemnatul”, CUI în locul CNP). */
  caPF: boolean
  /** Formularul de cerere ales de mână (id din HARTI); gol = după asigurător. */
  formular?: string
}

export const CESIUNE_GOALA: DateCesiune = {
  tip: 'PF', nume: '', adresa: '', localitate: '', strada: '', nr: '', bl: '', sc: '', et: '', ap: '', judet: '',
  cnp: '', ciSerie: '', ciNr: '', telefon: '', cui: '', j: '', imputernicit: '', imputernicitCnp: '', dataEveniment: '', caPF: false,
}

const FIRMA = /\b(S\.?R\.?L|S\.?A\b|SA\b|IFN|LEASING|PFA|I\.?I\b|I\.?F\b|S\.?C\.?S|S\.?N\.?C|S\.?C\b|COMPANY|GMBH|LTD|ROMANIA)\b/i
export const parePJ = (nume: string) => FIRMA.test(nume || '')

/** Ce știm deja din dosar, peste ce s-a salvat înainte. */
export function cesiuneDinDosar(d: Dosar): DateCesiune {
  const s = { ...CESIUNE_GOALA, ...(d.cesiune ?? {}) }
  if (!s.nume && d.proprietarPagubit) {
    s.nume = d.proprietarPagubit
    s.tip = parePJ(d.proprietarPagubit) ? 'PJ' : 'PF'
  }
  return s
}

export function hartaPentru(asigurator: string, ales?: string): HartaCerere | undefined {
  if (ales) {
    const h = HARTI.find((x) => x.id === ales)
    if (h) return h
  }
  const n = (asigurator || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase()
  return HARTI.find((h) => h.chei.some((k) => n.includes(k)))
}

/** Numele scurt de pe cesiune („ALLIANZ ȚIRIAC”, „GROUPAMA”) — ca în exemple. */
export function debitorScurt(asigurator: string): string {
  const n = (asigurator || '').toUpperCase()
  if (/ALLIANZ/.test(n)) return 'ALLIANZ ȚIRIAC'
  if (/EAZY/.test(n)) return 'EAZY ASIGURĂRI'
  if (/HELLAS|HD/.test(n)) return 'HD INSURANCE (HELLAS DIRECT)'
  return n
}

function marcaModel(mm: string) {
  const p = (mm || '').trim().split(/\s+/)
  return { marca: p[0] ?? '', model: p.slice(1).join(' ') }
}

// ---------- sume în litere (pentru cine bifează „scrie și sumele”) ----------
const U = ['', 'unu', 'doi', 'trei', 'patru', 'cinci', 'șase', 'șapte', 'opt', 'nouă']
const UF = ['', 'una', 'două', 'trei', 'patru', 'cinci', 'șase', 'șapte', 'opt', 'nouă']
const T = ['zece', 'unsprezece', 'douăsprezece', 'treisprezece', 'paisprezece', 'cincisprezece', 'șaisprezece', 'șaptesprezece', 'optsprezece', 'nouăsprezece']
const Z = ['', '', 'douăzeci', 'treizeci', 'patruzeci', 'cincizeci', 'șaizeci', 'șaptezeci', 'optzeci', 'nouăzeci']
const sub100 = (n: number, f: boolean): string =>
  n < 10 ? (f ? UF : U)[n] : n < 20 ? T[n - 10] : Z[Math.floor(n / 10)] + (n % 10 ? ' și ' + (n % 10 === 1 ? 'unu' : (f ? UF : U)[n % 10]) : '')
function sub1000(n: number, f: boolean) {
  const s = Math.floor(n / 100), r = n % 100
  let o = s ? (s === 1 ? 'o sută' : (s === 2 ? 'două' : U[s]) + ' sute') : ''
  if (r) o += (o ? ' ' : '') + sub100(r, f)
  return o
}
const grup = (n: number, sg: string, pl: string) => (!n ? '' : n === 1 ? sg : sub1000(n, true) + (n % 100 >= 20 || (n >= 100 && n % 100 === 0) ? ' de ' : ' ') + pl)
export function sumaInLitere(v: number): string {
  v = Math.round(v * 100) / 100
  const i = Math.floor(v), b = Math.round((v - i) * 100)
  const p: string[] = []
  if (Math.floor(i / 1e6)) p.push(grup(Math.floor(i / 1e6), 'un milion', 'milioane'))
  if (Math.floor(i / 1000) % 1000) p.push(grup(Math.floor(i / 1000) % 1000, 'o mie', 'mii'))
  const r = i % 1000
  if (r) p.push(r === 1 && !p.length ? 'un' : r === 2 && !p.length ? 'doi' : sub1000(r, false))
  let w = p.join(' ') || 'zero'
  w += i === 1 ? ' leu' : i >= 20 && (i % 100 >= 20 || i % 100 === 0) ? ' de lei' : ' lei'
  if (b) w += ' și ' + (b === 1 ? 'un ban' : sub100(b, false) + (b >= 20 ? ' de bani' : ' bani'))
  return w
}
function numar(s: string) {
  s = (s || '').replace(/\s|lei|ron/gi, '')
  if (!s) return NaN
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s) || /^\d+,\d+$/.test(s)) return parseFloat(s.replace(/\./g, '').replace(',', '.'))
  return parseFloat(s.replace(/,/g, ''))
}

export interface Optiuni {
  /** Scrie și suma, factura, data (în exemple rămân goale). */
  sume: boolean
  suma: string
  factura: string
  data: string
}

/** Valorile folosite de formulare (CC și CD). */
export function valori(d: Dosar, c: DateCesiune, o: Optiuni, harta?: HartaCerere): { v: Record<string, string | boolean>; tipFormular: TipCedent } {
  // rubricile goale ale adresei se iau din rândul întreg (localitatea = prima bucată, dacă nu scrie „mun./loc.”)
  const imp = imparteAdresa(c.adresa)
  if (!imp.localitate && c.adresa.includes(',')) imp.localitate = c.adresa.split(',')[0].trim()
  c = { ...c }
  for (const k of ['localitate', 'strada', 'nr', 'bl', 'sc', 'et', 'ap', 'judet'] as const) if (!c[k] && imp[k]) c[k] = imp[k]!
  const PJ = c.tip === 'PJ'
  const caPF = PJ && (c.caPF || !!harta?.pjCaPF)
  const { marca, model } = marcaModel(d.marcaModel)
  const adresaRest = [
    c.strada && 'Str. ' + c.strada.replace(/^str(ada)?\.?\s*/i, ''), c.nr && 'nr. ' + c.nr, c.bl && 'bl. ' + c.bl,
    c.sc && 'sc. ' + c.sc, c.et && 'et. ' + c.et, c.ap && 'ap. ' + c.ap, c.judet && (/sector/i.test(c.judet) ? c.judet : 'jud. ' + c.judet),
  ].filter(Boolean).join(', ')
  const adresa = c.adresa || [c.localitate, adresaRest].filter(Boolean).join(', ')
  const nrAuto = nrAutoReferinta(d.nrAutoPagubit)
  const ev = c.dataEveniment.match(/(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})/)
  const az = o.data.match(/(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})/)
  const n = numar(o.suma)
  const v: Record<string, string | boolean> = {
    // cesiunea
    cedent_nume: c.nume, cedent_adresa: adresa, cedent_cnp: c.cnp, cedent_cui: c.cui, cedent_j: c.j,
    reprezentant: c.imputernicit, debitor: debitorScurt(d.asigurator), marca, model, nr_auto: nrAuto,
    dosar_nr: d.nrDosar, factura_nr: o.factura, suma: o.suma, suma_debit: o.suma, data: o.data,
    // cererile
    pagubit: c.nume, cnp: PJ ? '' : c.cnp, cui: PJ ? c.cui : '', cod: PJ ? c.cui : c.cnp,
    cod_box: (PJ ? c.cui : c.cnp).replace(/\s/g, ''),
    firma: PJ ? c.nume : '', semnatar: PJ ? c.imputernicit : c.nume, cod_semnatar: PJ ? c.imputernicitCnp : c.cnp,
    nume_clar: PJ ? c.imputernicit || c.nume : c.nume, cnp_gp: PJ ? c.imputernicitCnp : c.cnp,
    adresa, adr_rest: adresaRest || adresa, adr_localitate: c.localitate, adr_strada: c.strada, adr_nr: c.nr, adr_bl: c.bl,
    adr_sc: c.sc, adr_et: c.et, adr_ap: c.ap, adr_judet: c.judet,
    adr_sector: /sector/i.test(c.judet) ? c.judet.replace(/sector(ul)?\s*/i, '') : '',
    telefon: c.telefon, email: '', ci_serie: c.ciSerie, ci_nr: c.ciNr,
    marca_model: d.marcaModel, vehicul_scurt: d.marcaModel,
    bun_avariat: ['Autoturism', d.marcaModel, nrAuto].filter(Boolean).join(' '),
    vehicul: ['Autoturism ' + d.marcaModel, nrAuto && 'nr. înmatriculare ' + nrAuto].filter(Boolean).join(', '),
    data_eveniment: c.dataEveniment, ev_zi: ev?.[1].padStart(2, '0') ?? '', ev_luna: ev?.[2].padStart(2, '0') ?? '', ev_an: ev?.[3] ?? '',
    azi_zi: az?.[1] ?? '', azi_luna: az?.[2] ?? '', azi_an: az?.[3] ?? '', loc_data: o.data ? 'Oradea, ' + o.data : '',
    suma_litere: isFinite(n) ? sumaInLitere(n) : '', vinovat: '', polita_serie: '', polita_nr: '',
    dosar_nr_hdr: (d.nrDosar || '').replace(/^\s*HDR[\s/-]*/i, ''),
    iban: 'RO79INGB0018000036358911', banca: 'ING BANK', titular: 'AUTONOM SERVICES SA',
    _sume: o.sume,
  }
  if (caPF) {
    v.semnatar = c.nume
    v.cod_semnatar = c.cui
    v.cnp = c.cui.replace(/\s/g, '')
    v.firma = ''
  }
  return { v, tipFormular: caPF ? 'PF' : c.tip }
}

// ---------- citirea din documente (text din OCR / PDF) ----------
const faraDiac = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '')

export function cnpValid(c: string): boolean {
  if (!/^[1-9]\d{12}$/.test(c)) return false
  const k = '279146358279'
  let s = 0
  for (let i = 0; i < 12; i++) s += +c[i] * +k[i]
  let r = s % 11
  if (r === 10) r = 1
  return r === +c[12]
}

function curat(s: string) {
  return s.replace(/\s+/g, ' ').replace(/^[\s:.,;\-–]+|[\s:.,;\-–]+$/g, '').trim()
}

/** Ce se poate scoate din textul unui document: CNP-uri valide, CUI, J, data accidentului, împuternicit, adresă. */
export interface DinDocument {
  cnp: string[]
  cui: string
  j: string
  dataEveniment: string
  imputernicit: string
  adresa: string
  ciSerie: string
  ciNr: string
}

export function extrageDinText(text: string): DinDocument {
  const t = faraDiac(text || '')
  const r: DinDocument = { cnp: [], cui: '', j: '', dataEveniment: '', imputernicit: '', adresa: '', ciSerie: '', ciNr: '' }
  // CNP: 13 cifre cu cifra de control corectă (OCR-ul pune uneori spații între cifre)
  for (const m of t.matchAll(/(?<!\d)(\d(?: ?\d){12,40})(?!\d)/g)) {
    const cifre = m[1].replace(/ /g, '')
    // doar exact 13 cifre (altfel ferestre din IBAN-uri/numere lungi ar da CNP-uri „valide” din întâmplare)
    if (cifre.length === 13 && cnpValid(cifre) && !r.cnp.includes(cifre)) r.cnp.push(cifre)
  }
  const cui = t.match(/\b(?:C\.?U\.?I\.?|C\.?I\.?F\.?|cod (?:unic de inregistrare|fiscal))\s*[:.]?\s*((?:RO\s?)?\d{2,10})\b/i)
  if (cui) r.cui = cui[1].replace(/\s/g, '').toUpperCase()
  const j = t.match(/\bJ\s?\d{13}\b/) || t.match(/\bJ\s?\d{1,2}\s?\/\s?\d{1,7}\s?\/\s?\d{4}\b/)
  if (j) r.j = j[0].replace(/\s/g, '').toUpperCase()
  const ev = t.match(/data\s+(?:producerii\s+)?(?:evenimentului|accidentului|daunei|incidentului)[^\d]{0,25}(\d{1,2}[./-]\d{1,2}[./-]\d{2,4})/i)
    || t.match(/(?:eveniment|accident)\s+(?:din|produs (?:la|in) data de)[^\d]{0,15}(\d{1,2}[./-]\d{1,2}[./-]\d{2,4})/i)
  if (ev) r.dataEveniment = ev[1].replace(/[/-]/g, '.')
  // împuternicirea: „împuternicesc pe (dl./dna.) NUME”, „împuternicit: NUME”
  const imp = t.match(/imputernic\w*\s+(?:pe\s+)?(?:d(?:l|na|-l|-na)\.?\s+)?([A-Z][A-Za-z-]+(?:\s+[A-Z][A-Za-z-]+){1,3})/)
    || t.match(/imputernicit\s*[:.]\s*([A-Z][A-Za-z-]+(?:\s+[A-Z][A-Za-z-]+){1,3})/i)
  if (imp && !/^(SA|SRL|IFN|CNP)$/i.test(imp[1])) r.imputernicit = curat(imp[1]).toUpperCase()
  const adr = t.match(/(?:domicili\w*(?:\s+in)?|adresa|sediu(?:l)?(?:\s+social)?(?:\s+in)?)\s*[:.]?\s*([^\n]{8,120})/i)
  if (adr) r.adresa = curat(adr[1].split(/\b(?:CNP|CUI|tel|telefon|e-?mail|nr\.? de ordine)\b/i)[0])
  const ci = t.match(/\bseria\s*[:.]?\s*([A-Z]{2})\s*(?:nr\.?|numar(?:ul)?)\s*[:.]?\s*(\d{6})\b/i)
  if (ci) {
    r.ciSerie = ci[1].toUpperCase()
    r.ciNr = ci[2]
  }
  return r
}

/** Împarte o adresă scrisă pe un rând în bucăți (pentru formularele cu rubrici separate). */
export function imparteAdresa(a: string): Partial<DateCesiune> {
  const s = ' ' + a + ' '
  const g = (re: RegExp) => s.match(re)?.[1]?.trim() ?? ''
  const strada = g(/\b(?:str(?:ada)?|bd|b-dul|bulevardul|calea|sos(?:eaua)?|aleea|piata)\.?\s+([^,]+?)(?=,|\s+nr\b)/i)
  return {
    strada,
    nr: g(/\bnr\.?\s*([\w/-]+)/i),
    bl: g(/\bbl(?:oc)?\.?\s*([\w-]+)/i),
    sc: g(/\bsc(?:ara)?\.?\s*([\w-]+)/i),
    et: g(/\bet(?:aj)?\.?\s*([\w-]+)/i),
    ap: g(/\bap(?:artament)?\.?\s*([\w-]+)/i),
    judet: g(/\b(?:jud(?:etul)?|jud)\.?\s*([A-Za-zăâîșțĂÂÎȘȚ-]+)/i) || g(/\b(sector(?:ul)?\s*\d)/i),
    localitate: g(/\b(?:mun(?:icipiul)?|loc(?:alitatea)?|oras(?:ul)?|com(?:una)?|sat(?:ul)?)\.?\s+([A-Za-zăâîșțĂÂÎȘȚ-]+(?:\s[A-Za-zăâîșțĂÂÎȘȚ-]+)?)/i),
  }
}
