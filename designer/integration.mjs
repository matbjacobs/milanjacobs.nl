// The article designer. It only exists in `npm run dev` and is never part of the built site.
import { readdir, readFile } from 'node:fs/promises';
import { parseFrontmatter } from 'astro/markdown';

const IMAGE_TYPES = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  avif: 'image/avif',
  svg: 'image/svg+xml',
};
const typeOf = (name) => IMAGE_TYPES[name.split('.').pop().toLowerCase()];

const readBody = async (request) => {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
};

/** @returns {import('astro').AstroIntegration} */
export default function designer() {
  /** @type {import('astro').AstroConfig} */
  let config;

  return {
    name: 'article-designer',
    hooks: {
      'astro:config:setup': ({ command, injectRoute }) => {
        if (command === 'dev') {
          injectRoute({ pattern: '/designer', entrypoint: './designer/page.astro' });
        }
      },
      'astro:config:done': (options) => {
        config = options.config;
      },
      'astro:server:setup': ({ server }) => {
        const works = new URL('./content/works/', config.srcDir);
        const images = new URL('./images/', works);
        let renderer;

        const list = async (folder, keep) => (await readdir(folder)).filter(keep).sort();
        const isArticle = (name) => name.endsWith('.md');

        // Answers with the data for a request, or undefined if there is none.
        const answer = async (request, path) => {
          if (path === '/render' && request.method === 'POST') {
            // The site's own Markdown settings, so the preview matches the real page.
            renderer ??= config.markdown.processor.createRenderer({
              ...config.markdown,
              image: config.image,
            });
            const { render } = await renderer;
            const { blocks } = await readBody(request);
            return Promise.all(blocks.map(async (block) => (await render(block)).code));
          }
          if (path === '/files') {
            return { articles: await list(works, isArticle), images: await list(images, typeOf) };
          }
          if (path.startsWith('/articles/')) {
            const name = path.slice('/articles/'.length);
            // Only names from the folder itself, so a path can't lead anywhere else.
            if (!(await list(works, isArticle)).includes(name)) return undefined;
            const { frontmatter, content } = parseFrontmatter(
              await readFile(new URL(encodeURIComponent(name), works), 'utf8'),
            );
            return { frontmatter, content };
          }
          return undefined;
        };

        server.middlewares.use('/_designer', async (request, response) => {
          try {
            const path = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
            if (path.startsWith('/images/')) {
              const name = path.slice('/images/'.length);
              if ((await list(images, typeOf)).includes(name)) {
                response.setHeader('Content-Type', typeOf(name));
                response.end(await readFile(new URL(encodeURIComponent(name), images)));
                return;
              }
            }
            const data = await answer(request, path);
            response.statusCode = data === undefined ? 404 : 200;
            response.setHeader('Content-Type', 'application/json');
            response.end(JSON.stringify(data ?? { error: 'Not found' }));
          } catch (error) {
            response.statusCode = 500;
            response.setHeader('Content-Type', 'application/json');
            response.end(JSON.stringify({ error: String(error) }));
          }
        });
      },
    },
  };
}
