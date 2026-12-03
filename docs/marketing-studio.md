# Marketing studio

A separate implementation for `m.paulikreisch.de`, `lp.paulikreisch.de` and
`ads.paulikreisch.de`. The old admin tools, authors, newsletter records and
recipient data are not migrated or removed.

## Architecture

The exact-host middleware routes to the Node handler in
`src/app/marketing-private/[[...path]]/route.ts`. Other hosts receive 404 for
implementation paths. `src/marketing` contains validation, auth, persistence,
rendering and generated studio assets. Existing Firebase ADC, Auth allowlist and
`SESSION_SECRET` are injected by the adapter; there is no service-account key in
source. Each host has its own Secure, HttpOnly, SameSite=Strict host cookie,
signed audience and CSRF token. Accounts are checked for verification,
disablement, revocation and allowlist membership on authenticated requests.

New features are gated by `MARKETING_STUDIO_RELEASE=structured-v1-accepted`.
Without it the feature is unavailable, including on its dedicated hosts.
`MARKETING_FIREBASE_API_KEY` is a separate Firebase public browser identifier,
restricted to Identity Toolkit and Token Service and exactly the three HTTPS
studio hosts. It intentionally does not reuse or alter the legacy app key.
This key is not a secret and confers no access without authenticated user credentials.

### Persistence and privacy

The small-team store has at most 200 documents and 5 MB encrypted state under
`managed-private-v1/marketing-v1/state.enc`. The distributed login limit is in
`login-limits.enc` under the same prefix. AES-256-GCM encryption uses a
purpose-derived key, object-specific authenticated data, CRC32C and generation
preconditions. Anonymous Firebase Storage reads of the whole private prefix must
remain denied. Public object ACLs and Firebase download tokens fail closed.
Bucket/IAM checks are required in addition to encryption. The adapter assumes
object ACL checks are available and must be tested against the production bucket.

`SESSION_SECRET` rotation changes the encryption key: decrypt/re-encrypt state in
a controlled operation before replacing the key. Keep an encrypted backup and
test recovery. Do not simply rotate this secret after records exist.

Drafts are never public. Publishing creates an immutable snapshot. Later edits
do not change it. Revision preconditions prevent lost writes; publication checks
slug ownership atomically. Published records must be withdrawn before deletion.

### Editors and virtual files

Monaco 0.57 and CodeMirror 6 support HTML, CSS and JavaScript. The studio bundles
both locally, without a CDN. A separate reproducible build toolchain is in
`tools/marketing`:

```
cd tools/marketing
npm ci
npm run build
```

Generated assets are committed at `src/marketing/generated-assets.mjs`, allowing
the production app to build without adding editor dependencies or requiring a
second package install. UI source and licenses live in the build toolchain.
Monaco vendors DOMPurify internally; the build plugin redirects that private
import to patched DOMPurify 3.4.18. An npm override alone is insufficient.
Verify the generated legal notice after dependency updates.

Custom code runs in an opaque sandboxed iframe with no parent DOM or studio
session access. CSP blocks external scripts, network APIs, forms, nested frames
and workers. Public custom pages permit user-gesture top navigation, but private
previews do not. This is not an unrestricted web-application host.

Aliases map literal quoted paths or `{{asset:/bilder/cover.jpg}}` tokens to
existing shared `https://static.paulikreisch.de/f/<uuid>` assets. The file manager
link opens the existing static manager. No files are copied or uploaded, no
private asset is silently shared, and computed paths are not supported.


### Files and campaign short links on the manager host

The manager host `m.paulikreisch.de` additionally exposes the existing private
file library and the existing short links inside the studio (`Dateien` and
`Kurzlinks` sections). Both reuse the audited modules and records; nothing is
copied, migrated or duplicated:

- `src/lib/studio-integrations.ts` adapts `PrivateAssetService`
  (private-asset-*) and `shortLinkRepository`/`createManagedShortLink`
  (short-links-*) for the studio handler, with HTTP-status-carrying errors.
- `/api/marketing/files*` serves list/upload/publish/withdraw/delete/retry and
  pending deletions. Uploads are raw bytes with a hard streaming cap at the
  policy limit; validation, content re-encoding, private-first storage,
  confirmed publication and tombstone deletion stay in the shared service.
- `/api/marketing/links*` serves list/create/edit/activate/delete. Short links
  gained an optional `campaign` field; records without it stay valid and the
  analytics panel is unchanged. Click reporting stays aggregate request counts
  grouped by campaign - no IP, referrer, user-agent or per-click records.
- Both sections are manager-host only (404 on lp.*/ads.*), use the studio
  session plus CSRF, and are constructed only when the accepted
  `PRIVATE_ASSET_RELEASE`/`SHORT_LINK_RELEASE` gates are set. The file admin
  allowlist still applies on top of the studio login.
- The studio asset CSP now allows images from `https://static.paulikreisch.de`
  so published library images render as thumbnails. Private files have no
  preview endpoint.

### Formats and boundaries

Structured LPs contain at most 12 funnel steps and own-static images. Google
responsive search assets enforce 3-15 headlines of at most 30 characters and
2-4 descriptions of at most 90 characters. Double-width language counting and
network policy approval are not implemented. Source checked 2026-11-16:
https://support.google.com/google-ads/answer/7684791

Hosted ads are content previews, not Google/Meta campaigns. No spend, activation,
tracking, checkout or digital-product fulfillment is added. Newsletter export is
table HTML with inline styles plus plain text. Newsletters can use structured fields or
"Eigener Code" (HTML plus plaintext). Custom newsletter HTML never runs scripts: JavaScript is
rejected, previews use `sandbox=""` with a CSP that blocks scripts, and the lint for forms,
handlers and non-https links is a guard rail, not an HTML sanitizer. Images use `cid:` in the
export; an optional `data-preview-src` attribute (small data: image) is swapped in for the preview
only and stripped from the export, which lists the cid images the sender must attach. It is explicitly not send-ready:
a sending system must add sender identity, consent/suppression handling and
personal unsubscribe URLs. Newsletter publication and delivery remain disabled.
Real Gmail/Outlook rendering remains a required pre-send acceptance check.

## SEO, AEO, favicon and multi-page landing pages

Per landing page (kind `lp`, structured or custom code). Defaults keep every existing LP unchanged
except for one rule: **a published LP now sends `noindex,nofollow` (header and meta) until indexing
is switched on for that LP.** Nothing was linked before, so no indexed page is lost.

- **Indexing switch** (`seo.index`, studio checkbox). On: `index,follow` plus `max-image-preview:large,max-snippet:-1`, a canonical URL (own address, or `seo.canonical`), Open Graph and Twitter card tags, and JSON-LD (`WebPage`, `FAQPage` on the start page, `BreadcrumbList` on subpages). Publishing with indexing on requires an SEO title and a meta description. Previews are always `noindex,noarchive`.
- **AEO.** `seo.faq` (up to 10 question/answer pairs) renders as a visible "Haeufige Fragen" block under the page and as `FAQPage` data, so the markup never describes hidden content. Google no longer shows FAQ rich results (documented change, 2026), so the value is for readers and answer engines. `https://lp.paulikreisch.de/llms.txt` lists every indexed LP with its description.
- **Crawler files on lp.\***: `/robots.txt` (allow all, sitemap link), `/sitemap.xml` (published LPs with indexing on, all pages of multi-page custom LPs, first step only for funnels), `/llms.txt`. The manager host serves `Disallow: /`. Sitemap and llms.txt read the published records through a 60 second cache.
- **Favicon** (`favicon`): a file from static.paulikreisch.de (same validator as images), emitted as `icon` and `apple-touch-icon`. Without one, `/favicon.ico` redirects to the paulikreisch.de icon. Recommended: square PNG, at least 48 x 48 px.
- **Funnel steps** of structured LPs: only the first step is indexable. Later steps send `noindex,follow`.
- **Custom code and crawlers.** Custom pages run in an opaque sandboxed iframe. An inline `srcdoc` frame is not reliably attributed to its parent page. Google documents that it tries to associate iframe content with the embedding page and recommends `noindex` plus `indexifembedded` on the framed document (Search Central office hours, December 2023; robots meta tag docs). So when indexing is on, the page embeds `/_frame/<slug>[/<page>]`, served with `X-Robots-Tag: noindex, indexifembedded`, the same strict CSP as before and a CSP `sandbox` directive (opaque origin even when opened directly), `frame-ancestors https://lp.paulikreisch.de`. The route returns 404 for LPs with indexing off. LPs with indexing off keep the inline `srcdoc` frame exactly as before. Attribution by Google is not guaranteed, so the audit also asks for real text in the HTML.
- **Multi-page custom LPs** (`pages`, up to 11 extra pages, 250000 characters of code in total). Start page at `/<slug>`, others at `/<slug>/<page>`. Each page has its own HTML/CSS/JS, title, SEO title and description. Link with `{{page:name}}` (start page: `{{page:home}}`). Live pages resolve it to the real URL, previews navigate inside the preview through a `postMessage` to the parent (the sandboxed frame cannot navigate the studio). Unknown page tokens, duplicate or reserved page URLs are rejected on save. Files and favicon are shared by all pages. Use plain `<a href="{{page:name}}">` links. Page changes from JavaScript (`location.href = '{{page:name}}'`) do not work, because the sandboxed frame cannot navigate the page. Relative links inside indexed custom LPs resolve against `/_frame/...`, so use `{{page:x}}` or absolute URLs. `seo.canonical`, when set, is used for the canonical tag, `og:url` and JSON-LD, and the start page is left out of the sitemap.
- **Audit.** `GET /api/marketing/documents/<id>/seo-check` (studio session, manager and lp hosts) scores the saved draft: title and description length, social image, favicon, FAQ, one `h1` and alt text and text volume per page, duplicate titles, pages nobody links to. Errors (missing title or description with indexing on) block publishing.

- **Fallback text** (`seo.fallback` for the start page, `fallback` per extra page, up to 3000 characters, custom LPs only). Rendered in a `<noscript>` block in the page HTML, so crawlers that do not render iframes (Bing, most AI crawlers) still get real text. Write it so it matches what the page says.
- **Ads and newsletter web pages are always `noindex, nofollow`** (header and meta). `ads.paulikreisch.de/robots.txt` disallows everything.

Tests: `tests/marketing/seo.test.mjs`.

## Verification

`npm run check` includes the existing app suite, host-routing tests and 29
marketing tests. Tests cover drafts, publication, concurrency, host-scoped auth,
CSRF, CSP, virtual paths, encryption and persistence across adapter restarts.
The standalone visual harness covers 320/375/414/768/1440px, both real editors,
engine switching, saved paths, decoded HTTPS images and parent-DOM/network denial.
Local fixture auth and memory storage must never be used in production.

Before release verify exact DNS/TLS for all hosts, the Firebase Auth referrer
restrictions, actual private bucket access and authenticated throwaway-data
create/edit/preview/withdraw/delete, persistence and cleanup. Do not publish
example advertising copy. Preserve a route-disabled rollback commit.

## Cost and operation

Use the existing backend, existing bucket and existing credentials. Do not add
minimum instances or increase the shared backend's maxInstances. No separate
paid service or paid GitHub Actions is authorized by this feature. The owner
approved this existing-Firebase expansion on 2026-11-16 after disclosure of
existing monthly costs and the lack of a hard monetary cap.

The byte/document bounds are not a monetary cap. Public requests read state
through the server; traffic and rejected requests can still incur Cloud Run,
Storage and network charges. Budgets/alerts are not enforcement. Evaluate cost
and caching before a high-traffic campaign. Do not shut down the shared book site
to enforce this feature's spending, or change other cloud services without scope.
