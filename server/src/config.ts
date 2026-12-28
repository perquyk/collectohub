import path from 'node:path';
import fs from 'node:fs';

export const PORT = Number(process.env.PORT || 3000);
export const HOST = process.env.HOST || '0.0.0.0';
export const DATA_DIR = path.resolve(process.env.DATA_DIR || './data');
export const DB_PATH = path.join(DATA_DIR, 'collectohub.db');
export const COVERS_DIR = path.join(DATA_DIR, 'covers');
export const SESSION_COOKIE_NAME = 'collectohub_session';
export const SESSION_TTL_DAYS = Number(process.env.SESSION_TTL_DAYS || 30);

// Allow HTTP cookies on LAN / Proxmox LXC without reverse proxy unless explicitly forced
export const COOKIE_SECURE = process.env.COOKIE_SECURE === 'true';

export function ensureDataDirectories(): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(COVERS_DIR, { recursive: true });
}
