import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { NextFunction, Request, Response } from 'express';
import { getDb } from './store.ts';
import type { AccountStatus, UserRole } from '../src/types.ts';

export const SESSION_TTL_HOURS = 24;
export const SESSION_TTL_SECONDS = SESSION_TTL_HOURS * 3600;
export const SESSION_TTL_MS = SESSION_TTL_SECONDS * 1000;

export const USER_SESSION_COOKIE = 'kr_user_session';
export const ADMIN_SESSION_COOKIE = 'kr_admin_session';

const SESSION_SECRET_PATH = path.resolve(process.cwd(), 'data', '.session-secret');
let cachedDiskKey: Buffer | null = null;

function getSigningKey(): Buffer {
  const envSecret = process.env.SESSION_SECRET;
  if (envSecret && envSecret.trim().length >= 16) {
    return crypto.createHash('sha256').update(envSecret.trim()).digest();
  }
  if (cachedDiskKey) {
    return cachedDiskKey;
  }

  try {
    const dir = path.dirname(SESSION_SECRET_PATH);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    if (fs.existsSync(SESSION_SECRET_PATH)) {
      const existing = fs.readFileSync(SESSION_SECRET_PATH, 'utf-8').trim();
      if (existing.length >= 32) {
        cachedDiskKey = crypto.createHash('sha256').update(existing).digest();
        return cachedDiskKey;
      }
    }
    const generated = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(SESSION_SECRET_PATH, generated, { mode: 0o600 });
    cachedDiskKey = crypto.createHash('sha256').update(generated).digest();
    return cachedDiskKey;
  } catch {
    cachedDiskKey = crypto.randomBytes(32);
    return cachedDiskKey;
  }
}

export interface TokenPayload {
  sub: string;
  role: UserRole;
  status: AccountStatus;
  name: string;
  email: string;
  authorId?: string;
  exp: number;
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = await new Promise<Buffer>((resolve, reject) => {
    crypto.scrypt(password, salt, 64, (err, key) => {
      if (err) reject(err);
      else resolve(key);
    });
  });
  return `${salt}:${derived.toString('hex')}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  const expected = Buffer.from(expectedHex, 'hex');
  const derived = await new Promise<Buffer>((resolve, reject) => {
    crypto.scrypt(password, salt, 64, (err, key) => {
      if (err) reject(err);
      else resolve(key);
    });
  });
  if (expected.length !== derived.length) return false;
  return crypto.timingSafeEqual(expected, derived);
}

export function signToken(
  payload: Omit<TokenPayload, 'exp'>,
  ttlHours = SESSION_TTL_HOURS
): string {
  const fullPayload: TokenPayload = {
    ...payload,
    exp: Date.now() + ttlHours * 3600 * 1000,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload), 'utf-8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningKey())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyToken(token: string): TokenPayload | null {
  if (!token || !token.includes('.')) return null;
  const [encoded, sig] = token.split('.');
  if (!encoded || !sig) return null;
  const expectedSig = crypto
    .createHmac('sha256', getSigningKey())
    .update(encoded)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf-8')
    ) as TokenPayload;
    if (!parsed.exp || parsed.exp < Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function parseCookies(req: Request): Record<string, string> {
  const raw = req.headers.cookie;
  if (!raw) return {};
  const out: Record<string, string> = {};
  for (const part of raw.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

function isHttpsRequest(req: Request): boolean {
  const forwarded = String(req.headers['x-forwarded-proto'] || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  return Boolean(req.secure || forwarded === 'https');
}

export function setSessionCookie(
  req: Request,
  res: Response,
  scope: 'user' | 'admin',
  token: string
): void {
  const name = scope === 'admin' ? ADMIN_SESSION_COOKIE : USER_SESSION_COOKIE;
  const attrs = [`Max-Age=${SESSION_TTL_SECONDS}`, 'Path=/', 'HttpOnly'];
  if (isHttpsRequest(req)) {
    attrs.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    attrs.push('SameSite=Lax');
  }
  res.append('Set-Cookie', `${name}=${encodeURIComponent(token)}; ${attrs.join('; ')}`);
}

export function clearSessionCookie(
  req: Request,
  res: Response,
  scope: 'user' | 'admin'
): void {
  const name = scope === 'admin' ? ADMIN_SESSION_COOKIE : USER_SESSION_COOKIE;
  const attrs = [
    'Max-Age=0',
    'Expires=Thu, 01 Jan 1970 00:00:00 GMT',
    'Path=/',
    'HttpOnly',
  ];
  if (isHttpsRequest(req)) {
    attrs.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    attrs.push('SameSite=Lax');
  }
  res.append('Set-Cookie', `${name}=; ${attrs.join('; ')}`);
}

export function hasSessionCookies(req: Request): boolean {
  const cookies = parseCookies(req);
  return Boolean(cookies[USER_SESSION_COOKIE] || cookies[ADMIN_SESSION_COOKIE]);
}

export function hasValidCsrfProtection(req: Request): boolean {
  const xrw = String(req.headers['x-requested-with'] || '').trim().toLowerCase();
  const hasCustomHeader = xrw === 'xmlhttprequest' || xrw === 'fetch';

  const origin = String(req.headers.origin || '').trim();
  if (origin && origin !== 'null') {
    try {
      const originHost = new URL(origin).host.toLowerCase();
      const allowedHosts = new Set<string>();
      const forwardedHost = String(req.headers['x-forwarded-host'] || '')
        .split(',')[0]
        .trim()
        .toLowerCase();
      const host = String(req.headers.host || '').trim().toLowerCase();
      if (forwardedHost) allowedHosts.add(forwardedHost);
      if (host) allowedHosts.add(host);
      if (process.env.APP_URL) {
        try {
          allowedHosts.add(new URL(process.env.APP_URL).host.toLowerCase());
        } catch {
          // ignore malformed APP_URL
        }
      }
      return allowedHosts.has(originHost);
    } catch {
      return false;
    }
  }

  return hasCustomHeader;
}

function hydrateVerifiedPayload(payload: TokenPayload | null): TokenPayload | null {
  if (!payload) return null;
  if (payload.role !== 'admin') {
    const db = getDb();
    const user = db.users.find((u) => u.id === payload.sub);
    if (!user) return null;
    return {
      ...payload,
      status: user.status,
      authorId: user.authorId,
      name: user.name,
    };
  }
  return payload;
}

export function extractUserCookiePayload(req: Request): TokenPayload | null {
  const cookies = parseCookies(req);
  const raw = cookies[USER_SESSION_COOKIE];
  if (!raw) return null;
  const payload = hydrateVerifiedPayload(verifyToken(raw));
  if (!payload || payload.role === 'admin') return null;
  return payload;
}

export function extractAdminCookiePayload(req: Request): TokenPayload | null {
  const cookies = parseCookies(req);
  const raw = cookies[ADMIN_SESSION_COOKIE];
  if (!raw) return null;
  const payload = hydrateVerifiedPayload(verifyToken(raw));
  if (!payload || payload.role !== 'admin') return null;
  return payload;
}

export function extractBearerPayload(
  req: Request,
  explicitScope?: 'user' | 'admin' | 'any'
): TokenPayload | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    const payload = hydrateVerifiedPayload(verifyToken(token));
    if (payload) {
      if (explicitScope === 'admin' && payload.role !== 'admin') return null;
      return payload;
    }
  }

  const headerScopeRaw = String(req.headers['x-auth-scope'] || '')
    .trim()
    .toLowerCase();
  const inferredScope: 'user' | 'admin' | 'any' =
    explicitScope ||
    (headerScopeRaw === 'admin' || headerScopeRaw === 'user' || headerScopeRaw === 'any'
      ? headerScopeRaw
      : req.path.startsWith('/admin') ||
          req.path.startsWith('/dashboard') ||
          req.path.startsWith('/scraper')
        ? 'admin'
        : 'user');

  if (inferredScope === 'admin') {
    return extractAdminCookiePayload(req);
  }
  if (inferredScope === 'any') {
    return extractUserCookiePayload(req) || extractAdminCookiePayload(req);
  }
  return extractUserCookiePayload(req);
}

export interface AuthenticatedRequest extends Request {
  auth?: TokenPayload;
}

export function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  const payload = extractBearerPayload(req);
  if (!payload) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  req.auth = payload;
  next();
}

export function requireAdmin(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  const payload = extractBearerPayload(req, 'admin');
  if (!payload || payload.role !== 'admin') {
    res.status(403).json({ error: 'Administrator access required.' });
    return;
  }
  req.auth = payload;
  next();
}

export function requireApprovedAuthorOrAdmin(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  const headerScope = String(req.headers['x-auth-scope'] || '')
    .trim()
    .toLowerCase();
  const payload = extractBearerPayload(
    req,
    headerScope === 'admin' || headerScope === 'user' ? headerScope : 'any'
  );
  if (!payload) {
    res.status(401).json({ error: 'Sign in required to publish or manage chapters.' });
    return;
  }
  if (payload.role === 'admin') {
    req.auth = payload;
    next();
    return;
  }
  if (payload.role === 'author' && payload.status === 'active') {
    req.auth = payload;
    next();
    return;
  }
  if (payload.role === 'author' && payload.status === 'pending') {
    res.status(403).json({
      error: 'Your author account is awaiting administrator approval.',
    });
    return;
  }
  res.status(403).json({ error: 'Approved author or administrator role required.' });
}
