import type { CSSProperties, ReactNode } from 'react'
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar'
import { AppSidebar } from './AppSidebar'
import { Header } from './Header'
import { MobileBottomNav } from './MobileBottomNav'
import { StareSistem } from './StareSistem'
import { MobileTopNav } from './MobileTopNav'
import { DemoBanner } from './DemoBanner'
import { SiteFooter } from './SiteFooter'
import { ESTE_DEMO } from '@/lib/demo'
import type { DeSunat } from '@/lib/rca-calc'
import type { SectionKey } from './nav-items'

export function AppShell({
  active,
  onSelect,
  headerTitle,
  headerSubtitle,
  deSunat,
  onAlegeDosar,
  onNou,
  onDeviz,
  onPdf,
  onTarif,
  onDate,
  onDocII,
  onMail,
  onLipsa,
  onCautare,
  children,
}: {
  active: SectionKey
  onSelect: (key: SectionKey) => void
  headerTitle: string
  headerSubtitle?: string
  deSunat: DeSunat[]
  onAlegeDosar: (id: string) => void
  onNou: () => void
  onDeviz: () => void
  onPdf: () => void
  onTarif: () => void
  onDate: () => void
  onDocII: () => void
  onMail: () => void
  onLipsa: () => void
  onCautare: () => void
  children: ReactNode
}) {
  return (
    <SidebarProvider style={{ '--sidebar-width': '245px' } as CSSProperties}>
      <AppSidebar active={active} onSelect={onSelect} badgeDosare={deSunat.length} onDeviz={onDeviz} onPdf={onPdf} onTarif={onTarif} onDate={onDate} onDocII={onDocII} onMail={onMail} onLipsa={onLipsa} />
      <SidebarInset>
        {ESTE_DEMO && <DemoBanner />}
        <Header
          title={headerTitle}
          subtitle={headerSubtitle}
          deSunat={deSunat}
          onAlegeDosar={onAlegeDosar}
          onNou={onNou}
          onCautare={onCautare}
        />
        <MobileTopNav active={active} onSelect={onSelect} badgeDosare={deSunat.length} />
        <StareSistem />
        <main className="flex-1">{children}</main>
        <SiteFooter className="pb-[104px] md:pb-4" />
        <MobileBottomNav onNou={onNou} onDeviz={onDeviz} onPdf={onPdf} />
      </SidebarInset>
    </SidebarProvider>
  )
}
