import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, symlinkSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { safeDirectory } from "../../features/settings/backup.service.js";

test("safeDirectory allows default backup roots and their subdirectories", () => {
  assert.equal(safeDirectory("/backups"), "/backups");
  assert.equal(safeDirectory("/backups/daily"), "/backups/daily");
  assert.equal(safeDirectory("/var/backups/360booking"), "/var/backups/360booking");
  assert.equal(safeDirectory("/var/backups/360booking/2026"), "/var/backups/360booking/2026");
});

test("safeDirectory rejects relative, empty, null-byte, and out-of-root paths", () => {
  for (const candidate of [
    "",
    null,
    undefined,
    "backups",
    "./backups",
    "/backups\0/evil",
    "/etc",
    "/tmp",
    "/backups2",
    "/var/backups/other",
    "/backups/../etc",
    "/var/backups/360booking/../../etc",
  ]) {
    assert.throws(
      () => safeDirectory(candidate),
      (error) => error.status === 400 && error.code === "INVALID_BACKUP_PATH",
      `expected rejection for ${String(candidate)}`,
    );
  }
});

test("safeDirectory honors BACKUP_ROOT and blocks symlink escapes", () => {
  const tempRoot = mkdtempSync(path.join(os.tmpdir(), "backup-root-test-"));
  const allowedRoot = path.join(tempRoot, "allowed");
  const outsideDir = path.join(tempRoot, "outside");
  mkdirSync(allowedRoot);
  mkdirSync(outsideDir);
  symlinkSync(outsideDir, path.join(allowedRoot, "escape-link"));

  const previous = process.env.BACKUP_ROOT;
  process.env.BACKUP_ROOT = allowedRoot;
  try {
    assert.equal(safeDirectory(allowedRoot), allowedRoot);
    assert.equal(safeDirectory(path.join(allowedRoot, "daily")), path.join(allowedRoot, "daily"));
    assert.throws(
      () => safeDirectory(path.join(allowedRoot, "escape-link", "nested")),
      (error) => error.status === 400 && error.code === "INVALID_BACKUP_PATH",
    );
  } finally {
    if (previous === undefined) {
      delete process.env.BACKUP_ROOT;
    } else {
      process.env.BACKUP_ROOT = previous;
    }
    rmSync(tempRoot, { recursive: true, force: true });
  }
});
