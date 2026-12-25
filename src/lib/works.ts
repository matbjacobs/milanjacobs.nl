import { getCollection, type CollectionEntry } from 'astro:content';

export type Work = CollectionEntry<'works'>;
export type Kind = Work['data']['kind'];

export const kinds: Record<Kind, { label: string; color: string }> = {
  music: { label: 'Music', color: 'lilac' },
  art: { label: 'Art', color: 'poppy' },
  events: { label: 'Events', color: 'leaf' },
  software: { label: 'Software', color: 'sky' },
  other: { label: 'Other things', color: 'marigold' },
};

const addedOn = ({ data }: Work) => (data.added ?? data.date).valueOf();

/** Everything, last added first, then by date. Drafts only appear in local development. */
export async function getWorks(): Promise<Work[]> {
  const works = await getCollection(
    'works',
    ({ data }) => import.meta.env.DEV || !data.draft,
  );
  return works.sort(
    (a, b) => addedOn(b) - addedOn(a) || b.data.date.valueOf() - a.data.date.valueOf(),
  );
}

/** The kinds that have something to show, so the menu never leads to an empty page. */
export async function getUsedKinds(): Promise<Kind[]> {
  const works = await getWorks();
  return (Object.keys(kinds) as Kind[]).filter((kind) =>
    works.some((work) => work.data.kind === kind),
  );
}

export interface Section {
  id: string;
  title: string;
  works: Work[];
}

const slugOf = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-|-$/g, '');

/**
 * Groups works by section, or by band if they have no section. Sections keep the
 * order of the works, so the one with the newest work comes first. Works without
 * either go last, under "More".
 */
export function groupBySection(works: Work[]): Section[] {
  const sections = new Map<string, Section>();
  const rest: Work[] = [];
  for (const work of works) {
    const title = work.data.section ?? work.data.band;
    if (!title) {
      rest.push(work);
      continue;
    }
    const id = slugOf(title);
    const section = sections.get(id) ?? { id, title, works: [] };
    section.works.push(work);
    sections.set(id, section);
  }
  const named = [...sections.values()];
  return rest.length > 0 ? [...named, { id: 'more', title: 'More', works: rest }] : named;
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
