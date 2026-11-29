import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';

/**
 * Show the first `step` rows of a long list, then more on request. `resetKey` (e.g. the active
 * filters) puts the list back to its first page when it changes.
 */
export function useShowMore<T>(rows: T[], step = 50, resetKey: unknown = null) {
  const [limit, setLimit] = useState(step);
  useEffect(() => setLimit(step), [step, resetKey]);
  const visible = rows.length > limit ? rows.slice(0, limit) : rows;
  const footer = rows.length > step ? (
    <ShowMoreFooter shown={visible.length} total={rows.length}
      onMore={() => setLimit(l => l + step)} onAll={() => setLimit(rows.length)} onLess={() => setLimit(step)} step={step} />
  ) : null;
  return { visible, footer };
}

function ShowMoreFooter({ shown, total, step, onMore, onAll, onLess }: {
  shown: number; total: number; step: number; onMore: () => void; onAll: () => void; onLess: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-center gap-2 py-3 text-xs text-muted-foreground">
      <span>Showing {shown} of {total}</span>
      {shown < total ? (
        <>
          <Button type="button" variant="outline" size="sm" className="h-7 text-xs" onClick={onMore}>Show {Math.min(step, total - shown)} more</Button>
          <Button type="button" variant="ghost" size="sm" className="h-7 text-xs" onClick={onAll}>Show all</Button>
        </>
      ) : (
        <Button type="button" variant="ghost" size="sm" className="h-7 text-xs" onClick={onLess}>Show fewer</Button>
      )}
    </div>
  );
}
