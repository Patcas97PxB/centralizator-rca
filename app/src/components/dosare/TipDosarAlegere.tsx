import { TIPURI_DOSAR, type TipDosar } from '@/lib/referinta-wme'
import { cn } from '@/lib/utils'

// Alegerea tipului de dosar (RCA vinovat / Decontare directă / Casco cu regres / Casco) — în formular, în panou și
// în Creare mail. Până îl alegi, tipul propus din nr. dosar apare cu contur punctat („propus”), ca să se vadă că
// nu e confirmat: procedura cere să suni înainte să trimiți dacă nu ești sigur.
export function TipDosarAlegere({
  ales,
  propus,
  onAlege,
  mic,
}: {
  ales?: TipDosar
  propus: TipDosar
  onAlege: (t: TipDosar) => void
  mic?: boolean
}) {
  return (
    <div role="radiogroup" aria-label="Tip dosar" className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
      {TIPURI_DOSAR.map((t) => {
        const confirmat = ales === t.cheie
        const presupus = !ales && propus === t.cheie
        return (
          <button
            key={t.cheie}
            type="button"
            role="radio"
            aria-checked={confirmat}
            onClick={() => onAlege(t.cheie)}
            title={presupus ? 'Propus după nr. dosar — apasă ca să confirmi' : undefined}
            className={cn(
              'rounded-lg border px-2 font-semibold leading-tight transition-colors',
              mic ? 'min-h-9 text-[12.5px]' : 'min-h-10 text-[13px]',
              confirmat
                ? 'border-primary bg-primary text-primary-foreground'
                : presupus
                  ? 'border-dashed border-st-amber text-st-amber-tx hover:bg-surface-hover'
                  : 'border-border-strong text-foreground hover:bg-surface-hover',
            )}
          >
            {t.nume}
            {presupus && <span className="block text-[10.5px] font-medium opacity-90">propus</span>}
          </button>
        )
      })}
    </div>
  )
}
