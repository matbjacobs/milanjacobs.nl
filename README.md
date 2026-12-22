# milanjacobs.nl

Portfolio site built with [Astro](https://astro.build) and hosted on Cloudflare Workers. Merging to `main` deploys it.

## Run it locally

Needs Node 22.23.4 or newer.

```
npm install
npm run dev
```

`npm run check` runs the type check, build and internal link check. GitHub also runs Lighthouse on every pull request.

## Add a project

1. Copy `src/content/projects/example-project.md`. The file name becomes the URL.
2. Fill in the details and remove `draft: true`.
3. Open a pull request, check the preview link, and merge.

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
