import dotenv from 'dotenv';
import path from 'path';
import crypto from 'crypto';

import fs from 'fs';

// Load .env from server directory or project root
dotenv.config({ path: path.resolve(process.cwd(), '.env') });
dotenv.config({ path: path.resolve(process.cwd(), '../.env') });

function cleanEnv(val: string | undefined, defaultVal = ''): string {
  if (!val) return defaultVal;
  let cleaned = String(val).trim();
  // Strip outer quotes if any
  if (
    (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
    (cleaned.startsWith("'") && cleaned.endsWith("'"))
  ) {
    cleaned = cleaned.slice(1, -1).trim();
  }
  // If the variable was accidentally pasted with tab separation (e.g. "KEY\tVALUE")
  if (cleaned.includes('\t')) {
    cleaned = cleaned.split('\t').pop()!.trim();
  }
  // If the variable was accidentally pasted with key name prefix e.g. "GOOGLE_CLIENT_ID 336687..."
  if (cleaned.includes(' ') && !cleaned.includes('://')) {
    cleaned = cleaned.split(/\s+/).pop()!.trim();
  }
  return cleaned;
}

export const config = {
  port: parseInt(cleanEnv(process.env.PORT, '5001'), 10),
  nodeEnv: cleanEnv(process.env.NODE_ENV, 'development'),
  isProduction: cleanEnv(process.env.NODE_ENV, 'development') === 'production',
  frontendUrl: (() => {
    let url = cleanEnv(process.env.FRONTEND_URL, 'http://localhost:3000');
    if (url.includes('wedding-photos') && url.includes('vercel.app')) {
      url = 'https://wedding-photos-7pvt.vercel.app';
    }
    return url;
  })(),

  // Google OAuth
  google: {
    clientId: cleanEnv(process.env.GOOGLE_CLIENT_ID, ''),
    clientSecret: cleanEnv(process.env.GOOGLE_CLIENT_SECRET, ''),
    redirectUri: cleanEnv(
      process.env.GOOGLE_REDIRECT_URI,
      'http://localhost:5001/api/auth/google/callback'
    ),
    refreshToken: cleanEnv(process.env.GOOGLE_REFRESH_TOKEN, ''),
    defaultFolderId: cleanEnv(process.env.GOOGLE_DRIVE_FOLDER_ID, ''),
    // Use full drive scope when a custom GOOGLE_DRIVE_FOLDER_ID is configured (so manually created folders are accessible),
    // or when GOOGLE_DRIVE_SCOPE=drive. Otherwise default to least-privilege drive.file unless overridden.
    scopes: [
      (() => {
        const explicitScope = cleanEnv(process.env.GOOGLE_DRIVE_SCOPE, '');
        if (explicitScope === 'drive.file') return 'https://www.googleapis.com/auth/drive.file';
        if (explicitScope === 'drive' || cleanEnv(process.env.GOOGLE_DRIVE_FOLDER_ID, '')) {
          return 'https://www.googleapis.com/auth/drive';
        }
        return 'https://www.googleapis.com/auth/drive.file';
      })(),
      'https://www.googleapis.com/auth/userinfo.email',
      'https://www.googleapis.com/auth/userinfo.profile',
    ],
  },

  // Security & Admin
  admin: {
    password: cleanEnv(process.env.ADMIN_PASSWORD, 'wedding2025'),
    jwtSecret: cleanEnv(process.env.JWT_SECRET, 'wedding-photo-sharing-secret-key-2025'),
    jwtExpiresIn: '7d',
  },

  // Encryption key for tokens (derived or fallback deterministic for dev)
  encryptionKey: cleanEnv(process.env.ENCRYPTION_KEY, 'wedding-secure-key-32-chars-long!'),

  // Upload limits
  upload: {
    maxFiles: parseInt(cleanEnv(process.env.MAX_FILES_PER_UPLOAD, '30'), 10),
    maxFileSizeMb: parseInt(cleanEnv(process.env.MAX_FILE_SIZE_MB, '70'), 10),
    allowedMimeTypes: [
      'image/jpeg',
      'image/jpg',
      'image/png',
      'image/heic',
      'image/heif',
      'image/webp',
    ],
  },

  // Storage directory
  dataDir: process.env.DATA_DIR || (
    fs.existsSync(path.resolve(process.cwd(), 'server/data'))
      ? path.resolve(process.cwd(), 'server/data')
      : path.resolve(process.cwd(), 'data')
  ),
};
