import { updateProductHandler, deleteProductHandler } from '../../lib/handlers.js';
export default async function handler(req, res) {
  req.params = { ...(req.params || {}), id: req.query.id };
  if (req.method === 'PUT') return updateProductHandler(req, res);
  if (req.method === 'DELETE') return deleteProductHandler(req, res);
  return res.status(405).json({ error: 'Method not allowed' });
}
