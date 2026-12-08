/**
 * Builds the Stint extension into a folder Chrome can load.
 *
 *   node extension/build.mjs           dev build  -> extension/dist/
 *   node extension/build.mjs --watch   dev build, rebuilt on save
 *   node extension/build.mjs --prod    store build -> extension/dist-prod/
 *                                      plus extension/stint-extension-<version>.zip
 *
 * Configuration (all public values — nothing secret goes into the bundle):
 *
 *   dev:  SITE_URL               default http://localhost:3002
 *         CLERK_PUBLISHABLE_KEY  default NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY
 *                                from the repo's .env.local
 *   prod: PROD_SITE_URL          required, https:// origin of the deployed site
 *         PROD_CLERK_PUBLISHABLE_KEY  required
 *
 * The Clerk Frontend API host is decoded from the publishable key, so the
 * manifest's host_permissions name that exact host rather than a wildcard.
 *
 * The dev build keeps the manifest `key`, pinning the dev extension ID to
 * mlhnojpajbdffkbacbkcmbmjkccgjlfb. The store build drops it: the Web Store
 * assigns its own ID and rejects uploads that carry a key.
 */
import * as esbuild from "esbuild";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { zipDirectory } from "./scripts/zip.mjs";

const EXT_DIR = dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = join(EXT_DIR, "..");

const args = new Set(process.argv.slice(2));
const PROD = args.has("--prod");
const WATCH = args.has("--watch");

const DEV_SITE_URL = "http://localhost:3002";

function fail(lines) {
  console.error(`\n✗ Extension build failed\n\n${lines.map((l) => `  ${l}`).join("\n")}\n`);
  process.exit(1);
}

/** Reads one variable from the repo's .env.local without printing anything. */
function readDotEnv(name) {
  const file = join(ROOT_DIR, ".env.local");
  if (!existsSync(file)) return null;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (match && match[1] === name) {
      return match[2].replace(/^(['"])(.*)\1$/, "$2").trim() || null;
    }
  }
  return null;
}

/**
 * pk_test_<base64("meet-bobcat-75.clerk.accounts.dev$")> -> its host.
 * @returns {{ host: string, live: boolean } | null}
 */
function decodePublishableKey(key) {
  const match = /^pk_(test|live)_([A-Za-z0-9+/=_-]+)$/.exec(key || "");
  if (!match) return null;
  let decoded;
  try {
    decoded = Buffer.from(match[2], "base64").toString("utf8");
  } catch {
    return null;
  }
  const host = decoded.replace(/\$$/, "");
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(host)) return null;
  return { host: host.toLowerCase(), live: match[1] === "live" };
}

function parseOrigin(raw) {
  try {
    const url = new URL(raw);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url;
  } catch {
    return null;
  }
}

/** An env value, trimmed and with one pair of surrounding quotes removed. */
function env(name) {
  const raw = process.env[name];
  if (typeof raw !== "string") return null;
  return raw.trim().replace(/^(['"])(.*)\1$/, "$2").trim() || null;
}

function resolveConfig() {
  const errors = [];
  let siteRaw;
  let keyRaw;

  if (PROD) {
    siteRaw = env("PROD_SITE_URL");
    keyRaw = env("PROD_CLERK_PUBLISHABLE_KEY");
    if (!siteRaw) {
      errors.push("PROD_SITE_URL is not set — the deployed Stint origin, e.g. https://stint.example.com");
    }
    if (!keyRaw) {
      errors.push("PROD_CLERK_PUBLISHABLE_KEY is not set — the publishable key (pk_live_… or pk_test_…) of the Clerk instance the site uses");
    }
  } else {
    siteRaw = env("SITE_URL") || DEV_SITE_URL;
    keyRaw =
      env("CLERK_PUBLISHABLE_KEY") ||
      readDotEnv("NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY");
    if (!keyRaw) {
      errors.push(
        "No Clerk publishable key: set CLERK_PUBLISHABLE_KEY, or NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY in the repo's .env.local"
      );
    }
  }

  const site = siteRaw ? parseOrigin(siteRaw) : null;
  if (siteRaw && !site) errors.push(`${PROD ? "PROD_SITE_URL" : "SITE_URL"} is not a valid http(s) URL`);
  if (PROD && site && site.protocol !== "https:") {
    errors.push("PROD_SITE_URL must use https:// — Chrome Web Store builds never talk to plain http");
  }
  if (PROD && site && ["localhost", "127.0.0.1"].includes(site.hostname)) {
    errors.push("PROD_SITE_URL can't be localhost");
  }

  const clerk = keyRaw ? decodePublishableKey(keyRaw) : null;
  if (keyRaw && !clerk) {
    errors.push(
      `${PROD ? "PROD_CLERK_PUBLISHABLE_KEY" : "The Clerk publishable key"} doesn't look like a Clerk publishable key (pk_test_… / pk_live_…)`
    );
  }

  if (errors.length > 0) fail(errors);

  if (PROD && !clerk.live) {
    console.warn(
      "! PROD_CLERK_PUBLISHABLE_KEY is a development key (pk_test_). Fine for a trial upload; a public release should use the production instance's pk_live_ key."
    );
  }

  const siteOrigin = site.origin;
  // Match patterns and Clerk's sync host both ignore the port.
  const siteHostOnly = `${site.protocol}//${site.hostname}`;
  // A development instance keeps the session on the app's own host; a
  // production instance on its Frontend API host (clerk.<your-domain>).
  const syncHost = clerk.live ? `https://${clerk.host}` : siteHostOnly;

  return {
    siteOrigin,
    publishableKey: keyRaw,
    syncHost,
    clerkHost: clerk.host,
    hostPermissions: [...new Set([`${siteHostOnly}/*`, `https://${clerk.host}/*`])],
  };
}

function buildManifest(config) {
  const source = JSON.parse(readFileSync(join(EXT_DIR, "manifest.json"), "utf8"));
  const manifest = {};
  for (const [key, value] of Object.entries(source)) {
    if (key.startsWith("_comment")) continue; // never shipped
    if (PROD && key === "key") continue;
    manifest[key] = value;
  }
  manifest.host_permissions = config.hostPermissions;
  return manifest;
}

const config = resolveConfig();
const outDir = join(EXT_DIR, PROD ? "dist-prod" : "dist");

/** Everything except the bundle: markup, styles, icons, manifest. */
function writeStatic() {
  mkdirSync(outDir, { recursive: true });
  cpSync(join(EXT_DIR, "popup.html"), join(outDir, "popup.html"));
  cpSync(join(EXT_DIR, "popup.css"), join(outDir, "popup.css"));
  mkdirSync(join(outDir, "icons"), { recursive: true });
  for (const size of [16, 32, 48, 128]) {
    const name = `icon-${size}.png`;
    cpSync(join(EXT_DIR, "icons", name), join(outDir, "icons", name));
  }
  writeFileSync(
    join(outDir, "manifest.json"),
    `${JSON.stringify(buildManifest(config), null, 2)}\n`
  );
}

const options = {
  entryPoints: [join(EXT_DIR, "src/popup.js")],
  outdir: outDir,
  bundle: true,
  format: "iife",
  target: "chrome120",
  define: {
    // Clerk's browser build branches on NODE_ENV; this drops its dev-only
    // paths from the bundle.
    "process.env.NODE_ENV": '"production"',
    __STINT_SITE_URL__: JSON.stringify(config.siteOrigin),
    __STINT_CLERK_PUBLISHABLE_KEY__: JSON.stringify(config.publishableKey),
    __STINT_CLERK_SYNC_HOST__: JSON.stringify(config.syncHost),
  },
  minify: true,
  // Source maps help in dev; the store build stays lean.
  sourcemap: !PROD,
  logLevel: "info",
};

// Start clean, so nothing from an older build lingers in the upload.
rmSync(outDir, { recursive: true, force: true });
writeStatic();

console.log(
  `Building ${PROD ? "PRODUCTION" : "dev"} extension -> ${outDir}\n` +
    `  site:        ${config.siteOrigin}\n` +
    `  clerk host:  ${config.clerkHost}\n` +
    `  sync host:   ${config.syncHost}`
);

if (WATCH) {
  if (PROD) fail(["--watch is for development; drop --prod"]);
  const ctx = await esbuild.context({
    ...options,
    plugins: [
      {
        name: "copy-static",
        setup(build) {
          build.onEnd(() => writeStatic());
        },
      },
    ],
  });
  await ctx.watch();
  console.log("watching extension/src...");
} else {
  await esbuild.build(options);

  if (PROD) {
    const { version } = JSON.parse(readFileSync(join(outDir, "manifest.json"), "utf8"));
    const zipPath = join(EXT_DIR, `stint-extension-${version}.zip`);
    const files = zipDirectory(outDir, zipPath);
    console.log(`\n✓ Store package: ${zipPath}\n  ${files.join("\n  ")}`);
  }
}
