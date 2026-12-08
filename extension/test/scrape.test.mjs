/**
 * Scraper fixtures, run against the real scrapeJobPage in headless Chrome.
 *
 *   npm run test:extension          (or: node --test extension/test/)
 *
 * Each case loads a saved-HTML fixture and tells the scraper which board URL
 * it "is" (fixtures are served from file://). Network is blocked, so an
 * embedded iframe can't reach out. Needs a Chrome/Chromium binary — see
 * extension/scripts/chrome.mjs, or set CHROME_BIN.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { findChrome } from "../scripts/chrome.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const SCRAPER = readFileSync(join(HERE, "..", "src", "scrape.js"), "utf8").replace(
  /^export\s+/m,
  ""
);
const chrome = findChrome();
const work = mkdtempSync(join(tmpdir(), "stint-scrape-"));
after(() => rmSync(work, { recursive: true, force: true }));

const unescapeHtml = (s) =>
  s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");

function scrape(fixture, pageUrl) {
  const html = readFileSync(join(HERE, "fixtures", fixture), "utf8");
  const harness = `<pre id="__stint_result"></pre><script>${SCRAPER}
document.getElementById("__stint_result").textContent =
  JSON.stringify(scrapeJobPage(${JSON.stringify(pageUrl)}));</script>`;
  const file = join(work, fixture);
  writeFileSync(file, html.replace("</body>", `${harness}</body>`));

  const dom = execFileSync(
    chrome,
    [
      "--headless",
      "--disable-gpu",
      "--no-first-run",
      '--host-resolver-rules=MAP * ~NOTFOUND',
      "--dump-dom",
      `file://${file}`,
    ],
    { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 30000 }
  );
  const match = dom.match(/<pre id="__stint_result">([\s\S]*?)<\/pre>/);
  assert.ok(match && match[1], `no scraper output for ${fixture}`);
  return JSON.parse(unescapeHtml(match[1]));
}

const cases = [
  {
    name: "LinkedIn signed in: pay segment picked out of the insight list",
    fixture: "linkedin-signed-in.html",
    url: "https://www.linkedin.com/jobs/view/4012345678/",
    expect: {
      job_title: "Software Engineer Intern",
      company_name: "Acme Robotics",
      salary: "$45/hr - $55/hr",
      detected_by: "linkedin",
    },
  },
  {
    name: "LinkedIn: Full-time / Remote / company size are never salary",
    fixture: "linkedin-no-pay.html",
    url: "https://www.linkedin.com/jobs/view/4012345679/",
    expect: { job_title: "Data Analyst", company_name: "Northwind", salary: null },
  },
  {
    name: "LinkedIn with renamed classes falls back to og:title",
    fixture: "linkedin-renamed-classes.html",
    url: "https://www.linkedin.com/jobs/search/?currentJobId=4012345680",
    expect: { job_title: "Backend Developer", company_name: "Globex", salary: null, detected_by: "linkedin" },
  },
  {
    name: "LinkedIn with nothing but the document title",
    fixture: "linkedin-title-only.html",
    url: "https://www.linkedin.com/jobs/view/4012345681/",
    expect: { job_title: "Frontend Engineer", company_name: "Initech" },
  },
  {
    name: "LinkedIn guest page: JSON-LD wins",
    fixture: "linkedin-guest-jsonld.html",
    url: "https://ca.linkedin.com/jobs/view/qa-engineer-at-umbrella-4012345682",
    expect: {
      job_title: "QA Engineer",
      company_name: "Umbrella Corp",
      salary: "$90,000 – $110,000/yr",
      deadline: "2027-01-15",
      detected_by: "schema.org JobPosting",
    },
  },
  {
    name: "Lever: commitment 'Full-time' is not salary",
    fixture: "lever-commitment-only.html",
    url: "https://jobs.lever.co/hooli/1b2c3d4e",
    expect: { job_title: "Platform Engineer", company_name: "Hooli", salary: null },
  },
  {
    name: "Lever: real salary range is picked up",
    fixture: "lever-salary.html",
    url: "https://jobs.lever.co/hooli/5f6a7b8c",
    expect: { job_title: "Design Intern", company_name: "Hooli", salary: "CAD 30 - 40 per hour" },
  },
  {
    name: "Greenhouse embedded via iframe on a company site",
    fixture: "greenhouse-embed-iframe.html",
    url: "https://careers.acmerobotics.com/jobs/robotics-software-engineer",
    expect: {
      job_title: "Robotics Software Engineer",
      company_name: "Acmerobotics",
      detected_by: "greenhouse",
    },
  },
  {
    name: "Greenhouse embedded, detected by ?gh_jid alone",
    fixture: "greenhouse-embed-ghjid.html",
    url: "https://www.starkindustries.com/careers?gh_jid=4099999",
    expect: {
      job_title: "Firmware Engineer",
      company_name: "Stark Industries",
      salary: "$120,000 – $140,000 a year",
      detected_by: "greenhouse",
    },
  },
  {
    name: "Greenhouse hosted board still works; non-pay pay-range ignored",
    fixture: "greenhouse-hosted.html",
    url: "https://boards.greenhouse.io/vandelay/jobs/123456",
    expect: {
      job_title: "Site Reliability Engineer",
      company_name: "Vandelay Industries",
      salary: null,
      detected_by: "greenhouse",
    },
  },
];

for (const c of cases) {
  test(c.name, () => {
    const result = scrape(c.fixture, c.url);
    for (const [key, value] of Object.entries(c.expect)) {
      assert.equal(result[key], value, `${key} (got ${JSON.stringify(result)})`);
    }
  });
}
