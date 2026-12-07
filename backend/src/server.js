import { config } from './config.js';
import { createApp } from './app.js';

const app = createApp();
app.listen(config.port, () => {
  console.log(`Service Desk API listening on http://localhost:${config.port}/api (db: ${config.dbPath})`);
});
