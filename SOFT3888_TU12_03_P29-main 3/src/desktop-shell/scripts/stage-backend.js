#!/usr/bin/env node

const fs = require('fs');
const fsp = fs.promises;
const path = require('path');

async function ensureExists(dir) {
  try {
    await fsp.access(dir, fs.constants.F_OK);
  } catch {
    throw new Error(`Backend build artifacts not found at ${dir}. Run "npm run build-backend" first.`);
  }
}

async function removeIfExists(dir) {
  await fsp.rm(dir, { recursive: true, force: true });
}

async function copyRecursive(src, dest) {
  const stats = await fsp.stat(src);
  if (stats.isDirectory()) {
    await fsp.mkdir(dest, { recursive: true });
    const entries = await fsp.readdir(src);
    for (const entry of entries) {
      await copyRecursive(path.join(src, entry), path.join(dest, entry));
    }
  } else {
    await fsp.copyFile(src, dest);
  }
}

async function chmodExecutableIfPresent(destDir) {
  if (process.platform === 'win32') return;
  const entries = await fsp.readdir(destDir);
  for (const entry of entries) {
    if (!entry.startsWith('soft3888_backend')) continue;
    try {
      await fsp.chmod(path.join(destDir, entry), 0o755);
    } catch (err) {
      console.warn(`Warning: failed to chmod ${entry}: ${err.message}`);
    }
  }
}

async function main() {
  const projectDir = path.resolve(__dirname, '..');
  const backendDist = path.resolve(projectDir, '../backend/dist');
  const targetDir = path.join(projectDir, 'backend');

  await ensureExists(backendDist);

  await removeIfExists(targetDir);
  await fsp.mkdir(targetDir, { recursive: true });

  const entries = await fsp.readdir(backendDist);
  if (entries.length === 0) {
    throw new Error(`Backend dist directory (${backendDist}) is empty. Did PyInstaller finish successfully?`);
  }

  for (const entry of entries) {
    const srcPath = path.join(backendDist, entry);
    const destPath = path.join(targetDir, entry);
    await copyRecursive(srcPath, destPath);
  }

  await chmodExecutableIfPresent(targetDir);

  console.log(`Staged backend artifacts in ${targetDir}`);
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
