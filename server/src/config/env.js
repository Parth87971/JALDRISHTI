import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SERVER_ROOT = path.resolve(__dirname, '../..');
const WORKSPACE_ROOT = path.resolve(SERVER_ROOT, '..');

dotenv.config({ path: path.join(SERVER_ROOT, '.env') });
dotenv.config({ path: path.join(WORKSPACE_ROOT, '.env') });
dotenv.config({ path: '/etc/secrets/.env' });

const booleanFlagSchema = z
  .enum(['true', 'false'])
  .default('false')
  .transform((val) => val === 'true');

const placeholderCredentialPattern =
  /^(?:your|replace|example|placeholder|change|insert|set)(?:$|[_\s-]|with).*|^<[^>]+>$/i;

function isConfiguredCredential(value) {
  const normalized = value.trim();
  return normalized.length > 0 && !placeholderCredentialPattern.test(normalized);
}

function addProductionIssue(ctx, path, message) {
  ctx.addIssue({
    code: z.ZodIssueCode.custom,
    path: [path],
    message,
  });
}

const optionalEmailSchema = z
  .string()
  .trim()
  .email('Invalid email format')
  .optional()
  .or(z.literal(''))
  .transform((val) => (val === '' ? undefined : val));

const cityBboxSchema = z
  .string()
  .trim()
  .optional()
  .transform((val) => {
    if (!val) return null;
    const parts = val.split(',').map((item) => Number(item.trim()));
    if (parts.length !== 4 || parts.some((num) => !Number.isFinite(num))) {
      throw new Error('CITY_BBOX must be 4 comma-separated numbers: west,south,east,north');
    }
    const [west, south, east, north] = parts;
    if (west < -180 || east > 180 || west >= east) {
      throw new Error('CITY_BBOX longitude bounds must satisfy -180 <= west < east <= 180');
    }
    if (south < -90 || north > 90 || south >= north) {
      throw new Error('CITY_BBOX latitude bounds must satisfy -90 <= south < north <= 90');
    }
    return { west, south, east, north };
  });

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(5000),
    CLIENT_ORIGIN: z.string().trim().url('CLIENT_ORIGIN must be a valid URL').optional(),
    COOKIE_SECURE: booleanFlagSchema,
    MONGODB_URI: z
      .string()
      .trim()
      .refine(
        (val) => val === '' || val.startsWith('mongodb://') || val.startsWith('mongodb+srv://'),
        'MONGODB_URI must start with mongodb:// or mongodb+srv://'
      )
      .optional()
      .default(''),
    JWT_SECRET: z.string().trim().optional().default(''),
    JWT_EXPIRES_IN: z.string().trim().default('24h'),
    CLOUDINARY_CLOUD_NAME: z.string().trim().optional().default(''),
    CLOUDINARY_API_KEY: z.string().trim().optional().default(''),
    CLOUDINARY_API_SECRET: z.string().trim().optional().default(''),
    ADMIN_EMAIL: optionalEmailSchema,
    ADMIN_PASSWORD: z.string().optional(),
    CITY_BBOX: cityBboxSchema,
  })
  .superRefine((data, ctx) => {
    if (data.NODE_ENV !== 'test' && !data.MONGODB_URI) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['MONGODB_URI'],
        message: 'MONGODB_URI is required when NODE_ENV is development or production',
      });
    }

    if (data.NODE_ENV !== 'test' && (!data.JWT_SECRET || data.JWT_SECRET.length < 32)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['JWT_SECRET'],
        message:
          'JWT_SECRET must be at least 32 characters when NODE_ENV is development or production',
      });
    }

    if (data.NODE_ENV !== 'production') return;

    if (!data.CLIENT_ORIGIN) {
      addProductionIssue(ctx, 'CLIENT_ORIGIN', 'CLIENT_ORIGIN is required in production');
    } else {
      let clientUrl;
      try {
        clientUrl = new URL(data.CLIENT_ORIGIN);
      } catch {
        addProductionIssue(ctx, 'CLIENT_ORIGIN', 'CLIENT_ORIGIN must be a valid HTTPS origin');
      }

      if (
        clientUrl &&
        (clientUrl.protocol !== 'https:' ||
          clientUrl.username ||
          clientUrl.password ||
          clientUrl.pathname !== '/' ||
          clientUrl.search ||
          clientUrl.hash)
      ) {
        addProductionIssue(
          ctx,
          'CLIENT_ORIGIN',
          'CLIENT_ORIGIN must be an HTTPS origin without credentials, path, query, or fragment'
        );
      }
    }

    if (!data.COOKIE_SECURE) {
      addProductionIssue(ctx, 'COOKIE_SECURE', 'COOKIE_SECURE must be true in production');
    }

    if (!isConfiguredCredential(data.JWT_SECRET) || /^jaldrishti-test-/i.test(data.JWT_SECRET)) {
      addProductionIssue(ctx, 'JWT_SECRET', 'JWT_SECRET must not be a placeholder or test secret');
    }

    if (data.MONGODB_URI) {
      let databaseUrl;
      try {
        databaseUrl = new URL(data.MONGODB_URI);
      } catch {
        addProductionIssue(
          ctx,
          'MONGODB_URI',
          'MONGODB_URI must be a valid MongoDB connection URI'
        );
      }

      if (
        databaseUrl &&
        (!databaseUrl.hostname ||
          databaseUrl.hostname === 'localhost' ||
          databaseUrl.hostname === '127.0.0.1' ||
          /[<>]/.test(databaseUrl.hostname))
      ) {
        addProductionIssue(
          ctx,
          'MONGODB_URI',
          'MONGODB_URI must point to a configured remote MongoDB host'
        );
      }
    }

    const cloudinaryValues = [
      data.CLOUDINARY_CLOUD_NAME,
      data.CLOUDINARY_API_KEY,
      data.CLOUDINARY_API_SECRET,
    ];
    const hasCloudinarySettings = cloudinaryValues.some((value) => value.length > 0);
    if (hasCloudinarySettings && !cloudinaryValues.every(isConfiguredCredential)) {
      addProductionIssue(
        ctx,
        'CLOUDINARY_API_SECRET',
        'Configure all three Cloudinary credentials with non-placeholder values, or omit them'
      );
    }

    const hasAdminEmail = Boolean(data.ADMIN_EMAIL);
    const hasAdminPassword = Boolean(data.ADMIN_PASSWORD);
    if (hasAdminEmail !== hasAdminPassword) {
      addProductionIssue(
        ctx,
        'ADMIN_PASSWORD',
        'ADMIN_EMAIL and ADMIN_PASSWORD must be configured together for admin seeding'
      );
    }
    if (
      hasAdminPassword &&
      (data.ADMIN_PASSWORD.length < 16 || !isConfiguredCredential(data.ADMIN_PASSWORD))
    ) {
      addProductionIssue(
        ctx,
        'ADMIN_PASSWORD',
        'ADMIN_PASSWORD must be at least 16 characters and must not be a placeholder'
      );
    }
  });

/**
 * Validate and normalize environment variables using Zod. Fail fast on invalid config.
 * @param {Record<string, string | undefined>} [rawEnv=process.env]
 */
export function parseEnv(rawEnv = process.env) {
  const result = envSchema.safeParse(rawEnv);
  if (!result.success) {
    const formatted = result.error.issues
      .map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${formatted}`);
  }

  const parsed = result.data;

  return Object.freeze({
    nodeEnv: parsed.NODE_ENV,
    isDev: parsed.NODE_ENV === 'development',
    isTest: parsed.NODE_ENV === 'test',
    isProd: parsed.NODE_ENV === 'production',
    port: parsed.PORT,
    clientOrigin: parsed.CLIENT_ORIGIN || `http://localhost:${parsed.PORT}`,
    cookieSecure: parsed.COOKIE_SECURE,
    mongodbUri: parsed.MONGODB_URI,
    jwtSecret: parsed.JWT_SECRET,
    jwtExpiresIn: parsed.JWT_EXPIRES_IN,
    cloudinary: Object.freeze({
      cloudName: parsed.CLOUDINARY_CLOUD_NAME,
      apiKey: parsed.CLOUDINARY_API_KEY,
      apiSecret: parsed.CLOUDINARY_API_SECRET,
      isConfigured: [
        parsed.CLOUDINARY_CLOUD_NAME,
        parsed.CLOUDINARY_API_KEY,
        parsed.CLOUDINARY_API_SECRET,
      ].every(isConfiguredCredential),
    }),
    adminSeed: Object.freeze({
      email: parsed.ADMIN_EMAIL,
      password: parsed.ADMIN_PASSWORD,
    }),
    cityBbox: parsed.CITY_BBOX,
    paths: Object.freeze({
      serverRoot: SERVER_ROOT,
      workspaceRoot: WORKSPACE_ROOT,
      clientRoot: path.join(WORKSPACE_ROOT, 'client'),
    }),
  });
}

export const env = parseEnv(process.env);
