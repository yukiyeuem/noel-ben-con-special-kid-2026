import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import {fileURLToPath} from 'url';
import {createServer as createViteServer} from 'vite';
import {getCampaignEndDate, handleLeadSubmission, isCampaignEnded} from './server/leadService.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.set('trust proxy', 1);
  app.use(express.json({limit: '16kb'}));

  app.get('/api/campaign-status', (_req, res) => {
    res.json({
      ended: isCampaignEnded(),
      endIso: getCampaignEndDate().toISOString(),
      sheetsConfigured: Boolean(
        process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL?.trim() &&
          process.env.GOOGLE_PRIVATE_KEY?.trim() &&
          process.env.GOOGLE_SHEET_ID?.trim(),
      ),
    });
  });

  app.post('/api/submit-lead', async (req, res) => {
    const forwardedFor = req.headers['x-forwarded-for'];
    const rawIp =
      typeof forwardedFor === 'string'
        ? forwardedFor.split(',')[0].trim()
        : Array.isArray(forwardedFor)
          ? forwardedFor[0]
          : req.ip || 'unknown';

    const result = await handleLeadSubmission(req.body ?? {}, rawIp);
    res.status(result.status).json(result.body);
  });

  const isProduction = process.env.NODE_ENV === 'production';
  const distPath = path.resolve(__dirname, 'dist');

  if (!isProduction) {
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distPath)) {
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Special Kid Noel Bên Con server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
