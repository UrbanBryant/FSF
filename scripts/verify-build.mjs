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
const googleMapsLogo = "https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a3/Google_Maps_icon_%282026%29.svg/500px-Google_Maps_icon_%282026%29.svg.png";
const sourceContent = JSON.parse(await readFile(path.join(process.cwd(), "site", "content.json"), "utf8"));
const stylesheet = await readFile(path.join(process.cwd(), "site", "assets", "site.css"), "utf8");
if (!stylesheet.includes("@media(max-width:760px)")) throw new Error("Missing mobile responsive layout breakpoint");
if (!stylesheet.includes(":focus-visible")) throw new Error("Missing visible keyboard focus styles");
if (!stylesheet.includes(".brand span{font-size:clamp(2rem,5vw,3.2rem)")) throw new Error("Institution header must match the homepage title scale");
if (!stylesheet.includes(".brand img{width:88px;height:88px")) throw new Error("FSF header logo must be enlarged on desktop");
if (!stylesheet.includes(".brand img{width:72px;height:72px")) throw new Error("FSF header logo must remain prominent on mobile");

for (const locale of locales) {
  if (sourceContent[locale]?.site !== localizedNames[locale]) throw new Error(`Institution name is not localized correctly: ${locale}`);
}
if (sourceContent.en.site === localizedNames.fr) throw new Error("English site name is not localized");
if (sourceContent.pt.site === localizedNames.fr) throw new Error("Portuguese site name is not localized");

const serializedContent = JSON.stringify(sourceContent);
for (const locale of locales) {
  if (sourceContent[locale].pages.home.sections?.length) throw new Error(`Homepage repeats detailed project content: ${locale}`);
  if (!sourceContent[locale].pages.project.sections?.length) throw new Error(`Project page lost its detailed content: ${locale}`);
  if (!sourceContent[locale].pages.activities.sections.some(section => section.links?.length)) throw new Error(`Official activity links are missing: ${locale}`);
  if (!sourceContent[locale].pages.support.sections.some(section => section.links?.length)) throw new Error(`Official support links are missing: ${locale}`);
  if (sourceContent[locale].pages.home.title !== "MISSÃO BURUNDI / ÓRFÃOS DO CONGO") {
    throw new Error(`Project identity must always pair MISSÃO BURUNDI with ÓRFÃOS DO CONGO: ${locale}`);
  }
}
if (sourceContent.fr.pages.home.lead !== "Ensemble, au-delà des frontières, pour la fraternité, l'éducation et l'espoir.") {
  throw new Error("French homepage solidarity statement does not match the approved wording");
}
if (/MISSÃO BURUNDI(?! \/ ÓRFÃOS DO CONGO)/.test(serializedContent)) {
  throw new Error("MISSÃO BURUNDI appears without its paired ÓRFÃOS DO CONGO project name");
}
for (const locale of locales) {
  const network = sourceContent[locale].pages.about.sections.find(section => /réseau de solidarité|solidarity network|rede internacional/i.test(section.title));
  if (!network || !Array.isArray(network.links) || network.links.length !== 4 || network.links.some(link => !/^https:\/\//.test(link.url))) {
    throw new Error(`Official network project links are incomplete: ${locale}`);
  }
}
const requiredAddresses = [
  "RN5, Route Bujumbura–Cibitoke, Bujumbura, Burundi.",
  "RN5, Bujumbura–Cibitoke Road, Bujumbura, Burundi.",
  "RN5, Estrada Bujumbura–Cibitoke, Bujumbura, Burundi."
];
for (const address of requiredAddresses) {
  if (!serializedContent.includes(address)) throw new Error(`Missing corrected project location: ${address}`);
}
const formerAddresses = [
  "Kinindo — Avenue Buragane, 4699, Division B, Muha, Bujumbura Mairie, Burundi.",
  "Kigobe — Avenue du Cinquantenaire, 8, Bujumbura, Burundi."
];
for (const address of formerAddresses) {
  if (!serializedContent.includes(address)) throw new Error(`Missing complete former address: ${address}`);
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
  if (!contactHtml.includes(googleMapsLogo) || !contactHtml.includes('class="with-logo"')) throw new Error(`Missing Google Maps logo below the current address in ${locale}`);
  if (!contactHtml.includes(locale === "fr" ? "RN5, Route Bujumbura–Cibitoke" : locale === "en" ? "RN5, Bujumbura–Cibitoke Road" : "RN5, Estrada Bujumbura–Cibitoke")) throw new Error(`New RN5 address is missing in ${locale}`);
  for (const formerAddress of ["Kinindo", "Kigobe", "Avenue Buragane", "Avenue du Cinquantenaire"]) {
    if (!contactHtml.includes(formerAddress)) throw new Error(`Former address is missing from public contact page in ${locale}: ${formerAddress}`);
  }
  if (!contactHtml.includes('target="_blank"') || !contactHtml.includes('rel="noopener noreferrer"')) {
    throw new Error(`Google location link is missing safe external-link attributes in ${locale}`);
  }
}
const adminPage = await readFile(path.join(root, "admin", "index.html"), "utf8");
if (!adminPage.includes('name="robots" content="noindex,nofollow"')) throw new Error("Admin login page must be excluded from search indexing");
if (!adminPage.includes("/admin/hash-generator.html")) throw new Error("Setup screen must link to the HTTPS browser-side PBKDF2 utility");
const hashGeneratorPage = await readFile(path.join(root, "admin", "hash-generator.html"), "utf8");
const hashGeneratorScript = await readFile(path.join(root, "admin", "hash-generator.js"), "utf8");
if (!hashGeneratorPage.includes('name="robots" content="noindex,nofollow"')) throw new Error("PBKDF2 utility must be noindex");
if (!hashGeneratorScript.includes("crypto.subtle") || !hashGeneratorScript.includes("iterations: 310000")) throw new Error("PBKDF2 utility must calculate locally in the browser");
for (const networkApi of ["fetch(", "XMLHttpRequest", "sendBeacon(", "WebSocket("]) {
  if (hashGeneratorScript.includes(networkApi)) throw new Error(`PBKDF2 utility must not transmit credentials: ${networkApi}`);
}
const middleware = await readFile(path.join(process.cwd(), "functions", "_middleware.js"), "utf8");
for (const marker of ["readSession", "isAdminApi", "sec-fetch-site"]) {
  if (!middleware.includes(marker)) throw new Error(`Missing admin session protection: ${marker}`);
}
const authModule = await readFile(path.join(process.cwd(), "lib", "pages-functions", "auth.js"), "utf8");
for (const marker of ["PBKDF2", "SameSite=Strict", "AUTH_RATE_LIMIT_PEPPER", "admin_sessions"]) {
  if (!authModule.includes(marker)) throw new Error(`Missing secure authentication control: ${marker}`);
}
const galleryPage = await readFile(path.join(root, "fr", "galerie", "index.html"), "utf8");
if (!galleryPage.includes('data-gallery-grid')) throw new Error("Missing public gallery data mount point");
const httpHelpers = await readFile(path.join(process.cwd(), "lib", "pages-functions", "http.js"), "utf8");
if (!httpHelpers.includes("bytesFromD1Blob") || !httpHelpers.includes("Array.isArray(value)")) {
  throw new Error("D1 BLOB response values must be converted from byte arrays");
}
for (const route of [
  "functions/api/admin/photos/[id].js",
  "functions/api/gallery/[id]/image.js"
]) {
  const source = await readFile(path.join(process.cwd(), route), "utf8");
  if (!source.includes("bytesFromD1Blob")) throw new Error("D1 image route must convert BLOBs to Uint8Array: " + route);
}
for (const route of [
  "functions/api/auth/login.js",
  "functions/api/admin/admins/index.js",
  "functions/api/admin/password.js",
  "functions/api/admin/photos/[id].js"
]) {
  const source = await readFile(path.join(process.cwd(), route), "utf8");
  if (!source.includes("readJsonBody")) throw new Error("JSON mutation route must enforce a streamed body limit: " + route);
}

const roleHelper = await readFile(path.join(process.cwd(), "lib", "pages-functions", "http.js"), "utf8");
for (const marker of ["isDeveloper", "isAdmin", "canManageAdmins"]) {
  if (!roleHelper.includes(marker)) throw new Error(`Missing two-role authorization helper: ${marker}`);
}
const accountApi = await readFile(path.join(process.cwd(), "functions", "api", "admin", "admins", "[id].js"), "utf8");
if (!accountApi.includes("isDeveloper")) throw new Error("Administrator deactivation must require the developer role");
const adminsCollectionApi = await readFile(path.join(process.cwd(), "functions", "api", "admin", "admins", "index.js"), "utf8");
if (!adminsCollectionApi.includes("canManageAdmins") || !adminsCollectionApi.includes("'admin'")) {
  throw new Error("Both roles must be able to create administrator accounts only");
}
if (!accountApi.includes('target.role !== "admin"')) throw new Error("A developer account must not be deactivated through admin management");
const photoApi = await readFile(path.join(process.cwd(), "functions", "api", "admin", "photos", "[id].js"), "utf8");
if (!photoApi.includes("developer_review_required = 1")) throw new Error("Ordinary photo removal must preserve a draft for developer review");
const passwordResetApi = await readFile(path.join(process.cwd(), "functions", "api", "admin", "admins", "[id]", "password.js"), "utf8");
if (!passwordResetApi.includes("isDeveloper") || !passwordResetApi.includes("DELETE FROM admin_sessions") || !passwordResetApi.includes("admin_password_reset")) {
  throw new Error("Developer password reset must be role-restricted, revoke sessions and be audited");
}
const sessionManagementApi = await readFile(path.join(process.cwd(), "functions", "api", "admin", "admins", "[id]", "sessions.js"), "utf8");
if (!sessionManagementApi.includes("isDeveloper") || !sessionManagementApi.includes("admin_sessions_revoked")) {
  throw new Error("Session listing and revocation must be developer-only and audited");
}
const permanentDeleteApi = await readFile(path.join(process.cwd(), "functions", "api", "admin", "photos", "[id]", "permanent.js"), "utf8");
if (!permanentDeleteApi.includes("isDeveloper")) throw new Error("Permanent photo deletion must require the developer role");
const publishApi = await readFile(path.join(process.cwd(), "functions", "api", "admin", "photos", "[id]", "publish.js"), "utf8");
if (!publishApi.includes("developer_review_required") || !publishApi.includes("isDeveloper")) throw new Error("Only a developer may republish a photo awaiting developer review");
const migration = await readFile(path.join(process.cwd(), "migrations", "0001_initial.sql"), "utf8");
for (const marker of ["'developer', 'admin'", "developer_review_required", "photo_sent_to_developer"]) {
  if (!migration.includes(marker)) throw new Error(`Missing developer/admin schema rule: ${marker}`);
}
const routes = JSON.parse(await readFile(path.join(root, "_routes.json"), "utf8"));
for (const required of ["/admin/*", "/api/auth/*", "/api/admin/*", "/api/gallery/*"]) {
  if (!routes.include.includes(required)) throw new Error(`Missing Pages Function route: ${required}`);
}
if (routes.include.includes("/*")) throw new Error("Pages Functions must not run on every public static asset");

const redirect = await readFile(path.join(root, "_redirects"), "utf8");
if (!redirect.includes("/ /fr/ 302")) throw new Error("Missing French default redirect");
await access(path.join(root, "admin", "index.html"));
await access(path.join(root, "admin", "hash-generator.html"));
await access(path.join(root, "admin", "hash-generator.js"));
try {
  await access(path.join(root, "admin.html"));
  throw new Error("Admin page must not be in public build");
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}
console.log("Build verification passed: 21 localized pages, paired project identity, fraternity slogan, restored official links, RN5 location, enlarged FSF logo, accessible navigation, noindex browser-side PBKDF2 bootstrap and protected admin API.");
