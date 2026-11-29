import {
  LayoutDashboard, Calendar, Users, Radio, TrendingUp, BarChart3, MessageSquare, Shield, Grid3X3, Layers,
  Crosshair, FlaskConical, Bell, Zap, type LucideIcon,
} from 'lucide-react';

export interface NavItem { title: string; url: string; icon: LucideIcon; hint: string }
export interface NavSection { label: string; items: NavItem[] }

/** One source for the sidebar, the header title and the ⌘K search. */
export const NAV: NavSection[] = [
  {
    label: 'Outlook',
    items: [
      { title: 'Dashboard', url: '/', icon: LayoutDashboard, hint: 'Where each bank stands and what comes next' },
      { title: 'Edge Signals', url: '/edge', icon: Zap, hint: 'Surprise, vote and pricing signals' },
      { title: 'Predictions', url: '/predictions', icon: TrendingUp, hint: 'Next-decision odds and their track record' },
      { title: 'Alerts', url: '/alerts', icon: Bell, hint: 'Threshold alerts on the index' },
    ],
  },
  {
    label: 'Sources',
    items: [
      { title: 'Communications', url: '/comms', icon: MessageSquare, hint: 'Scored speeches, statements and minutes' },
      { title: 'Statistical Data', url: '/stats', icon: BarChart3, hint: 'Data releases and their surprise' },
      { title: 'Events', url: '/events', icon: Radio, hint: 'Every stored item, searchable' },
      { title: 'Meeting Cycles', url: '/meetings', icon: Calendar, hint: 'Calendar, decisions and each cycle\'s tone' },
    ],
  },
  {
    label: 'People',
    items: [
      { title: 'Committee', url: '/committee', icon: Shield, hint: 'Current rate-setters and votes' },
      { title: 'Speakers', url: '/speakers', icon: Users, hint: 'Each member\'s tone over time' },
    ],
  },
  {
    label: 'Research',
    items: [
      { title: 'Empirical Policy', url: '/empirical', icon: FlaskConical, hint: 'Reaction functions' },
      { title: 'Topic Heatmaps', url: '/topics', icon: Grid3X3, hint: 'What they talk about' },
      { title: 'Policy Taxonomy', url: '/taxonomy', icon: Layers, hint: 'Themes in policy language' },
      { title: 'Policy Radar', url: '/radar', icon: Crosshair, hint: 'Stance across dimensions' },
    ],
  },
];

export const NAV_ITEMS = NAV.flatMap(s => s.items);

/** Title of the page at `pathname` (event pages count as Events). */
export function pageTitle(pathname: string): string | null {
  if (pathname.startsWith('/events/')) return 'Event';
  if (pathname.startsWith('/admin')) return 'Admin';
  return NAV_ITEMS.find(i => i.url === pathname)?.title ?? null;
}
