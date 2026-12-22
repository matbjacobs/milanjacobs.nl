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
        kind: z.enum(['music', 'art', 'other']),
        date: z.coerce.date(),
        summary: z.string().max(200),
        // Image path relative to the Markdown file, e.g. ./images/painting.jpg
        cover: image().optional(),
        // Describe the image for people who can't see it.
        coverAlt: z.string().optional(),
        // Path to a file in public/, e.g. /audio/song.mp3
        audio: z.string().startsWith('/audio/').optional(),
        color: z.enum(['poppy', 'marigold', 'leaf', 'lilac', 'sky']).optional(),
        link: z.url().optional(),
        draft: z.boolean().default(false),
      })
      .refine((work) => !work.cover || work.coverAlt, {
        message: 'Add coverAlt: a short description of the cover image.',
        path: ['coverAlt'],
      }),
});

export const collections = { works };
