// Generarea documentelor (încărcat lazy — pdf-lib și pizzip nu intră în pachetul principal):
// - cererea de despăgubire: formularul ORIGINAL al asigurătorului, cu textul scris peste rubrici (nu se rearanjează nimic);
// - cesiunea de creanță: șablonul Word Autonom (cu antetul și sigla), câmpurile {…} înlocuite; ce e gol rămâne cu puncte.
import { PDFDocument, rgb, type PDFFont, type PDFPage } from 'pdf-lib'
import fontkit from '@pdf-lib/fontkit'
import PizZip from 'pizzip'
import arimoLatinUrl from '@fontsource/arimo/files/arimo-latin-400-normal.woff?url'
import arimoExtUrl from '@fontsource/arimo/files/arimo-latin-ext-400-normal.woff?url'
import type { HartaCerere } from './harti'
import type { TipCedent } from './date'

const pdfuri = import.meta.glob('./formulare/*.pdf', { query: '?url', import: 'default', eager: true }) as Record<string, string>
const docxuri = import.meta.glob('./formulare/*.docx', { query: '?url', import: 'default', eager: true }) as Record<string, string>

// formularele și fontul se descarcă o singură dată (previzualizarea le folosește la fiecare schimbare)
const incarcate = new Map<string, Promise<ArrayBuffer>>()
async function octeti(url: string): Promise<ArrayBuffer> {
  if (!incarcate.has(url)) {
    incarcate.set(
      url,
      fetch(url).then((r) => {
        if (!r.ok) throw new Error('Nu am putut încărca ' + url.split('/').pop() + ' (' + r.status + ').')
        return r.arrayBuffer()
      }),
    )
  }
  try {
    return (await incarcate.get(url)!).slice(0)
  } catch (e) {
    incarcate.delete(url)
    throw e
  }
}

// Arimo vine în două bucăți: „latin” (și â, î) și „latin-ext” (ă, ș, ț…) — ca la Documentul intrare/ieșire.
const LATIN = /^[\u0000-ÿıŒœʻʼˆ˚˜ -⁯€™−∕]$/
type Font = { latin: PDFFont; ext: PDFFont }
type Bucata = { text: string; font: PDFFont }
function bucati(text: string, f: Font): Bucata[] {
  const out: Bucata[] = []
  for (const ch of text) {
    const font = LATIN.test(ch) ? f.latin : f.ext
    const ult = out[out.length - 1]
    if (ult && ult.font === font) ult.text += ch
    else out.push({ text: ch, font })
  }
  return out
}
const latime = (b: Bucata[], s: number) => b.reduce((x, y) => x + y.font.widthOfTextAtSize(y.text, s), 0)
const CERNEALA = rgb(0.05, 0.1, 0.35)
function scrie(pag: PDFPage, H: number, b: Bucata[], x: number, top: number, s: number) {
  let cx = x
  for (const y of b) {
    pag.drawText(y.text, { x: cx, y: H - top, size: s, font: y.font, color: CERNEALA })
    cx += y.font.widthOfTextAtSize(y.text, s)
  }
}

const SUME = ['suma', 'suma_litere', 'factura_nr', 'data', 'loc_data', 'azi_zi', 'azi_luna', 'azi_an']

export async function cererePdf(harta: HartaCerere, v: Record<string, string | boolean>, tip: TipCedent): Promise<Uint8Array> {
  const url = pdfuri[`./formulare/${harta.fisier}.pdf`]
  if (!url) throw new Error('Lipsește formularul ' + harta.nume)
  const [pdfB, latinB, extB] = await Promise.all([octeti(url), octeti(arimoLatinUrl), octeti(arimoExtUrl)])
  const doc = await PDFDocument.load(pdfB, { ignoreEncryption: true })
  doc.registerFontkit(fontkit)
  const f: Font = { latin: await doc.embedFont(latinB, { subset: true }), ext: await doc.embedFont(extB, { subset: true }) }
  const pag = doc.getPages()[0]
  const H = pag.getHeight()
  for (const c of harta.campuri) {
    if (c.only && c.only !== tip) continue
    const cheie = c.t ?? c.b ?? c.c ?? ''
    if (!v._sume && SUME.includes(cheie)) continue
    if (c.c) {
      if (v[c.c] === true) {
        const s = c.s ?? 9
        scrie(pag, H, bucati('X', f), c.x! - f.latin.widthOfTextAtSize('X', s) / 2, c.y! + s * 0.35, s)
      }
      continue
    }
    const val = String(v[cheie] ?? '').trim()
    if (!val) continue
    if (c.b) {
      const s = c.s ?? 10
      ;[...val.slice(0, c.n)].forEach((ch, i) => {
        const b = bucati(ch, f)
        scrie(pag, H, b, c.x! + c.step! * i + ((c.bw ?? c.step!) - latime(b, s)) / 2, c.y!, s)
      })
      continue
    }
    let s = c.s ?? 10
    let b = bucati(val, f)
    if (c.wrap && latime(b, s) > c.w!) {
      const cuv = val.split(' ')
      let a = ''
      while (cuv.length && latime(bucati((a + ' ' + cuv[0]).trim(), f), s) <= c.w!) a = (a + ' ' + cuv.shift()).trim()
      scrie(pag, H, bucati(a, f), c.x!, c.y!, s)
      b = bucati(cuv.join(' '), f)
      while (s > 5 && latime(b, s) > c.wrap.w) s -= 0.25
      scrie(pag, H, b, c.wrap.x, c.wrap.y, s)
      continue
    }
    while (c.w && s > 5 && latime(b, s) > c.w) s -= 0.25
    scrie(pag, H, b, c.x!, c.y!, s)
  }
  return doc.save()
}

const escXml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const PUNCTE = '……………………'

export async function cesiuneDocx(tip: TipCedent, v: Record<string, string | boolean>): Promise<Blob> {
  const url = docxuri[`./formulare/cesiune-${tip.toLowerCase()}.docx`]
  if (!url) throw new Error('Lipsește șablonul cesiunii')
  const zip = new PizZip(await octeti(url))
  const xml = zip.file('word/document.xml')!.asText()
  zip.file(
    'word/document.xml',
    xml.replace(/\{(\w+)\}/g, (_, k: string) => {
      const val = String(v[k] ?? '').trim()
      return val ? escXml(val) : PUNCTE
    }),
  )
  return zip.generate({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }) as Blob
}

export function descarca(date: Blob | Uint8Array, nume: string) {
  const blob = date instanceof Blob ? date : new Blob([date as BlobPart], { type: 'application/pdf' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = nume
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}

/** Textul cesiunii pe paragrafe, cu {câmpuri} — pentru previzualizarea din fereastră. */
export async function cesiuneParagrafe(tip: TipCedent): Promise<string[]> {
  const url = docxuri[`./formulare/cesiune-${tip.toLowerCase()}.docx`]
  const zip = new PizZip(await octeti(url))
  const xml = zip.file('word/document.xml')!.asText()
  return (xml.match(/<w:p[ >][\s\S]*?<\/w:p>/g) ?? [])
    .map((p) => (p.match(/<w:t(?: [^>]*)?>([\s\S]*?)<\/w:t>/g) ?? []).map((t) => t.replace(/<[^>]+>/g, '')).join(''))
    .map((t) => t.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>'))
    .filter((t) => t.trim())
}
