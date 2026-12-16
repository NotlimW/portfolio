/**
 * build.js — fills the shared parts of every page from partials/.
 *
 *   node build.js
 *
 * The head, topbar, menu, footer, client logos and project carousel are
 * written once, in partials/, and copied into each page between a pair of
 * markers:
 *
 *   <!-- include: footer -->
 *   …replaced on every build…
 *   <!-- /include -->
 *
 * The pages stay plain static HTML, so the host serves them as they are.
 * Options go on the opening marker:
 *
 *   <!-- include: topbar variant="light" -->   adds .topbar--light
 *
 * The topbar link for the current page gets aria-current="page".
 *
 * Links and assets are written root-absolute (/about/, /assets/…) in the
 * partials and pages, and the build turns every one into a path relative to
 * its page. The site then works wherever it is hosted, including under a
 * sub-path such as username.github.io/portfolio/. 404.html, which a host
 * serves at any depth, resolves against a <base> set by its own head script.
 *
 * Every stylesheet and script is loaded with ?v=<hash of its content>, so a
 * browser never pairs a new page with a file it cached earlier. The hashes
 * sit on the @imports in main.css, on the two tags in the head, and in an
 * import map for the modules. Run the build before every commit.
 */

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const ROOT = __dirname;
const PARTIALS = path.join(ROOT, "partials");
const PAGES = [
  "index.html",
  "work/index.html",
  "about/index.html",
  "contact/index.html",
  "work/aros-auto/index.html",
  "work/strategy-hub/index.html",
  "brand/index.html",
  "404.html",
];

const MARKER = /<!-- include: ([\w-]+)((?:\s+[\w-]+="[^"]*")*) -->[\s\S]*?<!-- \/include -->/g;

/** The URL a page is served at: about/index.html → /about/. */
const urlOf = (page) => "/" + page.replace(/index\.html$/, "");

const CSS = path.join(ROOT, "assets/css");
const JS = path.join(ROOT, "assets/js");

const version = (file) =>
  crypto.createHash("md5").update(fs.readFileSync(file)).digest("hex").slice(0, 8);

/** Puts the current version on every @import in main.css. */
function stampStyles() {
  const main = path.join(CSS, "main.css");
  const source = fs.readFileSync(main, "utf8");
  const stamped = source.replace(/@import url\("([^"?]+)(?:\?v=\w+)?"\)/g,
    (m, file) => `@import url("${file}?v=${version(path.join(CSS, file))}")`);
  if (stamped !== source) fs.writeFileSync(main, stamped);
}

/** The head's two tags with their versions, and the import map for the modules. */
function stampHead(html, page) {
  const up = "../".repeat(page.split("/").length - 1) || "./";
  const imports = {};
  for (const file of fs.readdirSync(path.join(JS, "modules")).sort()) {
    if (!file.endsWith(".js")) continue;
    const url = `${up}assets/js/modules/${file}`;
    imports[url] = `${url}?v=${version(path.join(JS, "modules", file))}`;
  }
  imports[`${up}assets/js/vendor.js`] = `${up}assets/js/vendor.js?v=${version(path.join(JS, "vendor.js"))}`;
  return html
    .replace('/assets/css/main.css"', `/assets/css/main.css?v=${version(path.join(CSS, "main.css"))}"`)
    .replace('<script type="module" src="/assets/js/main.js"',
      `<script type="importmap">${JSON.stringify({ imports })}</script>\n`
      + `<script type="module" src="/assets/js/main.js?v=${version(path.join(JS, "main.js"))}"`);
}

function render(name, attrs, page) {
  let html = fs.readFileSync(path.join(PARTIALS, `${name}.html`), "utf8").trimEnd();

  if (name === "head") html = stampHead(html, page);

  if (name === "topbar") {
    if (attrs.variant) html = html.replace('class="topbar"', `class="topbar topbar--${attrs.variant}"`);
    const here = urlOf(page);
    html = html.replace(
      new RegExp(`(<a class="topbar__link" href="${here}")`),
      '$1 aria-current="page"'
    );
  }

  return html;
}

/** Turns href, src, data-preview and data-image paths ("/x") into paths relative to the page. */
function relativize(html, page) {
  const depth = page.split("/").length - 1;
  const up = "../".repeat(depth);
  return html.replace(/\b(href|src|data-preview|data-image)="\/(?!\/)([^"]*)"/g, (m, attr, rest) => {
    const to = depth ? up + rest : rest || "./";
    return `${attr}="${to}"`;
  });
}

const parseAttrs = (text) =>
  Object.fromEntries([...text.matchAll(/([\w-]+)="([^"]*)"/g)].map((m) => [m[1], m[2]]));

function build() {
  stampStyles();
  let changed = 0;
  for (const page of PAGES) {
    const file = path.join(ROOT, page);
    const source = fs.readFileSync(file, "utf8");
    const built = relativize(source.replace(MARKER, (match, name, attrText) => {
      const open = match.slice(0, match.indexOf("-->") + 3);
      return `${open}\n${render(name, parseAttrs(attrText), page)}\n<!-- /include -->`;
    }), page);
    if (built !== source) {
      fs.writeFileSync(file, built);
      changed++;
    }
  }
  console.log(`build: ${changed} of ${PAGES.length} pages updated`);
}

if (require.main === module) build();

module.exports = { build, PARTIALS };
