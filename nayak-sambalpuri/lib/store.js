// Image storage helpers. On Vercel (BLOB_READ_WRITE_TOKEN set) images live in
// Vercel Blob and are uploaded directly by the browser. Locally they are saved
// as files in UPLOADS_DIR. This module just handles *deletion* of an image
// (by URL or path) in either mode.
import { del } from '@vercel/blob';
import fs from 'fs';
import path from 'path';
import { UPLOADS_DIR } from './db.js';

export const blobEnabled = !!process.env.BLOB_READ_WRITE_TOKEN;

export async function removeImage(url) {
  if (!url) return;
  if (blobEnabled && url.includes('blob.vercel-storage.com')) {
    try { await del(url, { token: process.env.BLOB_READ_WRITE_TOKEN }); } catch (e) { /* ignore */ }
  } else {
    try {
      const p = path.join(UPLOADS_DIR, path.basename(url));
      if (fs.existsSync(p)) fs.unlinkSync(p);
    } catch (e) { /* ignore */ }
  }
}
