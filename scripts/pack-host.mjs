import fs from 'fs';
import path from 'path';

const rootDir = process.cwd();
const distDir = path.join(rootDir, 'dist');
const serverBundle = path.join(rootDir, 'server.js');
const hostDir = path.join(rootDir, 'host');
const pkgPath = path.join(rootDir, 'package.json');

if (!fs.existsSync(distDir) || !fs.existsSync(serverBundle)) {
  console.error('Missing dist/ or server.js. Run "npm run build" first.');
  process.exit(1);
}

const rootPkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
const hostPkg = {
  name: rootPkg.name || 'frx-arena',
  private: true,
  version: rootPkg.version || '1.0.0',
  type: 'module',
  scripts: {
    start: 'node server.js',
  },
  dependencies: {
    express: rootPkg.dependencies?.express || '^4.21.2',
    socket: undefined,
    'socket.io': rootPkg.dependencies?.['socket.io'] || '^4.8.4',
  },
};
delete hostPkg.dependencies.socket;

fs.mkdirSync(hostDir, { recursive: true });
const hostDistDir = path.join(hostDir, 'dist');
fs.rmSync(hostDistDir, { recursive: true, force: true });
fs.cpSync(distDir, hostDistDir, { recursive: true });
fs.copyFileSync(serverBundle, path.join(hostDir, 'server.js'));
fs.writeFileSync(path.join(hostDir, 'package.json'), JSON.stringify(hostPkg, null, 2) + '\n', 'utf8');

console.log('Packed host/ successfully (preserved host/data, host/.env, host/node_modules): dist/, server.js, package.json');
