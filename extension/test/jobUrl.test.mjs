/**
 * normalizeJobUrl — the one canonicalisation shared by the extension and the
 * server's duplicate check (src/lib/jobUrl.js).
 *
 *   npm run test:extension
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeJobUrl } from "../../src/lib/jobUrl.js";

const same = [
  [
    "LinkedIn search ?currentJobId and /jobs/view/ are one job",
    "https://www.linkedin.com/jobs/search/?currentJobId=4012345678&keywords=intern&refId=abc",
    "https://www.linkedin.com/jobs/view/4012345678/",
  ],
  [
    "LinkedIn collections view",
    "https://www.linkedin.com/jobs/collections/recommended/?currentJobId=4012345678",
    "https://www.linkedin.com/jobs/view/4012345678",
  ],
  [
    "LinkedIn slugged URL and country subdomain",
    "https://ca.linkedin.com/jobs/view/software-engineer-intern-at-acme-4012345678?trk=public_jobs",
    "https://www.linkedin.com/jobs/view/4012345678",
  ],
  [
    "utm_* and click ids are dropped, order doesn't matter",
    "https://jobs.lever.co/hooli/abc?utm_source=x&utm_medium=y&gclid=1&lever-source=LinkedIn",
    "https://jobs.lever.co/hooli/abc",
  ],
  [
    "fragment, trailing slash and host case",
    "https://Boards.Greenhouse.io/acme/jobs/123/#app",
    "https://boards.greenhouse.io/acme/jobs/123",
  ],
  [
    "kept params are sorted",
    "https://example.com/careers?b=2&a=1",
    "https://example.com/careers?a=1&b=2",
  ],
];

for (const [name, a, b] of same) {
  test(`same job: ${name}`, () => {
    assert.equal(normalizeJobUrl(a), normalizeJobUrl(b));
  });
}

test("LinkedIn canonical form", () => {
  assert.equal(
    normalizeJobUrl("https://www.linkedin.com/jobs/search/?currentJobId=42"),
    "https://www.linkedin.com/jobs/view/42"
  );
});

test("job-identifying params survive (Greenhouse embed gh_jid)", () => {
  assert.equal(
    normalizeJobUrl("https://acme.com/careers?gh_jid=4099999&gh_src=abc&utm_campaign=z"),
    "https://acme.com/careers?gh_jid=4099999"
  );
});

test("different jobs stay different", () => {
  assert.notEqual(
    normalizeJobUrl("https://acme.com/careers?gh_jid=1"),
    normalizeJobUrl("https://acme.com/careers?gh_jid=2")
  );
  assert.notEqual(
    normalizeJobUrl("https://www.linkedin.com/jobs/view/1"),
    normalizeJobUrl("https://www.linkedin.com/jobs/view/2")
  );
});

test("non-http input is returned unchanged", () => {
  assert.equal(normalizeJobUrl("not a url"), "not a url");
  assert.equal(normalizeJobUrl("mailto:a@b.com"), "mailto:a@b.com");
  assert.equal(normalizeJobUrl(null), null);
  assert.equal(normalizeJobUrl(""), "");
});
