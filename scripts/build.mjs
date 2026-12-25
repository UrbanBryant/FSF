import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const source = path.join(root, "site");
const output = path.join(root, "dist");
const locales = ["fr", "en", "pt"];
const pages = ["home", "project", "activities", "gallery", "about", "support", "contact"];
const slugs = { home: "", project: "projet", activities: "activites", gallery: "galerie", about: "a-propos", support: "soutenir", contact: "contact" };
const labels = { fr: { skip: "Aller au contenu", nav: "Navigation principale", lang: "Langues", gallery: "Photos publiées" }, en: { skip: "Skip to content", nav: "Main navigation", lang: "Languages", gallery: "Published photos" }, pt: { skip: "Pular para o conteúdo", nav: "Navegação principal", lang: "Idiomas", gallery: "Fotografias publicadas" } };

function esc(value) {
  return String(value ?? "").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;").replaceAll("'","&#39;");
}
function renderSections(sections) {
  return (sections ?? []).map(section => {
    const paragraphs = (section.text ?? []).map(t => `<p>${esc(t)}</p>`).join("");
    const links = section.links ? `<div class="location-links">${section.links.map(({label,url,logo,alt}) => { if (!/^https:\/\//.test(url)) throw new Error("External links must use HTTPS"); if (logo && !/^https:\/\//.test(logo)) throw new Error("External logos must use HTTPS"); const image = logo ? `<img src="${esc(logo)}" alt="${esc(alt || "")}" loading="lazy" width="48" height="48">` : ""; return `<a${logo ? ' class="with-logo"' : ""} href="${esc(url)}" target="_blank" rel="noopener noreferrer">${image}<span>${esc(label)}</span></a>`; }).join("")}</div>` : "";
    const cards = section.cards ? `<div class="cards">${section.cards.map(([title,body]) => `<article class="card"><h3>${esc(title)}</h3><p>${esc(body)}</p></article>`).join("")}</div>` : "";
    return `<section class="content"><h2>${esc(section.title)}</h2>${paragraphs}${links}${cards}</section>`;
  }).join("");
}
function renderNav(locale, current, data) {
  return Object.entries(data.nav).map(([key,label]) => {
    const slug = slugs[key === "home" ? "home" : key];
    const href = `/${locale}/${slug ? slug + "/" : ""}`;
    return `<a href="${href}"${key === current ? ' aria-current="page"' : ""}>${esc(label)}</a>`;
  }).join("");
}
function renderLangLinks(locale, currentPage, translations) {
  return locales.map(code => {
    const slug = slugs[currentPage];
    const href = `/${code}/${slug ? slug + "/" : ""}`;
    return `<a href="${href}" hreflang="${code}" lang="${code}"${code === locale ? ' aria-current="true"' : ""}>${code.toUpperCase()}</a>`;
  }).join("");
}

const content = JSON.parse(await readFile(path.join(source, "content.json"), "utf8"));
const template = await readFile(path.join(source, "template.html"), "utf8");
await rm(output, { recursive: true, force: true });
await mkdir(path.join(output, "assets"), { recursive: true });
await cp(path.join(source, "assets"), path.join(output, "assets"), { recursive: true });
await cp(path.join(root, "logo.png"), path.join(output, "logo.png"));
await mkdir(path.join(output, "admin"), { recursive: true });
for (const adminAsset of ["index.html", "admin.css", "admin.js", "hash-generator.html", "hash-generator.js"]) {
  await cp(path.join(source, "admin", adminAsset), path.join(output, "admin", adminAsset));
}
await writeFile(path.join(output, "_headers"), "/*\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin\n  Permissions-Policy: camera=(), microphone=(), geolocation=()\n  X-Frame-Options: DENY\n  Content-Security-Policy: default-src 'self'; img-src 'self' data: blob: https://thumb.wikimedia.org; style-src 'self'; script-src 'self'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'\n/admin/*\n  X-Robots-Tag: noindex, nofollow\n  Cache-Control: no-store\n  Referrer-Policy: no-referrer\n");
await writeFile(path.join(output, "_redirects"), "/ /fr/ 302\n");
await writeFile(path.join(output, "_routes.json"), JSON.stringify({ version: 1, include: ["/admin", "/admin/*", "/api/auth", "/api/auth/*", "/api/admin", "/api/admin/*", "/api/gallery", "/api/gallery/*"], exclude: [] }, null, 2) + "\n");

for (const locale of locales) {
  const translation = content[locale];
  if (!translation) throw new Error(`Missing locale: ${locale}`);
  for (const pageKey of pages) {
    const page = translation.pages[pageKey];
    if (!page?.title || !page?.description || !page?.lead || !page?.intro) throw new Error(`Incomplete ${locale}/${pageKey}`);
    const html = template
      .replaceAll("{{LANG}}", locale)
      .replaceAll("{{TITLE}}", esc(page.title))
      .replaceAll("{{SITE}}", esc(translation.site))
      .replaceAll("{{DESCRIPTION}}", esc(page.description))
      .replaceAll("{{SKIP}}", esc(labels[locale].skip))
      .replaceAll("{{NAV_LABEL}}", esc(labels[locale].nav))
      .replaceAll("{{LANG_LABEL}}", esc(labels[locale].lang))
      .replaceAll("{{NAV}}", renderNav(locale, pageKey, translation))
      .replaceAll("{{LANG_LINKS}}", renderLangLinks(locale, pageKey, content))
      .replaceAll("{{LEAD}}", esc(page.lead))
      .replaceAll("{{INTRO}}", esc(page.intro))
      .replaceAll("{{CTA}}", page.cta?.length ? `<div class="actions">${page.cta.map((label,i) => { const target = page.ctaTargets?.[i] ?? (pageKey === "activities" && i === 0 ? "galerie" : (i === 0 ? "activites" : "contact")); return `<a class="button${i ? " secondary" : ""}" href="/${locale}/${target}/">${esc(label)}</a>`; }).join("")}</div>` : "")
      .replaceAll("{{BODY}}", renderSections(pageKey === "gallery" ? page.sections?.slice(0, 1) : page.sections) + (page.empty && pageKey !== "gallery" ? `<section class="content"><p class="notice">${esc(page.empty)}</p></section>` : ""))
      .replaceAll("{{GALLERY}}", pageKey === "gallery" ? `<section class="content gallery-section"><h2>${esc(labels[locale].gallery)}</h2><div class="gallery-grid" data-gallery-grid></div><p class="notice" data-gallery-empty>${esc(page.empty || "")}</p></section>` : "")
      .replaceAll("{{FOOTER}}", esc(translation.footer));
    const relative = path.join(locale, slugs[pageKey], "index.html");
    const destination = path.join(output, relative);
    await mkdir(path.dirname(destination), { recursive: true });
    await writeFile(destination, html);
  }
}
console.log(`Built ${locales.length * pages.length} localized pages into dist/.`);
