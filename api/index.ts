import express from 'express';
import { registerMusicApiRoutes } from '../server/musicApi.ts';

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '256kb' }));

registerMusicApiRoutes(app);

export default app;
