// Fails if a built page links to an internal page, file or #anchor that doesn't exist.
// External links are not checked, so another site's outage can't block a merge.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';

const root = resolve(process.argv[2] ?? 'dist');
const ORIGIN = 'https://site.invalid';

const pages = readdirSync(root, { recursive: true })
  .map((file) => join(root, file))
  .filter((file) => file.endsWith('.html'));

if (pages.length === 0) {
  console.error(`No HTML files in ${root}. Run the build first.`);
  process.exit(1);
}

const isFile = (path) => existsSync(path) && statSync(path).isFile();
const findFile = (pathname) => {
  const base = join(root, decodeURIComponent(pathname));
  return [base, join(base, 'index.html'), `${base}.html`].find(isFile);
};

const problems = [];
let checked = 0;

for (const page of pages) {
  const html = readFileSync(page, 'utf8');
  const urlPath = '/' + relative(root, page).split(sep).join('/').replace(/index\.html$/, '');

  for (const [, , value] of html.matchAll(/\s(?:href|src)=(["'])(.*?)\1/g)) {
    const url = new URL(value.replaceAll('&amp;', '&'), ORIGIN + urlPath);
    if (url.origin !== ORIGIN) continue;
    checked++;

    const target = findFile(url.pathname);
    const anchor = decodeURIComponent(url.hash.slice(1));
    if (!target) {
      problems.push(`${urlPath} links to ${value}, which doesn't exist`);
    } else if (anchor && target.endsWith('.html')) {
      const ids = [...readFileSync(target, 'utf8').matchAll(/\sid=(["'])(.*?)\1/g)].map((m) => m[2]);
      if (!ids.includes(anchor)) problems.push(`${urlPath} links to ${value}, but that anchor is missing`);
    }
  }
}

if (problems.length > 0) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log(`${checked} internal links OK across ${pages.length} pages.`);
