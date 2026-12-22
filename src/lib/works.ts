import { getCollection, type CollectionEntry } from 'astro:content';

export type Work = CollectionEntry<'works'>;
export type Kind = Work['data']['kind'];

export const kinds: Record<Kind, { label: string; color: string }> = {
  music: { label: 'Music', color: 'lilac' },
  art: { label: 'Art', color: 'poppy' },
  events: { label: 'Events', color: 'leaf' },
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

const fullDate = new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeZone: 'UTC' });

/** The line under a title. Events show their place and full date, everything else the year. */
export const metaOf = ({ data }: Work) => {
  const isEvent = data.kind === 'events';
  const eventLabel = data.place ? `Event at ${data.place}` : 'Event';
  return [
    isEvent ? eventLabel : (data.band ?? kinds[data.kind].label),
    isEvent ? fullDate.format(data.date) : data.date.getUTCFullYear(),
    ...(data.draft ? ['draft'] : []),
  ].join(', ');
};
