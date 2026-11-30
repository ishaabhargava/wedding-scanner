import fs from 'fs';
import path from 'path';
import { config } from '../config/env.js';
import { encrypt, decrypt } from '../utils/encryption.js';

export interface OAuthTokensData {
  accessToken?: string;
  refreshTokenEncrypted?: string;
  expiryDate?: number;
  tokenType?: string;
  connectedEmail?: string;
  connectedName?: string;
  connectedAt?: string;
  destinationFolderId?: string;
  destinationFolderName?: string;
}

export interface WeddingSettings {
  coupleNames: string;
  weddingDate: string;
  heading: string;
  subtitle: string;
  maxPhotosPerSession: number;
  websiteUrl: string;
  updatedAt: string;
}

export interface UploadRecord {
  id: string;
  originalName: string;
  savedName: string;
  driveFileId: string;
  driveViewLink?: string;
  size: number;
  mimeType: string;
  uploadedAt: string;
  status: 'success' | 'failed';
  error?: string;
}

export interface FailureRecord {
  id: string;
  originalName: string;
  size: number;
  failedAt: string;
  reason: string;
}

export interface AppData {
  tokens: OAuthTokensData;
  settings: WeddingSettings;
  uploads: UploadRecord[];
  failures: FailureRecord[];
}

const DEFAULT_SETTINGS: WeddingSettings = {
  coupleNames: 'Niks & Sheku',
  weddingDate: 'December 2, 2026',
  heading: 'Every Moment Deserves to Be Remembered',
  subtitle: 'Share your favourite moments from our special day.',
  maxPhotosPerSession: config.upload.maxFiles,
  websiteUrl: config.frontendUrl,
  updatedAt: new Date().toISOString(),
};

class StorageService {
  private filePath: string;
  private data: AppData;
  private runtimeFolderIdOverride?: string;
  private runtimeFolderNameOverride?: string;

  constructor() {
    const dir = config.dataDir;
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    this.filePath = path.join(dir, 'app-data.json');
    this.data = this.loadData();
  }

  private loadData(): AppData {
    try {
      if (fs.existsSync(this.filePath)) {
        const raw = fs.readFileSync(this.filePath, 'utf-8');
        const parsed = JSON.parse(raw);
        return {
          tokens: parsed.tokens || {},
          settings: { ...DEFAULT_SETTINGS, ...(parsed.settings || {}) },
          uploads: parsed.uploads || [],
          failures: parsed.failures || [],
        };
      }
    } catch (err) {
      console.error('Error reading app-data.json, initializing fresh data:', err);
    }

    const initialData: AppData = {
      tokens: {},
      settings: DEFAULT_SETTINGS,
      uploads: [],
      failures: [],
    };
    this.saveData(initialData);
    return initialData;
  }

  private saveData(data: AppData = this.data): void {
    try {
      fs.writeFileSync(this.filePath, JSON.stringify(data, null, 2), 'utf-8');
    } catch (err) {
      console.error('Failed to write app-data.json:', err);
    }
  }

  // --- OAuth Tokens Management ---

  public getTokens(): {
    accessToken?: string;
    refreshToken?: string;
    expiryDate?: number;
    connectedEmail?: string;
    connectedName?: string;
    connectedAt?: string;
    destinationFolderId?: string;
    destinationFolderName?: string;
  } {
    const raw = this.data.tokens;
    const decryptedRefresh = raw.refreshTokenEncrypted ? decrypt(raw.refreshTokenEncrypted) : undefined;
    const refreshToken = decryptedRefresh || config.google.refreshToken || undefined;
    const isAccessTokenExpired = Boolean(raw.expiryDate && raw.expiryDate <= Date.now());
    const accessToken = !refreshToken && isAccessTokenExpired ? undefined : raw.accessToken;

    // Priority: explicit runtime folder change in Admin UI > GOOGLE_DRIVE_FOLDER_ID env var > saved disk folder ID
    const envFolderId = config.google.defaultFolderId || undefined;
    const destinationFolderId = this.runtimeFolderIdOverride || envFolderId || raw.destinationFolderId || undefined;

    let destinationFolderName: string;
    if (this.runtimeFolderIdOverride && destinationFolderId === this.runtimeFolderIdOverride) {
      destinationFolderName = this.runtimeFolderNameOverride || 'Wedding Photos';
    } else if (raw.destinationFolderId && destinationFolderId === raw.destinationFolderId && raw.destinationFolderName) {
      destinationFolderName = raw.destinationFolderName;
    } else if (envFolderId && destinationFolderId === envFolderId) {
      destinationFolderName = 'Configured Google Drive Folder';
    } else {
      destinationFolderName = raw.destinationFolderName || 'Niks & Sheku - Wedding Photos';
    }

    return {
      accessToken,
      refreshToken,
      expiryDate: raw.expiryDate,
      connectedEmail: raw.connectedEmail || (config.google.refreshToken ? 'Connected via Render Environment' : undefined),
      connectedName: raw.connectedName,
      connectedAt: raw.connectedAt,
      destinationFolderId,
      destinationFolderName,
    };
  }

  public saveTokens(tokens: {
    accessToken?: string;
    refreshToken?: string;
    expiryDate?: number;
    connectedEmail?: string;
    connectedName?: string;
    destinationFolderId?: string;
    destinationFolderName?: string;
  }): void {
    // Preserve existing refresh token if Google didn't return a new one on re-auth
    let refreshTokenEncrypted = this.data.tokens.refreshTokenEncrypted;
    if (tokens.refreshToken) {
      refreshTokenEncrypted = encrypt(tokens.refreshToken);
    }

    this.data.tokens = {
      ...this.data.tokens,
      accessToken: tokens.accessToken ?? this.data.tokens.accessToken,
      refreshTokenEncrypted,
      expiryDate: tokens.expiryDate ?? this.data.tokens.expiryDate,
      connectedEmail: tokens.connectedEmail ?? this.data.tokens.connectedEmail,
      connectedName: tokens.connectedName ?? this.data.tokens.connectedName,
      connectedAt: this.data.tokens.connectedAt || new Date().toISOString(),
      destinationFolderId: tokens.destinationFolderId ?? this.data.tokens.destinationFolderId,
      destinationFolderName: tokens.destinationFolderName ?? this.data.tokens.destinationFolderName,
    };
    this.saveData();
  }

  public setDestinationFolder(folderId: string, folderName?: string): void {
    this.runtimeFolderIdOverride = folderId;
    this.runtimeFolderNameOverride = folderName;
    this.data.tokens.destinationFolderId = folderId;
    if (folderName) {
      this.data.tokens.destinationFolderName = folderName;
    }
    this.saveData();
  }

  public clearTokens(): void {
    this.runtimeFolderIdOverride = undefined;
    this.runtimeFolderNameOverride = undefined;
    this.data.tokens = {};
    this.saveData();
  }

  public isDriveConnected(): boolean {
    const tokens = this.getTokens();
    const hasValidAccessToken = Boolean(
      tokens.accessToken && (!tokens.expiryDate || tokens.expiryDate > Date.now())
    );
    return Boolean(tokens.refreshToken || hasValidAccessToken);
  }

  // --- Wedding Settings ---

  public getSettings(): WeddingSettings {
    const s = { ...this.data.settings };
    if (!s.websiteUrl || (s.websiteUrl.includes('wedding-photos') && s.websiteUrl.includes('.vercel.app'))) {
      s.websiteUrl = 'https://wedding-photos-7pvt.vercel.app';
    }
    return s;
  }

  public updateSettings(partial: Partial<WeddingSettings>): WeddingSettings {
    this.data.settings = {
      ...this.data.settings,
      ...partial,
      updatedAt: new Date().toISOString(),
    };
    this.saveData();
    return this.getSettings();
  }

  // --- Upload Records & Analytics ---

  public recordUploadSuccess(record: Omit<UploadRecord, 'id' | 'uploadedAt' | 'status'>): UploadRecord {
    const fullRecord: UploadRecord = {
      ...record,
      id: `up_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      uploadedAt: new Date().toISOString(),
      status: 'success',
    };
    // Keep last 500 records to prevent infinite file growth
    this.data.uploads.unshift(fullRecord);
    if (this.data.uploads.length > 500) {
      this.data.uploads = this.data.uploads.slice(0, 500);
    }
    this.saveData();
    return fullRecord;
  }

  public recordUploadFailure(originalName: string, size: number, reason: string): FailureRecord {
    const failure: FailureRecord = {
      id: `fail_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      originalName,
      size,
      failedAt: new Date().toISOString(),
      reason,
    };
    this.data.failures.unshift(failure);
    if (this.data.failures.length > 200) {
      this.data.failures = this.data.failures.slice(0, 200);
    }
    this.saveData();
    return failure;
  }

  public getStats() {
    const tokens = this.getTokens();
    return {
      totalPhotosUploaded: this.data.uploads.length,
      recentUploads: this.data.uploads.slice(0, 50),
      totalFailures: this.data.failures.length,
      recentFailures: this.data.failures.slice(0, 50),
      isDriveConnected: this.isDriveConnected(),
      connectedEmail: tokens.connectedEmail,
      destinationFolderId: tokens.destinationFolderId,
      destinationFolderName: tokens.destinationFolderName,
      refreshToken: tokens.refreshToken,
    };
  }
}

export const storageService = new StorageService();
