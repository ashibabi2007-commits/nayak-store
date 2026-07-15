import { listOrdersHandler, createOrder } from '../lib/handlers.js';
export default async function handler(req, res) {
  if (req.method === 'GET') return listOrdersHandler(req, res);
  if (req.method === 'POST') return createOrder(req, res);
  return res.status(405).json({ error: 'Method not allowed' });
}
