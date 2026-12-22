import { getCollection } from 'astro:content';

/** Projects, newest first. Drafts only appear in local development. */
export async function getProjects() {
  const projects = await getCollection(
    'projects',
    ({ data }) => import.meta.env.DEV || !data.draft,
  );
  return projects.sort((a, b) => b.data.date.valueOf() - a.data.date.valueOf());
}
