# @nd/landing

The public landing page for NightDock: one static page with the earnings calculator, the illustrative map and the FAQ. It is plain HTML, CSS and a little inline JavaScript, with no framework and no client-side dependencies.

This is not the driver and host app. The API image's reserved `web` stage and [docs/DEPLOY.md](../../docs/DEPLOY.md) are about that app; where this site is hosted is still to be decided.

## Layout

```
site/
  index.html      the page: markup, inline CSS and inline JavaScript
  robots.txt
  assets/         photographs (AVIF and WebP), pictures of the app (app-*.webp), the
                  font and its licence, logo, favicon, touch icon, social-card image
scripts/
  app_screens.py  remakes app-*.webp from the app's screenshot walk
src/
  build.ts        copies site/ to dist/, writes in the design tokens and checks every reference resolves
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
2. writes the design system's tokens (`cssVariables()` from [@nd/design](../../packages/design)) over the `/* design tokens */` line in the page's style block, and fails if that line is missing;
3. fails if the page refers to a file that is not there (any `src`, `href`, `srcset`, `imagesrcset`, CSS `url()` or social-card image);
4. if `SITE_URL` is set (for example `SITE_URL=https://example.com/`), makes the `og:image` and `twitter:image` URLs absolute, which link previews need. Leave it unset until the site has a domain.

`site/index.html` opened directly has no colours, so preview `dist/`. The build reads `@nd/design` from its TypeScript source (`--conditions=@nd/source`), so it works in a clean checkout with nothing else built.

There is no minifying or content hashing: the page is small, and the hosting decision will settle cache headers. The unit tests (`pnpm --filter @nd/landing test`) also check that every file in `assets/` is used, so unused images are not committed.

## Editing

- Edit `site/index.html` directly and keep it Prettier-formatted (`pnpm format`).
- Take every colour, radius and button shape from the tokens, so the page and the app stay one product. A unit test refuses other hex colours; the illustrative map is the one exception, because it copies the app's map style.
- After the app's screens change, remake their pictures: `ND_SHOTS_DIR=/tmp/shots pnpm --filter @nd/mobile web:shots`, then `python3 apps/landing/scripts/app_screens.py /tmp/shots` (needs Pillow). They show the demo data, and the page says so.
- Encode new photos as AVIF and WebP at 960 px and full width, and reference them from a `<picture>` with `srcset` like the existing ones. Lazy-load anything below the fold.
- Respect `prefers-reduced-motion`: the hero's short settling move and the reveal animations already switch off under it.
- Check a change with Lighthouse (mobile and desktop) against a served build.

## Font and licence

Inter (variable, Latin subset), the app's typeface, is under the SIL Open Font License 1.1. Its licence text ships beside it as `assets/inter-OFL.txt`; keep it with the font. The lettering in `assets/logo.svg` is drawn as shapes and needs no font.
