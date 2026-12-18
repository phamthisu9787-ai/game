// server.ts
import express from "express";
import http from "http";
import crypto3 from "crypto";
import fs2 from "fs";
import path2 from "path";
import { Server } from "socket.io";

// server/db.ts
import crypto from "crypto";
import fs from "fs";
import path from "path";
var SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1e3;
var SAVE_DEBOUNCE_MS = 400;
var MAX_SESSIONS_PER_USER = 10;
var dbState = {
  version: 1,
  users: [],
  sessions: [],
  giftCodes: [],
  events: { x2CoinBoost: false, updatedAt: 0 }
};
var usersById = /* @__PURE__ */ new Map();
var usersByLower = /* @__PURE__ */ new Map();
var sessionsByHash = /* @__PURE__ */ new Map();
var giftCodesByCode = /* @__PURE__ */ new Map();
var saveTimer = null;
var dirty = false;
var shutdownHooked = false;
function getDataDir() {
  const raw = process.env.DATA_DIR?.trim();
  if (raw) {
    return path.resolve(raw);
  }
  return path.resolve(process.cwd(), "data");
}
function getDbPath() {
  return path.join(getDataDir(), "db.json");
}
function rebuildIndexes() {
  usersById.clear();
  usersByLower.clear();
  sessionsByHash.clear();
  giftCodesByCode.clear();
  const now = Date.now();
  const validUserIds = /* @__PURE__ */ new Set();
  const cleanUsers = [];
  for (const rawUser of dbState.users) {
    if (!rawUser || typeof rawUser.id !== "string" || typeof rawUser.username !== "string" || typeof rawUser.passwordHash !== "string") {
      continue;
    }
    const lower = rawUser.username.toLowerCase();
    if (usersById.has(rawUser.id) || usersByLower.has(lower)) {
      continue;
    }
    const user = {
      id: rawUser.id,
      username: rawUser.username,
      usernameLower: lower,
      passwordHash: rawUser.passwordHash,
      createdAt: Number.isFinite(rawUser.createdAt) ? rawUser.createdAt : now,
      friends: Array.isArray(rawUser.friends) ? Array.from(new Set(rawUser.friends.filter((x) => typeof x === "string"))) : [],
      incomingRequests: Array.isArray(rawUser.incomingRequests) ? Array.from(
        new Set(rawUser.incomingRequests.filter((x) => typeof x === "string"))
      ) : [],
      outgoingRequests: Array.isArray(rawUser.outgoingRequests) ? Array.from(
        new Set(rawUser.outgoingRequests.filter((x) => typeof x === "string"))
      ) : []
    };
    cleanUsers.push(user);
    usersById.set(user.id, user);
    usersByLower.set(user.usernameLower, user);
    validUserIds.add(user.id);
  }
  const cleanSessions = [];
  for (const rawSess of dbState.sessions) {
    if (!rawSess || typeof rawSess.tokenHash !== "string" || typeof rawSess.userId !== "string" || !validUserIds.has(rawSess.userId)) {
      continue;
    }
    if (!Number.isFinite(rawSess.expiresAt) || rawSess.expiresAt <= now) {
      continue;
    }
    const sess = {
      tokenHash: rawSess.tokenHash,
      userId: rawSess.userId,
      createdAt: Number.isFinite(rawSess.createdAt) ? rawSess.createdAt : now,
      expiresAt: rawSess.expiresAt
    };
    cleanSessions.push(sess);
    sessionsByHash.set(sess.tokenHash, sess);
  }
  const cleanGiftCodes = [];
  for (const rawGift of dbState.giftCodes || []) {
    if (!rawGift || typeof rawGift.code !== "string") continue;
    const code = rawGift.code.trim().toUpperCase();
    if (!code || giftCodesByCode.has(code)) continue;
    const coins = Number.isFinite(rawGift.coins) ? Math.max(0, Math.min(1e6, Math.floor(rawGift.coins))) : 0;
    const unlockCharacters = Array.isArray(rawGift.unlockCharacters) ? Array.from(
      new Set(rawGift.unlockCharacters.filter((x) => typeof x === "string"))
    ) : [];
    const unlockAccessories = Array.isArray(rawGift.unlockAccessories) ? Array.from(
      new Set(rawGift.unlockAccessories.filter((x) => typeof x === "string"))
    ) : [];
    const maxUses = Number.isFinite(rawGift.maxUses) ? Math.max(0, Math.min(1e5, Math.floor(rawGift.maxUses))) : 0;
    const usedCount = Number.isFinite(rawGift.usedCount) ? Math.max(0, Math.floor(rawGift.usedCount)) : 0;
    const entry = {
      code,
      coins,
      unlockCharacters,
      unlockAccessories,
      maxUses,
      usedCount,
      createdAt: Number.isFinite(rawGift.createdAt) ? rawGift.createdAt : now
    };
    cleanGiftCodes.push(entry);
    giftCodesByCode.set(code, entry);
  }
  const cleanEvents = {
    x2CoinBoost: Boolean(dbState.events?.x2CoinBoost),
    updatedAt: Number.isFinite(dbState.events?.updatedAt) ? Number(dbState.events?.updatedAt) : 0
  };
  dbState = {
    version: 1,
    users: cleanUsers,
    sessions: cleanSessions,
    giftCodes: cleanGiftCodes,
    events: cleanEvents
  };
}
function flushDbSync() {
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
    fs.writeFileSync(tmpPath, serialized, "utf8");
    fs.renameSync(tmpPath, dbPath);
    dirty = false;
  } catch (err) {
    console.error("Failed to write db.json:", err);
  }
}
function scheduleSave() {
  dirty = true;
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    flushDbSync();
  }, SAVE_DEBOUNCE_MS);
}
function loadDb() {
  const dataDir = getDataDir();
  const dbPath = getDbPath();
  fs.mkdirSync(dataDir, { recursive: true });
  if (fs.existsSync(dbPath)) {
    try {
      const raw = fs.readFileSync(dbPath, "utf8");
      const parsed = JSON.parse(raw);
      dbState = {
        version: 1,
        users: Array.isArray(parsed.users) ? parsed.users : [],
        sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
        giftCodes: Array.isArray(parsed.giftCodes) ? parsed.giftCodes : [],
        events: parsed.events && typeof parsed.events === "object" ? parsed.events : { x2CoinBoost: false, updatedAt: 0 }
      };
    } catch (err) {
      console.error("Could not parse db.json, initializing fresh store:", err);
      dbState = {
        version: 1,
        users: [],
        sessions: [],
        giftCodes: [],
        events: { x2CoinBoost: false, updatedAt: 0 }
      };
    }
  } else {
    dbState = {
      version: 1,
      users: [],
      sessions: [],
      giftCodes: [],
      events: { x2CoinBoost: false, updatedAt: 0 }
    };
    dirty = true;
  }
  rebuildIndexes();
  if (dirty) {
    flushDbSync();
  }
  if (!shutdownHooked) {
    shutdownHooked = true;
    const handleExit = (signal) => {
      flushDbSync();
      process.exit(signal === "SIGINT" ? 130 : 0);
    };
    process.once("SIGINT", () => handleExit("SIGINT"));
    process.once("SIGTERM", () => handleExit("SIGTERM"));
  }
}
function hashPassword(password) {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16).toString("hex");
    crypto.scrypt(password, salt, 64, (err, derivedKey) => {
      if (err) {
        reject(err);
        return;
      }
      resolve(`${salt}:${derivedKey.toString("hex")}`);
    });
  });
}
function verifyPassword(password, storedHash) {
  return new Promise((resolve) => {
    const parts = storedHash.split(":");
    if (parts.length !== 2) {
      resolve(false);
      return;
    }
    const [salt, expectedHex] = parts;
    if (!salt || !expectedHex) {
      resolve(false);
      return;
    }
    const expectedBuf = Buffer.from(expectedHex, "hex");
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
function hashSessionToken(rawToken) {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}
function getAccountCount() {
  return usersById.size;
}
function getUserById(userId) {
  return usersById.get(userId) || null;
}
function getUserByUsername(username) {
  return usersByLower.get(username.toLowerCase()) || null;
}
async function createUser(username, password) {
  const passwordHash = await hashPassword(password);
  const now = Date.now();
  const user = {
    id: crypto.randomUUID(),
    username,
    usernameLower: username.toLowerCase(),
    passwordHash,
    createdAt: now,
    friends: [],
    incomingRequests: [],
    outgoingRequests: []
  };
  dbState.users.push(user);
  usersById.set(user.id, user);
  usersByLower.set(user.usernameLower, user);
  scheduleSave();
  return user;
}
function createSession(userId) {
  const rawToken = crypto.randomBytes(32).toString("hex");
  const tokenHash = hashSessionToken(rawToken);
  const now = Date.now();
  const session = {
    tokenHash,
    userId,
    createdAt: now,
    expiresAt: now + SESSION_TTL_MS
  };
  dbState.sessions = dbState.sessions.filter((s) => s.expiresAt > now);
  const userSessions = dbState.sessions.filter((s) => s.userId === userId);
  if (userSessions.length >= MAX_SESSIONS_PER_USER) {
    userSessions.sort((a, b) => a.createdAt - b.createdAt);
    const toRemove = new Set(
      userSessions.slice(0, userSessions.length - MAX_SESSIONS_PER_USER + 1).map((s) => s.tokenHash)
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
function findSessionByToken(rawToken) {
  if (!rawToken || typeof rawToken !== "string") return null;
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
function deleteSessionByToken(rawToken) {
  if (!rawToken || typeof rawToken !== "string") return false;
  const tokenHash = hashSessionToken(rawToken);
  if (!sessionsByHash.has(tokenHash)) return false;
  sessionsByHash.delete(tokenHash);
  dbState.sessions = dbState.sessions.filter((s) => s.tokenHash !== tokenHash);
  scheduleSave();
  return true;
}
function getAllUsers() {
  return [...dbState.users].sort((a, b) => b.createdAt - a.createdAt);
}
function getEventsState() {
  if (!dbState.events) {
    dbState.events = { x2CoinBoost: false, updatedAt: 0 };
  }
  return { ...dbState.events };
}
function setX2CoinBoost(enabled) {
  dbState.events = {
    x2CoinBoost: Boolean(enabled),
    updatedAt: Date.now()
  };
  scheduleSave();
  return { ...dbState.events };
}
function getAllGiftCodes() {
  const list = dbState.giftCodes || [];
  return [...list].map((g) => ({
    ...g,
    unlockCharacters: [...g.unlockCharacters],
    unlockAccessories: [...g.unlockAccessories]
  })).sort((a, b) => b.createdAt - a.createdAt);
}
function getGiftCode(rawCode) {
  if (!rawCode || typeof rawCode !== "string") return null;
  const found = giftCodesByCode.get(rawCode.trim().toUpperCase());
  if (!found) return null;
  return {
    ...found,
    unlockCharacters: [...found.unlockCharacters],
    unlockAccessories: [...found.unlockAccessories]
  };
}
function upsertGiftCode(input) {
  const code = input.code.trim().toUpperCase();
  const existing = giftCodesByCode.get(code);
  const entry = {
    code,
    coins: Math.max(0, Math.min(1e6, Math.floor(input.coins))),
    unlockCharacters: Array.from(new Set(input.unlockCharacters)),
    unlockAccessories: Array.from(new Set(input.unlockAccessories)),
    maxUses: Math.max(0, Math.min(1e5, Math.floor(input.maxUses))),
    usedCount: existing ? existing.usedCount : 0,
    createdAt: existing ? existing.createdAt : Date.now()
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
    unlockAccessories: [...entry.unlockAccessories]
  };
}
function deleteGiftCode(rawCode) {
  if (!rawCode || typeof rawCode !== "string") return false;
  const code = rawCode.trim().toUpperCase();
  if (!giftCodesByCode.has(code)) return false;
  giftCodesByCode.delete(code);
  dbState.giftCodes = (dbState.giftCodes || []).filter((g) => g.code !== code);
  scheduleSave();
  return true;
}
function incrementGiftCodeUsage(rawCode) {
  if (!rawCode || typeof rawCode !== "string") return null;
  const code = rawCode.trim().toUpperCase();
  const found = giftCodesByCode.get(code);
  if (!found) return null;
  found.usedCount += 1;
  scheduleSave();
  return {
    ...found,
    unlockCharacters: [...found.unlockCharacters],
    unlockAccessories: [...found.unlockAccessories]
  };
}

// server/social.ts
import crypto2 from "crypto";
var USERNAME_REGEX = /^[A-Za-z0-9_]{3,16}$/;
var GIFTCODE_REGEX = /^[A-Za-z0-9_-]{3,32}$/;
var ADMIN_SECRET = "taodz";
var RESERVED_CODES = /* @__PURE__ */ new Set([
  "TAODZ",
  "MINHDZ",
  "LINXJXCV1NMJLMNT",
  "TAMBIETTITANVAMRBIT",
  "UPDATE7VUIVE",
  "UDP6"
]);
var MAX_FRIENDS = 100;
var MAX_PENDING_REQUESTS = 50;
var INVITE_COOLDOWN_MS = 8e3;
var PRESENCE_DEBOUNCE_MS = 800;
var connectedSockets = /* @__PURE__ */ new Set();
var adminSockets = /* @__PURE__ */ new Set();
var userSockets = /* @__PURE__ */ new Map();
var socketToUserId = /* @__PURE__ */ new Map();
var socketToRawToken = /* @__PURE__ */ new Map();
var rateBuckets = /* @__PURE__ */ new Map();
var inviteCooldowns = /* @__PURE__ */ new Map();
var presenceTimer = null;
function checkSlidingLimit(key, maxCount, windowMs) {
  const now = Date.now();
  const prev = rateBuckets.get(key) || [];
  const active = prev.filter((ts) => now - ts < windowMs);
  if (active.length >= maxCount) {
    rateBuckets.set(key, active);
    return false;
  }
  active.push(now);
  rateBuckets.set(key, active);
  return true;
}
function getClientIp(socket) {
  const fwd = socket.handshake.headers["x-forwarded-for"];
  if (typeof fwd === "string" && fwd.trim().length > 0) {
    return fwd.split(",")[0].trim();
  }
  if (Array.isArray(fwd) && fwd.length > 0) {
    return fwd[0].trim();
  }
  return socket.handshake.address || socket.id;
}
function getPresenceStats() {
  return {
    online: connectedSockets.size,
    accounts: getAccountCount()
  };
}
function setupSocial(io, deps) {
  const broadcastPresenceDebounced = () => {
    if (presenceTimer) return;
    presenceTimer = setTimeout(() => {
      presenceTimer = null;
      io.emit("presence:count", getPresenceStats());
    }, PRESENCE_DEBOUNCE_MS);
  };
  const getUserPresenceStatus = (userId) => {
    const sockets = userSockets.get(userId);
    if (!sockets || sockets.size === 0) return "offline";
    let status = "online";
    for (const sid of sockets) {
      const info = deps.getRoomInfo(sid);
      if (!info) continue;
      if (info.status === "playing" || info.status === "countdown") {
        return "playing";
      }
      status = "in_lobby";
    }
    return status;
  };
  const buildSocialState = (user) => {
    const friends = [];
    for (const fid of user.friends) {
      const fUser = getUserById(fid);
      if (!fUser) continue;
      friends.push({
        id: fUser.id,
        username: fUser.username,
        status: getUserPresenceStatus(fUser.id)
      });
    }
    const incoming = [];
    for (const rid of user.incomingRequests) {
      const rUser = getUserById(rid);
      if (!rUser) continue;
      incoming.push({ id: rUser.id, username: rUser.username });
    }
    const outgoing = [];
    for (const oid of user.outgoingRequests) {
      const oUser = getUserById(oid);
      if (!oUser) continue;
      outgoing.push({ id: oUser.id, username: oUser.username });
    }
    return { friends, incoming, outgoing };
  };
  const emitSocialStateToUser = (userId) => {
    const user = getUserById(userId);
    if (!user) return;
    const sockets = userSockets.get(userId);
    if (!sockets || sockets.size === 0) return;
    const payload = buildSocialState(user);
    for (const sid of sockets) {
      io.to(sid).emit("social:state", payload);
    }
  };
  const emitNoticeToUser = (userId, type, text) => {
    const sockets = userSockets.get(userId);
    if (!sockets || sockets.size === 0) return;
    for (const sid of sockets) {
      io.to(sid).emit("social:notice", { type, text });
    }
  };
  const notifyFriendsOfUser = (userId) => {
    const user = getUserById(userId);
    if (!user) return;
    for (const fid of user.friends) {
      emitSocialStateToUser(fid);
    }
  };
  const bindSocketUser = (socket, user, rawToken) => {
    const prevUserId = socketToUserId.get(socket.id);
    if (prevUserId && prevUserId !== user.id) {
      unbindSocketUser(socket);
    }
    socketToUserId.set(socket.id, user.id);
    if (rawToken) {
      socketToRawToken.set(socket.id, rawToken);
    }
    let set = userSockets.get(user.id);
    if (!set) {
      set = /* @__PURE__ */ new Set();
      userSockets.set(user.id, set);
    }
    const wasOffline = set.size === 0;
    set.add(socket.id);
    socket.emit("auth:state", {
      user: { id: user.id, username: user.username }
    });
    socket.emit("social:state", buildSocialState(user));
    if (wasOffline) {
      notifyFriendsOfUser(user.id);
    }
  };
  const unbindSocketUser = (socket) => {
    const prevUserId = socketToUserId.get(socket.id);
    socketToUserId.delete(socket.id);
    socketToRawToken.delete(socket.id);
    if (!prevUserId) return;
    const set = userSockets.get(prevUserId);
    if (set) {
      set.delete(socket.id);
      if (set.size === 0) {
        userSockets.delete(prevUserId);
        notifyFriendsOfUser(prevUserId);
      }
    }
  };
  const getAuthedUser = (socket) => {
    const uid = socketToUserId.get(socket.id);
    if (!uid) return null;
    return getUserById(uid);
  };
  const buildAdminUsers = () => {
    return getAllUsers().map((u) => ({
      id: u.id,
      username: u.username,
      createdAt: u.createdAt,
      friendsCount: u.friends.length,
      status: getUserPresenceStatus(u.id)
    }));
  };
  const emitAdminStateToAdmins = () => {
    if (adminSockets.size === 0) return;
    const payload = {
      users: buildAdminUsers(),
      giftCodes: getAllGiftCodes(),
      events: getEventsState()
    };
    for (const sid of adminSockets) {
      io.to(sid).emit("admin:state", payload);
    }
  };
  io.on("connection", (socket) => {
    connectedSockets.add(socket.id);
    socket.emit("presence:count", getPresenceStats());
    socket.emit("events:state", getEventsState());
    broadcastPresenceDebounced();
    const handshakeToken = socket.handshake.auth && typeof socket.handshake.auth.token === "string" ? socket.handshake.auth.token.trim() : "";
    if (handshakeToken) {
      const matched = findSessionByToken(handshakeToken);
      if (matched) {
        bindSocketUser(socket, matched.user, handshakeToken);
      } else {
        socket.emit("auth:state", { user: null, invalidToken: true });
      }
    } else {
      socket.emit("auth:state", { user: null });
    }
    socket.on("presence:get", (_payload, ack) => {
      const stats = getPresenceStats();
      ack?.({ ok: true, ...stats });
      socket.emit("presence:count", stats);
    });
    socket.on("auth:register", async (payload, ack) => {
      const ip = getClientIp(socket);
      if (!checkSlidingLimit(`reg_ip:${ip}`, 10, 60 * 60 * 1e3)) {
        ack?.({
          ok: false,
          error: "B\u1EA1n \u0111\xE3 \u0111\u0103ng k\xFD qu\xE1 nhi\u1EC1u l\u1EA7n. Vui l\xF2ng th\u1EED l\u1EA1i sau 1 gi\u1EDD."
        });
        return;
      }
      const p = payload && typeof payload === "object" ? payload : {};
      const username = typeof p.username === "string" ? p.username.trim() : "";
      const password = typeof p.password === "string" ? p.password : "";
      if (!USERNAME_REGEX.test(username)) {
        ack?.({
          ok: false,
          error: "T\xEAn \u0111\u0103ng nh\u1EADp ph\u1EA3i t\u1EEB 3\u201316 k\xFD t\u1EF1 v\xE0 ch\u1EC9 g\u1ED3m ch\u1EEF, s\u1ED1, d\u1EA5u g\u1EA1ch d\u01B0\u1EDBi (_)."
        });
        return;
      }
      if (password.length < 6 || password.length > 64) {
        ack?.({ ok: false, error: "M\u1EADt kh\u1EA9u ph\u1EA3i c\xF3 \u0111\u1ED9 d\xE0i t\u1EEB 6\u201364 k\xFD t\u1EF1." });
        return;
      }
      if (getUserByUsername(username)) {
        ack?.({ ok: false, error: "T\xEAn \u0111\u0103ng nh\u1EADp n\xE0y \u0111\xE3 \u0111\u01B0\u1EE3c s\u1EED d\u1EE5ng." });
        return;
      }
      try {
        const user = await createUser(username, password);
        const { rawToken } = createSession(user.id);
        bindSocketUser(socket, user, rawToken);
        broadcastPresenceDebounced();
        ack?.({
          ok: true,
          token: rawToken,
          user: { id: user.id, username: user.username },
          message: "\u0110\u0103ng k\xFD t\xE0i kho\u1EA3n th\xE0nh c\xF4ng!"
        });
      } catch {
        ack?.({ ok: false, error: "Kh\xF4ng th\u1EC3 t\u1EA1o t\xE0i kho\u1EA3n l\xFAc n\xE0y. Vui l\xF2ng th\u1EED l\u1EA1i." });
      }
    });
    socket.on("auth:login", async (payload, ack) => {
      const ip = getClientIp(socket);
      if (!checkSlidingLimit(`login_ip:${ip}`, 20, 60 * 1e3)) {
        ack?.({ ok: false, error: "Thao t\xE1c \u0111\u0103ng nh\u1EADp qu\xE1 nhanh. Vui l\xF2ng \u0111\u1EE3i 1 ph\xFAt." });
        return;
      }
      const p = payload && typeof payload === "object" ? payload : {};
      const username = typeof p.username === "string" ? p.username.trim() : "";
      const password = typeof p.password === "string" ? p.password : "";
      if (!USERNAME_REGEX.test(username) || password.length < 1 || password.length > 64) {
        ack?.({ ok: false, error: "Sai t\xEAn \u0111\u0103ng nh\u1EADp ho\u1EB7c m\u1EADt kh\u1EA9u" });
        return;
      }
      const userKey = username.toLowerCase();
      if (!checkSlidingLimit(`login_user:${userKey}`, 8, 10 * 60 * 1e3)) {
        ack?.({
          ok: false,
          error: "T\xE0i kho\u1EA3n t\u1EA1m b\u1ECB gi\u1EDBi h\u1EA1n th\u1EED \u0111\u0103ng nh\u1EADp. Vui l\xF2ng th\u1EED l\u1EA1i sau v\xE0i ph\xFAt."
        });
        return;
      }
      const user = getUserByUsername(username);
      if (!user) {
        ack?.({ ok: false, error: "Sai t\xEAn \u0111\u0103ng nh\u1EADp ho\u1EB7c m\u1EADt kh\u1EA9u" });
        return;
      }
      const valid = await verifyPassword(password, user.passwordHash);
      if (!valid) {
        ack?.({ ok: false, error: "Sai t\xEAn \u0111\u0103ng nh\u1EADp ho\u1EB7c m\u1EADt kh\u1EA9u" });
        return;
      }
      const { rawToken } = createSession(user.id);
      bindSocketUser(socket, user, rawToken);
      ack?.({
        ok: true,
        token: rawToken,
        user: { id: user.id, username: user.username },
        message: `Ch\xE0o m\u1EEBng ${user.username} quay l\u1EA1i!`
      });
    });
    socket.on("auth:logout", (_payload, ack) => {
      const rawToken = socketToRawToken.get(socket.id);
      if (rawToken) {
        deleteSessionByToken(rawToken);
      }
      unbindSocketUser(socket);
      socket.emit("auth:state", { user: null });
      socket.emit("social:state", { friends: [], incoming: [], outgoing: [] });
      ack?.({ ok: true, message: "\u0110\xE3 \u0111\u0103ng xu\u1EA5t." });
    });
    socket.on("social:sync", (_payload, ack) => {
      const user = getAuthedUser(socket);
      if (!user) {
        ack?.({ ok: false, error: "B\u1EA1n ch\u01B0a \u0111\u0103ng nh\u1EADp." });
        return;
      }
      socket.emit("social:state", buildSocialState(user));
      ack?.({ ok: true });
    });
    socket.on("friends:request", (payload, ack) => {
      const me = getAuthedUser(socket);
      if (!me) {
        ack?.({ ok: false, error: "Vui l\xF2ng \u0111\u0103ng nh\u1EADp \u0111\u1EC3 k\u1EBFt b\u1EA1n." });
        return;
      }
      if (!checkSlidingLimit(`freq:${me.id}`, 10, 60 * 1e3)) {
        ack?.({ ok: false, error: "B\u1EA1n g\u1EEDi l\u1EDDi m\u1EDDi qu\xE1 nhanh. Vui l\xF2ng \u0111\u1EE3i \xEDt ph\xFAt." });
        return;
      }
      const p = payload && typeof payload === "object" ? payload : {};
      const targetName = typeof p.username === "string" ? p.username.trim() : "";
      if (!USERNAME_REGEX.test(targetName)) {
        ack?.({ ok: false, error: "T\xEAn ng\u01B0\u1EDDi d\xF9ng kh\xF4ng h\u1EE3p l\u1EC7." });
        return;
      }
      const target = getUserByUsername(targetName);
      if (!target) {
        ack?.({ ok: false, error: "Kh\xF4ng t\xECm th\u1EA5y t\xE0i kho\u1EA3n n\xE0y." });
        return;
      }
      if (target.id === me.id) {
        ack?.({ ok: false, error: "Kh\xF4ng th\u1EC3 t\u1EF1 g\u1EEDi l\u1EDDi m\u1EDDi k\u1EBFt b\u1EA1n cho ch\xEDnh m\xECnh." });
        return;
      }
      if (me.friends.includes(target.id)) {
        ack?.({ ok: false, error: `B\u1EA1n v\xE0 ${target.username} \u0111\xE3 l\xE0 b\u1EA1n b\xE8.` });
        return;
      }
      if (me.outgoingRequests.includes(target.id)) {
        ack?.({ ok: false, error: `B\u1EA1n \u0111\xE3 g\u1EEDi l\u1EDDi m\u1EDDi k\u1EBFt b\u1EA1n t\u1EDBi ${target.username} r\u1ED3i.` });
        return;
      }
      if (me.incomingRequests.includes(target.id)) {
        if (me.friends.length >= MAX_FRIENDS || target.friends.length >= MAX_FRIENDS) {
          ack?.({ ok: false, error: "Danh s\xE1ch b\u1EA1n b\xE8 \u0111\xE3 \u0111\u1EA1t gi\u1EDBi h\u1EA1n t\u1ED1i \u0111a (100)." });
          return;
        }
        me.incomingRequests = me.incomingRequests.filter((id) => id !== target.id);
        target.outgoingRequests = target.outgoingRequests.filter((id) => id !== me.id);
        if (!me.friends.includes(target.id)) me.friends.push(target.id);
        if (!target.friends.includes(me.id)) target.friends.push(me.id);
        scheduleSave();
        emitSocialStateToUser(me.id);
        emitSocialStateToUser(target.id);
        emitNoticeToUser(me.id, "success", `B\u1EA1n v\xE0 ${target.username} \u0111\xE3 tr\u1EDF th\xE0nh b\u1EA1n b\xE8!`);
        emitNoticeToUser(target.id, "success", `${me.username} \u0111\xE3 tr\u1EDF th\xE0nh b\u1EA1n b\xE8 c\u1EE7a b\u1EA1n!`);
        ack?.({ ok: true, message: `\u0110\xE3 tr\u1EDF th\xE0nh b\u1EA1n b\xE8 v\u1EDBi ${target.username}!` });
        return;
      }
      if (me.friends.length >= MAX_FRIENDS || target.friends.length >= MAX_FRIENDS) {
        ack?.({ ok: false, error: "Danh s\xE1ch b\u1EA1n b\xE8 \u0111\xE3 \u0111\u1EA1t gi\u1EDBi h\u1EA1n t\u1ED1i \u0111a (100)." });
        return;
      }
      if (me.outgoingRequests.length >= MAX_PENDING_REQUESTS) {
        ack?.({ ok: false, error: "B\u1EA1n \u0111\xE3 \u0111\u1EA1t gi\u1EDBi h\u1EA1n 50 l\u1EDDi m\u1EDDi \u0111ang ch\u1EDD." });
        return;
      }
      if (target.incomingRequests.length >= MAX_PENDING_REQUESTS) {
        ack?.({ ok: false, error: `${target.username} \u0111ang c\xF3 qu\xE1 nhi\u1EC1u l\u1EDDi m\u1EDDi ch\u1EDD.` });
        return;
      }
      me.outgoingRequests.push(target.id);
      target.incomingRequests.push(me.id);
      scheduleSave();
      emitSocialStateToUser(me.id);
      emitSocialStateToUser(target.id);
      emitNoticeToUser(target.id, "info", `${me.username} \u0111\xE3 g\u1EEDi l\u1EDDi m\u1EDDi k\u1EBFt b\u1EA1n cho b\u1EA1n!`);
      ack?.({ ok: true, message: `\u0110\xE3 g\u1EEDi l\u1EDDi m\u1EDDi k\u1EBFt b\u1EA1n t\u1EDBi ${target.username}.` });
    });
    socket.on("friends:respond", (payload, ack) => {
      const me = getAuthedUser(socket);
      if (!me) {
        ack?.({ ok: false, error: "Vui l\xF2ng \u0111\u0103ng nh\u1EADp." });
        return;
      }
      const p = payload && typeof payload === "object" ? payload : {};
      const senderId = typeof p.userId === "string" ? p.userId.trim() : "";
      const accept = Boolean(p.accept);
      if (!senderId || !me.incomingRequests.includes(senderId)) {
        ack?.({ ok: false, error: "L\u1EDDi m\u1EDDi k\u1EBFt b\u1EA1n kh\xF4ng c\xF2n t\u1ED3n t\u1EA1i." });
        return;
      }
      const sender = getUserById(senderId);
      me.incomingRequests = me.incomingRequests.filter((id) => id !== senderId);
      if (sender) {
        sender.outgoingRequests = sender.outgoingRequests.filter((id) => id !== me.id);
      }
      if (accept) {
        if (!sender) {
          scheduleSave();
          emitSocialStateToUser(me.id);
          ack?.({ ok: false, error: "T\xE0i kho\u1EA3n g\u1EEDi l\u1EDDi m\u1EDDi kh\xF4ng t\u1ED3n t\u1EA1i." });
          return;
        }
        if (me.friends.length >= MAX_FRIENDS || sender.friends.length >= MAX_FRIENDS) {
          scheduleSave();
          emitSocialStateToUser(me.id);
          emitSocialStateToUser(sender.id);
          ack?.({ ok: false, error: "Danh s\xE1ch b\u1EA1n b\xE8 \u0111\xE3 \u0111\u1EA1t gi\u1EDBi h\u1EA1n t\u1ED1i \u0111a (100)." });
          return;
        }
        if (!me.friends.includes(sender.id)) me.friends.push(sender.id);
        if (!sender.friends.includes(me.id)) sender.friends.push(me.id);
        scheduleSave();
        emitSocialStateToUser(me.id);
        emitSocialStateToUser(sender.id);
        emitNoticeToUser(me.id, "success", `\u0110\xE3 k\u1EBFt b\u1EA1n v\u1EDBi ${sender.username}!`);
        emitNoticeToUser(sender.id, "success", `${me.username} \u0111\xE3 ch\u1EA5p nh\u1EADn l\u1EDDi m\u1EDDi k\u1EBFt b\u1EA1n!`);
        ack?.({ ok: true, message: `\u0110\xE3 k\u1EBFt b\u1EA1n v\u1EDBi ${sender.username}!` });
      } else {
        scheduleSave();
        emitSocialStateToUser(me.id);
        if (sender) emitSocialStateToUser(sender.id);
        ack?.({ ok: true, message: "\u0110\xE3 t\u1EEB ch\u1ED1i l\u1EDDi m\u1EDDi k\u1EBFt b\u1EA1n." });
      }
    });
    socket.on("friends:cancel", (payload, ack) => {
      const me = getAuthedUser(socket);
      if (!me) {
        ack?.({ ok: false, error: "Vui l\xF2ng \u0111\u0103ng nh\u1EADp." });
        return;
      }
      const p = payload && typeof payload === "object" ? payload : {};
      const targetId = typeof p.userId === "string" ? p.userId.trim() : "";
      if (!targetId || !me.outgoingRequests.includes(targetId)) {
        ack?.({ ok: false, error: "L\u1EDDi m\u1EDDi \u0111\xE3 g\u1EEDi kh\xF4ng c\xF2n t\u1ED3n t\u1EA1i." });
        return;
      }
      me.outgoingRequests = me.outgoingRequests.filter((id) => id !== targetId);
      const target = getUserById(targetId);
      if (target) {
        target.incomingRequests = target.incomingRequests.filter((id) => id !== me.id);
      }
      scheduleSave();
      emitSocialStateToUser(me.id);
      if (target) emitSocialStateToUser(target.id);
      ack?.({ ok: true, message: "\u0110\xE3 h\u1EE7y l\u1EDDi m\u1EDDi k\u1EBFt b\u1EA1n." });
    });
    socket.on("friends:remove", (payload, ack) => {
      const me = getAuthedUser(socket);
      if (!me) {
        ack?.({ ok: false, error: "Vui l\xF2ng \u0111\u0103ng nh\u1EADp." });
        return;
      }
      const p = payload && typeof payload === "object" ? payload : {};
      const friendId = typeof p.userId === "string" ? p.userId.trim() : "";
      if (!friendId || !me.friends.includes(friendId)) {
        ack?.({ ok: false, error: "Ng\u01B0\u1EDDi n\xE0y kh\xF4ng n\u1EB1m trong danh s\xE1ch b\u1EA1n b\xE8." });
        return;
      }
      me.friends = me.friends.filter((id) => id !== friendId);
      const friend = getUserById(friendId);
      if (friend) {
        friend.friends = friend.friends.filter((id) => id !== me.id);
      }
      scheduleSave();
      emitSocialStateToUser(me.id);
      if (friend) emitSocialStateToUser(friend.id);
      ack?.({ ok: true, message: friend ? `\u0110\xE3 x\xF3a b\u1EA1n v\u1EDBi ${friend.username}.` : "\u0110\xE3 x\xF3a b\u1EA1n." });
    });
    socket.on("friends:invite", (payload, ack) => {
      const me = getAuthedUser(socket);
      if (!me) {
        ack?.({ ok: false, error: "Vui l\xF2ng \u0111\u0103ng nh\u1EADp \u0111\u1EC3 m\u1EDDi b\u1EA1n." });
        return;
      }
      const p = payload && typeof payload === "object" ? payload : {};
      const friendId = typeof p.friendId === "string" ? p.friendId.trim() : "";
      if (!friendId || !me.friends.includes(friendId)) {
        ack?.({ ok: false, error: "Ng\u01B0\u1EDDi ch\u01A1i n\xE0y kh\xF4ng ph\u1EA3i b\u1EA1n b\xE8 c\u1EE7a b\u1EA1n." });
        return;
      }
      const friend = getUserById(friendId);
      const friendSockets = userSockets.get(friendId);
      if (!friend || !friendSockets || friendSockets.size === 0) {
        ack?.({ ok: false, error: "B\u1EA1n b\xE8 hi\u1EC7n \u0111ang ngo\u1EA1i tuy\u1EBFn." });
        return;
      }
      const roomInfo = deps.getRoomInfo(socket.id);
      if (!roomInfo) {
        ack?.({ ok: false, error: "B\u1EA1n c\u1EA7n t\u1EA1o ho\u1EB7c v\xE0o m\u1ED9t ph\xF2ng Online tr\u01B0\u1EDBc khi m\u1EDDi." });
        return;
      }
      if (roomInfo.status !== "waiting" && roomInfo.status !== "ended") {
        ack?.({ ok: false, error: "Ch\u1EC9 c\xF3 th\u1EC3 m\u1EDDi b\u1EA1n khi ph\xF2ng \u0111ang ch\u1EDD ho\u1EB7c v\u1EEBa k\u1EBFt th\xFAc." });
        return;
      }
      if (roomInfo.memberCount >= roomInfo.maxPlayers) {
        ack?.({ ok: false, error: "Ph\xF2ng hi\u1EC7n t\u1EA1i \u0111\xE3 \u0111\u1EA7y." });
        return;
      }
      const pairKey = `${me.id}->${friendId}`;
      const now = Date.now();
      const lastInviteAt = inviteCooldowns.get(pairKey) || 0;
      if (now - lastInviteAt < INVITE_COOLDOWN_MS) {
        const waitSec = Math.ceil((INVITE_COOLDOWN_MS - (now - lastInviteAt)) / 1e3);
        ack?.({ ok: false, error: `Vui l\xF2ng \u0111\u1EE3i ${waitSec} gi\xE2y tr\u01B0\u1EDBc khi m\u1EDDi l\u1EA1i.` });
        return;
      }
      inviteCooldowns.set(pairKey, now);
      const invitePayload = {
        id: crypto2.randomUUID(),
        fromId: me.id,
        fromName: me.username,
        code: roomInfo.code,
        roomName: roomInfo.roomName
      };
      for (const sid of friendSockets) {
        io.to(sid).emit("invite:received", invitePayload);
      }
      ack?.({ ok: true, message: `\u0110\xE3 g\u1EEDi l\u1EDDi m\u1EDDi v\xE0o ph\xF2ng cho ${friend.username}!` });
    });
    socket.on("events:get", (_payload, ack) => {
      const events = getEventsState();
      ack?.({ ok: true, events });
      socket.emit("events:state", events);
    });
    socket.on("giftcode:redeem", (payload, ack) => {
      const ip = getClientIp(socket);
      if (!checkSlidingLimit(`redeem_ip:${ip}`, 25, 60 * 1e3)) {
        ack?.({ ok: false, error: "B\u1EA1n nh\u1EADp m\xE3 qu\xE1 nhanh, vui l\xF2ng th\u1EED l\u1EA1i sau \xEDt ph\xFAt." });
        return;
      }
      const p = payload && typeof payload === "object" ? payload : {};
      const code = typeof p.code === "string" ? p.code.trim().toUpperCase() : "";
      if (!GIFTCODE_REGEX.test(code)) {
        ack?.({ ok: false, error: "M\xE3 kh\xF4ng \u0111\xFAng!" });
        return;
      }
      const entry = getGiftCode(code);
      if (!entry) {
        ack?.({ ok: false, error: "M\xE3 kh\xF4ng \u0111\xFAng!" });
        return;
      }
      if (entry.maxUses > 0 && entry.usedCount >= entry.maxUses) {
        ack?.({ ok: false, error: "M\xE3 n\xE0y \u0111\xE3 h\u1EBFt l\u01B0\u1EE3t s\u1EED d\u1EE5ng!" });
        return;
      }
      const updated = incrementGiftCodeUsage(code) || entry;
      emitAdminStateToAdmins();
      ack?.({
        ok: true,
        giftCode: updated,
        message: "Nh\u1EADp m\xE3 th\xE0nh c\xF4ng!"
      });
    });
    socket.on("admin:unlock", (payload, ack) => {
      const ip = getClientIp(socket);
      if (!checkSlidingLimit(`admin_unlock:${ip}`, 15, 10 * 60 * 1e3)) {
        ack?.({ ok: false, error: "Th\u1EED qu\xE1 nhi\u1EC1u l\u1EA7n, vui l\xF2ng \u0111\u1EE3i v\xE0i ph\xFAt." });
        return;
      }
      const p = payload && typeof payload === "object" ? payload : {};
      const secret = typeof p.secret === "string" ? p.secret.trim() : "";
      if (secret !== ADMIN_SECRET) {
        ack?.({ ok: false, error: "M\xE3 b\xED m\u1EADt kh\xF4ng h\u1EE3p l\u1EC7." });
        return;
      }
      adminSockets.add(socket.id);
      ack?.({
        ok: true,
        users: buildAdminUsers(),
        giftCodes: getAllGiftCodes(),
        events: getEventsState()
      });
    });
    socket.on("admin:state", (_payload, ack) => {
      if (!adminSockets.has(socket.id)) {
        ack?.({ ok: false, error: "Ch\u01B0a x\xE1c th\u1EF1c quy\u1EC1n Admin." });
        return;
      }
      ack?.({
        ok: true,
        users: buildAdminUsers(),
        giftCodes: getAllGiftCodes(),
        events: getEventsState()
      });
    });
    socket.on("admin:create_code", (payload, ack) => {
      if (!adminSockets.has(socket.id)) {
        ack?.({ ok: false, error: "Ch\u01B0a x\xE1c th\u1EF1c quy\u1EC1n Admin." });
        return;
      }
      const p = payload && typeof payload === "object" ? payload : {};
      const code = typeof p.code === "string" ? p.code.trim().toUpperCase() : "";
      if (!GIFTCODE_REGEX.test(code)) {
        ack?.({
          ok: false,
          error: "M\xE3 code ph\u1EA3i t\u1EEB 3\u201332 k\xFD t\u1EF1 (ch\u1EEF, s\u1ED1, g\u1EA1ch ngang - ho\u1EB7c _)."
        });
        return;
      }
      if (RESERVED_CODES.has(code)) {
        ack?.({ ok: false, error: "M\xE3 n\xE0y tr\xF9ng v\u1EDBi m\xE3 h\u1EC7 th\u1ED1ng m\u1EB7c \u0111\u1ECBnh." });
        return;
      }
      const coinsRaw = Number(p.coins ?? 0);
      const coins = Number.isFinite(coinsRaw) ? Math.max(0, Math.min(1e6, Math.floor(coinsRaw))) : 0;
      const unlockCharacters = Array.isArray(p.unlockCharacters) ? Array.from(
        new Set(
          p.unlockCharacters.filter((x) => typeof x === "string" && x.trim().length > 0).map((x) => x.trim())
        )
      ).slice(0, 60) : [];
      const unlockAccessories = Array.isArray(p.unlockAccessories) ? Array.from(
        new Set(
          p.unlockAccessories.filter((x) => typeof x === "string" && x.trim().length > 0).map((x) => x.trim())
        )
      ).slice(0, 60) : [];
      const maxUsesRaw = Number(p.maxUses ?? 0);
      const maxUses = Number.isFinite(maxUsesRaw) ? Math.max(0, Math.min(1e5, Math.floor(maxUsesRaw))) : 0;
      if (coins <= 0 && unlockCharacters.length === 0 && unlockAccessories.length === 0) {
        ack?.({
          ok: false,
          error: "Code ph\u1EA3i c\xF3 \xEDt nh\u1EA5t 1 ph\u1EA7n th\u01B0\u1EDFng (Xu, Nh\xE2n v\u1EADt ho\u1EB7c Ph\u1EE5 ki\u1EC7n)."
        });
        return;
      }
      const created = upsertGiftCode({
        code,
        coins,
        unlockCharacters,
        unlockAccessories,
        maxUses
      });
      const giftCodes = getAllGiftCodes();
      emitAdminStateToAdmins();
      ack?.({
        ok: true,
        giftCode: created,
        giftCodes,
        message: `\u0110\xE3 t\u1EA1o m\xE3 ${created.code}!`
      });
    });
    socket.on("admin:delete_code", (payload, ack) => {
      if (!adminSockets.has(socket.id)) {
        ack?.({ ok: false, error: "Ch\u01B0a x\xE1c th\u1EF1c quy\u1EC1n Admin." });
        return;
      }
      const p = payload && typeof payload === "object" ? payload : {};
      const code = typeof p.code === "string" ? p.code.trim().toUpperCase() : "";
      if (!code || !deleteGiftCode(code)) {
        ack?.({ ok: false, error: "Kh\xF4ng t\xECm th\u1EA5y m\xE3 c\u1EA7n x\xF3a." });
        return;
      }
      const giftCodes = getAllGiftCodes();
      emitAdminStateToAdmins();
      ack?.({ ok: true, giftCodes, message: `\u0110\xE3 x\xF3a m\xE3 ${code}.` });
    });
    socket.on("admin:toggle_x2_coins", (payload, ack) => {
      if (!adminSockets.has(socket.id)) {
        ack?.({ ok: false, error: "Ch\u01B0a x\xE1c th\u1EF1c quy\u1EC1n Admin." });
        return;
      }
      const p = payload && typeof payload === "object" ? payload : {};
      const enabled = Boolean(p.enabled);
      const events = setX2CoinBoost(enabled);
      io.emit("events:state", events);
      io.emit("social:notice", {
        type: enabled ? "success" : "info",
        text: enabled ? "\u26A1 S\u1EF1 ki\u1EC7n x2 Coin Boost \u0111\xE3 B\u1EACT cho to\xE0n m\xE1y ch\u1EE7!" : "S\u1EF1 ki\u1EC7n x2 Coin Boost \u0111\xE3 t\u1EA1m t\u1EAFt."
      });
      emitAdminStateToAdmins();
      ack?.({
        ok: true,
        events,
        message: enabled ? "\u0110\xE3 B\u1EACT s\u1EF1 ki\u1EC7n x2 Coin Boost!" : "\u0110\xE3 T\u1EAET s\u1EF1 ki\u1EC7n x2 Coin Boost."
      });
    });
    socket.on("disconnect", () => {
      connectedSockets.delete(socket.id);
      adminSockets.delete(socket.id);
      unbindSocketUser(socket);
      broadcastPresenceDebounced();
    });
  });
}

// server.ts
var PORT = Number(process.env.PORT || process.env.SERVER_PORT) || 25600;
var ROOM_IDLE_TTL_MS = 15 * 60 * 1e3;
var RECONNECT_GRACE_MS = 20 * 1e3;
var ALLOWED_CHARS = /* @__PURE__ */ new Set([
  "doraemon",
  "baoc",
  "ninja",
  "bo_chien_binh",
  "mahoraga",
  "pyra",
  "glacius",
  "volt",
  "seraphina",
  "graviton",
  "boomer",
  "chronos",
  "kensei",
  "chef_bun_bo",
  "steve",
  "gojo",
  "sukuna",
  "megumi",
  "xi_beo",
  "goat",
  "banana_guy",
  "binh_tubi",
  "chou",
  "goku"
]);
var ALLOWED_ACCESSORIES = /* @__PURE__ */ new Set([
  "acc_gauntlet",
  "acc_boots",
  "acc_armor",
  "acc_ring",
  "acc_charm",
  "acc_bloodgem",
  "acc_rageorb",
  "acc_scarf",
  "acc_vampiric_fang",
  "acc_feather",
  "acc_thorn_cloak",
  "acc_crit_crown",
  "acc_spirit_core",
  "acc_cursed_seal",
  "acc_armor_breaker",
  "acc_assassin_dagger",
  "acc_arcane_orb",
  "acc_war_horn"
]);
var ALLOWED_MAPS = /* @__PURE__ */ new Set([
  "city",
  "colosseum",
  "forest",
  "factory",
  "space",
  "volcano",
  "snowpeak"
]);
var ALLOWED_WEATHERS = /* @__PURE__ */ new Set([
  "random",
  "sunny",
  "rain",
  "thunderstorm",
  "snow",
  "blizzard",
  "fog",
  "sandstorm",
  "heatwave"
]);
var ALLOWED_VARIANTS = /* @__PURE__ */ new Set([
  "standard"
]);
var CONTROL_ACTIONS = [
  "up",
  "down",
  "left",
  "right",
  "attack",
  "skill1",
  "skill2",
  "skill3",
  "block",
  "dash",
  "rage"
];
var rooms = /* @__PURE__ */ new Map();
var socketToRoom = /* @__PURE__ */ new Map();
var rateBuckets2 = /* @__PURE__ */ new Map();
function checkRateLimit(socketId, bucket, maxCount, windowMs) {
  const key = `${socketId}:${bucket}`;
  const now = Date.now();
  const list = rateBuckets2.get(key) || [];
  const filtered = list.filter((t) => now - t < windowMs);
  if (filtered.length >= maxCount) {
    rateBuckets2.set(key, filtered);
    return false;
  }
  filtered.push(now);
  rateBuckets2.set(key, filtered);
  return true;
}
function clearSocketRates(socketId) {
  for (const key of rateBuckets2.keys()) {
    if (key.startsWith(`${socketId}:`)) {
      rateBuckets2.delete(key);
    }
  }
}
function sanitizeName(raw, fallback, maxLen = 20) {
  if (typeof raw !== "string") return fallback;
  const cleaned = raw.replace(/[<>"'`\x00-\x1F\x7F]/g, "").trim().slice(0, maxLen);
  return cleaned.length > 0 ? cleaned : fallback;
}
function sanitizeCharId(raw) {
  return typeof raw === "string" && ALLOWED_CHARS.has(raw) ? raw : "doraemon";
}
function sanitizeCharLevel(raw) {
  const n = Number(raw);
  if (!Number.isFinite(n)) return 1;
  return Math.max(1, Math.min(3, Math.floor(n)));
}
function sanitizeVisibility(raw, fallback = "private") {
  return raw === "public" || raw === "private" ? raw : fallback;
}
function sanitizeMaxPlayers(raw, fallback = 8) {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(2, Math.min(12, Math.floor(n)));
}
function sanitizeTeamSize(raw, fallback = 1) {
  const n = Number(raw);
  if (n === 1 || n === 2 || n === 3 || n === 4) return n;
  return fallback;
}
function sanitizeAccessories(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const item of raw) {
    if (typeof item === "string" && ALLOWED_ACCESSORIES.has(item) && !out.includes(item)) {
      out.push(item);
      if (out.length >= 2) break;
    }
  }
  return out;
}
function sanitizeAccLevels(raw) {
  const out = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [k, v] of Object.entries(raw)) {
    if (!ALLOWED_ACCESSORIES.has(k)) continue;
    const n = Number(v);
    if (Number.isFinite(n)) {
      out[k] = Math.max(1, Math.min(10, Math.floor(n)));
    }
  }
  return out;
}
function sanitizeRules(raw, prev) {
  const base = prev || {
    variant: "standard",
    teamSize: 1,
    mapId: "city",
    roundTime: 90,
    totalRounds: 3,
    weather: "random",
    dynamicWeather: true,
    rageEnabled: true,
    weatherEffectsEnabled: true
  };
  if (!raw || typeof raw !== "object") return base;
  const r = raw;
  const variant = typeof r.variant === "string" && ALLOWED_VARIANTS.has(r.variant) ? r.variant : base.variant;
  const teamSize = sanitizeTeamSize(r.teamSize, base.teamSize);
  const mapId = typeof r.mapId === "string" && ALLOWED_MAPS.has(r.mapId) ? r.mapId : base.mapId;
  const roundTime = [0, 60, 90, 120, 180].includes(Number(r.roundTime)) ? Number(r.roundTime) : base.roundTime;
  const parsedRounds = Math.floor(Number(r.totalRounds));
  const totalRounds = Number.isFinite(parsedRounds) && parsedRounds >= 1 && parsedRounds <= 15 ? parsedRounds : base.totalRounds;
  const weather = typeof r.weather === "string" && ALLOWED_WEATHERS.has(r.weather) ? r.weather : base.weather;
  return {
    variant,
    teamSize,
    mapId,
    roundTime,
    totalRounds,
    weather,
    dynamicWeather: typeof r.dynamicWeather === "boolean" ? r.dynamicWeather : base.dynamicWeather,
    rageEnabled: typeof r.rageEnabled === "boolean" ? r.rageEnabled : base.rageEnabled,
    weatherEffectsEnabled: typeof r.weatherEffectsEnabled === "boolean" ? r.weatherEffectsEnabled : base.weatherEffectsEnabled
  };
}
function generateRoomCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  for (let attempt = 0; attempt < 24; attempt++) {
    let code = "";
    const bytes = crypto3.randomBytes(6);
    for (let i = 0; i < 6; i++) {
      code += alphabet[bytes[i] % alphabet.length];
    }
    if (!rooms.has(code)) return code;
  }
  return crypto3.randomBytes(3).toString("hex").toUpperCase();
}
function getTeams(room) {
  const teamRed = [];
  const teamBlue = [];
  const cap = room.rules.teamSize;
  if (room.host.team !== 0 && room.host.team !== 1) {
    room.host.team = 0;
  }
  const allPlayers = [room.host, ...room.members];
  for (const p of allPlayers) {
    if (p.team === 0 && teamRed.length < cap) {
      teamRed.push(p);
    } else if (p.team === 1 && teamBlue.length < cap) {
      teamBlue.push(p);
    } else if (p.id === room.host.id) {
      if (teamRed.length < cap) {
        p.team = 0;
        teamRed.push(p);
      } else {
        p.team = 1;
        teamBlue.push(p);
      }
    } else {
      p.team = "spectator";
    }
  }
  return { teamRed, teamBlue };
}
function syncRoles(room) {
  if (room.rules.teamSize === 1 && room.members.length > 0) {
    const { teamBlue: teamBlue2 } = getTeams(room);
    if (teamBlue2.length === 0) {
      const candidate = room.members.find((m) => m.id === room.activeChallengerId && m.team !== 0) || room.members.find((m) => m.connected && m.team !== 0) || room.members.find((m) => m.team !== 0) || null;
      if (candidate) {
        candidate.team = 1;
      }
    }
  }
  const { teamRed, teamBlue } = getTeams(room);
  room.host.role = "host";
  room.host.ready = true;
  for (const m of room.members) {
    m.role = m.team === 0 || m.team === 1 ? "guest" : "spectator";
  }
  const primaryOpponent = room.host.team === 0 ? teamBlue[0] || null : teamRed[0] || null;
  room.activeChallengerId = primaryOpponent ? primaryOpponent.id : null;
  return primaryOpponent;
}
function findPlayerInRoom(room, memberId) {
  if (room.host.id === memberId) return room.host;
  return room.members.find((m) => m.id === memberId) || null;
}
function toPublicPlayer(p) {
  return {
    id: p.id,
    role: p.role,
    team: p.team,
    name: p.name,
    characterId: p.characterId,
    characterLevel: p.characterLevel,
    accessories: p.accessories,
    accessoryLevels: p.accessoryLevels,
    ready: p.ready,
    connected: p.connected,
    wins: p.wins
  };
}
function toPublicRoom(room) {
  const activeGuest = syncRoles(room);
  const { teamRed, teamBlue } = getTeams(room);
  return {
    code: room.code,
    roomName: room.roomName,
    visibility: room.visibility,
    maxPlayers: room.maxPlayers,
    status: room.status,
    countdownSeconds: room.countdownSeconds,
    host: toPublicPlayer(room.host),
    guest: activeGuest ? toPublicPlayer(activeGuest) : null,
    teamRed: teamRed.map(toPublicPlayer),
    teamBlue: teamBlue.map(toPublicPlayer),
    members: room.members.map(toPublicPlayer),
    activeChallengerId: room.activeChallengerId,
    autoRotateWinner: room.autoRotateWinner,
    rules: room.rules,
    expiresAt: room.expiresAt
  };
}
function getPublicRoomList() {
  const now = Date.now();
  const list = [];
  for (const room of rooms.values()) {
    if (room.visibility !== "public") continue;
    if (now > room.expiresAt) continue;
    list.push({
      code: room.code,
      roomName: room.roomName,
      hostName: room.host.name,
      status: room.status,
      memberCount: 1 + room.members.length,
      maxPlayers: room.maxPlayers,
      teamSize: room.rules.teamSize,
      variant: room.rules.variant,
      mapId: room.rules.mapId
    });
  }
  list.sort((a, b) => {
    const aWait = a.status === "waiting" ? 0 : 1;
    const bWait = b.status === "waiting" ? 0 : 1;
    if (aWait !== bWait) return aWait - bWait;
    return b.memberCount - a.memberCount;
  });
  return list;
}
function broadcastPublicRooms(io) {
  io.emit("room:public_list", getPublicRoomList());
}
function touchRoom(room) {
  const now = Date.now();
  room.lastActivityAt = now;
  room.expiresAt = now + ROOM_IDLE_TTL_MS;
}
function cancelCountdown(room) {
  if (room.countdownTimer) {
    clearInterval(room.countdownTimer);
    room.countdownTimer = null;
  }
  if (room.status === "countdown") {
    room.status = "waiting";
    room.countdownSeconds = 0;
  }
}
function destroyRoom(io, room, reason, message) {
  cancelCountdown(room);
  if (room.host.disconnectTimer) clearTimeout(room.host.disconnectTimer);
  socketToRoom.delete(room.host.socketId);
  for (const m of room.members) {
    if (m.disconnectTimer) clearTimeout(m.disconnectTimer);
    socketToRoom.delete(m.socketId);
  }
  io.to(room.code).emit("room:closed", { code: room.code, reason, message });
  io.in(room.code).socketsLeave(room.code);
  rooms.delete(room.code);
  broadcastPublicRooms(io);
}
function leavePreviousMembership(io, socket) {
  const existing = socketToRoom.get(socket.id);
  if (!existing) return;
  const room = rooms.get(existing.code);
  socketToRoom.delete(socket.id);
  socket.leave(existing.code);
  if (!room) return;
  if (existing.memberId === room.host.id) {
    destroyRoom(io, room, "host_left", "Host \u0111\xE3 r\u1EDDi ph\xF2ng v\xE0 \u0111\xF3ng tr\u1EADn \u0111\u1EA5u.");
    return;
  }
  const idx = room.members.findIndex((m) => m.id === existing.memberId);
  if (idx < 0) return;
  const leaving = room.members[idx];
  if (leaving.disconnectTimer) clearTimeout(leaving.disconnectTimer);
  const wasSeated = leaving.team === 0 || leaving.team === 1;
  const wasPlaying = wasSeated && room.status === "playing";
  room.members.splice(idx, 1);
  room.lastInputSeqByMember.delete(leaving.id);
  if (wasSeated) {
    cancelCountdown(room);
    if (leaving.id === room.activeChallengerId) {
      room.activeChallengerId = null;
    }
    syncRoles(room);
    const { teamRed, teamBlue } = getTeams(room);
    if (wasPlaying && (teamRed.length === 0 || teamBlue.length === 0)) {
      room.status = "waiting";
    }
    touchRoom(room);
    io.to(room.code).emit("room:peer_left", {
      role: "guest",
      wasPlaying: wasPlaying && (teamRed.length === 0 || teamBlue.length === 0),
      message: wasPlaying ? `${leaving.name} \u0111\xE3 tho\xE1t tr\u1EADn \u0111\u1EA5u.` : `${leaving.name} \u0111\xE3 r\u1EDDi \u0111\u1ED9i h\xECnh.`
    });
  } else {
    touchRoom(room);
  }
  io.to(room.code).emit("room:state", toPublicRoom(room));
  broadcastPublicRooms(io);
}
function validateMatchReady(room) {
  syncRoles(room);
  const { teamRed, teamBlue } = getTeams(room);
  if (!room.host.connected) {
    return { ok: false, error: "Host ch\u01B0a k\u1EBFt n\u1ED1i \u1ED5n \u0111\u1ECBnh." };
  }
  if (teamRed.length === 0 || teamBlue.length === 0) {
    return {
      ok: false,
      error: "C\u1EA7n \xEDt nh\u1EA5t 1 ng\u01B0\u1EDDi ch\u01A1i \u1EDF c\u1EA3 \u0110\u1ED9i \u0110\u1ECF v\xE0 \u0110\u1ED9i Xanh \u0111\u1EC3 b\u1EAFt \u0111\u1EA7u."
    };
  }
  for (const p of [...teamRed, ...teamBlue]) {
    if (!p.connected) {
      return { ok: false, error: `${p.name} \u0111ang m\u1EA5t k\u1EBFt n\u1ED1i.` };
    }
    if (p.id !== room.host.id && !p.ready) {
      return { ok: false, error: `${p.name} ch\u01B0a nh\u1EA5n S\u1EB5n s\xE0ng.` };
    }
  }
  return { ok: true };
}
async function startServer() {
  loadDb();
  const app = express();
  app.use(express.json({ limit: "16kb" }));
  const httpServer = http.createServer(app);
  const io = new Server(httpServer, {
    cors: { origin: true, credentials: true },
    pingInterval: 1e4,
    pingTimeout: 8e3,
    maxHttpBufferSize: 512 * 1024
  });
  setupSocial(io, {
    getRoomInfo: (socketId) => {
      const membership = socketToRoom.get(socketId);
      if (!membership) return null;
      const room = rooms.get(membership.code);
      if (!room) return null;
      return {
        code: room.code,
        roomName: room.roomName,
        status: room.status,
        memberCount: 1 + room.members.length,
        maxPlayers: room.maxPlayers
      };
    }
  });
  app.get("/api/health", (_req, res) => {
    const stats = getPresenceStats();
    res.json({
      ok: true,
      activeRooms: rooms.size,
      online: stats.online,
      accounts: stats.accounts
    });
  });
  io.on("connection", (socket) => {
    socket.on("net:ping", (clientTs, ack) => {
      if (typeof ack === "function") {
        ack(Date.now(), typeof clientTs === "number" ? clientTs : Date.now());
      }
    });
    socket.on("room:list_public", (_payload, ack) => {
      const list = getPublicRoomList();
      ack?.({ ok: true, rooms: list });
      socket.emit("room:public_list", list);
    });
    socket.on("room:create", (payload, ack) => {
      if (!checkRateLimit(socket.id, "room_write", 8, 1e4)) {
        ack?.({ ok: false, error: "B\u1EA1n thao t\xE1c qu\xE1 nhanh, vui l\xF2ng th\u1EED l\u1EA1i sau v\xE0i gi\xE2y." });
        return;
      }
      leavePreviousMembership(io, socket);
      const p = payload && typeof payload === "object" ? payload : {};
      const code = generateRoomCode();
      const token = crypto3.randomUUID();
      const memberId = crypto3.randomUUID().slice(0, 10);
      const hostName = sanitizeName(p.name, "Player 1");
      const visibility = sanitizeVisibility(p.visibility, "private");
      const rules = sanitizeRules(p.rules);
      const maxPlayers = Math.max(rules.teamSize * 2, sanitizeMaxPlayers(p.maxPlayers, Math.max(6, rules.teamSize * 2)));
      const roomName = sanitizeName(p.roomName, `Ph\xF2ng c\u1EE7a ${hostName}`, 28);
      const now = Date.now();
      const room = {
        code,
        roomName,
        visibility,
        maxPlayers,
        autoRotateWinner: Boolean(p.autoRotateWinner),
        status: "waiting",
        countdownSeconds: 0,
        countdownTimer: null,
        host: {
          id: memberId,
          role: "host",
          team: 0,
          socketId: socket.id,
          token,
          name: hostName,
          characterId: sanitizeCharId(p.characterId),
          characterLevel: sanitizeCharLevel(p.characterLevel),
          accessories: sanitizeAccessories(p.accessories),
          accessoryLevels: sanitizeAccLevels(p.accessoryLevels),
          ready: true,
          connected: true,
          wins: 0,
          disconnectTimer: null
        },
        members: [],
        activeChallengerId: null,
        rules,
        expiresAt: now + ROOM_IDLE_TTL_MS,
        lastActivityAt: now,
        lastInputSeqByMember: /* @__PURE__ */ new Map(),
        lastSnapshotTick: -1,
        lastSnapshot: null
      };
      rooms.set(code, room);
      socketToRoom.set(socket.id, { code, memberId });
      socket.join(code);
      const state = toPublicRoom(room);
      ack?.({ ok: true, role: "host", memberId, playerToken: token, room: state });
      socket.emit("room:state", state);
      broadcastPublicRooms(io);
    });
    socket.on("room:join", (payload, ack) => {
      if (!checkRateLimit(socket.id, "room_write", 8, 1e4)) {
        ack?.({ ok: false, error: "B\u1EA1n th\u1EED v\xE0o ph\xF2ng qu\xE1 nhanh, vui l\xF2ng \u0111\u1EE3i." });
        return;
      }
      const p = payload && typeof payload === "object" ? payload : {};
      const code = typeof p.code === "string" ? p.code.trim().toUpperCase().replace(/[^A-Z0-9]/g, "") : "";
      if (code.length < 4 || code.length > 8) {
        ack?.({ ok: false, error: "M\xE3 ph\xF2ng kh\xF4ng h\u1EE3p l\u1EC7." });
        return;
      }
      const room = rooms.get(code);
      if (!room) {
        ack?.({ ok: false, error: "Ph\xF2ng kh\xF4ng t\u1ED3n t\u1EA1i ho\u1EB7c \u0111\xE3 h\u1EBFt h\u1EA1n." });
        return;
      }
      if (Date.now() > room.expiresAt) {
        destroyRoom(io, room, "expired", "Ph\xF2ng \u0111\xE3 h\u1EBFt h\u1EA1n do kh\xF4ng ho\u1EA1t \u0111\u1ED9ng.");
        ack?.({ ok: false, error: "Ph\xF2ng \u0111\xE3 h\u1EBFt h\u1EA1n." });
        return;
      }
      if (1 + room.members.length >= room.maxPlayers) {
        ack?.({ ok: false, error: `Ph\xF2ng \u0111\xE3 \u0111\u1EA7y (${room.maxPlayers}/${room.maxPlayers} ng\u01B0\u1EDDi)!` });
        return;
      }
      leavePreviousMembership(io, socket);
      const token = crypto3.randomUUID();
      const memberId = crypto3.randomUUID().slice(0, 10);
      const { teamRed, teamBlue } = getTeams(room);
      const cap = room.rules.teamSize;
      let assignedTeam = "spectator";
      if (room.status === "waiting" || room.status === "ended") {
        if (teamBlue.length < cap && teamBlue.length <= teamRed.length) {
          assignedTeam = 1;
        } else if (teamRed.length < cap) {
          assignedTeam = 0;
        } else if (teamBlue.length < cap) {
          assignedTeam = 1;
        }
      }
      const member = {
        id: memberId,
        role: assignedTeam === "spectator" ? "spectator" : "guest",
        team: assignedTeam,
        socketId: socket.id,
        token,
        name: sanitizeName(p.name, `Ng\u01B0\u1EDDi ch\u01A1i ${room.members.length + 2}`),
        characterId: sanitizeCharId(p.characterId),
        characterLevel: sanitizeCharLevel(p.characterLevel),
        accessories: sanitizeAccessories(p.accessories),
        accessoryLevels: sanitizeAccLevels(p.accessoryLevels),
        ready: false,
        connected: true,
        wins: 0,
        disconnectTimer: null
      };
      room.members.push(member);
      syncRoles(room);
      touchRoom(room);
      socketToRoom.set(socket.id, { code, memberId: member.id });
      socket.join(code);
      const state = toPublicRoom(room);
      ack?.({
        ok: true,
        role: member.role,
        memberId: member.id,
        playerToken: token,
        room: state,
        lastSnapshot: room.status === "playing" ? room.lastSnapshot : null
      });
      io.to(code).emit("room:state", state);
      broadcastPublicRooms(io);
    });
    socket.on("room:rejoin", (payload, ack) => {
      const p = payload && typeof payload === "object" ? payload : {};
      const code = typeof p.code === "string" ? p.code.trim().toUpperCase() : "";
      const token = typeof p.playerToken === "string" ? p.playerToken : "";
      const room = rooms.get(code);
      if (!room || !token) {
        ack?.({ ok: false, error: "Ph\xF2ng kh\xF4ng c\xF2n t\u1ED3n t\u1EA1i." });
        return;
      }
      let matched = null;
      if (room.host.token === token) matched = room.host;
      else matched = room.members.find((m) => m.token === token) || null;
      if (!matched) {
        ack?.({ ok: false, error: "Phi\xEAn k\u1EBFt n\u1ED1i kh\xF4ng h\u1EE3p l\u1EC7." });
        return;
      }
      if (matched.disconnectTimer) {
        clearTimeout(matched.disconnectTimer);
        matched.disconnectTimer = null;
      }
      socketToRoom.delete(matched.socketId);
      matched.socketId = socket.id;
      matched.connected = true;
      socketToRoom.set(socket.id, { code, memberId: matched.id });
      socket.join(code);
      touchRoom(room);
      const state = toPublicRoom(room);
      ack?.({
        ok: true,
        role: matched.role,
        memberId: matched.id,
        room: state,
        lastSnapshot: room.status === "playing" ? room.lastSnapshot : null
      });
      io.to(code).emit("room:state", state);
      if (matched.role !== "spectator") {
        socket.to(code).emit("room:peer_reconnected", {
          role: matched.role,
          name: matched.name
        });
      }
    });
    socket.on("room:select", (payload) => {
      if (!checkRateLimit(socket.id, "lobby_update", 20, 5e3)) return;
      const membership = socketToRoom.get(socket.id);
      if (!membership) return;
      const room = rooms.get(membership.code);
      if (!room || room.status !== "waiting" && room.status !== "ended") return;
      const player = findPlayerInRoom(room, membership.memberId);
      if (!player) return;
      const p = payload && typeof payload === "object" ? payload : {};
      if (p.characterId !== void 0) player.characterId = sanitizeCharId(p.characterId);
      if (p.characterLevel !== void 0) player.characterLevel = sanitizeCharLevel(p.characterLevel);
      if (p.accessories !== void 0) player.accessories = sanitizeAccessories(p.accessories);
      if (p.accessoryLevels !== void 0) player.accessoryLevels = sanitizeAccLevels(p.accessoryLevels);
      if (p.name !== void 0) player.name = sanitizeName(p.name, player.name);
      touchRoom(room);
      io.to(room.code).emit("room:state", toPublicRoom(room));
      if (player.role === "host" && p.name !== void 0) {
        broadcastPublicRooms(io);
      }
    });
    socket.on("room:switch_team", (payload, ack) => {
      if (!checkRateLimit(socket.id, "lobby_update", 15, 5e3)) return;
      const membership = socketToRoom.get(socket.id);
      if (!membership) return;
      const room = rooms.get(membership.code);
      if (!room || room.status !== "waiting" && room.status !== "ended") {
        ack?.({ ok: false, error: "Kh\xF4ng th\u1EC3 \u0111\u1ED5i \u0111\u1ED9i khi tr\u1EADn \u0111ang di\u1EC5n ra." });
        return;
      }
      const player = findPlayerInRoom(room, membership.memberId);
      if (!player) return;
      const p = payload && typeof payload === "object" ? payload : {};
      const targetTeam = p.targetTeam === 0 || p.targetTeam === 1 || p.targetTeam === "spectator" ? p.targetTeam : null;
      if (targetTeam === null) {
        ack?.({ ok: false, error: "\u0110\u1ED9i m\u1EE5c ti\xEAu kh\xF4ng h\u1EE3p l\u1EC7." });
        return;
      }
      if (player.id === room.host.id && targetTeam === "spectator") {
        ack?.({ ok: false, error: "Host ph\u1EA3i \u1EDF m\u1ED9t trong hai \u0111\u1ED9i thi \u0111\u1EA5u." });
        return;
      }
      if (player.team === targetTeam) {
        ack?.({ ok: true, room: toPublicRoom(room) });
        return;
      }
      const { teamRed, teamBlue } = getTeams(room);
      const cap = room.rules.teamSize;
      if (targetTeam === 0 && teamRed.length >= cap) {
        ack?.({ ok: false, error: `\u0110\u1ED9i \u0110\u1ECF \u0111\xE3 \u0111\u1EE7 ${cap}/${cap} ng\u01B0\u1EDDi.` });
        return;
      }
      if (targetTeam === 1 && teamBlue.length >= cap) {
        ack?.({ ok: false, error: `\u0110\u1ED9i Xanh \u0111\xE3 \u0111\u1EE7 ${cap}/${cap} ng\u01B0\u1EDDi.` });
        return;
      }
      cancelCountdown(room);
      player.team = targetTeam;
      if (player.id !== room.host.id) {
        player.ready = false;
      }
      syncRoles(room);
      touchRoom(room);
      const state = toPublicRoom(room);
      io.to(room.code).emit("room:state", state);
      ack?.({ ok: true, room: state });
    });
    socket.on("room:ready", (payload) => {
      if (!checkRateLimit(socket.id, "lobby_update", 15, 5e3)) return;
      const membership = socketToRoom.get(socket.id);
      if (!membership) return;
      const room = rooms.get(membership.code);
      if (!room) return;
      const player = findPlayerInRoom(room, membership.memberId);
      if (!player) return;
      const p = payload && typeof payload === "object" ? payload : {};
      player.ready = player.id === room.host.id ? true : Boolean(p.ready);
      if (!player.ready && room.status === "countdown" && (player.team === 0 || player.team === 1)) {
        cancelCountdown(room);
      }
      touchRoom(room);
      io.to(room.code).emit("room:state", toPublicRoom(room));
    });
    socket.on("room:update_rules", (payload) => {
      if (!checkRateLimit(socket.id, "lobby_update", 20, 5e3)) return;
      const membership = socketToRoom.get(socket.id);
      if (!membership) return;
      const room = rooms.get(membership.code);
      if (!room || membership.memberId !== room.host.id) return;
      if (room.status !== "waiting" && room.status !== "ended") return;
      const prevSize = room.rules.teamSize;
      room.rules = sanitizeRules(payload, room.rules);
      room.maxPlayers = Math.max(room.maxPlayers, room.rules.teamSize * 2);
      if (room.rules.teamSize !== prevSize) {
        cancelCountdown(room);
        if (room.rules.teamSize > prevSize) {
          for (const m of room.members) {
            if (m.team !== "spectator") continue;
            const { teamRed, teamBlue } = getTeams(room);
            if (teamBlue.length < room.rules.teamSize && teamBlue.length <= teamRed.length) {
              m.team = 1;
              m.ready = false;
            } else if (teamRed.length < room.rules.teamSize) {
              m.team = 0;
              m.ready = false;
            } else if (teamBlue.length < room.rules.teamSize) {
              m.team = 1;
              m.ready = false;
            }
          }
        }
      }
      syncRoles(room);
      touchRoom(room);
      io.to(room.code).emit("room:state", toPublicRoom(room));
      broadcastPublicRooms(io);
    });
    socket.on("room:update_settings", (payload) => {
      if (!checkRateLimit(socket.id, "lobby_update", 15, 5e3)) return;
      const membership = socketToRoom.get(socket.id);
      if (!membership) return;
      const room = rooms.get(membership.code);
      if (!room || membership.memberId !== room.host.id) return;
      const p = payload && typeof payload === "object" ? payload : {};
      if (p.visibility !== void 0) room.visibility = sanitizeVisibility(p.visibility, room.visibility);
      if (p.roomName !== void 0) room.roomName = sanitizeName(p.roomName, room.roomName, 28);
      if (p.maxPlayers !== void 0) {
        const minReq = Math.max(1 + room.members.length, room.rules.teamSize * 2);
        room.maxPlayers = Math.max(minReq, sanitizeMaxPlayers(p.maxPlayers, room.maxPlayers));
      }
      if (typeof p.autoRotateWinner === "boolean") {
        room.autoRotateWinner = p.autoRotateWinner;
      }
      touchRoom(room);
      io.to(room.code).emit("room:state", toPublicRoom(room));
      broadcastPublicRooms(io);
    });
    socket.on("room:set_challenger", (payload, ack) => {
      if (!checkRateLimit(socket.id, "lobby_update", 15, 5e3)) return;
      const membership = socketToRoom.get(socket.id);
      if (!membership) return;
      const room = rooms.get(membership.code);
      if (!room || membership.memberId !== room.host.id) {
        ack?.({ ok: false, error: "Ch\u1EC9 Host m\u1EDBi c\xF3 th\u1EC3 \u0111i\u1EC1u ch\u1EC9nh ng\u01B0\u1EDDi \u0111\u1EA5u." });
        return;
      }
      if (room.status === "playing") {
        ack?.({ ok: false, error: "Kh\xF4ng th\u1EC3 \u0111\u1ED5i ng\u01B0\u1EDDi \u0111\u1EA5u khi tr\u1EADn \u0111ang di\u1EC5n ra." });
        return;
      }
      const p = payload && typeof payload === "object" ? payload : {};
      const targetId = typeof p.memberId === "string" ? p.memberId : "";
      const target = room.members.find((m) => m.id === targetId);
      if (!target) {
        ack?.({ ok: false, error: "Kh\xF4ng t\xECm th\u1EA5y th\xE0nh vi\xEAn trong ph\xF2ng." });
        return;
      }
      cancelCountdown(room);
      const opponentTeam = room.host.team === 0 ? 1 : 0;
      const { teamRed, teamBlue } = getTeams(room);
      const oppRoster = opponentTeam === 1 ? teamBlue : teamRed;
      if (oppRoster.length >= room.rules.teamSize && oppRoster.length > 0) {
        const bumped = oppRoster[oppRoster.length - 1];
        if (bumped && bumped.id !== target.id) {
          bumped.team = "spectator";
          bumped.ready = false;
        }
      }
      target.team = opponentTeam;
      target.ready = false;
      room.activeChallengerId = target.id;
      syncRoles(room);
      touchRoom(room);
      const pub = toPublicRoom(room);
      io.to(room.code).emit("room:state", pub);
      ack?.({ ok: true, room: pub });
    });
    socket.on("room:chat", (payload) => {
      if (!checkRateLimit(socket.id, "room_chat", 10, 8e3)) return;
      const membership = socketToRoom.get(socket.id);
      if (!membership) return;
      const room = rooms.get(membership.code);
      if (!room) return;
      const player = findPlayerInRoom(room, membership.memberId);
      if (!player) return;
      const p = payload && typeof payload === "object" ? payload : {};
      const text = sanitizeName(p.text, "", 140);
      if (!text) return;
      touchRoom(room);
      io.to(room.code).emit("room:chat", {
        id: crypto3.randomUUID().slice(0, 8),
        senderName: player.name,
        senderRole: player.role,
        text,
        timestamp: Date.now()
      });
    });
    socket.on("room:start", (_payload, ack) => {
      if (!checkRateLimit(socket.id, "room_write", 6, 1e4)) return;
      const membership = socketToRoom.get(socket.id);
      if (!membership) return;
      const room = rooms.get(membership.code);
      if (!room || membership.memberId !== room.host.id) {
        ack?.({ ok: false, error: "Ch\u1EC9 Host m\u1EDBi c\xF3 quy\u1EC1n b\u1EAFt \u0111\u1EA7u tr\u1EADn \u0111\u1EA5u." });
        return;
      }
      if (room.status !== "waiting" && room.status !== "ended") return;
      const check = validateMatchReady(room);
      if (!check.ok) {
        ack?.({ ok: false, error: check.error });
        return;
      }
      cancelCountdown(room);
      room.status = "countdown";
      room.countdownSeconds = 3;
      room.lastInputSeqByMember.clear();
      room.lastSnapshotTick = -1;
      room.lastSnapshot = null;
      touchRoom(room);
      io.to(room.code).emit("room:state", toPublicRoom(room));
      broadcastPublicRooms(io);
      ack?.({ ok: true });
      room.countdownTimer = setInterval(() => {
        if (!rooms.has(room.code) || room.status !== "countdown") {
          cancelCountdown(room);
          return;
        }
        const recheck = validateMatchReady(room);
        if (!recheck.ok) {
          cancelCountdown(room);
          io.to(room.code).emit("room:state", toPublicRoom(room));
          broadcastPublicRooms(io);
          return;
        }
        room.countdownSeconds -= 1;
        if (room.countdownSeconds <= 0) {
          cancelCountdown(room);
          room.status = "playing";
          room.countdownSeconds = 0;
          touchRoom(room);
          const pub = toPublicRoom(room);
          io.to(room.code).emit("room:state", pub);
          io.to(room.code).emit("room:match_start", pub);
          broadcastPublicRooms(io);
        } else {
          io.to(room.code).emit("room:state", toPublicRoom(room));
        }
      }, 1e3);
    });
    socket.on("room:return_lobby", () => {
      const membership = socketToRoom.get(socket.id);
      if (!membership) return;
      const room = rooms.get(membership.code);
      if (!room || membership.memberId !== room.host.id) return;
      cancelCountdown(room);
      room.status = "waiting";
      room.lastSnapshot = null;
      room.lastInputSeqByMember.clear();
      room.lastSnapshotTick = -1;
      if (room.autoRotateWinner && room.rules.teamSize === 1 && room.members.length >= 2) {
        const currIdx = room.members.findIndex((m) => m.id === room.activeChallengerId);
        if (currIdx >= 0) {
          const prevMember = room.members[currIdx];
          const nextIdx = (currIdx + 1) % room.members.length;
          const nextMember = room.members[nextIdx];
          if (prevMember && nextMember && prevMember.id !== nextMember.id) {
            prevMember.team = "spectator";
            nextMember.team = room.host.team === 0 ? 1 : 0;
            room.activeChallengerId = nextMember.id;
          }
        }
      }
      for (const m of room.members) {
        m.ready = false;
      }
      syncRoles(room);
      touchRoom(room);
      const pub = toPublicRoom(room);
      io.to(room.code).emit("room:state", pub);
      io.to(room.code).emit("room:returned_lobby", pub);
      broadcastPublicRooms(io);
    });
    socket.on("room:leave", () => {
      leavePreviousMembership(io, socket);
    });
    socket.on("room:close", () => {
      const membership = socketToRoom.get(socket.id);
      if (!membership) return;
      const room = rooms.get(membership.code);
      if (!room || membership.memberId !== room.host.id) return;
      destroyRoom(io, room, "host_closed", "Host \u0111\xE3 \u0111\xF3ng ph\xF2ng.");
    });
    socket.on("battle:input", (payload) => {
      if (!checkRateLimit(socket.id, "battle_input", 45, 1e3)) return;
      const membership = socketToRoom.get(socket.id);
      if (!membership) return;
      const room = rooms.get(membership.code);
      if (!room || room.status !== "playing" || !room.host.connected) return;
      if (membership.memberId === room.host.id) return;
      const { teamRed, teamBlue } = getTeams(room);
      const seatedOrder = [...teamRed, ...teamBlue];
      const fighterIndex = seatedOrder.findIndex((p2) => p2.id === membership.memberId);
      if (fighterIndex < 0) return;
      if (!payload || typeof payload !== "object") return;
      const p = payload;
      const seq = Number(p.seq);
      const prevSeq = room.lastInputSeqByMember.get(membership.memberId) ?? -1;
      if (!Number.isInteger(seq) || seq < 0 || seq <= prevSeq) return;
      if (!p.actions || typeof p.actions !== "object") return;
      const rawActions = p.actions;
      const cleanActions = {};
      for (const act of CONTROL_ACTIONS) {
        cleanActions[act] = Boolean(rawActions[act]);
      }
      const dtd = p.doubleTapDashDir === -1 || p.doubleTapDashDir === 1 ? p.doubleTapDashDir : 0;
      room.lastInputSeqByMember.set(membership.memberId, seq);
      room.lastActivityAt = Date.now();
      io.to(room.host.socketId).emit("battle:input", {
        seq,
        actions: cleanActions,
        doubleTapDashDir: dtd,
        fighterIndex
      });
    });
    socket.on("battle:snapshot", (payload) => {
      if (!checkRateLimit(socket.id, "battle_snapshot", 40, 1e3)) return;
      const membership = socketToRoom.get(socket.id);
      if (!membership) return;
      const room = rooms.get(membership.code);
      if (!room || membership.memberId !== room.host.id || room.status !== "playing") return;
      if (!payload || typeof payload !== "object") return;
      const p = payload;
      const tick = Number(p.tick);
      if (!Number.isInteger(tick) || tick < 0 || tick <= room.lastSnapshotTick) return;
      if (!Array.isArray(p.fighters) || p.fighters.length < 2 || p.fighters.length > 8) return;
      room.lastSnapshotTick = tick;
      room.lastSnapshot = payload;
      room.lastActivityAt = Date.now();
      socket.to(room.code).emit("battle:snapshot", payload);
    });
    socket.on("battle:match_over", (payload) => {
      const membership = socketToRoom.get(socket.id);
      if (!membership) return;
      const room = rooms.get(membership.code);
      if (!room || membership.memberId !== room.host.id) return;
      const p = payload && typeof payload === "object" ? payload : {};
      const { teamRed, teamBlue } = getTeams(room);
      const winTeam = p.winnerTeam === 0 || p.winnerTeam === 1 ? p.winnerTeam : p.winner === "p1" ? 0 : p.winner === "p2" ? 1 : null;
      if (winTeam === 0) {
        for (const player of teamRed) player.wins += 1;
      } else if (winTeam === 1) {
        for (const player of teamBlue) player.wins += 1;
      }
      room.status = "ended";
      touchRoom(room);
      socket.to(room.code).emit("battle:match_over", payload);
      io.to(room.code).emit("room:state", toPublicRoom(room));
      broadcastPublicRooms(io);
    });
    socket.on("disconnect", () => {
      clearSocketRates(socket.id);
      const membership = socketToRoom.get(socket.id);
      if (!membership) return;
      const room = rooms.get(membership.code);
      if (!room) {
        socketToRoom.delete(socket.id);
        return;
      }
      const player = findPlayerInRoom(room, membership.memberId);
      if (!player || player.socketId !== socket.id) return;
      player.connected = false;
      if (player.id === room.host.id || player.team === 0 || player.team === 1) {
        cancelCountdown(room);
        socket.to(room.code).emit("room:peer_disconnected", {
          role: player.role,
          name: player.name,
          graceSeconds: Math.round(RECONNECT_GRACE_MS / 1e3)
        });
      }
      io.to(room.code).emit("room:state", toPublicRoom(room));
      if (player.disconnectTimer) clearTimeout(player.disconnectTimer);
      player.disconnectTimer = setTimeout(() => {
        const currentRoom = rooms.get(room.code);
        if (!currentRoom) return;
        const currentPlayer = findPlayerInRoom(currentRoom, membership.memberId);
        if (!currentPlayer || currentPlayer.connected) return;
        if (currentPlayer.id === currentRoom.host.id) {
          destroyRoom(
            io,
            currentRoom,
            "host_disconnected",
            "Host m\u1EA5t k\u1EBFt n\u1ED1i qu\xE1 l\xE2u, ph\xF2ng \u0111\xE3 \u0111\xF3ng."
          );
        } else {
          socketToRoom.delete(currentPlayer.socketId);
          currentRoom.lastInputSeqByMember.delete(currentPlayer.id);
          const idx = currentRoom.members.findIndex((m) => m.id === currentPlayer.id);
          const wasSeated = currentPlayer.team === 0 || currentPlayer.team === 1;
          const wasPlaying = wasSeated && currentRoom.status === "playing";
          if (idx >= 0) currentRoom.members.splice(idx, 1);
          if (wasSeated) {
            if (currentPlayer.id === currentRoom.activeChallengerId) {
              currentRoom.activeChallengerId = null;
            }
            syncRoles(currentRoom);
            const { teamRed, teamBlue } = getTeams(currentRoom);
            if (wasPlaying && (teamRed.length === 0 || teamBlue.length === 0)) {
              currentRoom.status = "waiting";
            }
            touchRoom(currentRoom);
            io.to(currentRoom.code).emit("room:peer_left", {
              role: "guest",
              wasPlaying: wasPlaying && (teamRed.length === 0 || teamBlue.length === 0),
              message: wasPlaying ? `${currentPlayer.name} m\u1EA5t k\u1EBFt n\u1ED1i qu\xE1 l\xE2u v\xE0 \u0111\xE3 tho\xE1t tr\u1EADn.` : `${currentPlayer.name} \u0111\xE3 m\u1EA5t k\u1EBFt n\u1ED1i.`
            });
          } else {
            touchRoom(currentRoom);
          }
          io.to(currentRoom.code).emit("room:state", toPublicRoom(currentRoom));
          broadcastPublicRooms(io);
        }
      }, RECONNECT_GRACE_MS);
    });
  });
  setInterval(() => {
    const now = Date.now();
    for (const room of rooms.values()) {
      if (now > room.expiresAt) {
        destroyRoom(io, room, "expired", "Ph\xF2ng \u0111\xE3 h\u1EBFt h\u1EA1n do qu\xE1 th\u1EDDi gian ch\u1EDD.");
      }
    }
  }, 3e4);
  const isDev = process.argv.includes("--dev");
  if (isDev) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path2.resolve(process.cwd(), "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      const indexFile = path2.resolve(distDir, "index.html");
      if (fs2.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send("Build output not found.");
      }
    });
  }
  httpServer.listen(PORT, "0.0.0.0", () => {
    console.log(`Frx Arena! server listening on http://0.0.0.0:${PORT}`);
  });
}
startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
