import { access, readFile } from "node:fs/promises";
import path from "node:path";
const root = path.join(process.cwd(), "dist");
const pages = { home: "", project: "projet", activities: "activites", gallery: "galerie", about: "a-propos", support: "soutenir", contact: "contact" };
const locales = ["fr", "en", "pt"];
const officialName = "Fraternité sans Frontières Burundi";
const sourceContent = JSON.parse(await readFile(path.join(process.cwd(), "site", "content.json"), "utf8"));
const stylesheet = await readFile(path.join(process.cwd(), "site", "assets", "site.css"), "utf8");
if (!stylesheet.includes("@media(max-width:760px)")) throw new Error("Missing mobile responsive layout breakpoint");
if (!stylesheet.includes(":focus-visible")) throw new Error("Missing visible keyboard focus styles");
const forbiddenNames = ["Fraternidade Without Borders Burundi", "Fraternidade sem Fronteiras Burundi"];
for (const locale of locales) {
  if (sourceContent[locale]?.site !== officialName) throw new Error(`Official institution name differs in locale: ${locale}`);
}
const serializedContent = JSON.stringify(sourceContent);
for (const address of ["Avenue Buragane, 4699", "Avenue du Cinquantenaire, 8"]) {
  if (!serializedContent.includes(address)) throw new Error(`Missing verified FSF contact location: ${address}`);
}
for (const name of forbiddenNames) {
  if (serializedContent.includes(name)) throw new Error(`Non-official institution name remains: ${name}`);
}
for (const locale of locales) for (const [key, slug] of Object.entries(pages)) {
  const file = path.join(root, locale, slug, "index.html");
  await access(file);
  const html = await readFile(file, "utf8");
  if (!html.includes(`<html lang="${locale}">`)) throw new Error(`Wrong language metadata: ${file}`);
  if (!html.includes(officialName)) throw new Error(`Official institution name missing from rendered page: ${file}`);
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
const adminPage = await readFile(path.join(root, "admin", "index.html"), "utf8");
if (!adminPage.includes('name="robots" content="noindex,nofollow"')) throw new Error("Admin page must be excluded from search indexing");
const middleware = await readFile(path.join(process.cwd(), "functions", "_middleware.js"), "utf8");
for (const marker of ["Cf-Access-Jwt-Assertion", "ACCESS_ISSUER", "ACCESS_AUD", "active = 1"]) {
  if (!middleware.includes(marker)) throw new Error(`Missing admin access protection: ${marker}`);
}
const galleryPage = await readFile(path.join(root, "fr", "galerie", "index.html"), "utf8");
if (!galleryPage.includes('data-gallery-grid')) throw new Error("Missing public gallery data mount point");

const routes = JSON.parse(await readFile(path.join(root, "_routes.json"), "utf8"));
for (const required of ["/admin/*", "/api/admin/*", "/api/gallery/*"]) {
  if (!routes.include.includes(required)) throw new Error(`Missing Pages Function route: ${required}`);
}
if (routes.include.includes("/*")) throw new Error("Pages Functions must not run on every public static asset");

const redirect = await readFile(path.join(root, "_redirects"), "utf8");
if (!redirect.includes("/ /fr/ 302")) throw new Error("Missing French default redirect");
console.log("Build verification passed: 21 localized pages, protected noindex admin entry, Access middleware markers, dynamic public gallery, responsive/accessibility checks, navigation, locale metadata, official institution name, contact locations and redirects.");
