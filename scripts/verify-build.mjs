import { access, readFile } from "node:fs/promises";
import path from "node:path";

const root = path.join(process.cwd(), "dist");
const pages = { home: "", project: "projet", activities: "activites", gallery: "galerie", about: "a-propos", support: "soutenir", contact: "contact" };
const locales = ["fr", "en", "pt"];
const localizedNames = {
  fr: "Fraternité sans Frontières Burundi",
  en: "Fraternity Without Borders Burundi",
  pt: "Fraternidade sem Fronteiras Burundi"
};
const googleLocationUrl = "https://www.google.com/searchviewer/10?client=ms-android-samsung-ss&hs=ENuB&sca_esv=1f243556e8b9ed25&output=search&svid=CCYSESoPCg0vZy8xMW52OXRiMDcyGAo&sa=X&ved=2ahUKEwiWkcu3jOyYAxXNxQIHHcqnOtIQ1t4PegQIexAE";
const sourceContent = JSON.parse(await readFile(path.join(process.cwd(), "site", "content.json"), "utf8"));
const stylesheet = await readFile(path.join(process.cwd(), "site", "assets", "site.css"), "utf8");
if (!stylesheet.includes("@media(max-width:760px)")) throw new Error("Missing mobile responsive layout breakpoint");
if (!stylesheet.includes(":focus-visible")) throw new Error("Missing visible keyboard focus styles");

for (const locale of locales) {
  if (sourceContent[locale]?.site !== localizedNames[locale]) throw new Error(`Institution name is not localized correctly: ${locale}`);
}
if (JSON.stringify(sourceContent.en).includes(localizedNames.fr)) throw new Error("French institution name remains in English content");
if (JSON.stringify(sourceContent.pt).includes(localizedNames.fr)) throw new Error("French institution name remains in Portuguese content");

const serializedContent = JSON.stringify(sourceContent);
const requiredAddresses = [
  "Récemment — Kinindo : Avenue Buragane, 4699, Division B, Muha, Bujumbura Mairie, Burundi.",
  "Auparavant — Kigobe, Avenue du Cinquantenaire, 8, Bujumbura, Burundi.",
  "Recently — Kinindo: Avenue Buragane, 4699, Division B, Muha, Bujumbura Mairie, Burundi.",
  "Previously — Kigobe, Avenue du Cinquantenaire, 8, Bujumbura, Burundi.",
  "Recentemente — Kinindo: Avenue Buragane, 4699, Division B, Muha, Bujumbura Mairie, Burundi.",
  "Anteriormente — Kigobe, Avenue du Cinquantenaire, 8, Bujumbura, Burundi."
];
for (const address of requiredAddresses) {
  if (!serializedContent.includes(address)) throw new Error(`Missing corrected project location: ${address}`);
}
const forbiddenAddressFragments = [
  "Pôle 1 — Kinindo", "Pôle 2 — Kigobe", "Site 1 — Kinindo", "Site 2 — Kigobe",
  "Polo 1 — Kinindo", "Polo 2 — Kigobe", "Claver Karakura, Avenue du Cinquantenaire",
  "Kigobe, Bujumbura, Burundi"
];
for (const oldAddress of forbiddenAddressFragments) {
  if (serializedContent.includes(oldAddress)) throw new Error(`Obsolete project location remains: ${oldAddress}`);
}

for (const locale of locales) {
  for (const [key, slug] of Object.entries(pages)) {
    const file = path.join(root, locale, slug, "index.html");
    await access(file);
    const html = await readFile(file, "utf8");
    if (!html.includes(`<html lang="${locale}">`)) throw new Error(`Wrong language metadata: ${file}`);
    if (!html.includes(localizedNames[locale])) throw new Error(`Localized institution name missing from rendered page: ${file}`);
    if (!html.includes('name="description"')) throw new Error(`Missing description: ${file}`);
    if (!html.includes('name="viewport"')) throw new Error(`Missing responsive viewport metadata: ${file}`);
    if (!html.includes('class="skip-link"')) throw new Error(`Missing accessible skip link: ${file}`);
    if (html.includes('<p class="eyebrow">')) throw new Error(`Repeated organization name eyebrow remains: ${file}`);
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

  const contactHtml = await readFile(path.join(root, locale, "contact", "index.html"), "utf8");
  const escapedGoogleLocationUrl = googleLocationUrl.replaceAll("&", "&amp;");
  if (!contactHtml.includes(escapedGoogleLocationUrl)) throw new Error(`Missing Google location link in ${locale} contact page`);
  if (!contactHtml.includes('target="_blank"') || !contactHtml.includes('rel="noopener noreferrer"')) {
    throw new Error(`Google location link is missing safe external-link attributes in ${locale}`);
  }
}
const adminPage = await readFile(path.join(root, "admin", "index.html"), "utf8");
if (!adminPage.includes('name="robots" content="noindex,nofollow"')) throw new Error("Admin page must be excluded from search indexing");
for (const file of ["login.html", "bootstrap.html"]) {
  const html = await readFile(path.join(root, "admin", file), "utf8");
  if (!html.includes('name="robots" content="noindex,nofollow"')) throw new Error("Auth page must be excluded from search indexing: " + file);
}
const middleware = await readFile(path.join(process.cwd(), "functions", "_middleware.js"), "utf8");
const authModule = await readFile(path.join(process.cwd(), "lib", "pages-functions", "auth.js"), "utf8");
if (!middleware.includes("findSession")) throw new Error("Admin middleware must require a database session");
if (!middleware.includes("/admin/login.html")) throw new Error("Protected admin pages must redirect to the login page");
for (const asset of ["/admin/admin.css", "/admin/login.js", "/admin/bootstrap.js"]) {
  if (!middleware.includes(asset)) throw new Error("Public login asset must bypass session middleware: " + asset);
}
for (const file of ["login.js", "bootstrap.js", "admin.css"]) {
  await access(path.join(root, "admin", file));
}
const photoRoutes = [
  "functions/api/admin/photos/index.js",
  "functions/api/admin/photos/[id].js",
  "functions/api/gallery/[id]/image.js"
];
for (const route of photoRoutes) {
  const source = await readFile(path.join(process.cwd(), route), "utf8");
  if (source.includes("context.env.PHOTOS")) throw new Error("R2 binding remains in photo route: " + route);
}

if (!authModule.includes("HttpOnly; SameSite=Strict")) throw new Error("Session cookie must be HttpOnly and SameSite=Strict");
if (!authModule.includes("Secure")) throw new Error("Session cookie must require HTTPS");
for (const obsolete of ["Cf-Access-Jwt-Assertion", "ACCESS_ISSUER", "ACCESS_AUD", "context.env.PHOTOS"]) {
  if (middleware.includes(obsolete) || authModule.includes(obsolete)) throw new Error("Obsolete Cloudflare Access/R2 dependency remains: " + obsolete);
}
const publicGallery = await readFile(path.join(process.cwd(), "functions", "api", "gallery", "index.js"), "utf8");
if (!publicGallery.includes("developer_only = 0")) throw new Error("Public gallery must exclude developer-only photos");
const galleryPage = await readFile(path.join(root, "fr", "galerie", "index.html"), "utf8");
if (!galleryPage.includes('data-gallery-grid')) throw new Error("Missing public gallery data mount point");
const routes = JSON.parse(await readFile(path.join(root, "_routes.json"), "utf8"));
for (const required of ["/admin/*", "/api/admin/*", "/api/auth/*", "/api/gallery/*"]) {
  if (!routes.include.includes(required)) throw new Error("Missing Pages Function route: " + required);
}
if (routes.include.includes("/*")) throw new Error("Pages Functions must not run on every public static asset");

const redirect = await readFile(path.join(root, "_redirects"), "utf8");
if (!redirect.includes("/ /fr/ 302")) throw new Error("Missing French default redirect");
try {
  await access(path.join(root, "admin.html"));
  throw new Error("Admin page must not be in public build");
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}
console.log("Build verification passed: 21 pages, localized organization names, corrected historical locations, Google location links in all languages, responsive layout, accessible navigation, and authenticated admin routing.");
