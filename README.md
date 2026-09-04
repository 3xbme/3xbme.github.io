# Tutela Website · 3xb.me

Production-ready static website for GitHub Pages.

## Deploy
1. Copy the contents of this folder to the root of the GitHub Pages repository.
2. Keep `CNAME` exactly as `3xb.me`.
3. In GitHub → Settings → Pages, publish from the desired branch/root.
4. Verify DNS for the custom domain and enable **Enforce HTTPS**.
5. After deployment, submit `https://3xb.me/sitemap.xml` in Google Search Console.

## Google Analytics
Analytics is implemented consent-first but disabled by default because no GA4 Measurement ID was provided.
Set it in `assets/js/config.js`:

```js
window.TUTELA_CONFIG={gaMeasurementId:'G-XXXXXXXXXX'};
```

The Analytics script loads only after the visitor explicitly accepts analytics in the privacy banner.

## Newsletter / Beta download
The form posts to `https://newsletter.dzeksn.com/public/subscribe` with slug `tutela`. No direct software download URL is exposed on the website. The confirmed subscriber is expected to receive the actual download link from the newsletter system.

## Contact form
GitHub Pages has no server-side form handler. The contact form therefore opens the visitor's local email client via `mailto:`. This avoids adding a third-party form processor.

## Product screenshots
The seven requested screenshots are currently loaded from the public GitHub repository `4RJN/tutela` via `raw.githubusercontent.com`. This makes the ZIP immediately deployable without duplicating the source repository. For the absolute best performance/privacy score, copy these screenshots into `assets/screenshots/`, convert to AVIF/WebP, update the image URLs, and then remove the related paragraph from the privacy page.

Requested source files:
- 01_start.png
- 03_betreute_detail.png
- 05_vermoegen.png
- 07_berichte.png
- 09_formulare.png
- 10_pflegeeinrichtungen.png
- 14_etiketten.png

## SEO / discovery
Included:
- unique title + meta description per page
- absolute canonicals
- absolute Open Graph image URL (`https://3xb.me/assets/social/og-tutela-1200x630.png`)
- Twitter Card metadata
- Organization, WebSite, SoftwareApplication, FAQPage and BreadcrumbList structured data
- `sitemap.xml`, `robots.txt`, `llms.txt`, `humans.txt`
- `CNAME`, `.nojekyll`, custom `404.html`
- hreflang for German/English counterparts

Note: FAQ structured data can be valid without Google displaying a FAQ rich result. Rich-result display is determined by Google and is not guaranteed.

## Performance
The site uses:
- system fonts only (no render-blocking font CDN)
- one minifiable CSS file and one small JS file
- no framework runtime
- lazy loading for product screenshots
- CSS-only hero visual, so the LCP does not depend on a large hero photo
- reduced-motion support

A literal 100/100 Lighthouse/PageSpeed score cannot be guaranteed across every device, network and future browser version. The build is intentionally optimized for a realistic 95–100 target; localizing and converting the remote screenshots is the main remaining optimization.

## Legal
Imprint and privacy text were generated from the supplied company information and technical implementation. They are a strong technical basis, not individualized legal advice. Re-check them whenever analytics, payment providers, social embeds, hosting or company data change.
