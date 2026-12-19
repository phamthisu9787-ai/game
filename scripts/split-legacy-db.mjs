// Tách data/db.json (format cũ) thành: global.json + users/<username>.json (mỗi tài khoản 1 file).
// Dùng: node scripts/split-legacy-db.mjs <thư-mục-data>   (mặc định ./data)
// Nội dung được giữ NGUYÊN VĂN, không thay đổi dữ liệu nào.
import fs from 'fs';
import path from 'path';

const dataDir = path.resolve(process.argv[2] || 'data');
const legacy = path.join(dataDir, 'db.json');
if (!fs.existsSync(legacy)) {
  console.error(`Không tìm thấy ${legacy}`);
  process.exit(1);
}
const db = JSON.parse(fs.readFileSync(legacy, 'utf8'));
const usersDir = path.join(dataDir, 'users');
fs.mkdirSync(usersDir, { recursive: true });

const taken = new Set();
for (const u of db.users || []) {
  const stem = String(u.username).toLowerCase().replace(/[^a-z0-9_]/g, '_') || 'user';
  let name = `${stem}.json`;
  if (taken.has(name)) name = `${stem}-${String(u.id).slice(0, 8)}.json`;
  taken.add(name);
  fs.writeFileSync(path.join(usersDir, name), JSON.stringify(u, null, 2), 'utf8');
}
fs.writeFileSync(
  path.join(dataDir, 'global.json'),
  JSON.stringify(
    {
      format: 2,
      version: 1,
      sessions: db.sessions || [],
      giftCodes: db.giftCodes || [],
      events: db.events || { x2CoinBoost: false, updatedAt: 0 },
      directMessages: db.directMessages || {},
      whatsNew: db.whatsNew,
      customWhatsNewEnabled: Boolean(db.customWhatsNewEnabled),
    },
    null,
    2
  ),
  'utf8'
);
fs.renameSync(legacy, `${legacy}.migrated`);
console.log(`Đã tách ${taken.size} tài khoản -> ${usersDir}; dữ liệu chung -> global.json`);
