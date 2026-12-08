import 'dotenv/config';
import { createApp } from './app.js';
import { getJwtSecret } from './lib/errors.js';

getJwtSecret();

const port = Number(process.env.PORT ?? 4000);
const app = createApp();

app.listen(port, () => {
  console.log(`Ziwani server listening on port ${port}`);
});
