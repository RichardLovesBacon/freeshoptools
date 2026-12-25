// Site-wide checks so every page, including new tools, ships with the basics search engines need.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const SITE = "https://freeshoptools.com";
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");

const PAGES = ["index.html"];
for (const d of fs.readdirSync(path.join(ROOT, "tools"), { withFileTypes: true })) {
  if (d.isDirectory() && fs.existsSync(path.join(ROOT, "tools", d.name, "index.html"))) {
    PAGES.push(`tools/${d.name}/index.html`);
  }
}
const urlFor = (file) => `${SITE}/${file.replace(/index\.html$/, "")}`;
const fileFor = (url) => `${url.slice(SITE.length + 1)}index.html`;
const SITEMAP_URLS = [...read("sitemap.xml").matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);

test("robots.txt points to the sitemap", () => {
  assert.ok(read("robots.txt").includes("Sitemap: https://freeshoptools.com/sitemap.xml"));
});

test("every sitemap URL has a page", () => {
  for (const url of SITEMAP_URLS) {
    assert.ok(fs.existsSync(path.join(ROOT, fileFor(url))), `no page for ${url}`);
  }
});

for (const file of PAGES) {
  test(`page ${file}`, () => {
    const html = read(file);
    const url = urlFor(file);
    assert.match(html, /<title>[^<]{10,}<\/title>/, "title");
    const desc = html.match(/name="description" content="([^"]*)"/)?.[1] ?? "";
    assert.ok(desc.length >= 50 && desc.length <= 170, `description is ${desc.length} characters`);
    assert.equal(html.match(/<link rel="canonical" href="([^"]*)"/)?.[1], url, "canonical");
    assert.ok(SITEMAP_URLS.includes(url), `${url} missing from sitemap.xml`);
    const og = html.match(/<meta property="og:image" content="([^"]*)"/)?.[1] ?? "";
    assert.ok(og.startsWith(`${SITE}/`), "og:image must be an absolute site URL");
    assert.ok(fs.existsSync(path.join(ROOT, og.slice(SITE.length + 1))), `missing image ${og}`);
    const ld = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
    assert.ok(ld.length > 0, "structured data");
    assert.equal(ld[0]["@context"], "https://schema.org");
    assert.ok(html.includes('rel="icon"'), "icon");
  });
}

test("404 page exists and is not indexed", () => {
  assert.ok(read("404.html").includes('<meta name="robots" content="noindex">'));
});
