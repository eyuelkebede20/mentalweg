import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

let tempDir: string | null = null;

export function setup() {
  if (!process.env.DATA_DIR) {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'yerasweg-test-'));
    process.env.DATA_DIR = tempDir;
  }
  process.env.NODE_ENV = 'test';
  process.env.VITEST = 'true';
}

export function teardown() {
  if (tempDir && fs.existsSync(tempDir)) {
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // Ignore Windows file-lock cleanup warnings after SQLite close
    }
  }
}
