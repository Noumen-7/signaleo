import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const here = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(here, '../../.env') });

const isDev = process.env.NODE_ENV !== 'production';

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Pas de assetPrefix / basePath : obligatoire pour l’accès LAN (téléphone).
  env: {
    NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001',
  },
  // Front et API sur la même origine (HTTP LAN ou HTTPS tunnel).
  async rewrites() {
    const api = process.env.NEXT_PUBLIC_API_URL ?? 'http://127.0.0.1:3001';
    return [{ source: '/backend/:path*', destination: `${api}/:path*` }];
  },
  async headers() {
    const security = [
      { key: 'Referrer-Policy', value: 'no-referrer' },
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'X-Frame-Options', value: 'DENY' },
      { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
    ];
    // En dev : JAMAIS de cache immutable sur les chunks (sinon le téléphone garde d’anciens JS → ChunkLoadError).
    const staticCache = isDev
      ? 'no-store, must-revalidate'
      : 'public, max-age=31536000, immutable';
    return [
      {
        source: '/_next/static/:path*',
        headers: [...security, { key: 'Cache-Control', value: staticCache }],
      },
      {
        source: '/((?!_next/static|_next/image|favicon.ico).*)',
        headers: [...security, { key: 'Cache-Control', value: 'private, no-cache, no-store, must-revalidate' }],
      },
    ];
  },
};

export default nextConfig;
