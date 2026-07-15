// Data layer: Neon/Supabase Postgres when DATABASE_URL is set, else local JSON files.
// Tables are created automatically on first use (no manual SQL needed).
// On Vercel's first deploy, any products present in the bundled data/ + uploads/
// are uploaded to Blob and inserted into Postgres (one-time seed).
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import crypto from 'crypto';
import pkg from 'pg';
import { hashPassword } from './auth.js';

const { Pool } = pkg;
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

export const UPLOADS_DIR = process.env.UPLOADS_DIR ? path.resolve(process.env.UPLOADS_DIR) : path.join(ROOT, 'uploads');
const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(ROOT, 'data');

export const useDb = !!process.env.DATABASE_URL;
let pool = null;
if (useDb) {
  pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
}

function readJSON(file, fallback) {
  try { if (!fs.existsSync(file)) return fallback; return JSON.parse(fs.readFileSync(file, 'utf-8')); }
  catch { return fallback; }
}
function writeJSON(file, data) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(data, null, 2)); }

const PRODUCTS_FILE = path.join(DATA_DIR, 'products.json');
const SETTINGS_FILE = path.join(DATA_DIR, 'settings.json');
const ORDERS_FILE = path.join(DATA_DIR, 'orders.json');

function defaultSettings() {
  return {
    storeName: 'Nayak Sambalpuri Bastralaya',
    tagline: 'Manufacturer Of Sambalpuri cotton and silk saree',
    contact: '9337424250',
    address: 'Sindurpank Chowk, Dist-Sambalpur, Odisha',
    upiId: '',
    paymentQr: '',
    passwordHash: hashPassword('admin123'),
    sessionSecret: crypto.randomBytes(32).toString('hex'),
    setupDone: true
  };
}

function rowToProduct(row) {
  return {
    id: row.id, name: row.name, price: Number(row.price),
    salePrice: row.sale_price != null ? Number(row.sale_price) : null,
    description: row.description || '', category: row.category || 'Saree',
    images: Array.isArray(row.images) ? row.images : (row.image ? [row.image] : []),
    image: row.image, createdAt: Number(row.created_at)
  };
}

/* ----------------------------- Settings ----------------------------- */
async function _getSettings() {
  if (useDb) {
    const r = await pool.query('SELECT data FROM settings WHERE id=1');
    if (r.rows.length) {
      const s = r.rows[0].data;
      if (!s.sessionSecret) { s.sessionSecret = crypto.randomBytes(32).toString('hex'); await _saveSettings(s); }
      return s;
    }
    const def = defaultSettings();
    await _saveSettings(def);
    return def;
  }
  let s = readJSON(SETTINGS_FILE, null);
  if (!s) { s = defaultSettings(); _saveSettings(s); }
  if (!s.sessionSecret) { s.sessionSecret = crypto.randomBytes(32).toString('hex'); _saveSettings(s); }
  return s;
}
async function _saveSettings(s) {
  if (useDb) {
    await pool.query(
      'INSERT INTO settings (id, data) VALUES (1, $1::jsonb) ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data',
      [JSON.stringify(s)]
    );
    return;
  }
  writeJSON(SETTINGS_FILE, s);
}

/* ----------------------------- Products ----------------------------- */
async function _listProducts() {
  if (useDb) {
    const r = await pool.query('SELECT * FROM products ORDER BY created_at DESC');
    return r.rows.map(rowToProduct);
  }
  return readJSON(PRODUCTS_FILE, []);
}
async function _addProduct(p) {
  if (useDb) {
    const r = await pool.query(
      `INSERT INTO products (id, name, price, sale_price, description, category, images, image, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9) RETURNING *`,
      [p.id, p.name, p.price, p.salePrice, p.description, p.category, JSON.stringify(p.images), p.image, p.createdAt]
    );
    return rowToProduct(r.rows[0]);
  }
  const arr = readJSON(PRODUCTS_FILE, []);
  arr.push(p);
  writeJSON(PRODUCTS_FILE, arr);
  return p;
}
async function _updateProduct(id, patch) {
  if (useDb) {
    const r = await pool.query(
      `UPDATE products SET name=$2, price=$3, sale_price=$4, description=$5, category=$6, images=$7::jsonb, image=$8
       WHERE id=$1 RETURNING *`,
      [id, patch.name, patch.price, patch.salePrice, patch.description, patch.category, JSON.stringify(patch.images), patch.image]
    );
    return r.rows[0] ? rowToProduct(r.rows[0]) : null;
  }
  const arr = readJSON(PRODUCTS_FILE, []);
  const idx = arr.findIndex(p => p.id === id);
  if (idx === -1) return null;
  arr[idx] = { ...arr[idx], ...patch };
  writeJSON(PRODUCTS_FILE, arr);
  return arr[idx];
}
async function _deleteProduct(id) {
  if (useDb) {
    const r = await pool.query('DELETE FROM products WHERE id=$1 RETURNING images', [id]);
    return r.rows[0] ? r.rows[0].images : [];
  }
  const arr = readJSON(PRODUCTS_FILE, []);
  const p = arr.find(x => x.id === id);
  const remaining = arr.filter(x => x.id !== id);
  writeJSON(PRODUCTS_FILE, remaining);
  return p ? (p.images && p.images.length ? p.images : (p.image ? [p.image] : [])) : [];
}

/* ----------------------------- Orders ----------------------------- */
async function _listOrders() {
  if (useDb) {
    const r = await pool.query('SELECT * FROM orders ORDER BY created_at DESC');
    return r.rows.map(o => ({
      id: o.id, items: o.items, total: Number(o.total),
      customerName: o.customer_name, customerPhone: o.customer_phone,
      customerAddress: o.customer_address, status: o.status, createdAt: Number(o.created_at)
    }));
  }
  return readJSON(ORDERS_FILE, []);
}
async function _addOrder(o) {
  if (useDb) {
    const r = await pool.query(
      `INSERT INTO orders (id, items, total, customer_name, customer_phone, customer_address, status, created_at)
       VALUES ($1,$2::jsonb,$3,$4,$5,$6,$7,$8) RETURNING *`,
      [o.id, JSON.stringify(o.items), o.total, o.customerName, o.customerPhone, o.customerAddress, o.status, o.createdAt]
    );
    return r.rows[0];
  }
  const arr = readJSON(ORDERS_FILE, []);
  arr.push(o);
  writeJSON(ORDERS_FILE, arr);
  return o;
}
async function _updateOrder(id, status) {
  if (useDb) {
    const r = await pool.query('UPDATE orders SET status=$2 WHERE id=$1 RETURNING *', [id, status]);
    return r.rows[0] ? true : false;
  }
  const arr = readJSON(ORDERS_FILE, []);
  const idx = arr.findIndex(o => o.id === id);
  if (idx === -1) return false;
  arr[idx].status = status;
  writeJSON(ORDERS_FILE, arr);
  return true;
}

/* ----------------------------- Init / migrate / seed ----------------------------- */
async function initSeed() {
  if (!useDb) return;
  const local = readJSON(PRODUCTS_FILE, []);
  if (!local.length) return;
  const cnt = await pool.query('SELECT COUNT(*)::int AS c FROM products');
  if (cnt.rows[0].c > 0) return; // already seeded
  const token = process.env.BLOB_READ_WRITE_TOKEN;
  if (!token) return; // nothing to upload images with
  const { put } = await import('@vercel/blob');
  for (const p of local) {
    const imgs = (p.images && p.images.length) ? p.images : (p.image ? [p.image] : []);
    const newImgs = [];
    for (const img of imgs) {
      const fname = path.basename(img);
      const fpath = path.join(UPLOADS_DIR, fname);
      if (fs.existsSync(fpath)) {
        const buf = fs.readFileSync(fpath);
        const ext = (path.extname(fname) || '.jpg').slice(1);
        const ct = ext === 'jpg' ? 'image/jpeg' : 'image/' + ext;
        const { url } = await put(`sarees/${Date.now()}-${crypto.randomBytes(3).toString('hex')}.${ext === 'jpg' ? 'jpg' : ext}`, buf, { access: 'public', token, contentType: ct });
        newImgs.push(url);
      } else {
        newImgs.push(img);
      }
    }
    await _addProduct({ ...p, images: newImgs, image: newImgs[0] });
  }
}

async function initDb() {
  if (useDb) {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS settings (
        id INT PRIMARY KEY DEFAULT 1,
        data JSONB NOT NULL
      );
      CREATE TABLE IF NOT EXISTS products (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        price NUMERIC(12,2) NOT NULL,
        sale_price NUMERIC(12,2),
        description TEXT,
        category TEXT,
        images JSONB,
        image TEXT,
        created_at BIGINT
      );
      CREATE TABLE IF NOT EXISTS orders (
        id TEXT PRIMARY KEY,
        items JSONB,
        total NUMERIC(12,2),
        customer_name TEXT,
        customer_phone TEXT,
        customer_address TEXT,
        status TEXT,
        created_at BIGINT
      );
    `);
    await initSeed();
  } else {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  }
  await _getSettings();
}

// Single init per process/instance; all queries await it (Vercel cold starts).
export const readyPromise = initDb().catch(e => console.error('initDb failed:', e));
const withReady = fn => (...args) => readyPromise.then(() => fn(...args));

export const getSettings = withReady(_getSettings);
export const saveSettings = withReady(_saveSettings);
export const listProducts = withReady(_listProducts);
export const addProduct = withReady(_addProduct);
export const updateProduct = withReady(_updateProduct);
export const deleteProduct = withReady(_deleteProduct);
export const listOrders = withReady(_listOrders);
export const addOrder = withReady(_addOrder);
export const updateOrder = withReady(_updateOrder);
export { initDb };
