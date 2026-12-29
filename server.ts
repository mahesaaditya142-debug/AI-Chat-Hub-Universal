import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createAppRouter } from './server/routes';
import { createLeaderboardRouter } from './server/leaderboardRoutes';
import { getDb } from './server/db';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer(): Promise<void> {
  // Initialize persistent DB on boot
  getDb();

  const app = express();
  app.use(express.json({ limit: '16mb' }));

  app.use('/api', createAppRouter());
  app.use('/api', createLeaderboardRouter());

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(__dirname, 'dist');

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`AI Chat Hub server listening on http://localhost:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start AI Chat Hub server:', err);
  process.exit(1);
});
