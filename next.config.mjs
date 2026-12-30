import { fileURLToPath } from 'node:url';
import path from 'node:path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** @type {import('next').NextConfig} */
const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'X-Frame-Options', value: 'DENY' },
  {
    key: 'Permissions-Policy',
    value:
      'camera=(), microphone=(), geolocation=(), payment=(self "https://js.stripe.com" "https://checkout.stripe.com")',
  },
  // allow-popups: Stripe checkout opens 3-D Secure and Link windows.
  {
    key: 'Cross-Origin-Opener-Policy',
    value: 'same-origin-allow-popups',
  },
];

const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Pin the trace root: a stray package-lock.json two levels up (OneDrive/.../GitHub)
  // otherwise makes Next infer that as the workspace root, which nests the OpenNext
  // standalone output path and breaks `opennextjs-cloudflare build`.
  outputFileTracingRoot: __dirname,
  async redirects() {
    return [
      {
        source: '/services/payments-integration',
        destination: '/services/payments-and-back-end-integration',
        permanent: true,
      },
      { source: '/merch', destination: '/services', permanent: true },
      // Work page removed 2026-12-30. Temporary, so it can come back cleanly.
      { source: '/work', destination: '/services', permanent: false },
      // Shop Bundle was renamed Team Bundle (2026-11-22). Keep old links alive.
      {
        source: '/services/shop-bundle/:path*',
        destination: '/services/team-bundle/:path*',
        permanent: true,
      },
      {
        source: '/services/shop-bundle-extra-chair/:path*',
        destination: '/services/team-bundle-extra-member/:path*',
        permanent: true,
      },
      {
        source: '/checkout/shop-bundle',
        destination: '/checkout/team-bundle',
        permanent: true,
      },
      {
        source: '/checkout/shop-bundle-extra-chair',
        destination: '/checkout/team-bundle-extra-member',
        permanent: true,
      },
    ];
  },
  async headers() {
    return [{ source: '/(.*)', headers: securityHeaders }];
  },
};

export default nextConfig;
