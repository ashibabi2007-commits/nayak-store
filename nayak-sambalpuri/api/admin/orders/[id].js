import { updateOrderHandler } from '../../lib/handlers.js';
export default async function handler(req, res) {
  req.params = { ...(req.params || {}), id: req.query.id };
  if (req.method === 'PUT') return updateOrderHandler(req, res);
  return res.status(405).json({ error: 'Method not allowed' });
}
