import { access, readFile } from "node:fs/promises";
import path from "node:path";
const root = path.join(process.cwd(), "dist");
const pages = { home: "", project: "projet", activities: "activites", gallery: "galerie", about: "a-propos", support: "soutenir", contact: "contact" };
const locales = ["fr", "en", "pt"];
const officialName = "Fraternité sans Frontières Burundi";
const projectName = "MISSÃO BURUNDI";
const sourceContent = JSON.parse(await readFile(path.join(process.cwd(), "site", "content.json"), "utf8"));
const template = await readFile(path.join(process.cwd(), "site", "template.html"), "utf8");
const homeLogoAlt = { fr: "Logo de Fraternité sans Frontières Burundi", en: "Logo of Fraternity Without Borders Burundi", pt: "Logotipo da Fraternidade sem Fronteiras Burundi" };
const stylesheet = await readFile(path.join(process.cwd(), "site", "assets", "site.css"), "utf8");
if (!stylesheet.includes("@media(max-width:760px)")) throw new Error("Missing mobile responsive layout breakpoint");
if (!stylesheet.includes(":focus-visible")) throw new Error("Missing visible keyboard focus styles");
if (!stylesheet.includes(".home-hero-logo{")) throw new Error("Missing responsive homepage logo styling");
const titlePosition = template.indexOf("<h1>{{TITLE}}</h1>");
const logoPosition = template.indexOf("{{HOME_LOGO}}");
const leadPosition = template.indexOf('<p class="lead">');
if (titlePosition < 0 || logoPosition <= titlePosition || leadPosition <= logoPosition) throw new Error("Homepage logo placeholder must appear after the title and before the welcome text.");
const forbiddenNames = ["Fraternidade Without Borders Burundi", "Fraternidade sem Fronteiras Burundi"];
for (const locale of locales) {
  if (sourceContent[locale]?.site !== officialName) throw new Error(`Official institution name differs in locale: ${locale}`);
}
const serializedContent = JSON.stringify(sourceContent);
for (const address of ["Avenue Buragane, 4699", "Avenue du Cinquantenaire, 8"]) {
  if (!serializedContent.includes(address)) throw new Error(`Missing verified FSF contact location: ${address}`);
}
for (const locale of locales) { if (sourceContent[locale]?.pages?.home?.title !== projectName) throw new Error(`Project name must remain invariant in ${locale}`); }
for (const name of forbiddenNames) {
  if (serializedContent.includes(name)) throw new Error(`Non-official institution name remains: ${name}`);
}
for (const locale of locales) for (const [key, slug] of Object.entries(pages)) {
  const file = path.join(root, locale, slug, "index.html");
  await access(file);
  const html = await readFile(file, "utf8");
  if (key === "home") {
    const expectedLogo = `<img class="home-hero-logo" src="/logo.png" alt="${homeLogoAlt[locale]}" width="160" height="160">`;
    const titleEnd = html.indexOf("</h1>");
    const logoIndex = html.indexOf(expectedLogo);
    const leadIndex = html.indexOf('<p class="lead">');
    if (logoIndex < 0 || titleEnd < 0 || !(titleEnd < logoIndex && logoIndex < leadIndex)) throw new Error(`Homepage logo is missing or misplaced: ${file}`);
  } else if (html.includes('class="home-hero-logo"')) {
    throw new Error(`Homepage logo must not appear on another page: ${file}`);
  }
  if (!html.includes(`<html lang="${locale}">`)) throw new Error(`Wrong language metadata: ${file}`);
  if (!html.includes(officialName)) throw new Error(`Official institution name missing from rendered page: ${file}`);
  if (key === "home" && !html.includes(projectName)) throw new Error(`Invariant project name missing from homepage: ${file}`);
  if (!html.includes('name="description"')) throw new Error(`Missing description: ${file}`);
  if (!html.includes('name="viewport"')) throw new Error(`Missing responsive viewport metadata: ${file}`);
  if (!html.includes('class="skip-link"')) throw new Error(`Missing accessible skip link: ${file}`);
  const hrefs = [...html.matchAll(/href="(\/[^"]*)"/g)].map(match => match[1]);
  for (const href of hrefs) {
    const pathname = href.split(/[?#]/)[0];
    if (!pathname.startsWith(`/${locale}/`)) continue;
    const relative = pathname.endsWith("/") ? `${pathname}index.html` : pathname;
    try { await access(path.join(root, relative.replace(/^\//, ""))); }
    catch { throw new Error(`Broken internal link ${href} in ${file}`); }
  }
  if (html.includes("257XXXXXXXX")) throw new Error("Placeholder phone number leaked into public build");
}
await access(path.join(root, "logo.png"));
for (const asset of ["admin/index.html", "admin/admin.css", "admin/admin.js", "admin/hash-generator.html", "admin/hash-generator.js"]) await access(path.join(root, asset));
const routes = JSON.parse(await readFile(path.join(root, "_routes.json"), "utf8"));
for (const route of ["/admin", "/admin/*", "/api/auth/*", "/api/admin/*", "/api/gallery/*"]) if (!routes.include.includes(route)) throw new Error("Missing Pages Functions route: " + route);
const headers = await readFile(path.join(root, "_headers"), "utf8");
if (!headers.includes("img-src 'self' data: blob:")) throw new Error("Admin image preview requires blob: in img-src CSP");
const redirect = await readFile(path.join(root, "_redirects"), "utf8");
if (!redirect.includes("/ /fr/ 302")) throw new Error("Missing French default redirect");
try {
  await access(path.join(root, "admin.html"));
  throw new Error("Admin page must not be in public build");
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}
console.log("Build verification passed: 21 localized public pages, homepage logo, responsive layout, accessibility, internal navigation, locale metadata, admin assets, Pages Functions routes, CSP preview support, and no top-level admin.html.");
