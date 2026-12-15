# Backups and restore

The app keeps everything in one SQLite file (`DATA_DIR/data.db`). Receipt screenshots
are in `DATA_DIR/private-receipts/` and CMS images in `DATA_DIR/uploads/`.

## What runs automatically

Every night at 02:00 Addis Ababa time the server:

1. Extends weekly series up to the booking horizon.
2. Deletes receipt screenshots of verified payments older than the retention setting
   (default 90 days). The payment record stays.
3. If `BACKUP_KEY` is set, takes a consistent snapshot of the database with SQLite's
   online backup API, encrypts it (AES-256-GCM, key derived with scrypt), and writes
   `yerasweg-<timestamp>.db.enc` to `BACKUP_DIR` (default `DATA_DIR/backups`).
   The newest `BACKUP_KEEP` files are kept (default 14).

Logs only say whether the backup was written. They contain no client data.

## Setup

1. Generate a key and keep a copy **off the server** (password manager):
   `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`
2. Set `BACKUP_KEY` in the server environment and restart.
3. Check the first backup by hand: `npm run backup:now`.

## Copy the backups off the server

A backup on the same disk does not survive a lost server. The app does not upload
anything itself. Copy `BACKUP_DIR` somewhere else every day after 02:00, for example:

- **VPS / Docker:** a host cron job with `rclone copy /data/backups remote:yerasweg-backups`
  (any S3, Backblaze B2 or Google Drive remote).
- **cPanel:** a cPanel cron job that runs `rclone` the same way, or cPanel's own
  account backup to a remote destination (FTPS/SFTP only).

The files are encrypted, so the remote storage never sees client data in readable form.

## Restore

1. Stop the app.
2. Decrypt the chosen backup to a new file (this never overwrites an existing file):
   ```
   BACKUP_KEY=<the key> npm run backup:restore -- backups/yerasweg-2026-12-15T23-00-00-000Z.db.enc restored.db
   ```
   It prints `integrity_check=ok` and the number of sessions, so you can check it is the right one.
3. Move the current `DATA_DIR/data.db` (and any `data.db-wal`, `data.db-shm`) aside, then copy
   `restored.db` to `DATA_DIR/data.db`.
4. Start the app and open Today and Money to check.

Receipt screenshots and CMS images are not inside the database backup. Include
`private-receipts/` and `uploads/` in the off-server copy if you need them.

## Tested

The restore path was tested on 2026-12-15 against a scratch database: an encrypted backup was
written, decrypted with `backup:restore` (`integrity_check=ok`), and a wrong key was rejected.
Repeat a restore test after any change to the server and at least every few months.
