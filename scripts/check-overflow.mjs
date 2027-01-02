// Checks that no page of the built site (dist/) is wider than the screen, on a phone and on a
// computer. A block that runs past the right edge (a large faded word, a wide image) lets Chrome
// on Android widen the page to show it, which the build and linkinator can't see: only a browser
// that lays the page out does. Each page is loaded in the Chromium of Playwright, then scrolled to
// the bottom, since some blocks move with the scroll. It also fails on an element marked
// `data-one-line` (a large title) that takes more than one line, and on a font of the site that no
// page draws: a name written wrong in the styles shows the font of the system without a word.
// Each page is also weighed as it first loads, without a scroll, against its budget (specs.md,
// Constraints).
// Run after `npm run build`: `node scripts/check-overflow.mjs [dist]`. Install the browser once
// with `npx playwright install --only-shell chromium`.
import {
  createReadStream,
  existsSync,
  readdirSync,
  readFileSync,
  statSync,
} from "node:fs";
import { createServer } from "node:http";
import { extname, join, relative, sep } from "node:path";
import { gzipSync } from "node:zlib";
import { chromium } from "playwright";

const [dist = "dist"] = process.argv.slice(2);

// The narrowest screen still met, the narrowest common Android one and a wider one; then a small
// and a large computer screen.
const phones = [320, 360, 412];
const desktops = [1024, 1440];

// The screens each page is weighed on, with the most it may load there, in KB of 1,024 bytes: to set
// for each site during its specifications (specs.md, Constraints).
const budgets = [
  { screen: "phone", width: 360, height: 740, isMobile: true, budget: 300 },
  { screen: "laptop", width: 1440, height: 900, isMobile: false, budget: 300 },
];

/**
 * What a page loads from elsewhere (a visit counter), never reached here: each address with its
 * compressed weight in bytes, measured by hand, what it loads in turn included (the fonts of a
 * stylesheet), which the check can't see.
 * @type {Map<string, number>}
 */
const outside = new Map();

// The types of file the site may load, to complete when it brings another: a page isn't weighed with
// a file of none of them, since the browser may refuse it and what it loads in turn.
const types = {
  ".html": "text/html",
  ".css": "text/css",
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".woff2": "font/woff2",
};

/**
 * Every page of the site, as its URL path, the not-found page (404.html) included: the redirect
 * pages are left out.
 */
const pagesOf = (folder) =>
  readdirSync(folder).flatMap((name) => {
    const path = join(folder, name);
    if (statSync(path).isDirectory()) return pagesOf(path);
    const notFound = name === "404.html" && folder === dist;
    if (name !== "index.html" && !notFound) return [];
    if (/http-equiv=["']?refresh/i.test(readFileSync(path, "utf8"))) return [];
    if (notFound) return ["/404.html"];
    const parent = relative(dist, folder).split(sep).join("/");
    return [parent ? `/${parent}/` : "/"];
  });

/** The file of dist/ an address of the site gives, its path alone: a folder gives its index.html. */
const fileAt = (address) => {
  const path = join(dist, decodeURIComponent(address.split("?")[0]));
  return existsSync(path) && statSync(path).isDirectory()
    ? join(path, "index.html")
    : path;
};

// A static server, as GitHub Pages serves dist/.
const server = createServer((request, response) => {
  const path = fileAt(request.url);
  if (!existsSync(path)) {
    response.writeHead(404).end();
    return;
  }
  response.writeHead(200, {
    "content-type": types[extname(path)] ?? "application/octet-stream",
  });
  createReadStream(path).pipe(response);
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const origin = `http://127.0.0.1:${server.address().port}`;

// Scrolls the page down to the bottom and returns the largest width it reached. It runs in the
// page, with the globals of the browser. Each step jumps at once: a smooth scrolling would only
// start a scroll that the next step interrupts.
/* global document, getComputedStyle, innerHeight, scrollTo */
const widest = async () => {
  await document.fonts.ready;
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const root = document.documentElement;
  let width = root.scrollWidth;
  for (let y = 0; y <= root.scrollHeight; y += innerHeight / 2) {
    scrollTo({ top: y, behavior: "instant" });
    await wait(50);
    width = Math.max(width, root.scrollWidth);
  }
  return width;
};

// The elements marked data-one-line that take more than one line, with their number of lines.
// Runs in the page.
const wrapped = () =>
  [...document.querySelectorAll("[data-one-line]")].flatMap((element) => {
    const style = getComputedStyle(element);
    const line =
      parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.2;
    const lines = Math.round(element.getBoundingClientRect().height / line);
    return lines > 1
      ? [`« ${element.textContent.trim()} » on ${lines} lines`]
      : [];
  });

// The fonts the page declares, with whether it drew a text in them: the browser loads the file of a
// font only then. The fallbacks of Astro are fonts of the system. Runs in the page.
const fontsOf = async () => {
  await document.fonts.ready;
  return [...document.fonts]
    .map(({ family, status }) => ({
      family: family.replaceAll('"', ""),
      isDrawn: status === "loaded",
    }))
    .filter(({ family }) => !family.includes(" fallback: "));
};

/** What GitHub Pages compresses; the images and the fonts already are. */
const isText = (type) => /^text\/|javascript|json|xml/.test(type);

const inKb = (bytes) => (bytes / 1024).toFixed(1);

/**
 * Loads a page in a context of its own, without scrolling, until nothing is left to load.
 * @returns {Promise<Map<string, number>>} The bytes transferred, by type of file.
 */
const weigh = async (browser, path, { width, height, isMobile }) => {
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: isMobile ? 3 : 1,
    isMobile,
    hasTouch: isMobile,
  });
  try {
    const unknown = new Set();
    /** Each file once, by its address, with its type and its weight: a second request is free. */
    const files = new Map();
    await context.route(
      (url) => url.origin !== origin,
      (route) => {
        const url = route.request().url();
        if (outside.has(url)) files.set(url, ["elsewhere", outside.get(url)]);
        else unknown.add(url);
        return route.abort();
      },
    );
    const page = await context.newPage();
    const responses = [];
    page.on("response", (response) => responses.push(response));
    await page.goto(`${origin}${path}`, { waitUntil: "networkidle" });
    for (const response of responses) {
      const url = response.url();
      // What the page makes itself (`blob:`) isn't loaded.
      if (!url.startsWith(`${origin}/`)) continue;
      // A file that is missing would weigh nothing without a word.
      if (!response.ok()) throw new Error(`${response.status()} for ${url}`);
      // Read on the disk: the browser doesn't keep a large video, nor one it stops loading.
      const file = fileAt(url.slice(origin.length));
      const type = types[extname(file)];
      if (!type) throw new Error(`add the type of ${file} to \`types\``);
      const body = readFileSync(file);
      files.set(url, [
        type,
        isText(type) ? gzipSync(body).length : body.length,
      ]);
    }
    if (unknown.size > 0) {
      throw new Error(`no weight is known for ${[...unknown].join(", ")}`);
    }
    const weights = new Map();
    for (const [type, bytes] of files.values()) {
      weights.set(type, (weights.get(type) ?? 0) + bytes);
    }
    return weights;
  } finally {
    await context.close();
  }
};

const pages = pagesOf(dist);
if (pages.length === 0) {
  console.error(`No page in ${dist}/: build the site first.`);
  process.exit(1);
}
const browser = await chromium.launch();
const errors = [];
/** The fonts of the site, each with whether a page draws it: none until the mock-up chooses them. */
const fonts = new Map();
/** The weight of each page on each screen. */
const weighed = [];

try {
  // A few pages at once, as for the widths below.
  const toWeigh = budgets.flatMap((screen) =>
    pages.map((path) => ({ path, screen })),
  );
  const scale = async () => {
    for (let next; (next = toWeigh.shift());) {
      const { path, screen } = next;
      try {
        const weights = await weigh(browser, path, screen);
        const total = [...weights.values()].reduce((sum, n) => sum + n, 0);
        weighed.push({ path, screen, total });
        if (total > screen.budget * 1024) {
          const detail = [...weights]
            .sort(([, a], [, b]) => b - a)
            .map(([type, bytes]) => `${type} ${inKb(bytes)}`)
            .join(", ");
          errors.push(
            `${path}: ${inKb(total)} KB on a ${screen.screen}, over its ${screen.budget} KB (${detail})`,
          );
        }
      } catch (error) {
        errors.push(
          `${path}: not weighed on a ${screen.screen}, ${error.message}`,
        );
      }
    }
  };
  await Promise.all(Array.from({ length: 4 }, scale));

  for (const width of [...phones, ...desktops]) {
    const phone = phones.includes(width);
    const context = await browser.newContext({
      viewport: { width, height: 800 },
      deviceScaleFactor: phone ? 3 : 1,
      isMobile: phone,
      hasTouch: phone,
    });
    // Only the local server is reached: a slow third-party script would fail the check.
    await context.route(
      (url) => url.origin !== origin,
      (route) => route.abort(),
    );
    // A few tabs at once, each taking the next page of the list. A page that fails to load, or
    // whose scripts throw, is reported with the others instead of stopping the check.
    const queue = [...pages];
    const tab = async () => {
      const page = await context.newPage();
      let current = "";
      page.on("pageerror", (error) => {
        errors.push(
          `${current}: script error at ${width} px, ${error.message}`,
        );
      });
      for (let path; (path = queue.shift());) {
        current = path;
        try {
          await page.goto(`${origin}${path}`, { waitUntil: "load" });
          const reached = await page.evaluate(widest);
          if (reached > width) {
            errors.push(`${path}: ${reached} px wide on a ${width} px screen`);
          }
          for (const element of await page.evaluate(wrapped)) {
            errors.push(`${path}: ${element} at ${width} px`);
          }
          for (const { family, isDrawn } of await page.evaluate(fontsOf)) {
            fonts.set(family, isDrawn || fonts.get(family) === true);
          }
        } catch (error) {
          errors.push(`${path}: not checked at ${width} px, ${error.message}`);
        }
      }
    };
    await Promise.all(Array.from({ length: 4 }, tab));
    await context.close();
  }
} finally {
  await browser.close();
  server.close();
}

for (const [family, isDrawn] of fonts) {
  if (!isDrawn) errors.push(`${family}: a font that no page draws`);
}

// Said every time, a failure included: a page that grows shows before it is over its budget.
for (const screen of budgets) {
  const [heaviest] = weighed
    .filter((page) => page.screen === screen)
    .sort((a, b) => b.total - a.total);
  if (!heaviest) continue;
  console.log(
    `The heaviest first load on a ${screen.screen}: ${inKb(heaviest.total)} KB of ${screen.budget} (${heaviest.path}).`,
  );
}

if (errors.length > 0) {
  const report = errors.sort().join("\n- ");
  console.error(
    `Pages wider than the screen, elements on several lines, fonts not drawn, pages too heavy, or pages not checked:\n- ${report}`,
  );
  process.exit(1);
}
console.log(
  `${pages.length} pages fit a screen of ${[...phones, ...desktops].join(", ")} px, with ${fonts.size} fonts declared.`,
);
