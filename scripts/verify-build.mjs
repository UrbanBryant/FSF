import { access, readFile } from "node:fs/promises";
import path from "node:path";
const root = path.join(process.cwd(), "dist");
const pages = { home: "", project: "projet", activities: "activites", gallery: "galerie", about: "a-propos", support: "soutenir", contact: "contact" };
const locales = ["fr", "en", "pt"];
const officialName = "Fraternité sans Frontières Burundi";
const sourceContent = JSON.parse(await readFile(path.join(process.cwd(), "site", "content.json"), "utf8"));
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
  if (html.includes("257XXXXXXXX")) throw new Error("Placeholder phone number leaked into public build");
}
const redirect = await readFile(path.join(root, "_redirects"), "utf8");
if (!redirect.includes("/ /fr/ 302")) throw new Error("Missing French default redirect");
try {
  await access(path.join(root, "admin.html"));
  throw new Error("Admin page must not be in public build");
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}
console.log("Build verification passed: 21 pages, locale metadata, official institution name, contact locations, redirects, and no public admin page.");
