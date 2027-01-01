// Checks the addresses of the built site (dist/) that no link shows, which linkinator can't see:
// - every former address of src/data/urls.json still resolves: a page for those of `pages`, a
//   redirect to the page given in `redirects`, which exists (and its anchor, if any), and the
//   not-found page for those of `dropped`;
// - the not-found page is built, every redirect page is the one of src/pages/3xx.astro (Astro
//   falls back to its own page in English if it fails), and Astro's template /3xx.html is not
//   published;
// - the sitemap lists only pages that exist, no redirect;
// - every page has the Open Graph tags of its own title and canonical link, which is on the domain
//   of the site, and an image built in the site;
// - the search engines are kept out (noindex) of the not-found page, of the redirect pages, of the
//   pages of `hidden` and of every page of a build under a base, the preview, and of no other;
//   robots.txt closes nothing, and gives the address of the sitemap.
// Run after `npm run build`, or on a build under a base, at another address:
// `node scripts/check-urls.mjs <folder> <base> <origin>`.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import project from "../package.json" with { type: "json" };
import redirectPage from "../src/content/redirect.json" with { type: "json" };
import urls from "../src/data/urls.json" with { type: "json" };

// The domain is read in package.json, not in astro.config.mjs, which writes it on its own: the two
// must agree.
const [dist = "dist", base = "", origin = new URL(project.homepage).origin] =
  process.argv.slice(2);

/** The file that GitHub Pages serves for a URL path, as written by Astro. */
const fileOf = (path) => join(dist, path, "index.html");

/** Whether a built page is a redirect page. */
const isRedirect = (html) => /http-equiv=["']?refresh/i.test(html);

/**
 * The path a redirect page leads to, or null for a regular page. Fails on a redirect whose
 * target can't be read, rather than taking it for a page.
 */
const redirectOf = (html) => {
  if (!isRedirect(html)) return null;
  const target = html.match(/content=["']?\d+\s*;\s*url=([^"'\s>]+)/i)?.[1];
  if (!target) throw new Error("a redirect page without a readable target");
  return target;
};

const errors = [];
const expected = new Map([
  ...urls.pages.map((path) => [path, null]),
  ...Object.entries(urls.redirects),
]);

for (const [url, destination] of expected) {
  const file = fileOf(url);
  if (!existsSync(file)) {
    errors.push(`${url}: no page in ${dist}/`);
    continue;
  }
  let target;
  try {
    target = redirectOf(readFileSync(file, "utf8"));
  } catch (error) {
    errors.push(`${url}: ${error.message}`);
    continue;
  }
  if (target === null) {
    if (destination !== null) {
      errors.push(`${url}: a page, instead of a redirect to ${destination}`);
    }
    continue;
  }
  const { pathname, hash } = new URL(target, "https://example.com");
  const path = pathname.startsWith(`${base}/`)
    ? `${pathname.slice(base.length)}${hash}`
    : null;
  if (path !== destination) {
    errors.push(
      `${url}: redirects to ${target}, instead of ` +
        (destination ? `${base}${destination}` : "a page"),
    );
    continue;
  }
  const page = fileOf(pathname.slice(base.length));
  if (!existsSync(page)) {
    errors.push(`${url}: redirects to ${target}, which doesn't exist`);
  } else if (
    hash &&
    !readFileSync(page, "utf8").includes(`id="${hash.slice(1)}"`)
  ) {
    errors.push(`${url}: redirects to ${target}, whose anchor doesn't exist`);
  }
}

for (const url of urls.dropped) {
  if (existsSync(fileOf(url))) errors.push(`${url}: dropped, but built`);
}

if (!existsSync(join(dist, "404.html"))) errors.push("404.html: not built");
if (existsSync(join(dist, "3xx.html"))) {
  errors.push("3xx.html: the template of the redirect pages is published");
}

/** The content of an Open Graph tag, as Astro writes it. */
const meta = (html, property) =>
  html.match(new RegExp(`<meta property="${property}" content="([^"]*)"`))?.[1];

/**
 * Whether a page keeps the search engines out, or Google alone: `noindex` or `none` among the words
 * of the tag, whatever the others.
 */
const isHiddenPage = (html) =>
  /<meta name="(?:robots|googlebot)" content="(?:[^"]*,)?\s*(?:noindex|none)\b/i.test(
    html,
  );

for (const url of urls.hidden) {
  if (!existsSync(fileOf(url))) errors.push(`${url}: hidden, but not built`);
}
/** The pages that the search engines must not list, beside the redirect pages and the preview. */
const hiddenFiles = [
  "404.html",
  ...urls.hidden.map((url) => join(url, "index.html")),
].map((path) => join(dist, path));

const redirectPages = new Set();
const htmlFiles = readdirSync(dist, { recursive: true }).filter((file) =>
  file.endsWith(".html"),
);
for (const file of htmlFiles) {
  const html = readFileSync(join(dist, file), "utf8");
  const isHidden = isHiddenPage(html);
  const mustHide =
    base !== "" || isRedirect(html) || hiddenFiles.includes(join(dist, file));
  if (isHidden !== mustHide) {
    errors.push(
      isHidden
        ? `${file}: noindex, which hides it from the search engines (on purpose? add it to hidden, in src/data/urls.json)`
        : `${file}: no noindex, so the search engines may list it`,
    );
  }
  if (isRedirect(html)) {
    redirectPages.add(file);
    if (!html.includes(redirectPage.text)) {
      errors.push(`${file}: a redirect page that isn't the one of 3xx.astro`);
    }
    continue;
  }
  const title = html.match(/<title>([^<]*)<\/title>/)?.[1];
  if (meta(html, "og:title") !== title) {
    errors.push(`${file}: og:title differs from the title`);
  }
  const canonical = html.match(/<link rel="canonical" href="([^"]*)"/)?.[1];
  if (canonical && new URL(canonical).origin !== origin) {
    errors.push(`${file}: canonical link ${canonical}, not on ${origin}`);
  }
  if (meta(html, "og:url") !== canonical) {
    errors.push(`${file}: og:url differs from the canonical link`);
  }
  const image = meta(html, "og:image");
  const imagePath = image && new URL(image).pathname;
  if (
    !imagePath?.startsWith(`${base}/`) ||
    !existsSync(join(dist, imagePath.slice(base.length)))
  ) {
    errors.push(`${file}: og:image ${image} is not built`);
  }
}

// The sitemap lists pages that exist, and no redirect or not-found page.
const sitemap = readFileSync(join(dist, "sitemap.xml"), "utf8");
for (const [, loc] of sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)) {
  const { pathname } = new URL(loc);
  const file = join(pathname.slice(base.length), "index.html").replace(
    /^\//,
    "",
  );
  if (!existsSync(join(dist, file))) {
    errors.push(`sitemap.xml: ${loc} has no page`);
  } else if (redirectPages.has(file)) {
    errors.push(`sitemap.xml: ${loc} is a redirect`);
  }
}

const robots = readFileSync(join(dist, "robots.txt"), "utf8");
if (/^Disallow:[ \t]*\S/im.test(robots)) {
  errors.push("robots.txt: keeps the search engines out");
}
const sitemapLine = `Sitemap: ${origin}${base}/sitemap.xml`;
if (!robots.split("\n").includes(sitemapLine)) {
  errors.push(`robots.txt: no line « ${sitemapLine} »`);
}

if (errors.length > 0) {
  console.error(
    `Wrong addresses or tags in ${dist}/:\n- ${errors.join("\n- ")}`,
  );
  process.exit(1);
}
console.log(
  `${expected.size} former addresses, ${urls.dropped.length} dropped ones and ` +
    `${htmlFiles.length} built pages are right in ${dist}/.`,
);
