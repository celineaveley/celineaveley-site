// Prerender build for celineaveley.com
// Reads src/index.html (the single-file site, which also runs as the Claude artifact preview),
// renders every page in headless Chromium and writes static HTML to real paths, plus
// sitemap.xml, robots.txt, llms.txt and 404.html. Run: npm run build
import { chromium } from "playwright";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const SITE = "https://celineaveley.com";
const TODAY = new Date().toISOString().slice(0, 10);
const raw = fs.readFileSync(path.join(ROOT, "src/index.html"), "utf8");

// production shell: real-path routing, root-relative assets, no preview-only bits
const shell = raw
  .replace(/<html lang="en-AU">/, '<html lang="en-AU" data-paths>')
  .replace(/<meta charset="utf-8">/, '<meta charset="utf-8">\n<base href="/">')
  .replace(/<meta name="claude:search"[^>]*>\n?/g, "")
  .replace(/<script type="module">const h=self\.claude[\s\S]*?<\/script>\n?/, "");
if (!shell.includes("data-paths") || !shell.includes('<base href="/">')) throw new Error("shell markers not found");

const MAIN_RE = /<main>[\s\S]*<\/main>/;
const pristineMain = shell.match(MAIN_RE)[0];

const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".svg": "image/svg+xml", ".mp4": "video/mp4", ".ico": "image/x-icon", ".xml": "application/xml", ".txt": "text/plain" };
const server = http.createServer((req, res) => {
  const p = decodeURIComponent(req.url.split("?")[0].split("#")[0]);
  const f = path.join(ROOT, p);
  if (!path.extname(p)) { res.writeHead(200, { "content-type": "text/html" }); return res.end(shell); }
  fs.readFile(f, (err, buf) => {
    if (err) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { "content-type": MIME[path.extname(f).toLowerCase()] || "application/octet-stream" }); res.end(buf);
  });
});
await new Promise(r => server.listen(0, r));
const BASE = `http://127.0.0.1:${server.address().port}`;

const esc = s => String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
await page.goto(BASE + "/", { waitUntil: "load" });
const { PATH, META } = await page.evaluate(() => window.SITE_DATA);

const ID = SITE + "/#celine", WEB = SITE + "/#website";
const CLIENT = {
  "scale-my-clinic": { "@type": "Organization", name: "Scale My Clinic" },
  accrue: { "@type": "Organization", name: "Accrue Real Estate" },
  "the-advantage": { "@type": "Organization", name: "The Advantage" },
  "the-long-game": { "@type": "PodcastSeries", name: "The Long Game", publisher: { "@type": "Organization", name: "Accrue Real Estate" } },
};
const SERVICE = {
  "social-media-management": "Social media management",
  "creative-strategy": "Creative strategy and direction",
  design: "Ad creative and design",
  ugc: "UGC and short-form video",
  "ai-workflows": "AI marketing strategy and workflows",
};
const siteLd = JSON.parse(shell.match(/<script type="application\/ld\+json" id="ld-site">([\s\S]*?)<\/script>/)[1]);

function pageLd(name, url, title, desc, crumbs) {
  const graph = [...siteLd["@graph"]];
  graph.push({ "@type": name === "home" ? ["WebPage", "ProfilePage"] : "WebPage", "@id": url + "#page", url, name: title, description: desc, isPartOf: { "@id": WEB }, inLanguage: "en-AU", ...(name === "home" ? { mainEntity: { "@id": ID } } : { about: { "@id": ID } }) });
  if (crumbs.length > 1) graph.push({ "@type": "BreadcrumbList", itemListElement: crumbs.map((c, i) => ({ "@type": "ListItem", position: i + 1, name: c.name, ...(c.url ? { item: c.url } : {}) })) });
  if (SERVICE[name]) graph.push({ "@type": "Service", name: SERVICE[name], description: desc, provider: { "@id": ID }, areaServed: [{ "@type": "City", name: "Melbourne" }, { "@type": "Country", name: "Australia" }], url });
  if (CLIENT[name]) graph.push({ "@type": "CreativeWork", name: title.replace(/ · Celine Aveley$/, ""), description: desc, creator: { "@id": ID }, about: CLIENT[name], url });
  return `<script type="application/ld+json" id="ld-site">${JSON.stringify({ "@context": "https://schema.org", "@graph": graph })}</script>`;
}
const rewriteHashLinks = html => html.replace(/href="#([a-z0-9-]+)"/g, (m, n) => PATH[n] ? `href="${PATH[n]}"` : (n === "results" || n === "lets-chat") ? `href="/#${n}"` : m);

const written = [];
for (const [name, p] of Object.entries(PATH)) {
  await page.goto(BASE + p, { waitUntil: "load" });
  await page.waitForTimeout(900);
  const r = await page.evaluate(() => {
    const main = document.querySelector("main").cloneNode(true);
    main.querySelectorAll("section[data-page]:not(.on)").forEach(s => s.remove());
    main.querySelectorAll('script[type="application/ld+json"], .dup').forEach(s => s.remove());
    const on = main.querySelector("section.on");
    const crumbs = [...on.querySelectorAll(".crumbs li")].map(li => { const a = li.querySelector("a"); return { name: li.textContent.trim(), href: a ? a.getAttribute("href") : null }; });
    return { main: main.outerHTML, title: document.title, desc: document.querySelector('meta[name="description"]').content, crumbs, words: on.innerText.split(/\s+/).length };
  });
  if (r.words < 20) throw new Error(`${name}: rendered page looks empty`);
  const url = SITE + p;
  const crumbs = r.crumbs.map((c, i, a) => ({ name: c.name, url: i === a.length - 1 ? url : c.href ? SITE + (c.href.startsWith("/") ? c.href : "/" + c.href) : null }));
  let html = shell
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(r.title)}</title>`)
    .replace(/<meta name="description" content="[^"]*">/, `<meta name="description" content="${esc(r.desc)}">`)
    .replace(/<link rel="canonical" href="[^"]*">/, `<link rel="canonical" href="${url}">`)
    .replace(/<meta property="og:title" content="[^"]*">/, `<meta property="og:title" content="${esc(r.title)}">`)
    .replace(/<meta property="og:description" content="[^"]*">/, `<meta property="og:description" content="${esc(r.desc)}">`)
    .replace(/<meta property="og:url" content="[^"]*">/, `<meta property="og:url" content="${url}">`)
    .replace(/<script type="application\/ld\+json" id="ld-site">[\s\S]*?<\/script>/, pageLd(name, url, r.title, r.desc, crumbs));
  const [before, after] = html.split(MAIN_RE);
  html = rewriteHashLinks(before) + r.main.replace("<main>", "<main data-prerendered>") + `\n<template id="pristine">${pristineMain}</template>` + rewriteHashLinks(after);
  const out = path.join(ROOT, p, "index.html");
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, html);
  written.push([p, r.title, r.words]);
}
await browser.close();
server.close();

// 404 page: same header and footer, a simple message, no app script
const nf = shell
  .replace(/<title>[\s\S]*?<\/title>/, "<title>Page not found · Celine Aveley</title>")
  .replace(/<meta name="description" content="[^"]*">/, '<meta name="robots" content="noindex">')
  .replace(/<link rel="canonical"[^>]*>\n?/, "")
  .replace(/<script type="application\/ld\+json" id="ld-site">[\s\S]*?<\/script>/, "")
  .replace(MAIN_RE, `<main><section data-page="404" class="on"><div class="band cta"><div class="wrap"><p class="pre">This page went off-script.</p><h2>Let's get you <span class="scr">back home.</span></h2><div class="acts"><a class="btn" href="/">Go to the home page</a><a class="btn ghost" href="/projects/">See my projects</a></div></div></div></section></main>`)
  .replace(/<script>\n\/\* live site[\s\S]*?<\/script>\n/, "");
fs.writeFileSync(path.join(ROOT, "404.html"), rewriteHashLinks(nf));

fs.writeFileSync(path.join(ROOT, "sitemap.xml"),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
  Object.values(PATH).map(p => `  <url><loc>${SITE}${p}</loc><lastmod>${TODAY}</lastmod></url>`).join("\n") + `\n</urlset>\n`);

fs.writeFileSync(path.join(ROOT, "robots.txt"), `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`);

const L = n => `[${META[n][0].replace(/ · Celine Aveley$/, "")}](${SITE}${PATH[n]}): ${META[n][1]}`;
fs.writeFileSync(path.join(ROOT, "llms.txt"), `# Celine Aveley

> ${META.home[1]} Based in Melbourne, Australia, working with founders and businesses across Australia.

Celine Aveley is a creative strategist, creative director and social media manager who combines AI marketing, workflow automation and AI-assisted content production with creative strategy, UGC and paid social creative.

## Services

- ${L("social-media-management")}
- ${L("creative-strategy")}
- ${L("design")}
- ${L("ugc")}
- ${L("ai-workflows")}

## Case studies

- ${L("scale-my-clinic")}
- ${L("accrue")}
- ${L("the-advantage")}
- ${L("the-long-game")}

## More

- ${L("reviews")}
- ${L("contact")}
- LinkedIn: https://www.linkedin.com/in/celineaveleyteoh/
- AI education on TikTok: https://www.tiktok.com/@shedesignsai
`);

for (const [p, t, w] of written) console.log(`${p.padEnd(30)} ${String(w).padStart(5)} words  ${t}`);
console.log("404.html, sitemap.xml, robots.txt, llms.txt written");
