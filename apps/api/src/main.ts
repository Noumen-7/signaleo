import { env } from './env';
import 'reflect-metadata';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

async function bootstrap() {
  // Pas de journalisation des requêtes (pas d'IP stockée)
  const app = await NestFactory.create(AppModule, { logger: ['error', 'warn', 'log'] });
  // Autorise localhost + l'accès LAN (téléphone sur le même Wi‑Fi) en plus de WEB_ORIGIN.
  app.enableCors({
    origin: (origin: string | undefined, callback: (err: Error | null, allow?: boolean) => void) => {
      if (!origin) return callback(null, true);
      const allowed = env.webOrigin.split(',').map((s) => s.trim()).filter(Boolean);
      if (allowed.includes(origin) || isLanOrLocalOrigin(origin)) return callback(null, true);
      return callback(new Error(`CORS bloqué pour ${origin}`), false);
    },
    credentials: false,
  });
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
  );
  app.use((_req: any, res: any, next: () => void) => {
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });
  await app.listen(env.port, '0.0.0.0');
  console.log(`API Signal'eo sur http://0.0.0.0:${env.port}`);
}

function isLanOrLocalOrigin(origin: string): boolean {
  try {
    const { hostname, protocol } = new URL(origin);
    if (protocol !== 'http:' && protocol !== 'https:') return false;
    if (hostname === 'localhost' || hostname === '127.0.0.1') return true;
    // Tunnels HTTPS de dev (Cloudflare / ngrok)
    if (
      hostname.endsWith('.trycloudflare.com') ||
      hostname.endsWith('.ngrok-free.app') ||
      hostname.endsWith('.ngrok.io') ||
      hostname.endsWith('.loca.lt')
    ) {
      return true;
    }
    // IPv4 privée : 10.x, 172.16–31.x, 192.168.x
    const m = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(hostname);
    if (!m) return false;
    const a = Number(m[1]);
    const b = Number(m[2]);
    return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
  } catch {
    return false;
  }
}

bootstrap();
