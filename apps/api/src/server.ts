import { buildApp } from './app';
import { loadConfig } from './config';

const cfg = loadConfig();
const app = buildApp(cfg);
app.listen({ port: cfg.port, host: '0.0.0.0' }).then(() =>
  app.log.info(`Freq API on :${cfg.port}${cfg.offlineDemo ? ' (offline demo catalog)' : ''}`), (e) => { app.log.error(e); process.exit(1); });
