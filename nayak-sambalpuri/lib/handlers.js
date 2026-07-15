// All API handlers. Framework-agnostic: (req, res) compatible with both
// Express (local / Render) and Vercel Node functions. Image handling branches
// on blobEnabled (Vercel Blob direct upload vs local file upload).
import crypto from 'crypto';
import qrcode from 'qrcode';
import {
  getSettings, saveSettings, listProducts, addProduct, updateProduct, deleteProduct,
  listOrders, addOrder, updateOrder
} from './db.js';
import { blobEnabled, removeImage } from './store.js';
import {
  verifyPassword, hashPassword, makeSession, validSession, parseCookies, setCookie, clearCookie
} from './auth.js';

const SESSION_DAYS = 7;
const effPrice = p => (p.salePrice && p.salePrice < p.price) ? p.salePrice : p.price;

async function authed(req, res) {
  const s = await getSettings();
  const cookies = parseCookies(req);
  if (!validSession(cookies.sid, s.sessionSecret)) {
    res.status(401).json({ error: 'Unauthorized' });
    return null;
  }
  return s;
}

/* --------------------------- Public: settings --------------------------- */
export async function getPublicSettings(req, res) {
  const s = await getSettings();
  res.json({
    storeName: s.storeName, tagline: s.tagline, contact: s.contact, address: s.address,
    upiId: s.upiId || '', paymentQr: s.paymentQr || '', currency: '₹'
  });
}

export async function putSettings(req, res) {
  const s = await authed(req, res); if (!s) return;
  const { storeName, tagline, contact, address, upiId, paymentQr } = req.body || {};
  if (storeName !== undefined) s.storeName = storeName;
  if (tagline !== undefined) s.tagline = tagline;
  if (contact !== undefined) s.contact = contact;
  if (address !== undefined) s.address = address;
  if (upiId !== undefined) s.upiId = (upiId || '').trim();
  if (blobEnabled) {
    if (paymentQr) s.paymentQr = paymentQr; // URL from Vercel Blob
  } else {
    if (req.file) { // local: qrImage uploaded
      if (s.paymentQr && !s.paymentQr.includes('blob')) removeImage(s.paymentQr);
      s.paymentQr = '/uploads/' + req.file.filename;
    }
  }
  await saveSettings(s);
  res.json({ ok: true, settings: {
    storeName: s.storeName, tagline: s.tagline, contact: s.contact, address: s.address,
    upiId: s.upiId, paymentQr: s.paymentQr
  }});
}

/* --------------------------- Public: products --------------------------- */
export async function getProducts(req, res) {
  const list = await listProducts();
  res.json(list);
}

/* --------------------------- Public: UPI QR --------------------------- */
export async function getUpiQr(req, res) {
  const s = await getSettings();
  const amount = parseFloat(req.query.amount);
  const note = req.query.note || (s.storeName || 'Payment');
  if (!s.upiId) return res.status(400).json({ error: 'UPI ID not configured' });
  if (!(amount > 0)) return res.status(400).json({ error: 'Invalid amount' });
  const upi = `upi://pay?pa=${encodeURIComponent(s.upiId)}&pn=${encodeURIComponent(s.storeName)}&am=${amount.toFixed(2)}&cu=INR&tn=${encodeURIComponent(note)}`;
  try {
    const dataUrl = await qrcode.toDataURL(upi, { width: 320, margin: 1 });
    res.json({ dataUrl, upi });
  } catch (e) { res.status(500).json({ error: 'QR generation failed' }); }
}

/* --------------------------- Public: orders --------------------------- */
export async function createOrder(req, res) {
  const { items, customerName, customerPhone, customerAddress } = req.body || {};
  if (!Array.isArray(items) || !items.length) return res.status(400).json({ error: 'Cart is empty' });
  if (!customerName || !customerPhone) return res.status(400).json({ error: 'Name and phone are required' });
  const products = await listProducts();
  let total = 0;
  const orderItems = [];
  for (const it of items) {
    const p = products.find(x => x.id === it.id);
    if (!p) return res.status(400).json({ error: 'A product is no longer available' });
    const qty = Math.max(1, parseInt(it.qty) || 1);
    total += effPrice(p) * qty;
    orderItems.push({ id: p.id, name: p.name, price: effPrice(p), qty, image: p.image });
  }
  const order = {
    id: 'ORD' + Date.now().toString().slice(-8) + crypto.randomBytes(2).toString('hex'),
    items: orderItems, total,
    customerName, customerPhone, customerAddress: customerAddress || '',
    status: 'Pending', createdAt: Date.now()
  };
  await addOrder(order);
  res.json({ ok: true, orderId: order.id, total });
}

/* --------------------------- Admin: auth --------------------------- */
export async function adminLogin(req, res) {
  const { password } = req.body || {};
  const s = await getSettings();
  if (!verifyPassword(password || '', s.passwordHash)) return res.status(401).json({ error: 'Invalid password' });
  setCookie(res, 'sid', makeSession(s.sessionSecret), { maxAge: SESSION_DAYS * 24 * 3600 * 1000 });
  res.json({ ok: true });
}
export async function adminLogout(req, res) {
  clearCookie(res, 'sid');
  res.json({ ok: true });
}
export async function adminCheck(req, res) {
  const s = await getSettings();
  const cookies = parseCookies(req);
  res.json({ loggedIn: validSession(cookies.sid, s.sessionSecret) });
}
export async function changePassword(req, res) {
  const s = await authed(req, res); if (!s) return;
  const { current, newPassword } = req.body || {};
  if (!verifyPassword(current || '', s.passwordHash)) return res.status(400).json({ error: 'Current password is incorrect' });
  if (!newPassword || newPassword.length < 4) return res.status(400).json({ error: 'New password must be at least 4 characters' });
  s.passwordHash = hashPassword(newPassword);
  await saveSettings(s);
  res.json({ ok: true });
}

/* --------------------------- Admin: products --------------------------- */
function parseImagesInput(req) {
  // Returns { images, removeImages }
  if (blobEnabled) {
    const images = Array.isArray(req.body.images) ? req.body.images : (req.body.images ? [req.body.images] : []);
    return { images: images.filter(Boolean), removeImages: req.body.removeImages };
  }
  // local: multer saved files + existing/remove from fields
  const newImgs = (req.files || []).map(f => '/uploads/' + f.filename);
  const existing = req.body.existingImages ? JSON.parse(req.body.existingImages) : null;
  return { newImgs, existing, removeImages: req.body.removeImages };
}

export async function addProductHandler(req, res) {
  const s = await authed(req, res); if (!s) return;
  const { name, price, description, category, salePrice } = req.body || {};
  const inp = parseImagesInput(req);
  const images = blobEnabled ? inp.images : [...(inp.existing || []), ...inp.newImgs];
  if (!name || !(parseFloat(price) >= 0) || images.length === 0) {
    (inp.newImgs || []).forEach(u => removeImage(u));
    return res.status(400).json({ error: 'Name, at least one photo and valid price are required' });
  }
  const product = {
    id: crypto.randomUUID(),
    name: name.trim(),
    price: parseFloat(price),
    salePrice: (salePrice !== undefined && salePrice !== '' && parseFloat(salePrice) >= 0) ? parseFloat(salePrice) : null,
    description: (description || '').trim(),
    category: (category || 'Saree').trim(),
    images, image: images[0], createdAt: Date.now()
  };
  const saved = await addProduct(product);
  res.json({ ok: true, product: saved });
}

export async function updateProductHandler(req, res) {
  const s = await authed(req, res); if (!s) return;
  const id = req.params.id;
  const existing = await listProducts();
  const cur = existing.find(p => p.id === id);
  if (!cur) return res.status(404).json({ error: 'Product not found' });
  const { name, price, description, category, salePrice } = req.body || {};
  const inp = parseImagesInput(req);
  let finalImages;
  if (blobEnabled) {
    finalImages = inp.images;
  } else {
    const kept = inp.existing || (cur.images && cur.images.length ? cur.images : [cur.image]);
    finalImages = [...kept, ...inp.newImgs];
  }
  // removals
  if (inp.removeImages) {
    let rm = [];
    try { rm = JSON.parse(inp.removeImages); } catch {}
    for (const u of rm) await removeImage(u);
    finalImages = finalImages.filter(x => !rm.includes(x));
  }
  if (finalImages.length === 0) {
    (inp.newImgs || []).forEach(u => removeImage(u));
    return res.status(400).json({ error: 'A product must have at least one photo' });
  }
  const patch = {
    name: name !== undefined ? name.trim() : cur.name,
    price: price !== undefined && parseFloat(price) >= 0 ? parseFloat(price) : cur.price,
    salePrice: salePrice !== undefined ? (salePrice === '' || salePrice == null ? null : parseFloat(salePrice)) : cur.salePrice,
    description: description !== undefined ? description.trim() : cur.description,
    category: category !== undefined ? category.trim() : cur.category,
    images: finalImages, image: finalImages[0]
  };
  const updated = await updateProduct(id, patch);
  res.json({ ok: true, product: updated });
}

export async function deleteProductHandler(req, res) {
  const s = await authed(req, res); if (!s) return;
  const imgs = await deleteProduct(req.params.id);
  for (const u of imgs) await removeImage(u);
  res.json({ ok: true });
}

/* --------------------------- Admin: orders --------------------------- */
export async function listOrdersHandler(req, res) {
  const s = await authed(req, res); if (!s) return;
  res.json(await listOrders());
}
export async function updateOrderHandler(req, res) {
  const s = await authed(req, res); if (!s) return;
  const { status } = req.body || {};
  const ok = await updateOrder(req.params.id, status);
  if (!ok) return res.status(404).json({ error: 'Order not found' });
  res.json({ ok: true });
}

/* --------------------------- Config (for frontend) --------------------------- */
export async function getConfig(req, res) {
  res.json({ blobEnabled });
}
