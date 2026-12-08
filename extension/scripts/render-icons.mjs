/**
 * Renders extension/icons/icon.svg to the PNG sizes the manifest uses, plus
 * the web app's icons in src/app/. Run after editing the SVG:
 *
 *   node extension/scripts/render-icons.mjs
 *
 * Uses headless Chrome (see chrome.mjs) and, for favicon.ico, ImageMagick's
 * `magick` if it's installed.
 */
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { findChrome } from "./chrome.mjs";

const EXT_DIR = join(dirname(fileURLToPath(import.meta.url)), "..");
const APP_DIR = join(EXT_DIR, "..", "src", "app");
const svg = readFileSync(join(EXT_DIR, "icons", "icon.svg"), "utf8");
const chrome = findChrome();
const work = mkdtempSync(join(tmpdir(), "stint-icons-"));

function render(size, outPath, background = "transparent") {
  const page = join(work, `icon-${size}.html`);
  writeFileSync(
    page,
    `<!doctype html><html><head><style>html,body{margin:0;background:${background}}
     svg{display:block;width:${size}px;height:${size}px}</style></head><body>${svg}</body></html>`
  );
  execFileSync(chrome, [
    "--headless",
    "--disable-gpu",
    "--hide-scrollbars",
    "--default-background-color=00000000",
    `--window-size=${size},${size}`,
    `--screenshot=${outPath}`,
    `file://${page}`,
  ], { stdio: "ignore" });
  console.log(`  ${outPath}`);
}

try {
  for (const size of [16, 32, 48, 128]) {
    render(size, join(EXT_DIR, "icons", `icon-${size}.png`));
  }
  // Web app: Next serves src/app/icon.svg and apple-icon.png automatically.
  copyFileSync(join(EXT_DIR, "icons", "icon.svg"), join(APP_DIR, "icon.svg"));
  // iOS fills transparent corners with black, so this one sits on cream.
  render(180, join(APP_DIR, "apple-icon.png"), "#f5efe6");

  try {
    execFileSync("magick", [
      join(EXT_DIR, "icons", "icon-16.png"),
      join(EXT_DIR, "icons", "icon-32.png"),
      join(EXT_DIR, "icons", "icon-48.png"),
      join(APP_DIR, "favicon.ico"),
    ]);
    console.log(`  ${join(APP_DIR, "favicon.ico")}`);
  } catch {
    console.warn("  (magick not found — favicon.ico not regenerated)");
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}
