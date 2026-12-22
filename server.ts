import express, { type NextFunction, type Request, type Response } from 'express';
import compression from 'compression';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = __dirname;
const DIST_DIR = path.resolve(ROOT_DIR, 'dist');
const INDEX_HTML_PATH = path.resolve(DIST_DIR, 'index.html');
const PORT = Number(process.env.PORT) || 3000;
const IS_VERCEL = Boolean(process.env.VERCEL);
const IS_PROD = process.env.NODE_ENV === 'production' || IS_VERCEL;

const app = express();

app.disable('x-powered-by');

// Fast gzip compression for HTML, JS, CSS, JSON, SVG, and text assets
app.use(
  compression({
    threshold: 1024,
  })
);

// Baseline HTTP security headers (leave framing unrestricted for preview embeds)
app.use((_req: Request, res: Response, next: NextFunction) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
});

app.use(express.json({ limit: '1mb' }));

// Lightweight health endpoint for Vercel & uptime monitoring
app.get('/api/health', (_req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({ status: 'ok' });
});

function setStaticCacheHeaders(res: Response, filePath: string): void {
  const normalized = filePath.replace(/\\/g, '/').toLowerCase();

  if (
    normalized.endsWith('/index.html') ||
    normalized.endsWith('/sw.js') ||
    normalized.endsWith('/manifest.webmanifest')
  ) {
    res.setHeader('Cache-Control', 'no-cache, must-revalidate');
    return;
  }

  if (normalized.endsWith('.pdf')) {
    res.setHeader('Cache-Control', 'public, max-age=2592000, stale-while-revalidate=86400');
    res.setHeader('Accept-Ranges', 'bytes');
    return;
  }

  if (normalized.includes('/assets/') && !normalized.includes('/assets/aistudio/')) {
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    return;
  }

  res.setHeader('Cache-Control', 'public, max-age=604800, stale-while-revalidate=86400');
}

function registerProductionStatic(): void {
  if (!fs.existsSync(DIST_DIR)) {
    return;
  }

  app.use(
    express.static(DIST_DIR, {
      etag: true,
      lastModified: true,
      acceptRanges: true,
      maxAge: '7d',
      index: false,
      setHeaders: setStaticCacheHeaders,
    })
  );

  // SPA fallback for client routes (never hijack /api/* paths)
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      next();
      return;
    }
    if (req.path.startsWith('/api/')) {
      res.status(404).json({ error: 'Not found' });
      return;
    }
    if (!fs.existsSync(INDEX_HTML_PATH)) {
      res.status(404).send('Build output not found. Run npm run build first.');
      return;
    }
    res.setHeader('Cache-Control', 'no-cache, must-revalidate');
    res.sendFile(INDEX_HTML_PATH);
  });
}

async function startServer(): Promise<void> {
  if (IS_PROD) {
    registerProductionStatic();
  } else {
    // Dynamically import Vite only in development so production/Vercel cold starts stay fast
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      root: ROOT_DIR,
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);

    app.use(async (req: Request, res: Response, next: NextFunction) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        next();
        return;
      }
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'Not found' });
        return;
      }
      try {
        const devHtmlPath = path.resolve(ROOT_DIR, 'index.html');
        const template = fs.readFileSync(devHtmlPath, 'utf-8');
        const html = await vite.transformIndexHtml(req.originalUrl, template);
        res.status(200).setHeader('Content-Type', 'text/html; charset=utf-8').end(html);
      } catch (err) {
        vite.ssrFixStacktrace(err as Error);
        next(err);
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Folder Manager server running on http://localhost:${PORT}`);
  });
}

if (IS_VERCEL) {
  registerProductionStatic();
} else {
  void startServer();
}

export default app;
