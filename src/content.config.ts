import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

// Every Markdown file in src/content/works becomes a page.
// The build fails if a file is missing a required field.
const works = defineCollection({
  loader: glob({ base: './src/content/works', pattern: '**/*.md' }),
  schema: ({ image }) =>
    z
      .object({
        title: z.string(),
        kind: z.enum(['music', 'art', 'events', 'software', 'other']),
        date: z.coerce.date(),
        // When it was put on the site. Decides the order; uses the date if left out.
        added: z.coerce.date().optional(),
        summary: z.string().max(200),
        // Image path relative to the Markdown file, e.g. ./images/painting.jpg
        cover: image().optional(),
        // Describe the image for people who can't see it.
        coverAlt: z.string().optional(),
        // Path to a file in public/, e.g. /audio/song.mp3
        audio: z.string().startsWith('/audio/').optional(),
        // Where an event takes place, e.g. Venue, City
        place: z.string().optional(),
        // The band or project this was made with.
        band: z.string().optional(),
        // Groups pieces under a heading on their tab. Uses the band if left out.
        section: z.string().optional(),
        // A track, album or playlist link from Spotify's share menu.
        spotify: z
          .string()
          .regex(/^https:\/\/open\.spotify\.com\/(track|album|playlist)\/[A-Za-z0-9]+$/)
          .optional(),
        color: z.enum(['poppy', 'marigold', 'leaf', 'lilac', 'sky']).optional(),
        link: z.url().optional(),
        // Where the source code is, e.g. on GitHub
        repo: z.url().optional(),
        draft: z.boolean().default(false),
      })
      .refine((work) => !work.cover || work.coverAlt, {
        message: 'Add coverAlt: a short description of the cover image.',
        path: ['coverAlt'],
      }),
});

export const collections = { works };
