# milanjacobs.nl

Music, art and other things by Milan Jacobs. Built with [Astro](https://astro.build) and hosted on Cloudflare Workers. Merging to `main` deploys it.

## Run it locally

Needs Node 22.23.4 or newer.

```
npm install
npm run dev
```

`npm run check` runs the type check, build and internal link check. GitHub also runs Lighthouse on every pull request.

## Add something you made

1. Copy one of the examples in `src/content/works/`. The file name becomes the URL.
2. Put images in `src/content/works/images/` and audio in `public/audio/`.
3. Fill in the details and remove `draft: true`.
4. Open a pull request, check the preview link, and merge.

| Field | Needed? | Notes |
| --- | --- | --- |
| `title`, `summary`, `date` | Yes | Newest shows first |
| `kind` | Yes | `music`, `art`, `events` or `other` |
| `cover` and `coverAlt` | No | An image and a short description of it |
| `audio` | No | For example `/audio/song.mp3`, 25 MB at most |
| `place` | No | For events, for example `Venue, City` |
| `band` | No | Shown instead of the kind, for example `Slàbak` |
| `spotify` | No | A track link, without anything after a `?` |
| `color` | No | `poppy`, `marigold`, `leaf`, `lilac` or `sky` |
| `link` | No | For example Bandcamp or SoundCloud |

Drafts stay off the site, but this repository is public, so anyone can still find the files here.

Your name, intro and links are in `src/site.ts`.

## Cloudflare build settings

| Setting | Value |
| --- | --- |
| Worker name | `milanjacobs-nl` |
| Production branch | `main` |
| Build command | `npm run build` |
| Deploy command | `npx wrangler deploy` |
| Preview builds | On |
| Preview command | `npx wrangler preview` |

## Undo a bad deploy

Run `npx wrangler rollback`, then revert the pull request on GitHub so the next merge doesn't bring the problem back.
