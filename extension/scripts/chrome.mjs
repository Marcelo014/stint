/**
 * Finds a Chrome/Chromium binary for the headless helper scripts (icon
 * rendering, scraper tests). Set CHROME_BIN to override. Falls back to a
 * Playwright-downloaded Chromium if one is cached.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export function findChrome() {
  if (process.env.CHROME_BIN) return process.env.CHROME_BIN;

  for (const name of ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser"]) {
    try {
      return execFileSync("which", [name], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
    } catch {
      // not installed under that name
    }
  }

  const mac = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
  if (existsSync(mac)) return mac;

  const cache = join(homedir(), ".cache", "ms-playwright");
  if (existsSync(cache)) {
    for (const dir of readdirSync(cache).filter((d) => d.startsWith("chromium-")).sort().reverse()) {
      for (const sub of ["chrome-linux64", "chrome-linux"]) {
        const bin = join(cache, dir, sub, "chrome");
        if (existsSync(bin)) return bin;
      }
    }
  }

  throw new Error("No Chrome/Chromium found. Set CHROME_BIN to its path.");
}
