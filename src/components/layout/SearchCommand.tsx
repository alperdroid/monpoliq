import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { Search } from 'lucide-react';
import { NAV } from './nav';

export function SearchCommand() {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === 'k' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setOpen(o => !o);
      }
    };
    document.addEventListener('keydown', down);
    return () => document.removeEventListener('keydown', down);
  }, []);

  const handleSelect = (url: string) => {
    setOpen(false);
    navigate(url);
  };

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="hidden sm:flex items-center gap-2 bg-muted rounded-lg px-3 py-1.5 border border-border/50 hover:border-border transition-colors cursor-pointer"
      >
        <Search className="w-3.5 h-3.5 text-muted-foreground" />
        <span className="text-xs text-muted-foreground w-48 text-left">Search pages...</span>
        <kbd className="text-[9px] text-muted-foreground/60 bg-background px-1.5 py-0.5 rounded border border-border/50 font-mono">⌘K</kbd>
      </button>

      <CommandDialog open={open} onOpenChange={setOpen}>
        <CommandInput placeholder="Go to a page…" />
        <CommandList>
          <CommandEmpty>No results found.</CommandEmpty>
          {NAV.map(section => (
            <CommandGroup key={section.label} heading={section.label}>
              {section.items.map(p => (
                <CommandItem key={p.url} value={`${p.title} ${p.hint}`} onSelect={() => handleSelect(p.url)} className="cursor-pointer">
                  <p.icon className="mr-2 h-4 w-4 text-muted-foreground" />
                  <span>{p.title}</span>
                  <span className="ml-2 text-[11px] text-muted-foreground truncate">{p.hint}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          ))}
        </CommandList>
      </CommandDialog>
    </>
  );
}
