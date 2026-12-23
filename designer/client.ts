import siteStyles from '../src/styles.css?inline';
import {
  type Block,
  type BlockContent,
  type Meta,
  type Picture,
  type Position,
  type Size,
  blockToMarkdown,
  cleanSpotify,
  colors,
  emptyMeta,
  findProblems,
  isBeside,
  newPicture,
  parseBody,
  parseMeta,
  slugOf,
  toMarkdown,
  withId,
} from './article';
import { zip } from './zip';

interface Article {
  meta: Meta;
  slug: string;
  /** The file name follows the title until it's typed in or comes from an opened file. */
  ownSlug: boolean;
  blocks: Block[];
  /** Pictures added here, by file name. */
  files: Record<string, Blob>;
  changed: boolean;
}

type PictureBlock = Extract<Block, { type: 'picture' }>;
type Child = Node | string | null | undefined | false;

const find = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const panel = find('panel');
const stage = find('stage');
const frame = find<HTMLIFrameElement>('preview');
const dialog = find<HTMLDialogElement>('dialog');
const status = find('status');
const { kinds, siteName } = JSON.parse(find('data').textContent!) as {
  kinds: Record<string, { label: string; color: string }>;
  siteName: string;
};

const IMAGES = './images/';
const today = () => new Date().toLocaleDateString('sv-SE');
const newArticle = (): Article => ({
  meta: emptyMeta(today()),
  slug: '',
  ownSlug: false,
  blocks: [withId({ type: 'text', text: '' })],
  files: {},
  changed: false,
});

let article = newArticle();
let selected = '';
let siteFiles: { articles: string[]; images: string[] } = { articles: [], images: [] };

// Small helpers

function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Record<string, unknown> = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === false) continue;
    if (key.startsWith('on')) {
      element.addEventListener(key.slice(2), value as EventListener);
    } else if (key === 'value') (element as HTMLInputElement).value = String(value);
    else element.setAttribute(key, value === true ? '' : String(value));
  }
  element.append(...children.filter((child): child is Node | string => Boolean(child)));
  return element;
}

const button = (label: string, onclick: () => void, props: Record<string, unknown> = {}) =>
  h('button', { type: 'button', onclick, ...props }, label);

const say = (message: string, ...extra: Child[]) => {
  status.replaceChildren(message, ...extra.filter((child): child is Node => Boolean(child)));
};

const api = async <T>(path: string, body?: unknown): Promise<T> => {
  const response = await fetch(`/_designer${path}`, {
    ...(body !== undefined && {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  });
  if (!response.ok) throw new Error(`${path}: ${response.status}`);
  return response.json() as Promise<T>;
};

// Keeping your work: everything is saved in this browser, pictures included.

const database = new Promise<IDBDatabase>((resolve, reject) => {
  const request = indexedDB.open('article-designer', 1);
  request.onupgradeneeded = () => request.result.createObjectStore('articles');
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

async function store(value: Article) {
  const transaction = (await database).transaction('articles', 'readwrite');
  transaction.objectStore('articles').put(value, 'current');
  await new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
  });
}

async function restore(): Promise<Article | undefined> {
  const request = (await database).transaction('articles').objectStore('articles').get('current');
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result as Article | undefined);
    request.onerror = () => reject(request.error);
  });
}

let timer = 0;
/** Call after every change. */
function changed() {
  article.changed = true;
  clearTimeout(timer);
  timer = window.setTimeout(() => {
    void renderPreview();
    store(article).then(
      () => say('Saved in this browser'),
      () => say("Your work can't be saved in this browser. Export it before you leave."),
    );
  }, 150);
}

// Pictures

const urls = new Map<Blob, string>();
function urlOf(src: string): string {
  if (!src.startsWith(IMAGES)) return src;
  const name = src.slice(IMAGES.length);
  const file = article.files[name];
  if (!file) return `/_designer/images/${encodeURIComponent(name)}`;
  if (!urls.has(file)) urls.set(file, URL.createObjectURL(file));
  return urls.get(file)!;
}

const MAX_SIZE = 2000;

/** Makes a picture ready for the web: at most 2000 pixels, and without location data. */
async function addFile(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const scale = Math.min(1, MAX_SIZE / Math.max(bitmap.width, bitmap.height));
  const canvas = h('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const type = ['image/png', 'image/webp'].includes(file.type) ? file.type : 'image/jpeg';
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (result) => (result ? resolve(result) : reject(new Error('No picture'))),
      type,
      0.88,
    );
  });
  const extension = blob.type === 'image/jpeg' ? 'jpg' : blob.type.split('/')[1];
  const base = slugOf(file.name.replace(/\.[^.]+$/, '')) || 'picture';
  const taken = (name: string) => name in article.files || siteFiles.images.includes(name);
  let name = `${base}.${extension}`;
  for (let count = 2; taken(name); count++) name = `${base}-${count}.${extension}`;
  article.files[name] = blob;
  return IMAGES + name;
}

async function addFiles(files: Iterable<File>): Promise<string[]> {
  const added: string[] = [];
  const failed: string[] = [];
  for (const file of files) {
    try {
      added.push(await addFile(file));
    } catch {
      failed.push(file.name);
    }
  }
  if (failed.length > 0) say(`Can't read ${failed.join(', ')}. Save it as a JPG and try again.`);
  return added;
}

function openDialog(title: string, ...children: Child[]) {
  dialog.replaceChildren(
    h(
      'div',
      { class: 'dialog-head' },
      h('h2', {}, title),
      button('Close', () => dialog.close()),
    ),
    ...children.filter((child): child is Node | string => Boolean(child)),
  );
  if (!dialog.open) dialog.showModal();
}

function choosePictures(use: (sources: string[]) => void, multiple = false) {
  const finish = (sources: string[]) => {
    dialog.close();
    if (sources.length > 0) use(sources);
  };
  const names = [...new Set([...Object.keys(article.files), ...siteFiles.images])];
  openDialog(
    'Choose a picture',
    h(
      'label',
      { class: 'file' },
      multiple ? 'Add from your computer' : 'Use one from your computer',
      h('input', {
        type: 'file',
        accept: 'image/*',
        multiple,
        onchange: async (event: Event) =>
          finish(await addFiles((event.target as HTMLInputElement).files ?? [])),
      }),
    ),
    names.length > 0 && h('h3', {}, 'Or use one that is already there'),
    h(
      'div',
      { class: 'gallery' },
      ...names.map((name) =>
        h(
          'button',
          { type: 'button', onclick: () => finish([IMAGES + name]) },
          h('img', { src: urlOf(IMAGES + name), alt: '', loading: 'lazy' }),
          name,
        ),
      ),
    ),
  );
}

// Changing the list of blocks

const indexOf = (id: string) => article.blocks.findIndex((block) => block.id === id);

function select(id: string, scroll: 'panel' | 'preview' | 'both' = 'both') {
  selected = id;
  renderPanel();
  markSelected();
  if (scroll !== 'preview') {
    panel.querySelector(`[data-id="${id}"]`)?.scrollIntoView({ block: 'nearest' });
  }
  if (scroll !== 'panel') {
    frame.contentDocument
      ?.querySelector(`[data-block="${id}"]`)
      ?.scrollIntoView({ block: 'nearest' });
  }
}

function insert(content: BlockContent, at?: number) {
  const block = withId(content);
  const current = indexOf(selected);
  article.blocks.splice(at ?? (current < 0 ? article.blocks.length : current + 1), 0, block);
  changed();
  select(block.id, 'panel');
  return block;
}

function move(id: string, to: number) {
  const from = indexOf(id);
  const target = Math.max(0, Math.min(article.blocks.length, to));
  if (from < 0 || target === from || target === from + 1) return;
  const [block] = article.blocks.splice(from, 1);
  article.blocks.splice(target > from ? target - 1 : target, 0, block);
  changed();
  select(id, 'panel');
}

function remove(id: string) {
  const at = indexOf(id);
  const [block] = article.blocks.splice(at, 1);
  changed();
  select(article.blocks[Math.min(at, article.blocks.length - 1)]?.id ?? '', 'panel');
  clearTimeout(timer);
  void renderPreview();
  void store(article);
  say(
    'Block deleted. ',
    button('Undo', () => {
      article.blocks.splice(at, 0, block);
      changed();
      select(block.id);
    }),
  );
}

/** Moving a picture away from its text keeps that text, as a block of its own. */
function setPosition(block: PictureBlock, position: Position) {
  if (isBeside(block.position) && !isBeside(position) && block.text.trim()) {
    article.blocks.splice(
      indexOf(block.id) + 1,
      0,
      withId({ type: 'text', text: block.text.trim() }),
    );
    block.text = '';
  }
  block.position = position;
  changed();
  renderPanel();
}

/** Puts a picture and a text block next to each other. */
function placeBeside(picture: PictureBlock, textId: string, side: 'left' | 'right') {
  const at = indexOf(textId);
  const target = article.blocks[at];
  if (target?.type !== 'text') return;
  picture.text = [picture.text, target.text]
    .map((text) => text.trim())
    .filter(Boolean)
    .join('\n\n');
  picture.position = side === 'left' ? 'beside-left' : 'beside-right';
  article.blocks = article.blocks.filter(({ id }) => id !== picture.id);
  article.blocks[indexOf(textId)] = picture;
  changed();
  select(picture.id, 'panel');
}

// The panel on the left

const field = (label: string, control: HTMLElement, hint?: string) =>
  h('label', { class: 'field' }, h('span', {}, label), control, hint && h('small', {}, hint));

const input = (value: string, set: (value: string) => void, props: Record<string, unknown> = {}) =>
  h('input', {
    type: 'text',
    value,
    oninput: (event: Event) => {
      set((event.target as HTMLInputElement).value);
      changed();
    },
    ...props,
  });

const choice = (
  value: string,
  options: [value: string, label: string][],
  set: (value: string) => void,
) => {
  const element = h(
    'select',
    {
      onchange: () => {
        set(element.value);
        changed();
      },
    },
    ...options.map(([option, label]) => h('option', { value: option }, label)),
  );
  element.value = value;
  return element;
};

const capital = (text: string) => text[0].toUpperCase() + text.slice(1);
const colorOptions = (first: string): [string, string][] => [
  ['', first],
  ...colors.map((color): [string, string] => [color, capital(color)]),
];

function writer(label: string, value: string, set: (value: string) => void) {
  const area = h('textarea', {
    value,
    rows: 5,
    'aria-label': label,
    oninput: () => {
      set(area.value);
      changed();
    },
  });
  const replace = (text: string, start: number, end: number) => {
    area.focus();
    area.setRangeText(text, area.selectionStart, area.selectionEnd, 'end');
    area.setSelectionRange(start, end);
    area.dispatchEvent(new Event('input'));
  };
  const around = (before: string, after: string, example: string) => () => {
    const start = area.selectionStart;
    const text = area.value.slice(start, area.selectionEnd) || example;
    replace(before + text + after, start + before.length, start + before.length + text.length);
  };
  const link = () => {
    const start = area.selectionStart;
    const text = area.value.slice(start, area.selectionEnd) || 'link text';
    const from = start + text.length + 3;
    replace(`[${text}](https://)`, from, from + 'https://'.length);
  };
  const bullets = () => {
    const start = area.value.lastIndexOf('\n', area.selectionStart - 1) + 1;
    area.setSelectionRange(start, area.selectionEnd);
    const list = (area.value.slice(start, area.selectionEnd) || 'First point').replace(/^/gm, '- ');
    replace(list, start + list.length, start + list.length);
  };
  return h(
    'div',
    { class: 'writer' },
    h(
      'div',
      { class: 'tools' },
      button('Bold', around('**', '**', 'bold text')),
      button('Italic', around('*', '*', 'italic text')),
      button('Link', link),
      button('List', bullets),
    ),
    area,
  );
}

function pictureRow(
  picture: Picture,
  set: (src: string) => void,
  describe: (alt: string) => void,
  clear: () => void,
) {
  return h(
    'div',
    { class: 'picture-row' },
    h('img', { src: urlOf(picture.src), alt: '' }),
    h(
      'div',
      {},
      field(
        'What does it show?',
        input(picture.alt, describe),
        "For people who can't see the picture",
      ),
      h(
        'div',
        { class: 'tools' },
        button('Replace', () => choosePictures(([src]) => set(src))),
        button('Remove', clear),
      ),
    ),
  );
}

/** Little drawings of where the picture goes. */
const POSITIONS: [Position, string, picture: number[], lines: number[][]][] = [
  ['wide', 'Wide', [4, 4, 40, 18], [[4, 25, 26]]],
  ['medium', 'As wide as the text', [4, 4, 26, 18], [[4, 25, 26]]],
  ['small-left', 'Small, left', [4, 4, 14, 14], [[4, 22, 26], [4, 26, 20]]],
  ['small-center', 'Small, centre', [17, 4, 14, 14], [[4, 22, 26], [4, 26, 20]]],
  ['small-right', 'Small, right', [30, 4, 14, 14], [[4, 22, 26], [4, 26, 20]]],
  ['beside-left', 'Left of text', [4, 6, 18, 18], [[26, 7, 18], [26, 12, 18], [26, 17, 12]]],
  ['beside-right', 'Right of text', [26, 6, 18, 18], [[4, 7, 18], [4, 12, 18], [4, 17, 12]]],
];

function positionPicker(block: PictureBlock) {
  return h(
    'fieldset',
    { class: 'positions' },
    h('legend', {}, 'Position'),
    ...POSITIONS.map(([position, label, [x, y, width, height], lines]) => {
      const drawing = h('span', { class: 'drawing', 'aria-hidden': 'true' });
      drawing.innerHTML = `<svg viewBox="0 0 48 30"><rect class="spot" x="${x}" y="${y}" width="${width}" height="${height}" rx="1.5"/>${lines
        .map(([left, top, length]) => `<rect class="line" x="${left}" y="${top}" width="${length}" height="2"/>`)
        .join('')}</svg>`;
      return h(
        'label',
        {},
        h('input', {
          type: 'radio',
          name: `position-${block.id}`,
          value: position,
          checked: block.position === position,
          onchange: () => {
            setPosition(block, position);
            panel.querySelector<HTMLElement>('.positions input:checked')?.focus();
          },
        }),
        drawing,
        label,
      );
    }),
  );
}

const NAMES: Record<Block['type'], string> = {
  text: 'Text',
  heading: 'Heading',
  picture: 'Picture',
  quote: 'Quote',
  columns: 'Two columns',
  note: 'Coloured box',
};

function blockFields(block: Block): Child[] {
  switch (block.type) {
    case 'heading':
      return [
        field(
          'Heading',
          input(block.text, (text) => (block.text = text)),
        ),
        field(
          'Size',
          choice(
            String(block.level),
            [
              ['2', 'Large'],
              ['3', 'Small'],
            ],
            (level) => (block.level = Number(level) as 2 | 3),
          ),
        ),
      ];
    case 'picture':
      return [
        ...block.images.map((picture, index) =>
          pictureRow(
            picture,
            (src) => {
              picture.src = src;
              changed();
              renderPanel();
            },
            (alt) => (picture.alt = alt),
            () => {
              block.images.splice(index, 1);
              changed();
              renderPanel();
            },
          ),
        ),
        button(
          block.images.length > 0 ? 'Add a picture next to it' : 'Choose pictures',
          () =>
            choosePictures((sources) => {
              block.images.push(...sources.map((src) => ({ src, alt: '' })));
              changed();
              renderPanel();
            }, true),
          { class: 'wide' },
        ),
        positionPicker(block),
        isBeside(block.position) &&
          field(
            'Picture size',
            choice(
              block.size,
              [
                ['small', 'A third'],
                ['half', 'Half'],
                ['large', 'Two thirds'],
              ],
              (size) => (block.size = size as Size),
            ),
          ),
        field(
          'Caption',
          input(block.caption, (caption) => (block.caption = caption)),
        ),
        isBeside(block.position) &&
          writer('Text next to the picture', block.text, (text) => (block.text = text)),
      ];
    case 'note':
      return [
        writer(NAMES.note, block.text, (text) => (block.text = text)),
        field(
          'Colour',
          choice(block.color, colorOptions('Standard (lilac)'), (color) => (block.color = color)),
        ),
      ];
    default:
      return [writer(NAMES[block.type], block.text, (text) => (block.text = text))];
  }
}

const snippet = (block: Block) =>
  block.type === 'picture'
    ? block.images.map(({ alt, src }) => alt || src.replace(IMAGES, '')).join(', ')
    : block.text.replace(/[#*>[\]]/g, '').slice(0, 80);

function blockItem(block: Block, index: number) {
  const open = block.id === selected;
  return h(
    'li',
    {
      'data-id': block.id,
      class: open ? 'open' : undefined,
      ondragover: (event: DragEvent) => {
        if (!dragging) return;
        event.preventDefault();
        const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
        const after = event.clientY > box.top + box.height / 2;
        markDrop(event.currentTarget as HTMLElement, after);
      },
      ondrop: (event: DragEvent) => {
        if (!dragging) return;
        event.preventDefault();
        const after = (event.currentTarget as HTMLElement).classList.contains('drop-after');
        const id = dragging;
        endDrag();
        move(id, index + (after ? 1 : 0));
      },
    },
    h(
      'div',
      {
        class: 'block-head',
        draggable: 'true',
        ondragstart: (event: DragEvent) => startDrag(block.id, event),
        ondragend: endDrag,
      },
      h(
        'button',
        {
          type: 'button',
          class: 'block-name',
          'aria-expanded': String(open),
          onclick: () => select(open ? '' : block.id, 'preview'),
        },
        h('strong', {}, NAMES[block.type]),
        h('span', {}, open ? '' : snippet(block)),
      ),
      open &&
        h(
          'div',
          { class: 'tools' },
          button('Up', () => move(block.id, index - 1), { disabled: index === 0 }),
          button('Down', () => move(block.id, index + 2), {
            disabled: index === article.blocks.length - 1,
          }),
          button('Delete', () => remove(block.id)),
        ),
    ),
    open && h('div', { class: 'block-body' }, ...blockFields(block)),
  );
}

let detailsOpen = true;

function detailsForm() {
  const { meta } = article;
  const slug = input(
    article.slug,
    (value) => {
      article.slug = slugOf(value);
      article.ownSlug = true;
    },
    { onchange: () => (slug.value = article.slug) },
  );
  const text = (key: Exclude<keyof Meta, 'draft'>, label: string, hint?: string, props = {}) =>
    field(
      label,
      input(meta[key], (value) => (meta[key] = value), props),
      hint,
    );
  const has = (key: keyof Meta, ...forKinds: string[]) =>
    forKinds.includes(meta.kind) || Boolean(meta[key]);
  const counter = h('small', {});
  const count = () => {
    counter.textContent = `${meta.summary.length} of 200 characters`;
    counter.classList.toggle('wrong', meta.summary.length > 200);
  };
  count();
  const summary = h('textarea', {
    value: meta.summary,
    rows: 3,
    oninput: () => {
      meta.summary = summary.value;
      count();
      changed();
    },
  });

  return h(
    'details',
    {
      open: detailsOpen,
      ontoggle: (event: Event) => (detailsOpen = (event.target as HTMLDetailsElement).open),
    },
    h('summary', {}, 'Details'),
    field(
      'Title',
      input(meta.title, (title) => {
        meta.title = title;
        if (!article.ownSlug) slug.value = article.slug = slugOf(title);
      }),
    ),
    h('label', { class: 'field' }, h('span', {}, 'Summary'), summary, counter),
    h(
      'div',
      { class: 'pair' },
      field(
        'Tab',
        choice(
          meta.kind,
          Object.entries(kinds).map(([kind, { label }]) => [kind, label]),
          (kind) => {
            meta.kind = kind;
            renderPanel();
          },
        ),
      ),
      text('date', 'Date', undefined, { type: 'date' }),
    ),
    has('place', 'events') && text('place', 'Place', 'For example: Venue, City'),
    has('band', 'music') && text('band', 'Band'),
    text('section', 'Section', 'The heading it goes under on its tab'),
    h('h3', {}, 'Cover'),
    meta.cover
      ? pictureRow(
          { src: meta.cover, alt: meta.coverAlt },
          (src) => {
            meta.cover = src;
            changed();
            renderPanel();
          },
          (alt) => (meta.coverAlt = alt),
          () => {
            meta.cover = '';
            meta.coverAlt = '';
            changed();
            renderPanel();
          },
        )
      : button(
          'Choose a cover',
          () =>
            choosePictures(([src]) => {
              meta.cover = src;
              changed();
              renderPanel();
            }),
          { class: 'wide' },
        ),
    field(
      'Tile colour without a cover',
      choice(
        meta.color,
        colorOptions(`Standard (${kinds[meta.kind]?.color ?? 'lilac'})`),
        (color) => (meta.color = color),
      ),
    ),
    has('spotify', 'music') &&
      text('spotify', 'Spotify link', undefined, {
        type: 'url',
        onchange: (event: Event) => {
          const target = event.target as HTMLInputElement;
          target.value = meta.spotify = cleanSpotify(target.value);
          changed();
        },
      }),
    has('audio', 'music') &&
      text('audio', 'Audio file', 'For example: /audio/song.mp3, from public/audio'),
    text('link', meta.kind === 'events' ? 'Event page' : 'Link', undefined, {
      type: 'url',
      placeholder: 'https://',
    }),
    has('repo', 'software') &&
      text('repo', 'Source code', undefined, { type: 'url', placeholder: 'https://' }),
    field('File name', slug, 'Also the address: /works/file-name/'),
    h(
      'label',
      { class: 'check' },
      h('input', {
        type: 'checkbox',
        checked: meta.draft,
        onchange: (event: Event) => {
          meta.draft = (event.target as HTMLInputElement).checked;
          changed();
        },
      }),
      'Draft: only visible on your own computer',
    ),
  );
}

const ADD: [string, () => BlockContent][] = [
  ['Text', () => ({ type: 'text', text: '' })],
  ['Heading', () => ({ type: 'heading', level: 2, text: '' })],
  ['Picture', () => newPicture()],
  ['Quote', () => ({ type: 'quote', text: '' })],
  ['Two columns', () => ({ type: 'columns', text: '' })],
  ['Coloured box', () => ({ type: 'note', color: '', text: '' })],
];

function renderPanel() {
  const scroll = panel.scrollTop;
  panel.replaceChildren(
    detailsForm(),
    h('h2', {}, 'Article'),
    h('ol', { class: 'blocks' }, ...article.blocks.map(blockItem)),
    h(
      'div',
      { class: 'add' },
      h('h3', {}, 'Add'),
      ...ADD.map(([label, create]) =>
        button(label, () => {
          insert(create());
          panel
            .querySelector<HTMLElement>('.block-body :is(textarea, input, button:not(.tools *))')
            ?.focus();
        }),
      ),
    ),
  );
  panel.scrollTop = scroll;
}

// The preview: the site's own styles, in a frame as wide as a real screen.

const PREVIEW_STYLES = `
  [data-block] { cursor: pointer; }
  [data-block]:hover { outline: 2px dashed var(--link); outline-offset: 6px; }
  [data-block].is-selected { outline: 3px solid var(--link); outline-offset: 6px; }
  .designer-empty { padding: 2rem; border: 2px dashed var(--muted); border-radius: var(--radius); color: var(--muted); }
  #designer-drop { position: absolute; z-index: 9; border-radius: 3px; background: var(--link); pointer-events: none; }
  #designer-drop[hidden] { display: none; }
  body { position: relative; min-height: 100vh; }
`;

const page = () => frame.contentDocument!;

function setUpPreview() {
  const fonts = [...document.querySelectorAll('style')]
    .map((style) => style.textContent ?? '')
    .filter((css) => css.includes('--font-main:') || css.includes('@font-face'))
    .join('\n');
  const doc = page();
  doc.open();
  doc.write('<!doctype html><html lang="en"><head></head><body></body></html>');
  doc.close();
  for (const css of [fonts, siteStyles, PREVIEW_STYLES]) {
    const style = doc.createElement('style');
    style.textContent = css;
    doc.head.append(style);
  }
  doc.addEventListener('click', (event) => {
    event.preventDefault();
    const block = (event.target as Element).closest<HTMLElement>('[data-block]');
    if (block) select(block.dataset.block!, 'panel');
  });
  doc.addEventListener('dragstart', (event) => {
    const block = (event.target as Element).closest<HTMLElement>('[data-block]');
    if (block) startDrag(block.dataset.block!, event);
  });
  doc.addEventListener('dragend', endDrag);
  doc.addEventListener('dragover', (event) => {
    const files = event.dataTransfer?.types.includes('Files');
    if (!dragging && !files) return;
    event.preventDefault();
    showDrop(dropAt(event));
  });
  doc.addEventListener('dragleave', (event) => {
    if (!event.relatedTarget) showDrop(null);
  });
  doc.addEventListener('drop', async (event) => {
    event.preventDefault();
    const drop = dropAt(event);
    const id = dragging;
    const files = [...(event.dataTransfer?.files ?? [])];
    endDrag();
    if (id) {
      const block = article.blocks[indexOf(id)];
      if (drop.side && block?.type === 'picture') placeBeside(block, drop.id, drop.side);
      else move(id, drop.index);
    } else if (files.length > 0) {
      const sources = await addFiles(files);
      if (sources.length === 0) return;
      const block = insert(newPicture(sources.map((src) => ({ src, alt: '' }))), drop.index);
      if (drop.side) placeBeside(block as PictureBlock, drop.id, drop.side);
    }
  });
}

const fullDate = new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeZone: 'UTC' });

/** The same line as metaOf in src/lib/works.ts. */
function metaLine({ kind, place, band, date, draft }: Meta) {
  const day = new Date(date || today());
  const parts =
    kind === 'events'
      ? [place ? `Event at ${place}` : 'Event', fullDate.format(day)]
      : [band || kinds[kind]?.label, day.getUTCFullYear()];
  return [...parts, ...(draft ? ['draft'] : [])].join(', ');
}

/** The part above the text, the same as in src/pages/works/[...id].astro. */
function showcase({ kind, cover, color, audio, spotify, title }: Meta) {
  if (!cover && !audio && !spotify) return null;
  const player = audio || spotify;
  return h(
    'div',
    {
      class: player
        ? `showcase with-player color-${color || kinds[kind]?.color}`
        : 'showcase',
    },
    cover &&
      h('img', {
        src: urlOf(cover),
        alt: '',
        onload: (event: Event) => {
          const image = event.target as HTMLImageElement;
          image.style.maxWidth = `min(100%, ${image.naturalWidth}px)`;
        },
      }),
    audio && h('audio', { controls: true, src: audio, 'aria-label': title }),
    spotify &&
      h(
        'div',
        { class: 'spotify' },
        h('button', { type: 'button' }, 'Load the Spotify player'),
        h('a', { href: spotify }, 'Open in Spotify'),
      ),
  );
}

let round = 0;
async function renderPreview() {
  const current = ++round;
  const { meta, blocks } = article;
  let rendered: string[];
  try {
    rendered = await api<string[]>('/render', { blocks: blocks.map(blockToMarkdown) });
  } catch {
    say("The preview can't be updated. Check that npm run dev is still running.");
    return;
  }
  if (current !== round) return;

  const text = h('div', { class: 'text' }, h('p', { class: 'lead' }, meta.summary || 'Summary'));
  rendered.forEach((html, index) => {
    const block = blocks[index];
    const template = document.createElement('template');
    const noPicture = block.type === 'picture' && block.images.length === 0;
    template.innerHTML = html;
    if (!html.trim() || noPicture) {
      template.content.append(
        h('p', { class: 'designer-empty' }, `${NAMES[block.type]}: still empty`),
      );
    }
    template.content.querySelectorAll('img').forEach((image) => {
      const local = image.getAttribute('__ASTRO_IMAGE_');
      if (local) {
        const { src, alt } = JSON.parse(local) as Picture;
        image.removeAttribute('__ASTRO_IMAGE_');
        image.src = urlOf(src);
        image.alt = alt ?? '';
      }
      image.draggable = false;
    });
    for (const element of [...template.content.children] as HTMLElement[]) {
      element.dataset.block = block.id;
      element.draggable = true;
      text.append(element);
    }
  });
  const label = { events: 'Event page', software: 'Try it out' }[meta.kind] ?? 'See or hear more';
  if (meta.link) text.append(h('p', {}, h('a', { href: meta.link }, label)));
  if (meta.repo) text.append(h('p', {}, h('a', { href: meta.repo }, 'View the code')));

  const doc = page();
  const scroll = doc.documentElement.scrollTop;
  const drop = h('div', { id: 'designer-drop', hidden: true });
  const top = showcase(meta);
  doc.body.replaceChildren(
    h('header', {}, h('a', { class: 'home', href: '/' }, siteName)),
    h(
      'main',
      {},
      h(
        'article',
        { class: 'detail' },
        h('h1', {}, meta.title || 'Title'),
        h('p', { class: 'meta' }, metaLine(meta)),
        top,
        text,
      ),
    ),
    drop,
  );
  doc.documentElement.scrollTop = scroll;
  markSelected();
}

function markSelected() {
  page()
    .querySelectorAll<HTMLElement>('[data-block]')
    .forEach((element) => {
      element.classList.toggle('is-selected', element.dataset.block === selected);
    });
}

function fitPreview() {
  const mobile =
    document.querySelector<HTMLInputElement>('input[name="device"]:checked')?.value === 'mobile';
  const width = mobile ? 390 : 1280;
  const room = stage.getBoundingClientRect();
  const scale = Math.min(1, (room.width - 48) / width);
  const height = room.height - 48;
  Object.assign(frame.style, {
    width: `${width}px`,
    height: `${(mobile ? Math.min(height, 844 * scale) : height) / scale}px`,
    transform: `scale(${scale})`,
    left: `${(room.width - width * scale) / 2}px`,
  });
  frame.classList.toggle('mobile', mobile);
}

// Dragging

let dragging = '';

function startDrag(id: string, event: DragEvent) {
  dragging = id;
  event.dataTransfer!.effectAllowed = 'move';
  event.dataTransfer!.setData('text/plain', '');
}

function endDrag() {
  dragging = '';
  showDrop(null);
  panel
    .querySelectorAll('.drop-before, .drop-after')
    .forEach((element) => element.classList.remove('drop-before', 'drop-after'));
}

function markDrop(element: HTMLElement, after: boolean) {
  panel
    .querySelectorAll('.drop-before, .drop-after')
    .forEach((other) => other.classList.remove('drop-before', 'drop-after'));
  element.classList.add(after ? 'drop-after' : 'drop-before');
}

interface Drop {
  index: number;
  id: string;
  side?: 'left' | 'right';
  box?: DOMRect;
}

/** Where something would land. Pictures can also go to the left or right of a text. */
function dropAt(event: DragEvent): Drop {
  const boxes = article.blocks.map(({ id }) => {
    const elements = [...page().querySelectorAll<HTMLElement>(`[data-block="${id}"]`)];
    const all = elements.map((element) => element.getBoundingClientRect());
    const left = Math.min(...all.map((box) => box.left));
    const top = Math.min(...all.map((box) => box.top));
    const right = Math.max(...all.map((box) => box.right));
    const bottom = Math.max(...all.map((box) => box.bottom));
    return new DOMRect(left, top, right - left, bottom - top);
  });
  const moving = article.blocks[indexOf(dragging)];
  const isPicture = !dragging || moving?.type === 'picture';
  for (const [index, box] of boxes.entries()) {
    const block = article.blocks[index];
    if (event.clientY > box.bottom) continue;
    if (
      isPicture &&
      block.type === 'text' &&
      block.text.trim() &&
      event.clientY > box.top &&
      (event.clientX < box.left + box.width * 0.25 || event.clientX > box.right - box.width * 0.25)
    ) {
      const side = event.clientX < box.left + box.width / 2 ? 'left' : 'right';
      return { index, id: block.id, side, box };
    }
    const after = event.clientY > box.top + box.height / 2;
    return {
      index: index + (after ? 1 : 0),
      id: block.id,
      box: new DOMRect(box.left, after ? box.bottom + 10 : box.top - 16, box.width, 6),
    };
  }
  const last = boxes.at(-1);
  return {
    index: article.blocks.length,
    id: article.blocks.at(-1)?.id ?? '',
    box: last && new DOMRect(last.left, last.bottom + 10, last.width, 6),
  };
}

function showDrop(drop: Drop | null) {
  const line = page().getElementById('designer-drop');
  if (!line) return;
  line.hidden = !drop?.box;
  if (!drop?.box) return;
  const { box, side } = drop;
  const origin = page().body.getBoundingClientRect();
  Object.assign(line.style, {
    top: `${box.top - origin.top}px`,
    left: `${(side === 'right' ? box.right + 6 : side === 'left' ? box.left - 12 : box.left) - origin.left}px`,
    width: `${side ? 6 : box.width}px`,
    height: `${side ? box.height : 6}px`,
  });
}

// New, open and export

const mayReplace = () =>
  !article.changed ||
  confirm("You haven't exported your latest changes. Replace this article anyway?");

async function show(next: Article) {
  article = next;
  selected = '';
  detailsOpen = true;
  renderPanel();
  panel.scrollTop = 0;
  await store(article).catch(() => undefined);
  await renderPreview();
}

async function openArticle(name: string) {
  dialog.close();
  if (!mayReplace()) return;
  const file = await api<{ frontmatter: Record<string, unknown>; content: string }>(
    `/articles/${encodeURIComponent(name)}`,
  );
  await show({
    meta: parseMeta(file.frontmatter, today()),
    slug: name.replace(/\.md$/, ''),
    ownSlug: true,
    blocks: parseBody(file.content).map(withId),
    files: {},
    changed: false,
  });
  say(`Opened ${name}`);
}

async function refreshFiles() {
  siteFiles = await api<typeof siteFiles>('/files');
}

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  h('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Pictures used in the article that aren't in the site's folder yet. */
function newPictures(): string[] {
  const used = article.blocks.flatMap((block) =>
    block.type === 'picture' ? block.images.map(({ src }) => src) : [],
  );
  return [...new Set([article.meta.cover, ...used])]
    .map((src) => src.replace(IMAGES, ''))
    .filter((name) => name in article.files);
}

async function showExport() {
  await refreshFiles().catch(() => undefined);
  const problems = findProblems(article.meta, article.slug, article.blocks);
  const blocking = problems.filter((problem) => problem.blocking);
  const minor = problems.filter((problem) => !problem.blocking);
  const markdown = toMarkdown(article.meta, article.blocks);
  const pictures = newPictures();
  const file = `${article.slug}.md`;
  const list = (items: typeof problems) =>
    h('ul', {}, ...items.map(({ message }) => h('li', {}, message)));
  const done = () => {
    article.changed = false;
    void store(article);
  };

  if (blocking.length > 0) {
    openDialog('Almost ready to export', h('p', {}, 'Your site needs these first:'), list(blocking));
    return;
  }
  openDialog(
    'Export',
    minor.length > 0 && h('div', { class: 'notice' }, h('p', {}, 'You may still want to fix:'), list(minor)),
    siteFiles.articles.includes(file) &&
      h('p', {}, `Your site already has ${file}. The export replaces it.`),
    h(
      'div',
      { class: 'tools' },
      button(
        pictures.length > 0 ? 'Download zip with pictures' : `Download ${file}`,
        async () => {
          const text = new TextEncoder().encode(markdown);
          if (pictures.length === 0) download(new Blob([text], { type: 'text/markdown' }), file);
          else {
            const files = await Promise.all(
              pictures.map(async (name) => ({
                name: `images/${name}`,
                bytes: new Uint8Array(await article.files[name].arrayBuffer()),
              })),
            );
            download(zip([{ name: file, bytes: text }, ...files]), `${article.slug}.zip`);
          }
          done();
        },
        { class: 'primary' },
      ),
      button('Copy Markdown', async () => {
        await navigator.clipboard.writeText(markdown);
        say('Markdown copied');
        if (pictures.length === 0) done();
      }),
    ),
    h('h3', {}, 'Then add it to your site'),
    pictures.length > 0
      ? h(
          'ol',
          {},
          h('li', {}, 'Open the zip.'),
          h('li', {}, `Copy ${file} to src/content/works.`),
          h('li', {}, 'Copy the pictures from its images folder to src/content/works/images.'),
        )
      : h('p', {}, `Put ${file} in src/content/works.`),
    h('details', {}, h('summary', {}, 'Show the Markdown'), h('pre', {}, markdown)),
  );
}

// Start

find('new').addEventListener('click', () => {
  if (mayReplace()) void show(newArticle()).then(() => say('New article'));
});
find('open').addEventListener('click', async () => {
  await refreshFiles().catch(() => undefined);
  openDialog(
    'Open an article',
    h(
      'div',
      { class: 'list' },
      ...siteFiles.articles.map((name) => button(name, () => void openArticle(name))),
    ),
  );
});
find('export').addEventListener('click', () => void showExport());
document
  .querySelectorAll('input[name="device"]')
  .forEach((radio) => radio.addEventListener('change', fitPreview));
new ResizeObserver(fitPreview).observe(stage);
// A file that misses the preview shouldn't replace this page.
for (const name of ['dragover', 'drop']) {
  document.addEventListener(name, (event) => event.preventDefault());
}

setUpPreview();
fitPreview();
await refreshFiles().catch(() => undefined);
const saved = await restore().catch(() => undefined);
await show(saved ?? article);
if (saved) say('Your last article is back');
