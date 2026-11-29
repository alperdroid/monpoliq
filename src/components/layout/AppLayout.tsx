import { useLocation } from 'react-router-dom';
import { SidebarProvider, SidebarTrigger } from '@/components/ui/sidebar';
import { AppSidebar } from './AppSidebar';
import { AlertBell } from '@/components/alerts/AlertBell';
import { SearchCommand } from './SearchCommand';
import { pageTitle } from './nav';

interface AppLayoutProps {
  children: React.ReactNode;
}

export function AppLayout({ children }: AppLayoutProps) {
  const { pathname } = useLocation();
  const title = pageTitle(pathname);
  return (
    <SidebarProvider>
      <div className="min-h-screen flex w-full">
        <AppSidebar />
        <div className="flex-1 flex flex-col min-w-0">
          <header className="sticky top-0 z-20 h-12 flex items-center justify-between border-b border-border px-4 bg-card/80 backdrop-blur-sm flex-shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <SidebarTrigger className="text-muted-foreground hover:text-foreground" />
              <div className="flex items-center gap-2 text-xs min-w-0">
                <span className="hidden md:inline text-muted-foreground">Fed · ECB</span>
                {title && <span className="hidden md:inline text-border">/</span>}
                {title && <span className="font-medium truncate">{title}</span>}
              </div>
            </div>
            <div className="flex items-center gap-3">
              <SearchCommand />
              <div className="hidden sm:block text-[10px] text-muted-foreground font-mono">
                {new Date().toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' })}
              </div>
              <AlertBell />
            </div>
          </header>
          <main className="flex-1 overflow-auto p-4 md:p-6 bg-background">
            <div className="mx-auto w-full max-w-[1400px]">{children}</div>
          </main>
        </div>
      </div>
    </SidebarProvider>
  );
}
