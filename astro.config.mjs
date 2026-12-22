import { defineConfig, fontProviders } from 'astro/config';

export default defineConfig({
  site: 'https://milanjacobs.nl',
  // Images in Markdown get smaller versions for phones.
  image: { layout: 'constrained' },
  // Downloaded at build time and served from this site, not from Google.
  fonts: [
    {
      provider: fontProviders.google(),
      name: 'Familjen Grotesk',
      cssVariable: '--font-main',
      weights: ['400 700'],
      styles: ['normal'],
      subsets: ['latin'],
      fallbacks: ['system-ui', 'sans-serif'],
    },
  ],
});
