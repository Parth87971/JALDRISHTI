import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { sendSuccess } from '../utils/response.js';
import { AppError } from '../utils/AppError.js';
import { env } from '../config/env.js';
import {
  ALLOWED_IMAGE_FORMATS,
  CLOUDINARY_ISSUE_FOLDER,
  MAX_IMAGE_SIZE_BYTES,
} from '../utils/imageUploadConstraints.js';
import crypto from 'node:crypto';

export const uploadRouter = Router();

/**
 * GET /api/v1/uploads/signature
 * Returns a signed upload signature for direct-to-Cloudinary upload.
 * Never exposes cloud secret to the client.
 */
uploadRouter.get(
  '/signature',
  requireAuth,
  asyncHandler(async (_req, res) => {
    if (!env.cloudinary.isConfigured) {
      throw new AppError(
        503,
        'SERVICE_UNAVAILABLE',
        'Image uploads are not configured. Please set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET.'
      );
    }

    const timestamp = Math.round(Date.now() / 1000);
    const folder = CLOUDINARY_ISSUE_FOLDER;
    const eager = 'w_800,h_600,c_limit,q_auto,f_auto';
    const allowedFormats = ALLOWED_IMAGE_FORMATS.join(',');
    const params = {
      allowed_formats: allowedFormats,
      eager,
      folder,
      timestamp,
    };
    const toSign = `${Object.keys(params)
      .sort()
      .map((key) => `${key}=${params[key]}`)
      .join('&')}${env.cloudinary.apiSecret}`;
    const signature = crypto.createHash('sha256').update(toSign).digest('hex');

    return sendSuccess(res, {
      signature,
      timestamp,
      cloudName: env.cloudinary.cloudName,
      apiKey: env.cloudinary.apiKey,
      folder,
      eager,
      allowedFormats,
      maxFileSize: MAX_IMAGE_SIZE_BYTES,
    });
  })
);
