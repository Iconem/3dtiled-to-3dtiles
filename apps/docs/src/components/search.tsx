'use client';
import {
  SearchDialog, SearchDialogClose, SearchDialogContent, SearchDialogHeader, SearchDialogIcon,
  SearchDialogInput, SearchDialogList, SearchDialogOverlay, type SharedProps,
} from 'fumadocs-ui/components/dialog/search';
import { useDocsSearch } from 'fumadocs-core/search/client';
import { oramaStaticClient } from 'fumadocs-core/search/client/orama-static';
import { useMemo } from 'react';

type Item = { type: string; content: unknown; url: string };
const text = (c: unknown): string => typeof c === 'string' ? c : Array.isArray(c) ? c.map((x) => text((x as { content?: unknown })?.content ?? x)).join('') : '';

/**
 * Fumadocs' Orama search orders pages by their best paragraph and never looks at the page title, so a page called
 * "Upstream threads" came fifth for "upstream". This keeps its results and moves pages up: title matches first, then
 * pages with a matching heading, the rest in Orama's order.
 */
export function rerank(list: Item[], query: string): Item[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return list;
  const groups: Item[][] = [];
  for (const it of list) if (it.type === 'page' || !groups.length) groups.push([it]); else groups[groups.length - 1].push(it);
  const has = (s: string) => words.every((w) => s.toLowerCase().includes(w));
  const score = (g: Item[]) => (has(text(g[0].content)) ? 2 : 0) + (g.some((i) => i.type === 'heading' && has(text(i.content))) ? 1 : 0);
  return groups.map((g, i) => ({ g, i, s: score(g) })).sort((a, b) => b.s - a.s || a.i - b.i).flatMap((x) => x.g);
}

export default function Search({ api, ...props }: SharedProps & { api: string }) {
  const client = useMemo(() => {
    const base = oramaStaticClient({ from: api });
    return { ...base, search: async (q: string) => rerank((await base.search(q)) as Item[], q) as Awaited<ReturnType<typeof base.search>> };
  }, [api]);
  const { search, setSearch, query } = useDocsSearch({ client });
  return (
    <SearchDialog search={search} onSearchChange={setSearch} isLoading={query.isLoading} {...props}>
      <SearchDialogOverlay />
      <SearchDialogContent>
        <SearchDialogHeader>
          <SearchDialogIcon />
          <SearchDialogInput />
          <SearchDialogClose />
        </SearchDialogHeader>
        <SearchDialogList items={query.data !== 'empty' ? query.data : null} />
      </SearchDialogContent>
    </SearchDialog>
  );
}
