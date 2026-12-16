import { docLabelText, numeScurtDoc } from './documente'
import { getEmailCurent } from './folder-local'
import type { Dosar } from './types'

// „Activitate recentă” cu cine ce a făcut (27.11.2026, cererea utilizatorului): la fiecare salvare a unui
// dosar se compară cu versiunea de dinainte și se adaugă în dosar un rând scurt („a marcat predat”), cu
// emailul celui logat. Se țin ultimele MAX_JURNAL rânduri pe dosar. Salvările automate care schimbă doar
// lista de fișiere de pe PC (laptop-sync) nu intră în jurnal.

export interface IntrareJurnal {
  /** ISO */
  la: string
  /** emailul celui care a făcut schimbarea ('' în demo) */
  cine: string
  ce: string
}

const MAX_JURNAL = 15

// câmpuri care nu înseamnă o acțiune a cuiva
const IGNORATE = new Set(['updatedAt', 'laptopuri', 'jurnal', 'clientCititV', 'categoriiFolder', 'endManual', 'contractIncarcatDe', 'tipPropus', 'cesiune'])

const ETICHETE: Record<string, string> = {
  nrDosar: 'nr. dosar',
  nrRezervare: 'nr. rezervare',
  nrAutoPagubit: 'nr. auto păgubit',
  marcaModel: 'mașina păgubită',
  nrAutoInlocuire: 'mașina de înlocuire',
  marcaModelInlocuire: 'mașina de înlocuire',
  asigurator: 'asiguratorul',
  tipDosar: 'tipul dosarului',
  asiguratorRegres: 'asiguratorul de regres',
  clasaAuto: 'clasa',
  vehicul: 'starea mașinii',
  service: 'service-ul',
  telClient: 'telefonul clientului',
  numeClient: 'clientul',
  telService: 'telefonul service-ului',
  proprietarPagubit: 'proprietarul',
  start: 'data predării',
  end: 'data preluării',
  dataOferta: 'data ofertei',
  dte: 'DTE',
  etichetaOptionale: 'documentele „nu se aplică”',
}

const egal = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)

/** Ce s-a schimbat între două versiuni, în cuvinte („a marcat predat”, „a adăugat CC”). [] = nimic de notat. */
export function descrieSchimbarea(vechi: Dosar | undefined, nou: Dosar): string[] {
  if (!vechi) return ['a creat dosarul']
  const v = vechi as unknown as Record<string, unknown>
  const n = nou as unknown as Record<string, unknown>
  const schimbate = [...new Set([...Object.keys(v), ...Object.keys(n)])].filter((k) => !IGNORATE.has(k) && !egal(v[k], n[k]))
  if (schimbate.length === 0) return []
  const out: string[] = []
  const are = (k: string) => schimbate.includes(k)

  if (are('status')) {
    if (n.status === 'finalizat') out.push('a finalizat dosarul')
    else if (v.status === 'finalizat') out.push('a redeschis dosarul')
  }
  if (are('preluatBifat')) out.push(n.preluatBifat ? 'a marcat preluat' : 'a anulat preluarea')
  if (are('predatBifat')) out.push(n.predatBifat ? 'a marcat predat' : 'a anulat predarea')
  else if (are('nepredat') && n.nepredat) out.push('a anulat predarea')

  if (are('documente')) {
    const idVechi = new Set((vechi.documente ?? []).map((x) => x.id))
    const idNou = new Set((nou.documente ?? []).map((x) => x.id))
    const adaugate = (nou.documente ?? []).filter((x) => !idVechi.has(x.id))
    const sterse = (vechi.documente ?? []).filter((x) => !idNou.has(x.id))
    if (adaugate.length) out.push('a adăugat ' + [...new Set(adaugate.map((x) => numeScurtDoc(x.eticheta)))].join(', '))
    if (sterse.length) out.push('a șters ' + [...new Set(sterse.map((x) => numeScurtDoc(x.eticheta)))].join(', '))
    if (!adaugate.length && !sterse.length) out.push('a mutat un document în altă categorie')
  }
  if (are('contractFinalIncarcat') || are('valoareContract') || are('zileContractFinal')) {
    if (n.contractFinalIncarcat || n.zileContractFinal) out.push('a încărcat ' + docLabelText('contract').toLowerCase())
  }
  if (are('zileDeviz')) out.push(n.zileDeviz ? `a pus zilele din deviz (${n.zileDeviz})` : 'a șters zilele din deviz')
  if (are('notes')) out.push('a modificat observațiile')
  if (are('amintesteMi') || are('amintesteLa') || are('amintesteNota')) out.push(n.amintesteMi ? 'a pus un reminder' : 'a scos reminderul')

  const tratate = new Set([
    'status', 'preluatBifat', 'preluatLa', 'predatBifat', 'nepredat', 'documente', 'contractFinalIncarcat', 'valoareContract',
    'valoareContractCuTVA', 'zileContractFinal', 'dataPlecareContract', 'dataPredareContract', 'comisionProcent',
    'zileDeviz', 'zileDevizExplicatie', 'zileDevizFormula', 'notes', 'amintesteMi', 'amintesteLa', 'amintesteNota',
  ])
  // data preluării se recalculează singură odată cu zilele din deviz / bifele — nu o mai pomenim separat
  const restul = schimbate.filter((k) => !tratate.has(k) && !(k === 'end' && out.length))
  if (restul.length) {
    const nume = [...new Set(restul.map((k) => ETICHETE[k]).filter(Boolean))]
    out.push(nume.length ? 'a modificat ' + nume.slice(0, 3).join(', ') : 'a modificat dosarul')
  }
  return out
}

/** Dosarul cu rândul nou în jurnal (sau neschimbat, dacă nu e nimic de notat). */
export function cuJurnal(vechi: Dosar | undefined, nou: Dosar): Dosar {
  const ce = descrieSchimbarea(vechi, nou)
  if (ce.length === 0) return nou
  const intrare: IntrareJurnal = { la: new Date().toISOString(), cine: getEmailCurent(), ce: ce.join(', ') }
  const anterior = vechi?.jurnal ?? nou.jurnal ?? []
  // aceeași acțiune a aceluiași om repetată în câteva minute (ex. observațiile salvate de 2 ori) = un singur rând
  const ultim = anterior[0]
  const repetat = ultim && ultim.cine === intrare.cine && ultim.ce === intrare.ce && Date.now() - Date.parse(ultim.la) < 5 * 60_000
  const jurnal = [intrare, ...(repetat ? anterior.slice(1) : anterior)].slice(0, MAX_JURNAL)
  return { ...nou, jurnal }
}
