'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { ActivityDays, ActivityEmpty } from '@/components/domain/account-activity';
import { getActivityPage } from '@/lib/actions/activity.actions';
import { newestPerOrder, type AccountActivityLine, type ActivityFilter, type ActivityView } from '@/lib/thesis/account-activity';

type State = {
  items: AccountActivityLine[];
  /** The cursor for the page before the last one read; null once the start of the book is reached. */
  next: string | null;
  status: 'loading' | 'ready' | 'more' | 'error';
};

/**
 * The Runs page's Activity tab: the book's whole Activity, newest first, a
 * page at a time (lib/thesis/account-activity.server.ts), drawn as the
 * homepage draws it, with the reviews among it when `reviews` is on. Keyed by
 * both, so a new choice starts from the top.
 */
export function ActivityHistory({ filter, view, reviews }: { filter: ActivityFilter; view: ActivityView; reviews: boolean }) {
  const [state, setState] = useState<State>({ items: [], next: null, status: 'loading' });
  // A page that lands after the list it was read for is gone (unmounted, or read again) is dropped.
  const generation = useRef(0);

  const read = useCallback(
    (before: string | null) => {
      const mine = generation.current;
      return getActivityPage({ before, filter, reviews })
        .then((page) => {
          if (generation.current === mine) setState((s) => ({ items: before ? [...s.items, ...page.items] : page.items, next: page.next, status: 'ready' }));
        })
        .catch((err) => {
          console.warn('[activity] page failed to load:', err);
          if (generation.current === mine) setState((s) => ({ ...s, status: 'error' }));
        });
    },
    [filter, reviews],
  );

  useEffect(() => {
    generation.current += 1;
    void read(null);
    return () => {
      generation.current += 1;
    };
  }, [read]);

  const more = () => {
    setState((s) => ({ ...s, status: s.items.length > 0 ? 'more' : 'loading' }));
    void read(state.items.length > 0 ? state.next : null);
  };

  if (state.status === 'loading') {
    return (
      <div className="flex items-center justify-center gap-2 py-24 text-sm text-muted-foreground">
        <Spinner />
        <span>Loading activity…</span>
      </div>
    );
  }
  if (state.items.length === 0 && state.status === 'error') {
    return (
      <div className="flex flex-col items-center gap-2 py-24">
        <p className="text-sm text-muted-foreground">Activity didn&apos;t load.</p>
        <Button variant="outline" size="sm" onClick={more}>Try again</Button>
      </div>
    );
  }
  if (state.items.length === 0 && state.next == null) return <ActivityEmpty filtered={filter !== 'all'} />;

  return (
    <div className="space-y-4">
      <ActivityDays items={view === 'latest' ? newestPerOrder(state.items) : state.items} />
      <div className="flex flex-col items-center gap-2">
        {state.status === 'error' && <p className="text-sm text-muted-foreground">The next page didn&apos;t load.</p>}
        {state.next != null ? (
          <Button variant="ghost" size="sm" onClick={more} disabled={state.status === 'more'}>
            {state.status === 'more' && <Spinner />}
            {state.status === 'error' ? 'Try again' : 'Load more'}
          </Button>
        ) : (
          <p className="text-xs text-muted-foreground">Nothing older.</p>
        )}
      </div>
    </div>
  );
}
