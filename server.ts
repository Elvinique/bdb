import express from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { createApp } from './server/app';
import { getEnvDiagnostics, loadEnvFiles, resolveServerConfig } from './server/env';

async function start() {
  loadEnvFiles();
  const config = resolveServerConfig();

  const warnings = getEnvDiagnostics(config);
  for (const w of warnings) {
    console.warn(`[ENV] ${w}`);
  }

  const app = createApp({ config });

  if (!config.isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(config.port, '0.0.0.0', () => {
    console.log(
      `BDB Campaign Server active on http://0.0.0.0:${config.port} (${config.nodeEnv}, payments=${config.paymentEnvironment})`
    );
  });
}

start().catch((err) => {
  console.error('Fatal server startup error:', err instanceof Error ? err.message : err);
  process.exit(1);
});
