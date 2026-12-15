import path from 'node:path';
import cookieParser from 'cookie-parser';
import express from 'express';
import helmet from 'helmet';
import morgan from 'morgan';
import { env } from './config/env.js';
import { API_PREFIX } from './utils/constants.js';
import { apiRouter, healthCheckHandler, readinessCheckHandler } from './routes/index.js';
import { errorHandler, notFoundApiHandler } from './middleware/error.js';
import { requireSameOrigin } from './middleware/origin.js';
import { corsForFrontend } from './middleware/cors.js';
import { globalLimiter } from './middleware/rateLimit.js';

const app = express();

app.set('trust proxy', 1);

app.use(
  helmet({
    crossOriginEmbedderPolicy: false,
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", 'https://cdn.jsdelivr.net', 'https://cdnjs.cloudflare.com'],
        styleSrc: ["'self'", 'https://cdn.jsdelivr.net', 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://cdn.jsdelivr.net', 'https://fonts.gstatic.com'],
        imgSrc: [
          "'self'",
          'data:',
          'https://res.cloudinary.com',
          'https://*.tile.openstreetmap.org',
          'https://*.basemaps.cartocdn.com',
          'https://server.arcgisonline.com',
        ],
        connectSrc: ["'self'", 'https://api.cloudinary.com', 'https://nominatim.openstreetmap.org'],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        frameAncestors: ["'none'"],
        upgradeInsecureRequests: env.isProd ? [] : null,
      },
    },
  })
);

if (!env.isTest) {
  app.use(
    morgan(
      env.isProd
        ? (tokens, req, res) =>
            `${tokens.method(req, res)} ${req.path} ${tokens.status(req, res)} ${tokens['response-time'](req, res)} ms`
        : 'dev'
    )
  );
}

app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());

// Liveness endpoint (direct and under /api/v1)
app.options('/healthz', corsForFrontend);
app.get('/healthz', corsForFrontend, healthCheckHandler);
app.options('/readyz', corsForFrontend);
app.get('/readyz', corsForFrontend, readinessCheckHandler);
app.use('/api', corsForFrontend, globalLimiter, requireSameOrigin);
app.use(API_PREFIX, apiRouter);

// Unmatched API routes always return JSON envelope
app.use('/api', notFoundApiHandler);

// Serve static frontend in local development / single-origin fallback
app.use(
  express.static(env.paths.clientRoot, {
    extensions: ['html'],
  })
);

// Fallback 404 page for unmatched non-API routes
app.use((_req, res) => {
  res.status(404).sendFile(path.join(env.paths.clientRoot, '404.html'));
});

app.use(errorHandler);

export default app;
