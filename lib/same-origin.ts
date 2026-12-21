import { siteConfig } from '@/lib/site-config';

/** True when a browser request comes from this site's own pages. */
export function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get('origin');
  if (!origin) return false;
  try {
    const originHost = new URL(origin).host;
    return (
      originHost === request.headers.get('host') ||
      originHost === new URL(siteConfig.siteUrl).host
    );
  } catch {
    return false;
  }
}
