import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { ReleaseDatabase } from './src/server/db.ts';
import { RustSyncService } from './src/server/syncService.ts';

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

async function createServer(): Promise<void> {
  const app = express();
  app.use(express.json());

  const db = new ReleaseDatabase();
  const syncService = new RustSyncService(db);

  // Start automated 30-minute server cron + initial boot sync
  syncService.startScheduler();

  // Health & sync telemetry endpoint
  app.get('/api/status', (_req, res) => {
    try {
      res.json(syncService.getStatus());
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to load status';
      res.status(500).json({ error: msg });
    }
  });

  // Query releases (Stable & Beta only; Nightly excluded at DB & parser layers)
  app.get('/api/releases', (req, res) => {
    try {
      const rawChannel =
        typeof req.query.channel === 'string' ? req.query.channel : 'all';
      const channel =
        rawChannel === 'stable' || rawChannel === 'beta' ? rawChannel : 'all';
      const search =
        typeof req.query.search === 'string' ? req.query.search.slice(0, 64) : '';
      const sort = req.query.sort === 'asc' ? 'asc' : 'desc';

      const releases = db.getReleases({ channel, search, sort });
      res.json({
        releases,
        total: releases.length,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to query releases';
      res.status(500).json({ error: msg });
    }
  });

  // Single release detail endpoint
  app.get('/api/releases/:version', (req, res) => {
    try {
      const version = String(req.params.version || '').trim();
      if (!/^\d+\.\d+\.\d+(?:-[a-zA-Z0-9.]+)?$/.test(version)) {
        res.status(400).json({ error: 'Invalid Rust version format' });
        return;
      }

      const release = db.getReleaseByVersion(version);
      if (!release) {
        res.status(404).json({ error: 'Release not found' });
        return;
      }

      res.json({ release });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to load release';
      res.status(500).json({ error: msg });
    }
  });

  // Manual sync trigger endpoint
  app.post('/api/sync', async (_req, res) => {
    try {
      const result = await syncService.runSync('manual');
      res.json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sync failed';
      res.status(500).json({ error: msg });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Build artifacts not found. Run npm run build.');
      }
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Rust Release Tracker running at http://0.0.0.0:${PORT}`);
  });

  const shutdown = () => {
    syncService.stopScheduler();
    server.close(() => {
      db.close();
      process.exit(0);
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

createServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
