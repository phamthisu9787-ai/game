import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

export interface DbUser {
  id: string;
  username: string;
  usernameLower: string;
  passwordHash: string;
  createdAt: number;
  friends: string[];
  incomingRequests: string[];
  outgoingRequests: string[];
}

export interface DbSession {
  tokenHash: string;
  userId: string;
  createdAt: number;
  expiresAt: number;
}

export interface DbGiftCode {
  code: string;
  coins: number;
  unlockCharacters: string[];
  unlockAccessories: string[];
  maxUses: number;
  usedCount: number;
  createdAt: number;
}

export interface DbEventsState {
  x2CoinBoost: boolean;
  updatedAt: number;
}

interface DbFile {
  version: 1;
  users: DbUser[];
  sessions: DbSession[];
  giftCodes?: DbGiftCode[];
  events?: DbEventsState;
}

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const SAVE_DEBOUNCE_MS = 400;
const MAX_SESSIONS_PER_USER = 10;

let dbState: DbFile = {
  version: 1,
  users: [],
  sessions: [],
  giftCodes: [],
  events: { x2CoinBoost: false, updatedAt: 0 },
};

const usersById = new Map<string, DbUser>();
const usersByLower = new Map<string, DbUser>();
const sessionsByHash = new Map<string, DbSession>();
const giftCodesByCode = new Map<string, DbGiftCode>();

let saveTimer: ReturnType<typeof setTimeout> | null = null;
let dirty = false;
let shutdownHooked = false;

function getDataDir(): string {
  const raw = process.env.DATA_DIR?.trim();
  if (raw) {
    return path.resolve(raw);
  }
  return path.resolve(process.cwd(), 'data');
}

function getDbPath(): string {
  return path.join(getDataDir(), 'db.json');
}

function rebuildIndexes(): void {
  usersById.clear();
  usersByLower.clear();
  sessionsByHash.clear();
  giftCodesByCode.clear();

  const now = Date.now();
  const validUserIds = new Set<string>();

  const cleanUsers: DbUser[] = [];
  for (const rawUser of dbState.users) {
    if (
      !rawUser ||
      typeof rawUser.id !== 'string' ||
      typeof rawUser.username !== 'string' ||
      typeof rawUser.passwordHash !== 'string'
    ) {
      continue;
    }
    const lower = rawUser.username.toLowerCase();
    if (usersById.has(rawUser.id) || usersByLower.has(lower)) {
      continue;
    }
    const user: DbUser = {
      id: rawUser.id,
      username: rawUser.username,
      usernameLower: lower,
      passwordHash: rawUser.passwordHash,
      createdAt: Number.isFinite(rawUser.createdAt) ? rawUser.createdAt : now,
      friends: Array.isArray(rawUser.friends)
        ? Array.from(new Set(rawUser.friends.filter((x): x is string => typeof x === 'string')))
        : [],
      incomingRequests: Array.isArray(rawUser.incomingRequests)
        ? Array.from(
            new Set(rawUser.incomingRequests.filter((x): x is string => typeof x === 'string'))
          )
        : [],
      outgoingRequests: Array.isArray(rawUser.outgoingRequests)
        ? Array.from(
            new Set(rawUser.outgoingRequests.filter((x): x is string => typeof x === 'string'))
          )
        : [],
    };
    cleanUsers.push(user);
    usersById.set(user.id, user);
    usersByLower.set(user.usernameLower, user);
    validUserIds.add(user.id);
  }

  const cleanSessions: DbSession[] = [];
  for (const rawSess of dbState.sessions) {
    if (
      !rawSess ||
      typeof rawSess.tokenHash !== 'string' ||
      typeof rawSess.userId !== 'string' ||
      !validUserIds.has(rawSess.userId)
    ) {
      continue;
    }
    if (!Number.isFinite(rawSess.expiresAt) || rawSess.expiresAt <= now) {
      continue;
    }
    const sess: DbSession = {
      tokenHash: rawSess.tokenHash,
      userId: rawSess.userId,
      createdAt: Number.isFinite(rawSess.createdAt) ? rawSess.createdAt : now,
      expiresAt: rawSess.expiresAt,
    };
    cleanSessions.push(sess);
    sessionsByHash.set(sess.tokenHash, sess);
  }

  const cleanGiftCodes: DbGiftCode[] = [];
  for (const rawGift of dbState.giftCodes || []) {
    if (!rawGift || typeof rawGift.code !== 'string') continue;
    const code = rawGift.code.trim().toUpperCase();
    if (!code || giftCodesByCode.has(code)) continue;
    const coins = Number.isFinite(rawGift.coins)
      ? Math.max(0, Math.min(1000000, Math.floor(rawGift.coins)))
      : 0;
    const unlockCharacters = Array.isArray(rawGift.unlockCharacters)
      ? Array.from(
          new Set(rawGift.unlockCharacters.filter((x): x is string => typeof x === 'string'))
        )
      : [];
    const unlockAccessories = Array.isArray(rawGift.unlockAccessories)
      ? Array.from(
          new Set(rawGift.unlockAccessories.filter((x): x is string => typeof x === 'string'))
        )
      : [];
    const maxUses = Number.isFinite(rawGift.maxUses)
      ? Math.max(0, Math.min(100000, Math.floor(rawGift.maxUses)))
      : 0;
    const usedCount = Number.isFinite(rawGift.usedCount)
      ? Math.max(0, Math.floor(rawGift.usedCount))
      : 0;

    const entry: DbGiftCode = {
      code,
      coins,
      unlockCharacters,
      unlockAccessories,
      maxUses,
      usedCount,
      createdAt: Number.isFinite(rawGift.createdAt) ? rawGift.createdAt : now,
    };
    cleanGiftCodes.push(entry);
    giftCodesByCode.set(code, entry);
  }

  const cleanEvents: DbEventsState = {
    x2CoinBoost: Boolean(dbState.events?.x2CoinBoost),
    updatedAt: Number.isFinite(dbState.events?.updatedAt) ? Number(dbState.events?.updatedAt) : 0,
  };

  dbState = {
    version: 1,
    users: cleanUsers,
    sessions: cleanSessions,
    giftCodes: cleanGiftCodes,
    events: cleanEvents,
  };
}

export function flushDbSync(): void {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  if (!dirty) return;

  const dataDir = getDataDir();
  const dbPath = getDbPath();
  const tmpPath = `${dbPath}.tmp`;

  try {
    fs.mkdirSync(dataDir, { recursive: true });
    const serialized = JSON.stringify(dbState, null, 2);
    fs.writeFileSync(tmpPath, serialized, 'utf8');
    fs.renameSync(tmpPath, dbPath);
    dirty = false;
  } catch (err) {
    console.error('Failed to write db.json:', err);
  }
}

export function scheduleSave(): void {
  dirty = true;
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    flushDbSync();
  }, SAVE_DEBOUNCE_MS);
}

export function loadDb(): void {
  const dataDir = getDataDir();
  const dbPath = getDbPath();
  fs.mkdirSync(dataDir, { recursive: true });

  if (fs.existsSync(dbPath)) {
    try {
      const raw = fs.readFileSync(dbPath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<DbFile>;
      dbState = {
        version: 1,
        users: Array.isArray(parsed.users) ? parsed.users : [],
        sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
        giftCodes: Array.isArray(parsed.giftCodes) ? parsed.giftCodes : [],
        events:
          parsed.events && typeof parsed.events === 'object'
            ? parsed.events
            : { x2CoinBoost: false, updatedAt: 0 },
      };
    } catch (err) {
      console.error('Could not parse db.json, initializing fresh store:', err);
      dbState = {
        version: 1,
        users: [],
        sessions: [],
        giftCodes: [],
        events: { x2CoinBoost: false, updatedAt: 0 },
      };
    }
  } else {
    dbState = {
      version: 1,
      users: [],
      sessions: [],
      giftCodes: [],
      events: { x2CoinBoost: false, updatedAt: 0 },
    };
    dirty = true;
  }

  rebuildIndexes();
  if (dirty) {
    flushDbSync();
  }

  if (!shutdownHooked) {
    shutdownHooked = true;
    const handleExit = (signal: string) => {
      flushDbSync();
      process.exit(signal === 'SIGINT' ? 130 : 0);
    };
    process.once('SIGINT', () => handleExit('SIGINT'));
    process.once('SIGTERM', () => handleExit('SIGTERM'));
  }
}

export function hashPassword(password: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16).toString('hex');
    crypto.scrypt(password, salt, 64, (err, derivedKey) => {
      if (err) {
        reject(err);
        return;
      }
      resolve(`${salt}:${derivedKey.toString('hex')}`);
    });
  });
}

export function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  return new Promise((resolve) => {
    const parts = storedHash.split(':');
    if (parts.length !== 2) {
      resolve(false);
      return;
    }
    const [salt, expectedHex] = parts;
    if (!salt || !expectedHex) {
      resolve(false);
      return;
    }
    const expectedBuf = Buffer.from(expectedHex, 'hex');
    crypto.scrypt(password, salt, 64, (err, derivedKey) => {
      if (err || derivedKey.length !== expectedBuf.length) {
        resolve(false);
        return;
      }
      try {
        resolve(crypto.timingSafeEqual(derivedKey, expectedBuf));
      } catch {
        resolve(false);
      }
    });
  });
}

export function hashSessionToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function getAccountCount(): number {
  return usersById.size;
}

export function getUserById(userId: string): DbUser | null {
  return usersById.get(userId) || null;
}

export function getUserByUsername(username: string): DbUser | null {
  return usersByLower.get(username.toLowerCase()) || null;
}

export async function createUser(username: string, password: string): Promise<DbUser> {
  const passwordHash = await hashPassword(password);
  const now = Date.now();
  const user: DbUser = {
    id: crypto.randomUUID(),
    username,
    usernameLower: username.toLowerCase(),
    passwordHash,
    createdAt: now,
    friends: [],
    incomingRequests: [],
    outgoingRequests: [],
  };
  dbState.users.push(user);
  usersById.set(user.id, user);
  usersByLower.set(user.usernameLower, user);
  scheduleSave();
  return user;
}

export function createSession(userId: string): { rawToken: string; session: DbSession } {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashSessionToken(rawToken);
  const now = Date.now();
  const session: DbSession = {
    tokenHash,
    userId,
    createdAt: now,
    expiresAt: now + SESSION_TTL_MS,
  };

  // Prune expired sessions and cap active sessions per user
  dbState.sessions = dbState.sessions.filter((s) => s.expiresAt > now);
  const userSessions = dbState.sessions.filter((s) => s.userId === userId);
  if (userSessions.length >= MAX_SESSIONS_PER_USER) {
    userSessions.sort((a, b) => a.createdAt - b.createdAt);
    const toRemove = new Set(
      userSessions
        .slice(0, userSessions.length - MAX_SESSIONS_PER_USER + 1)
        .map((s) => s.tokenHash)
    );
    dbState.sessions = dbState.sessions.filter((s) => !toRemove.has(s.tokenHash));
    for (const h of toRemove) {
      sessionsByHash.delete(h);
    }
  }

  dbState.sessions.push(session);
  sessionsByHash.set(tokenHash, session);
  scheduleSave();
  return { rawToken, session };
}

export function findSessionByToken(
  rawToken: string
): { session: DbSession; user: DbUser } | null {
  if (!rawToken || typeof rawToken !== 'string') return null;
  const tokenHash = hashSessionToken(rawToken);
  const session = sessionsByHash.get(tokenHash);
  if (!session) return null;

  const now = Date.now();
  if (session.expiresAt <= now) {
    sessionsByHash.delete(tokenHash);
    dbState.sessions = dbState.sessions.filter((s) => s.tokenHash !== tokenHash);
    scheduleSave();
    return null;
  }

  const user = usersById.get(session.userId);
  if (!user) {
    sessionsByHash.delete(tokenHash);
    dbState.sessions = dbState.sessions.filter((s) => s.tokenHash !== tokenHash);
    scheduleSave();
    return null;
  }

  return { session, user };
}

export function deleteSessionByToken(rawToken: string): boolean {
  if (!rawToken || typeof rawToken !== 'string') return false;
  const tokenHash = hashSessionToken(rawToken);
  if (!sessionsByHash.has(tokenHash)) return false;
  sessionsByHash.delete(tokenHash);
  dbState.sessions = dbState.sessions.filter((s) => s.tokenHash !== tokenHash);
  scheduleSave();
  return true;
}

export function getAllUsers(): DbUser[] {
  return [...dbState.users].sort((a, b) => b.createdAt - a.createdAt);
}

export function getEventsState(): DbEventsState {
  if (!dbState.events) {
    dbState.events = { x2CoinBoost: false, updatedAt: 0 };
  }
  return { ...dbState.events };
}

export function setX2CoinBoost(enabled: boolean): DbEventsState {
  dbState.events = {
    x2CoinBoost: Boolean(enabled),
    updatedAt: Date.now(),
  };
  scheduleSave();
  return { ...dbState.events };
}

export function getAllGiftCodes(): DbGiftCode[] {
  const list = dbState.giftCodes || [];
  return [...list]
    .map((g) => ({
      ...g,
      unlockCharacters: [...g.unlockCharacters],
      unlockAccessories: [...g.unlockAccessories],
    }))
    .sort((a, b) => b.createdAt - a.createdAt);
}

export function getGiftCode(rawCode: string): DbGiftCode | null {
  if (!rawCode || typeof rawCode !== 'string') return null;
  const found = giftCodesByCode.get(rawCode.trim().toUpperCase());
  if (!found) return null;
  return {
    ...found,
    unlockCharacters: [...found.unlockCharacters],
    unlockAccessories: [...found.unlockAccessories],
  };
}

export function upsertGiftCode(input: {
  code: string;
  coins: number;
  unlockCharacters: string[];
  unlockAccessories: string[];
  maxUses: number;
}): DbGiftCode {
  const code = input.code.trim().toUpperCase();
  const existing = giftCodesByCode.get(code);
  const entry: DbGiftCode = {
    code,
    coins: Math.max(0, Math.min(1000000, Math.floor(input.coins))),
    unlockCharacters: Array.from(new Set(input.unlockCharacters)),
    unlockAccessories: Array.from(new Set(input.unlockAccessories)),
    maxUses: Math.max(0, Math.min(100000, Math.floor(input.maxUses))),
    usedCount: existing ? existing.usedCount : 0,
    createdAt: existing ? existing.createdAt : Date.now(),
  };
  if (!dbState.giftCodes) {
    dbState.giftCodes = [];
  }
  dbState.giftCodes = [entry, ...dbState.giftCodes.filter((g) => g.code !== code)];
  giftCodesByCode.set(code, entry);
  scheduleSave();
  return {
    ...entry,
    unlockCharacters: [...entry.unlockCharacters],
    unlockAccessories: [...entry.unlockAccessories],
  };
}

export function deleteGiftCode(rawCode: string): boolean {
  if (!rawCode || typeof rawCode !== 'string') return false;
  const code = rawCode.trim().toUpperCase();
  if (!giftCodesByCode.has(code)) return false;
  giftCodesByCode.delete(code);
  dbState.giftCodes = (dbState.giftCodes || []).filter((g) => g.code !== code);
  scheduleSave();
  return true;
}

export function incrementGiftCodeUsage(rawCode: string): DbGiftCode | null {
  if (!rawCode || typeof rawCode !== 'string') return null;
  const code = rawCode.trim().toUpperCase();
  const found = giftCodesByCode.get(code);
  if (!found) return null;
  found.usedCount += 1;
  scheduleSave();
  return {
    ...found,
    unlockCharacters: [...found.unlockCharacters],
    unlockAccessories: [...found.unlockAccessories],
  };
}
