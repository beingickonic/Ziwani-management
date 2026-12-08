import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import helmet from 'helmet';
import { AppError } from './lib/errors.js';
import { authRouter } from './routes/auth.js';
import { eggsRouter } from './routes/eggs.js';
import { feedRouter } from './routes/feed.js';
import { flocksRouter } from './routes/flocks.js';
import { healthRouter } from './routes/health.js';
import { housesRouter } from './routes/houses.js';

export function createApp() {
  const app = express();
  const clientOrigin = process.env.CLIENT_ORIGIN || 'http://localhost:5173';

  app.use(helmet());
  app.use(
    cors({
      origin: clientOrigin,
      credentials: true,
    }),
  );
  app.use(express.json({ limit: '10kb' }));
  app.use(cookieParser());

  app.get('/api/health', (_req, res) => {
    res.status(200).json({ ok: true });
  });

  app.use('/api/auth', authRouter);
  app.use('/api/houses', housesRouter);
  app.use('/api/flocks', flocksRouter);
  app.use('/api/eggs', eggsRouter);
  app.use('/api/feed', feedRouter);
  app.use('/api/health', healthRouter);

  app.use((_req, res) => {
    res.status(404).json({ code: 'NOT_FOUND', message: 'Route not found.' });
  });

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof AppError) {
      res.status(err.statusCode).json({
        code: err.code,
        message: err.message,
        ...err.extra,
      });
      return;
    }

    if (err instanceof SyntaxError && 'body' in err) {
      res.status(400).json({ code: 'INVALID_JSON', message: 'Malformed JSON body.' });
      return;
    }

    res.status(500).json({ code: 'INTERNAL_ERROR', message: 'An unexpected error occurred.' });
  });

  return app;
}
