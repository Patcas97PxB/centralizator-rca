import { useLayoutEffect, useRef, useState } from 'react'
import type { Rand } from '@/lib/cereri/scan-text'

// Stratul de text invizibil peste o pagină (poză sau PDF randat): literele stau exact peste cele din imagine,
// așa că se selectează cu mouse-ul și se copiază cu Ctrl+C (ca pdf.js / „Text actions” din Windows).
let ctx: CanvasRenderingContext2D | null = null
const FONT = 'Arial, Helvetica, sans-serif'
function latime(s: string, px: number): number {
  ctx ??= document.createElement('canvas').getContext('2d')
  if (!ctx) return s.length * px * 0.5
  ctx.font = `${px}px ${FONT}`
  return ctx.measureText(s).width || 1
}

export function StratText({ randuri }: { randuri: Rand[] }) {
  const ref = useRef<HTMLDivElement>(null)
  const [dim, setDim] = useState<{ w: number; h: number } | null>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(() => setDim({ w: el.clientWidth, h: el.clientHeight }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return (
    <div ref={ref} className="strat-text absolute inset-0" aria-label="Textul paginii">
      {dim &&
        randuri.map((r, i) => {
          const x0 = Math.min(...r.map((b) => b.x))
          const y0 = Math.min(...r.map((b) => b.y))
          const x1 = Math.max(...r.map((b) => b.x + b.w))
          const y1 = Math.max(...r.map((b) => b.y + b.h))
          return (
            <div key={i} className="absolute" style={{ left: x0 * dim.w, top: y0 * dim.h, width: (x1 - x0) * dim.w, height: (y1 - y0) * dim.h }}>
              {r.map((b, j) => {
                const px = Math.max(4, b.h * dim.h * 0.88)
                const s = b.s + (j < r.length - 1 ? ' ' : '')
                const sx = (b.w * dim.w) / latime(b.s, px)
                return (
                  <span
                    key={j}
                    style={{
                      left: (b.x - x0) * dim.w,
                      top: (b.y - y0) * dim.h + (b.h * dim.h - px) / 2,
                      fontSize: px,
                      fontFamily: FONT,
                      transform: `scaleX(${sx})`,
                    }}
                  >
                    {s}
                  </span>
                )
              })}
              <br />
            </div>
          )
        })}
    </div>
  )
}
