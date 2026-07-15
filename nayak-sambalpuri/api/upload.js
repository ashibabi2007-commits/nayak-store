import { handleUpload } from '@vercel/blob/server';
import { getSettings } from '../lib/db.js';
import { parseCookies, validSession } from '../lib/auth.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end();
  // Only the store owner may upload
  const s = await getSettings();
  if (!validSession(parseCookies(req).sid, s.sessionSecret)) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  try {
    const jsonResponse = await handleUpload({
      body: req.body,
      request: req,
      token: process.env.BLOB_READ_WRITE_TOKEN,
      onUploadCompleted: async ({ blob }) => {
        // hook for post-upload work if needed
      }
    });
    return res.status(200).json(jsonResponse);
  } catch (e) {
    return res.status(400).json({ error: e.message || 'Upload failed' });
  }
}
