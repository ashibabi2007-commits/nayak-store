// Local / Render runner. Serves the static frontend and mounts the shared API
// handlers. When BLOB_READ_WRITE_TOKEN is absent (local/Render), product & QR
// images are uploaded as files via multer. When DATABASE_URL is absent, data is
// stored in local JSON files.
import express from 'express';
import multer from 'multer';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { initDb, UPLOADS_DIR } from './lib/db.js';
import { blobEnabled } from './lib/store.js';
import * as H from './lib/handlers.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, 'public');
const PORT = process.env.PORT || 3000;

const imageFilter = (req, file, cb) => {
  const allowed = ['.jpg', '.jpeg', '.png', '.webp', '.gif'];
  if (allowed.includes(path.extname(file.originalname).toLowerCase())) cb(null, true);
  else cb(new Error('Only image files are allowed (jpg, png, webp, gif).'));
};
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOADS_DIR),
  filename: (req, file, cb) => cb(null, Date.now() + '-' + crypto.randomBytes(4).toString('hex') + path.extname(file.originalname).toLowerCase())
});
const uploadMulti = multer({ storage, limits: { fileSize: 12 * 1024 * 1024 }, fileFilter: imageFilter }).array('images', 12);
const uploadQr = multer({ storage, limits: { fileSize: 12 * 1024 * 1024 }, fileFilter: imageFilter }).single('qrImage');

const app = express();
app.use('/uploads', express.static(UPLOADS_DIR));
app.use(express.static(PUBLIC_DIR));
app.use(express.json({ limit: '10mb' }));

// Apply multer only in local (non-blob) mode; Vercel uses direct Blob upload.
function withUpload(handler, mw) {
  return (req, res, next) => {
    if (blobEnabled || !mw) return handler(req, res);
    mw(req, res, err => { if (err) return res.status(400).json({ error: err.message }); handler(req, res); });
  };
}

app.get('/api/settings', H.getPublicSettings);
app.post('/api/admin/settings', withUpload(H.putSettings, uploadQr));
app.get('/api/admin/check', H.adminCheck);
app.post('/api/admin/login', H.adminLogin);
app.post('/api/admin/logout', H.adminLogout);
app.post('/api/admin/change-password', H.changePassword);
app.get('/api/products', H.getProducts);
app.get('/api/upi-qr', H.getUpiQr);
app.get('/api/config', H.getConfig);
app.post('/api/orders', H.createOrder);
app.get('/api/orders', H.listOrdersHandler);
app.post('/api/admin/products', withUpload(H.addProductHandler, uploadMulti));
app.put('/api/admin/products/:id', withUpload(H.updateProductHandler, uploadMulti));
app.delete('/api/admin/products/:id', H.deleteProductHandler);
app.put('/api/admin/orders/:id', H.updateOrderHandler);

app.get('/', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'index.html')));
app.get('/admin', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'admin.html')));

// 404 / error fallback
app.use((req, res) => {
  if (req.path.startsWith('/api/')) return res.status(404).json({ error: 'Not found' });
  res.status(404).send('Not found');
});
app.use((err, req, res, next) => {
  console.error(err);
  res.status(400).json({ error: err.message || 'Request failed' });
});

initDb().then(() => {
  app.listen(PORT, () => {
    console.log(`\n  Nayak Sambalpuri Bastralaya store running:`);
    console.log(`  Store:  http://localhost:${PORT}`);
    console.log(`  Admin:  http://localhost:${PORT}/admin`);
    console.log(`  Storage: ${blobEnabled ? 'Vercel Blob' : 'local files'} | DB: ${process.env.DATABASE_URL ? 'Postgres' : 'local JSON'}`);
    console.log(`  Default admin password: admin123 (please change it)\n`);
  });
}).catch(e => { console.error('initDb failed', e); process.exit(1); });
