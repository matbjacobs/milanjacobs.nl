import { getCollection, type CollectionEntry } from 'astro:content';

export type Work = CollectionEntry<'works'>;
export type Kind = Work['data']['kind'];

export const kinds: Record<Kind, { label: string; color: string }> = {
  music: { label: 'Music', color: 'lilac' },
  art: { label: 'Art', color: 'poppy' },
  other: { label: 'Other things', color: 'marigold' },
};

/** Everything, newest first. Drafts only appear in local development. */
export async function getWorks(): Promise<Work[]> {
  const works = await getCollection(
    'works',
    ({ data }) => import.meta.env.DEV || !data.draft,
  );
  return works.sort((a, b) => b.data.date.valueOf() - a.data.date.valueOf());
}

/** The kinds that have something to show, so the menu never leads to an empty page. */
export async function getUsedKinds(): Promise<Kind[]> {
  const works = await getWorks();
  return (Object.keys(kinds) as Kind[]).filter((kind) =>
    works.some((work) => work.data.kind === kind),
  );
}

export const colorOf = ({ data }: Work) => data.color ?? kinds[data.kind].color;

export const metaOf = ({ data }: Work) =>
  [kinds[data.kind].label, data.date.getFullYear(), ...(data.draft ? ['draft'] : [])].join(', ');
