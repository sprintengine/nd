# @nd/design

The design system's tokens: colours, type, space and corner radii, defined once in `src/tokens.ts` for both the app and the website.

- **The app** (`apps/mobile`) imports them through `src/theme/tokens.ts`. Its components are in `apps/mobile/src/ui`, and `nightdock://demo/components` shows them all in every state.
- **The website** (`apps/landing`) gets them as CSS custom properties. Its build writes `cssVariables()` in place of the `/* design tokens */` line in `site/index.html`.

The unit tests hold every text colour to WCAG AA on the surfaces that carry it, so a change that makes text hard to read fails.
