import { getPublicSettings } from '../lib/handlers.js';
export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  return getPublicSettings(req, res);
}
