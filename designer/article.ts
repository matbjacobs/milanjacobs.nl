// The article itself: turning blocks into Markdown and back. No page code in here.

export type Position =
  | 'wide'
  | 'medium'
  | 'small-left'
  | 'small-center'
  | 'small-right'
  | 'beside-left'
  | 'beside-right';
export type Size = 'small' | 'half' | 'large';

export interface Picture {
  src: string;
  alt: string;
}

export type BlockContent =
  | { type: 'text'; text: string }
  | { type: 'heading'; level: 2 | 3; text: string }
  | {
      type: 'picture';
      images: Picture[];
      caption: string;
      position: Position;
      size: Size;
      text: string;
    }
  | { type: 'quote'; text: string }
  | { type: 'columns'; text: string }
  | { type: 'note'; color: string; text: string };
export type Block = BlockContent & { id: string };

export interface Meta {
  title: string;
  kind: string;
  date: string;
  /** When it was put on the site. Decides the order. */
  added: string;
  summary: string;
  band: string;
  section: string;
  place: string;
  cover: string;
  coverAlt: string;
  color: string;
  audio: string;
  spotify: string;
  link: string;
  repo: string;
  draft: boolean;
}

export interface Problem {
  message: string;
  /** The site can't be built with this. */
  blocking: boolean;
}

export const colors = ['poppy', 'marigold', 'leaf', 'lilac', 'sky'];

export const isBeside = (position: Position) => position.startsWith('beside');

let lastId = 0;
export const withId = (content: BlockContent): Block => ({
  ...content,
  id: `${Date.now().toString(36)}-${++lastId}`,
});

export const emptyMeta = (date: string): Meta => ({
  title: '',
  kind: 'other',
  date,
  added: date,
  summary: '',
  band: '',
  section: '',
  place: '',
  cover: '',
  coverAlt: '',
  color: '',
  audio: '',
  spotify: '',
  link: '',
  repo: '',
  draft: true,
});

export const newPicture = (images: Picture[] = [], position: Position = 'wide'): BlockContent => ({
  type: 'picture',
  images,
  caption: '',
  position,
  size: 'half',
  text: '',
});

export const slugOf = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim();

// To Markdown

const imageLine = ({ src, alt }: Picture) => {
  const path = encodeURI(decodeSafe(src)).replace(/\(/g, '%28').replace(/\)/g, '%29');
  return `![${oneLine(alt).replace(/([\\[\]])/g, '\\$1')}](${path})`;
};

const wrap = (className: string, ...parts: string[]) =>
  [`<div class="${className}">`, ...parts.filter(Boolean), '</div>'].join('\n\n');

export function blockToMarkdown(block: BlockContent): string {
  switch (block.type) {
    case 'text':
      return block.text.trim();
    case 'heading':
      return block.text.trim() && `${'#'.repeat(block.level)} ${oneLine(block.text)}`;
    case 'quote':
      return block.text.trim() && block.text.trim().replace(/^/gm, '> ');
    case 'columns':
      return block.text.trim() && wrap('columns', block.text.trim());
    case 'note':
      return (
        block.text.trim() &&
        wrap(block.color ? `note color-${block.color}` : 'note', block.text.trim())
      );
    case 'picture': {
      const images = block.images.filter(({ src }) => src).map(imageLine);
      const text = block.text.trim();
      if (images.length === 0) return isBeside(block.position) ? text : '';
      const caption = oneLine(block.caption);
      const picture = [...images, ...(caption ? [`*${caption}*`] : [])].join('\n');
      if (isBeside(block.position)) {
        const name = block.size === 'half' ? 'beside' : `beside image-${block.size}`;
        return block.position === 'beside-left'
          ? wrap(name, picture, text)
          : wrap(name, text, picture);
      }
      if (block.position === 'wide') return picture;
      const [size, side] = block.position.split('-');
      return wrap(['picture', size, side === 'left' ? '' : side].filter(Boolean).join(' '), picture);
    }
  }
}

const PLAIN = /^\p{L}[\p{L}\p{N} ,.'’!?()-]*$/u;
const PATH = /^(https:\/\/|\.\/|\/)[\w./~%?=&+-]+$/;
const RESERVED = /^(true|false|yes|no|on|off|null|y|n)$/i;
const yamlText = (value: string) =>
  (PLAIN.test(value) && !RESERVED.test(value)) || PATH.test(value) ? value : JSON.stringify(value);

export function metaToYaml(meta: Meta): string {
  const lines: string[] = [];
  for (const [key, value] of Object.entries(meta)) {
    if (key === 'draft') {
      if (value) lines.push('draft: true');
    } else if (key === 'date' || key === 'added') {
      if (value) lines.push(`${key}: ${value}`);
    } else if (oneLine(String(value)) && !(key === 'coverAlt' && !meta.cover)) {
      lines.push(`${key}: ${yamlText(oneLine(String(value)))}`);
    }
  }
  return lines.join('\n');
}

export const toMarkdown = (meta: Meta, blocks: BlockContent[]) =>
  `---\n${metaToYaml(meta)}\n---\n\n${blocks.map(blockToMarkdown).filter(Boolean).join('\n\n')}\n`;

// From Markdown

const decodeSafe = (text: string) => {
  try {
    return decodeURI(text);
  } catch {
    return text;
  }
};

const IMAGE = /^!\[((?:\\.|[^\]\\])*)\]\(([^()\s]+)\)$/;

function parsePicture(chunk: string): { images: Picture[]; caption: string } | null {
  const lines = chunk.split('\n').map((line) => line.trim());
  const images: Picture[] = [];
  while (lines.length > 0) {
    const match = lines[0].match(IMAGE);
    if (!match) break;
    images.push({ alt: match[1].replace(/\\(.)/g, '$1'), src: decodeSafe(match[2]) });
    lines.shift();
  }
  if (images.length === 0 || lines.length > 1) return null;
  if (lines.length === 0) return { images, caption: '' };
  const caption = lines[0].match(/^\*(?!\*)(.+)\*$/);
  return caption ? { images, caption: caption[1] } : null;
}

/** Splits on empty lines, but keeps <div> blocks and code blocks in one piece. */
function split(body: string): string[] {
  const chunks: string[] = [];
  let current: string[] = [];
  let depth = 0;
  let fence = '';
  const flush = () => {
    const chunk = current.join('\n').replace(/^\n+|\s+$/g, '');
    if (chunk) chunks.push(chunk);
    current = [];
  };
  for (const line of body.replace(/\r\n/g, '\n').split('\n')) {
    const mark = line.match(/^\s*(```+|~~~+)/)?.[1];
    if (mark && !fence) fence = mark;
    else if (mark && mark.startsWith(fence)) fence = '';
    if (!fence && !mark) {
      const opens = (line.match(/<div\b/g) ?? []).length;
      const closes = (line.match(/<\/div>/g) ?? []).length;
      if (depth === 0 && opens > 0) flush();
      depth = Math.max(0, depth + opens - closes);
      if (depth === 0 && closes > 0) {
        current.push(line);
        flush();
        continue;
      }
    }
    if (!line.trim() && depth === 0 && !fence) flush();
    else current.push(line);
  }
  flush();
  return chunks;
}

function parseDiv(chunk: string): BlockContent | null {
  const match = chunk.match(/^<div class="([^"]+)">\n([\s\S]*)\n<\/div>$/);
  if (!match || /<\/?div\b/.test(match[2])) return null;
  const [name, ...extra] = match[1].split(/\s+/);
  const inner = match[2].trim();

  if (name === 'columns' && extra.length === 0) return { type: 'columns', text: inner };
  if (name === 'note') {
    const color = extra[0]?.replace('color-', '') ?? '';
    if (extra.length > 1 || (color && !colors.includes(color))) return null;
    return { type: 'note', color, text: inner };
  }
  if (name === 'picture') {
    const picture = parsePicture(inner);
    const position = extra.join('-') === 'small' ? 'small-left' : extra.join('-');
    if (!picture || !['medium', 'small-left', 'small-center', 'small-right'].includes(position)) {
      return null;
    }
    return { ...picture, type: 'picture', position: position as Position, size: 'half', text: '' };
  }
  if (name === 'beside') {
    const size = (extra[0]?.replace('image-', '') ?? 'half') as Size;
    if (extra.length > 1 || !['small', 'half', 'large'].includes(size)) return null;
    const parts = split(inner);
    const first = parsePicture(parts[0] ?? '');
    if (first) {
      const text = parts.slice(1).join('\n\n');
      return { ...first, type: 'picture', position: 'beside-left', size, text };
    }
    const last = parsePicture(parts.at(-1) ?? '');
    if (last) {
      const text = parts.slice(0, -1).join('\n\n');
      return { ...last, type: 'picture', position: 'beside-right', size, text };
    }
  }
  return null;
}

/** Anything the designer doesn't know stays as it is, in a text block. */
export function parseBody(body: string): BlockContent[] {
  const blocks: BlockContent[] = [];
  for (const chunk of split(body)) {
    const heading = chunk.match(/^(#{2,3}) +(.+)$/);
    const picture = parsePicture(chunk);
    const div = parseDiv(chunk);
    const previous = blocks.at(-1);
    if (div) blocks.push(div);
    else if (heading) {
      blocks.push({ type: 'heading', level: heading[1].length as 2 | 3, text: heading[2] });
    } else if (picture) blocks.push({ ...newPicture(), ...picture } as BlockContent);
    else if (chunk.split('\n').every((line) => line.startsWith('>'))) {
      blocks.push({ type: 'quote', text: chunk.replace(/^> ?/gm, '') });
    } else if (previous?.type === 'text') previous.text += `\n\n${chunk}`;
    else blocks.push({ type: 'text', text: chunk });
  }
  return blocks;
}

export function parseMeta(frontmatter: Record<string, unknown>, today: string): Meta {
  const meta = { ...emptyMeta(today), added: '' };
  for (const key of Object.keys(meta) as (keyof Meta)[]) {
    const value = frontmatter[key];
    if (key === 'draft') meta.draft = value === true;
    else if (value !== undefined && value !== null) {
      meta[key] = key === 'date' || key === 'added' ? new Date(value as string).toISOString().slice(0, 10) : String(value);
    }
  }
  return meta;
}

/** Turns any Spotify share link into the form the site accepts. */
export function cleanSpotify(link: string): string {
  const match = link.match(
    /open\.spotify\.com\/(?:intl-\w+\/)?(track|album|playlist)\/([A-Za-z0-9]+)/,
  );
  return match ? `https://open.spotify.com/${match[1]}/${match[2]}` : link.trim();
}

// Checks, the same as in src/content.config.ts

export function findProblems(meta: Meta, slug: string, blocks: BlockContent[]): Problem[] {
  const problems: Problem[] = [];
  const add = (wrong: boolean, message: string, blocking = true) => {
    if (wrong) problems.push({ message, blocking });
  };
  add(!meta.title.trim(), 'Add a title.');
  add(!meta.summary.trim(), 'Add a summary.');
  add(meta.summary.length > 200, `Shorten the summary by ${meta.summary.length - 200} characters.`);
  add(!/^\d{4}-\d{2}-\d{2}$/.test(meta.date), 'Choose a date.');
  add(!slug, 'Add a file name.');
  add(Boolean(meta.cover) && !meta.coverAlt.trim(), 'Describe the cover.');
  add(
    Boolean(meta.spotify) &&
      !/^https:\/\/open\.spotify\.com\/(track|album|playlist)\/[A-Za-z0-9]+$/.test(meta.spotify),
    'The Spotify link has to lead to a track, album or playlist.',
  );
  add(
    Boolean(meta.audio) && !meta.audio.startsWith('/audio/'),
    'The audio file has to start with /audio/.',
  );
  for (const [key, label] of [
    ['link', 'link'],
    ['repo', 'source code link'],
  ] as const) {
    add(Boolean(meta[key]) && !URL.canParse(meta[key]), `Start the ${label} with https://.`);
  }
  const pictures = blocks.flatMap((block) => (block.type === 'picture' ? block.images : []));
  const missing = pictures.filter(({ src, alt }) => src && !alt.trim()).length;
  add(
    missing > 0,
    missing === 1 ? 'One picture has no description.' : `${missing} pictures have no description.`,
    false,
  );
  add(
    blocks.some((block) => block.type === 'picture' && !block.images.some(({ src }) => src)),
    'A picture block is still empty. It will be left out.',
    false,
  );
  return problems;
}
