import { Mail, Linkedin } from 'lucide-react';
import { NavLink } from '@/components/NavLink';
import { MonPolLogo } from '@/components/brand/MonPolLogo';
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarHeader,
  SidebarFooter,
  useSidebar,
} from '@/components/ui/sidebar';
import { NAV } from './nav';

export function AppSidebar() {
  const { state } = useSidebar();
  const collapsed = state === 'collapsed';

  return (
    <Sidebar collapsible="icon" className="border-r border-sidebar-border">
      <SidebarHeader className="p-4">
        <MonPolLogo collapsed={collapsed} />
      </SidebarHeader>

      <SidebarContent className="gap-0">
        {NAV.map(section => (
          <SidebarGroup key={section.label} className="py-1">
            <SidebarGroupLabel className="text-[10px] uppercase tracking-widest text-sidebar-foreground/50 h-6">{section.label}</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {section.items.map(item => (
                  <SidebarMenuItem key={item.url}>
                    <SidebarMenuButton asChild tooltip={item.title} className="h-8">
                      <NavLink
                        to={item.url}
                        end={item.url === '/'}
                        className="hover:bg-sidebar-accent/50 text-sidebar-foreground"
                        activeClassName="bg-sidebar-accent text-sidebar-primary font-medium"
                      >
                        <item.icon className="w-4 h-4 mr-2 flex-shrink-0" />
                        {!collapsed && <span>{item.title}</span>}
                      </NavLink>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>

      <SidebarFooter className="p-3">
        {!collapsed && (
          <div className="flex items-center justify-between gap-2 rounded-md border border-sidebar-border/50 px-2.5 py-2">
            <span className="text-[10px] text-sidebar-foreground/60">by Alper Bastoncu</span>
            <div className="flex items-center gap-2">
              <a href="mailto:alperbastoncu@gmail.com" aria-label="Email" className="text-sidebar-foreground/60 hover:text-sidebar-foreground transition-colors">
                <Mail className="w-3.5 h-3.5" />
              </a>
              <a href="https://linkedin.com/in/alperbastoncu" target="_blank" rel="noopener noreferrer" aria-label="LinkedIn"
                className="text-sidebar-foreground/60 hover:text-sidebar-foreground transition-colors">
                <Linkedin className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        )}
      </SidebarFooter>
    </Sidebar>
  );
}
