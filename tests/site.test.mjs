// Site-wide checks so every page, including new tools, ships with the basics search engines need.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const SITE = "https://freeshoptools.com";
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");

const PAGES = ["index.html", "help/index.html", "guides/index.html", "free-auto-repair-shop-software/index.html"];
// Every page under these folders, including pages one level further down, like the form pages.
function addPages(dir) {
  for (const d of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
    if (!d.isDirectory() || d.name.startsWith(".")) continue;
    if (fs.existsSync(path.join(ROOT, dir, d.name, "index.html"))) PAGES.push(`${dir}/${d.name}/index.html`);
    if (dir.split("/").length < 2) addPages(`${dir}/${d.name}`);
  }
}
for (const dir of ["tools", "help", "guides"]) addPages(dir);
const EVERYDAY = ["/tools/repair-invoice/", "/tools/inspection/", "/tools/follow-ups/", "/tools/core-tracker/", "/"];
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
    assert.ok(html.includes('<link rel="manifest" href="/manifest.webmanifest">'), "manifest link");
    assert.ok(html.includes('<script type="module" src="/assets/site.js"></script>'), "shared site script");
    // The everyday-tools bar, so staff can jump between the tools they use all day.
    const bar = html.match(/<nav class="quick-nav" aria-label="Everyday tools">([\s\S]*?)<\/nav>/)?.[1] ?? "";
    for (const href of EVERYDAY) assert.ok(bar.includes(`href="${href}"`), `everyday-tools bar missing ${href}`);
    const own = "/" + file.replace(/index\.html$/, "");
    const current = [...bar.matchAll(/<a href="([^"]+)" aria-current="page">/g)].map((m) => m[1]);
    assert.deepEqual(current, EVERYDAY.includes(own) ? [own] : [], "the bar marks the page you're on, and only that one");
  });
}

test("service worker precaches every page and script", () => {
  const precache = [...read("sw.js").match(/const PRECACHE = \[([\s\S]*?)\];/)[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);

  for (const file of PAGES) {
    const entry = "/" + file.replace(/index\.html$/, "");
    assert.ok(precache.includes(entry), `${entry} missing from sw.js PRECACHE`);
  }

  for (const d of fs.readdirSync(path.join(ROOT, "tools"), { withFileTypes: true })) {
    if (d.isDirectory()) {
      const toolDir = path.join(ROOT, "tools", d.name);
      if (fs.existsSync(toolDir)) {
        for (const f of fs.readdirSync(toolDir)) {
          if (f.endsWith(".js")) {
            const entry = `/tools/${d.name}/${f}`;
            assert.ok(precache.includes(entry), `${entry} missing from sw.js PRECACHE`);
          }
        }
      }
    }
  }

  for (const entry of ["/assets/site.js", "/assets/backup.js", "/assets/site.css"]) {
    assert.ok(precache.includes(entry), `${entry} missing from sw.js PRECACHE`);
  }

  for (const entry of precache) {
    if (/\.[a-z0-9]+$/.test(entry)) {
      assert.ok(fs.existsSync(path.join(ROOT, entry.slice(1))), `${entry} in PRECACHE does not exist`);
    }
  }
});

test("web app manifest is valid", () => {
  const manifest = JSON.parse(read("manifest.webmanifest"));
  assert.equal(manifest.start_url, "/");
  assert.equal(manifest.display, "standalone");
  const icons = manifest.icons || [];
  assert.ok(icons.some((i) => i.sizes === "192x192"), "missing 192x192 icon");
  assert.ok(icons.some((i) => i.sizes === "512x512"), "missing 512x512 icon");
  for (const icon of icons) {
    assert.ok(fs.existsSync(path.join(ROOT, icon.src.slice(1))), `missing icon ${icon.src}`);
  }
  // Long-press shortcuts on the installed app go straight to the everyday tools.
  const precache = [...read("sw.js").match(/const PRECACHE = \[([\s\S]*?)\];/)[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual((manifest.shortcuts || []).map((s) => s.url), EVERYDAY.slice(0, 4));
  for (const s of manifest.shortcuts) {
    assert.ok(s.name && s.short_name && s.short_name.length <= 12, `shortcut ${s.url} needs a name and a short name`);
    assert.ok(precache.includes(s.url), `shortcut ${s.url} isn't cached for offline use`);
  }
});

test("404 page exists and is not indexed", () => {
  assert.ok(read("404.html").includes('<meta name="robots" content="noindex">'));
});
