// Public URL of the live site, used for SEO metadata (canonical, og:url),
// sitemap.xml and robots.txt. Set NEXT_PUBLIC_SITE_URL in Vercel (it is set to
// https://portfolio-roshan-budhathoki.vercel.app); change it if you move to a
// custom domain.
const DEFAULT_SITE_URL = 'https://portfolio-roshan-budhathoki.vercel.app'

// A localhost value (for example copied from a local .env) must never end up in
// the live site's metadata: Google would be told the real page lives on
// http://localhost:3000. If that happens, fall back to Vercel's own production
// domain, then to the default above.
const isLocal = (url: string) => /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/i.test(url)

function resolveSiteUrl(): string {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim()
  if (configured && !isLocal(configured)) return configured
  const vercelProduction = process.env.VERCEL_PROJECT_PRODUCTION_URL
  return vercelProduction ? `https://${vercelProduction}` : DEFAULT_SITE_URL
}

export const siteUrl = resolveSiteUrl().replace(/\/$/, '')
