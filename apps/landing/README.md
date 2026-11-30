# @nd/landing

The public landing page for NightDock: one static page with the earnings calculator, the illustrative map and the FAQ. It is plain HTML, CSS and a little inline JavaScript, with no framework and no client-side dependencies.

This is not the driver and host app. The API image's reserved `web` stage and [docs/DEPLOY.md](../../docs/DEPLOY.md) are about that app; where this site is hosted is still to be decided.

## Layout

```
site/
  index.html      the page: markup, inline CSS and inline JavaScript
  robots.txt
  assets/         images (AVIF, WebP and tiny blurred backdrops), fonts and their
                  licences, logo, favicon, apple-touch-icon, social-card image
src/
  build.ts        copies site/ to dist/ and checks every reference resolves
  references.ts   finds the local files a page refers to
  main.ts         `pnpm build` entry point
```

## Building and previewing

```sh
pnpm --filter @nd/landing build                     # writes apps/landing/dist
python3 -m http.server -d apps/landing/dist 8080    # or any static file server
```

`dist/` is the folder to deploy. The build:

1. empties `dist/` and copies `site/` into it, leaving out dotfiles;
2. fails if the page refers to a file that is not there (any `src`, `href`, `srcset`, `imagesrcset`, CSS `url()` or social-card image);
3. if `SITE_URL` is set (for example `SITE_URL=https://example.com/`), makes the `og:image` and `twitter:image` URLs absolute, which link previews need. Leave it unset until the site has a domain.

There is no minifying or content hashing: the page is small, and the hosting decision will settle cache headers. The unit tests (`pnpm --filter @nd/landing test`) also check that every file in `assets/` is used, so unused images are not committed.

## Editing

- Edit `site/index.html` directly and keep it Prettier-formatted (`pnpm format`).
- Encode new photos as AVIF and WebP at 960 px and full width, plus a 48 px blurred WebP for the backdrop, and reference them from a `<picture>` with `srcset` like the existing ones. Lazy-load anything below the fold.
- Respect `prefers-reduced-motion`: the hero's motion and the reveal animations already switch off under it.
- Check a change with Lighthouse (mobile and desktop) against a served build; every category is at 100.

## Fonts and licences

Inter (variable, Latin subset) and Young Serif (Latin subset, headlines only) are both under the SIL Open Font License 1.1. Their licence texts ship beside them as `assets/inter-OFL.txt` and `assets/young-serif-OFL.txt`; keep them with the fonts.
