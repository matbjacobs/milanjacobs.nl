# milanjacobs.nl

The code behind my portfolio site: [milanjacobs.nl](https://milanjacobs.nl): music, art, events, software and other things by Milan Jacobs. Built with [Astro](https://astro.build) and hosted on Cloudflare Workers. Merging to `main` deploys it.

## Run it locally

Needs Node 22.23.4 or newer.

```
npm install
npm run dev
```

The site is then at http://localhost:4321, drafts included.

## Publish changes

Start every change on a new branch:

```
git switch main
git pull
git switch -c my-change
```

When it's ready:

```
npm run check
git add .
git commit -m "Describe the change"
git push -u origin my-change
```

Open a pull request on GitHub, look at Cloudflare's preview link, and merge once the checks are green.

`npm run check` runs the type check, build and internal link check. GitHub runs the same checks, plus Lighthouse, which needs at least 90 for performance and 95 for accessibility.

## Add something you made

1. Copy one of the examples in `src/content/works/`. The file name becomes the URL.
2. Put images in `src/content/works/images/` and audio in `public/audio/`.
3. Fill in the details and remove `draft: true`.
4. Publish it as described above.

| Field | Needed? | Notes |
| --- | --- | --- |
| `title`, `summary`, `date` | Yes | For events, `date` is the day of the event |
| `added` | No | The day you put it on the site. Last added shows first. Uses `date` if left out |
| `kind` | Yes | `music`, `art`, `events`, `software` or `other`. Decides the tab |
| `cover` and `coverAlt` | No | The picture on the tile, and a short description of it. They go together |
| `audio` | No | For example `/audio/song.mp3`, 25 MB at most |
| `place` | No | For events, for example `Venue, City` |
| `band` | No | Shown instead of the kind, for example `Slàbak` |
| `section` | No | Heading to group it under on its tab. Uses `band` if left out |
| `spotify` | No | A track link, without anything after a `?` |
| `color` | No | Shade of grey for the tile if there's no cover, dark to light: `poppy`, `leaf`, `lilac`, `marigold` or `sky` |
| `link` | No | For example Bandcamp, tickets or a live demo |
| `repo` | No | Link to the source code |
| `draft` | No | `true` keeps it off the site |

Name, intro and links are in `src/site.ts`.

### Tabs and sections

- A tab appears in the menu once it has something that isn't a draft.
- Pieces with the same `section`, or the same `band`, are grouped under a heading on their tab. The section with the newest piece comes first, and pieces without one go last, under "More".
- You can link straight to a section, for example [milanjacobs.nl/music/#slabak](https://milanjacobs.nl/music/#slabak).

### Pictures

- Put the file in `src/content/works/images/` before you mention it in a `.md` file. "Image not found" means the file isn't there or the name doesn't match exactly, including capitals.
- Use JPG, PNG or WebP, and names without spaces.
- Resize large photos to about 2000 pixels wide, and remove location data from phone photos.

### Writing an article

Everything below the second `---` is the page itself. `example-article.md` shows all of this in use, and it works for every kind.

| To get | Write |
| --- | --- |
| Heading | `## Heading` |
| Image | `![Describe it](./images/photo.jpg)` |
| Caption | `*Caption*` on the line right below the image |
| Images side by side | Several images on lines right below each other |
| Large quote | `> The quote` |
| Text next to an image | `<div class="beside">` around both |
| Text in two columns | `<div class="columns">` around the text |
| Coloured box | `<div class="note">`, or `<div class="note color-sky">` for another colour |

Leave an empty line after each `<div>` and before each `</div>`, or the text inside won't be formatted:

```
<div class="beside">

![Describe it](./images/photo.jpg)

This text goes next to the image. Put the image last to get it on the right.

</div>
```

### Designing an article

`npm run dev` also has an article designer at http://localhost:4321/designer/, with a desktop and mobile preview. It isn't part of the live site. **Export** gives you the `.md` file, plus any new pictures, to put in `src/content/works/` and `src/content/works/images/`.

The code is in `designer/`. If you change the fields in `src/content.config.ts` or the page in `src/pages/works/`, update the designer too.

### Drafts

Drafts stay off the site, but this repository is public, so anyone can still find the files here. :)

## Undo a bad deploy

Run `npx wrangler rollback`, then revert the pull request on GitHub so the next merge doesn't bring the problem back.
