// Text de selectat peste documentele dosarului (cerut 15.12.2026, „ca la Windows… să pot da copy din poză”,
// apoi: „să nu trag eu pătrate, să scaneze pagina, să le am scanate, doar să dau copy”).
// Fiecare pagină primește un strat de text invizibil, pus exact peste literele din imagine (ca pdf.js):
// selectezi cu mouse-ul, Ctrl+C. Textul vine din:
//  - PDF cu text (NC-urile generate) → pdf.js, instant și exact;
//  - poză / PDF scanat → OCR pe toată pagina (Tesseract, un singur „worker” păstrat), o dată pe fișier.
// Nimic nu pleacă din browser.

declare const pdfjsLib: {
  getDocument: (opts: { data: ArrayBuffer; disableWorker: boolean }) => { promise: Promise<PdfDoc> }
}
interface PdfDoc {
  numPages: number
  getPage: (n: number) => Promise<PdfPagina>
}
interface PdfPagina {
  getTextContent: () => Promise<{ items: { str: string; transform?: number[]; width?: number }[] }>
  getViewport: (opts: { scale: number }) => { width: number; height: number }
  render: (opts: { canvasContext: CanvasRenderingContext2D; viewport: unknown }) => { promise: Promise<void> }
}
type Bbox = { x0: number; y0: number; x1: number; y1: number }
declare const Tesseract: {
  createWorker: (lang: string) => Promise<{
    recognize: (img: HTMLCanvasElement) => Promise<{ data: { lines?: { text: string; bbox: Bbox; words?: { text: string; bbox: Bbox; confidence?: number }[] }[] } }>
    setParameters: (p: Record<string, string>) => Promise<unknown>
  }>
}

/** O bucată de text (cuvânt / fragment), în fracții din pagină (0–1), de sus în jos. */
export type Bucata = { s: string; x: number; y: number; w: number; h: number }
/** Un rând (la copiere rândurile ies pe linii separate). */
export type Rand = Bucata[]

async function deschidePdf(f: File): Promise<PdfDoc> {
  return pdfjsLib.getDocument({ data: await f.arrayBuffer(), disableWorker: true }).promise
}

function grupeazaRanduri(b: Bucata[]): Rand[] {
  b.sort((p, q) => p.y + p.h / 2 - (q.y + q.h / 2))
  const randuri: Rand[] = []
  for (const x of b) {
    const r = randuri[randuri.length - 1]
    const c = x.y + x.h / 2
    if (r && Math.abs(r[0].y + r[0].h / 2 - c) < Math.min(r[0].h, x.h) * 0.6) r.push(x)
    else randuri.push([x])
  }
  for (const r of randuri) r.sort((p, q) => p.x - q.x)
  return randuri
}

async function dinPdf(pg: PdfPagina): Promise<Rand[]> {
  const vp = pg.getViewport({ scale: 1 })
  const b: Bucata[] = []
  for (const it of (await pg.getTextContent()).items) {
    const t = it.transform
    if (!it.str?.trim() || !t) continue
    const h = Math.hypot(t[2], t[3]) || 10
    const w = it.width || h * 0.5 * it.str.length
    b.push({ s: it.str, x: t[4] / vp.width, y: (vp.height - t[5] - h * 0.85) / vp.height, w: w / vp.width, h: (h * 1.05) / vp.height })
  }
  return grupeazaRanduri(b)
}

// ---------- OCR ----------
let worker: ReturnType<typeof Tesseract.createWorker> | null = null
/** Pornește OCR-ul dinainte (prima pagină nu mai așteaptă încărcarea limbii). */
export function pregatesteOcr(): void {
  if (worker || typeof Tesseract === 'undefined') return
  worker = Tesseract.createWorker('ron+eng')
    .then(async (w) => {
      await w.setParameters({ preserve_interword_spaces: '1' })
      return w
    })
    .catch((e) => {
      worker = null
      throw e
    })
}
// o singură pagină odată în OCR (worker-ul e unul), în ordinea cerută
let coada: Promise<unknown> = Promise.resolve()

async function dinImagine(c: HTMLCanvasElement): Promise<Rand[]> {
  pregatesteOcr()
  if (!worker) throw new Error('Citirea din poze nu s-a încărcat (verifică internetul).')
  const w = await worker
  const sarcina = coada.then(() => w.recognize(c))
  coada = sarcina.catch(() => undefined)
  const { data } = await sarcina
  const b: Bucata[] = []
  for (const l of data.lines ?? []) {
    for (const cuv of l.words ?? []) {
      const s = cuv.text.replace(/[|]/g, '').trim()
      if (!s || (cuv.confidence ?? 100) < 15) continue
      const bb = cuv.bbox
      b.push({ s, x: bb.x0 / c.width, y: bb.y0 / c.height, w: (bb.x1 - bb.x0) / c.width, h: (bb.y1 - bb.y0) / c.height })
    }
  }
  return grupeazaRanduri(b)
}

/** Imaginea pentru OCR: pozele mici se măresc (literele trebuie să aibă ~30 px), gri cu contrast. */
function pentruOcr(src: CanvasImageSource, W: number, H: number): HTMLCanvasElement {
  const f = Math.max(1, Math.min(2.5, 2200 / W))
  const c = document.createElement('canvas')
  c.width = Math.round(W * f)
  c.height = Math.round(H * f)
  const ctx = c.getContext('2d')!
  ctx.imageSmoothingQuality = 'high'
  ctx.filter = 'grayscale(1) contrast(1.15)'
  ctx.drawImage(src, 0, 0, c.width, c.height)
  return c
}

const cache = new WeakMap<File, Map<number, Promise<Rand[]>>>()

/**
 * Rândurile de text ale unei pagini (PDF: pagina, 0 = prima) sau ale unei poze (pagina = 0).
 * Rezultatul se ține minte pe fișier: a doua oară e instant.
 */
export function textPagina(f: File, pagina: number): Promise<Rand[]> {
  let m = cache.get(f)
  if (!m) cache.set(f, (m = new Map()))
  let p = m.get(pagina)
  if (!p) {
    p = (async () => {
      if (/\.pdf$/i.test(f.name) || f.type === 'application/pdf') {
        const pg = await (await deschidePdf(f)).getPage(pagina + 1)
        const r = await dinPdf(pg)
        if (r.flat().reduce((n, b) => n + b.s.length, 0) > 30) return r
        // scanat: pagina randată la ~200 DPI și citită
        const vp = pg.getViewport({ scale: 2.8 })
        const c = document.createElement('canvas')
        c.width = vp.width
        c.height = vp.height
        await pg.render({ canvasContext: c.getContext('2d')!, viewport: vp }).promise
        return dinImagine(pentruOcr(c, c.width, c.height))
      }
      const bmp = await createImageBitmap(f)
      try {
        return await dinImagine(pentruOcr(bmp, bmp.width, bmp.height))
      } finally {
        bmp.close()
      }
    })()
    p.catch(() => m!.delete(pagina))
    m.set(pagina, p)
  }
  return p
}

/** Tot textul paginii, pe rânduri (pentru „Copiază tot”). */
export function textSimplu(r: Rand[]): string {
  return r.map((x) => x.map((b) => b.s).join(' ')).join('\n')
}
