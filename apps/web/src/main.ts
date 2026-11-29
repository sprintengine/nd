// `pnpm build`: writes the deployable site to dist/. Set SITE_URL to the public
// address, once there is one, so link previews can fetch the social-card image.
import { fileURLToPath } from "node:url";

import { buildSite, parseSiteUrl } from "./build.ts";

const app = (path: string) => fileURLToPath(new URL(`../${path}`, import.meta.url));

await buildSite({
  siteDir: app("site"),
  outDir: app("dist"),
  siteUrl: parseSiteUrl(process.env.SITE_URL),
});
console.log(`Built the site into ${app("dist")}`);
