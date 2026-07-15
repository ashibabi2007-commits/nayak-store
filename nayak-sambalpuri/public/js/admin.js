// Admin panel (ES module). Supports two image modes:
//  - Vercel Blob (blobEnabled): compress in-browser, upload directly to Blob, send URLs.
//  - Local (Render/dev): compress, send as multipart files.

const $ = id => document.getElementById(id);
let blobEnabled = false;
let productCache = {};
let currentEditImages = [];

// ---- dynamic Blob client (only loaded when actually on Vercel) ----
async function uploadToBlob(fileName, blobData) {
  const { upload } = await import('https://esm.sh/@vercel/blob@0.27.1/client');
  const { url } = await upload(fileName, blobData, { access: 'public', handleUploadUrl: '/api/upload' });
  return url;
}

// Compress an image client-side to keep payloads under Vercel's 4.5MB limit.
function compressImage(file, maxDim = 1600, quality = 0.82) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      let { width, height } = img;
      if (width > height && width > maxDim) { height = Math.round(height * maxDim / width); width = maxDim; }
      else if (height > maxDim) { width = Math.round(width * maxDim / height); height = maxDim; }
      const canvas = document.createElement('canvas');
      canvas.width = width; canvas.height = height;
      canvas.getContext('2d').drawImage(img, 0, 0, width, height);
      canvas.toBlob(b => { URL.revokeObjectURL(url); b ? resolve(b) : reject(new Error('compress failed')); }, 'image/jpeg', quality);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('bad image')); };
    img.src = url;
  });
}
const toFile = (blob, name) => new File([blob], name.replace(/\.\w+$/i, '.jpg'), { type: 'image/jpeg' });

/* ---------------- Auth ---------------- */
async function checkAuth() {
  const cfg = await fetch('/api/config').then(r => r.json()).catch(() => ({ blobEnabled: false }));
  blobEnabled = !!cfg.blobEnabled;
  const r = await fetch('/api/admin/check');
  const d = await r.json();
  if (d.loggedIn) showDash(); else showLogin();
}
function showLogin() { $('loginView').hidden = false; $('dashView').hidden = true; }
function showDash() {
  $('loginView').hidden = true; $('dashView').hidden = false;
  loadProducts(); loadOrders(); loadSettingsForm();
}

$('loginForm').addEventListener('submit', async e => {
  e.preventDefault();
  const pass = $('loginPass').value;
  const r = await fetch('/api/admin/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: pass }) });
  if (r.ok) { $('loginPass').value = ''; $('loginErr').hidden = true; showDash(); }
  else { const d = await r.json().catch(() => ({})); $('loginErr').hidden = false; $('loginErr').textContent = d.error || 'Login failed'; }
});
$('logoutBtn').onclick = async () => { await fetch('/api/admin/logout', { method: 'POST' }); showLogin(); };

/* ---------------- Tabs ---------------- */
document.querySelectorAll('.tab').forEach(t => {
  t.onclick = () => {
    document.querySelectorAll('.tab').forEach(x => x.classList.remove('active'));
    document.querySelectorAll('.tab-panel').forEach(x => x.classList.remove('active'));
    t.classList.add('active');
    document.querySelector(`.tab-panel[data-panel="${t.dataset.tab}"]`).classList.add('active');
  };
});

/* ---------------- Products ---------------- */
async function loadProducts() {
  const r = await fetch('/api/products');
  const list = await r.json();
  productCache = {};
  list.forEach(p => productCache[p.id] = p);
  const box = $('adminProductList');
  if (!list.length) { box.innerHTML = '<p style="color:var(--muted)">No products yet. Add your first saree using the “Add Product” tab.</p>'; return; }
  box.innerHTML = '';
  list.forEach(p => {
    const imgs = (p.images && p.images.length) ? p.images : [p.image];
    const extra = imgs.length > 1 ? `<span class="ap-count">+${imgs.length - 1} photos</span>` : '';
    const card = document.createElement('div');
    card.className = 'ap-card';
    card.innerHTML = `
      <div class="ap-img-wrap"><img class="ap-img" src="${imgs[0]}" alt="${esc(p.name)}" />${extra}</div>
      <div class="ap-body">
        <h4 class="ap-name">${esc(p.name)}</h4>
        <div class="ap-price">₹${Number(p.price).toLocaleString('en-IN')}${p.salePrice ? ' <s style="color:#999;font-weight:400">₹' + Number(p.salePrice).toLocaleString('en-IN') + '</s>' : ''}</div>
        <div style="font-size:.78rem;color:var(--muted)">${esc(p.category || 'Saree')}</div>
        <div class="ap-actions">
          <button class="mini-btn edit" data-edit="${p.id}">Edit</button>
          <button class="mini-btn del" data-del="${p.id}">Delete</button>
        </div>
      </div>`;
    box.appendChild(card);
  });
  box.querySelectorAll('[data-del]').forEach(b => b.onclick = () => deleteProduct(b.dataset.del));
  box.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => editProduct(b.dataset.edit));
}

async function deleteProduct(id) {
  if (!confirm('Delete this product? This cannot be undone.')) return;
  const r = await fetch('/api/admin/products/' + id, { method: 'DELETE' });
  if (r.ok) loadProducts(); else alert('Delete failed');
}

function editProduct(id) {
  const p = productCache[id];
  if (!p) return;
  const f = $('editForm');
  f.dataset.id = id;
  const imgs = (p.images && p.images.length) ? p.images : [p.image];
  currentEditImages = imgs.slice();
  f.elements['name'].value = p.name;
  f.elements['price'].value = p.price;
  f.elements['salePrice'].value = p.salePrice != null ? p.salePrice : '';
  f.elements['description'].value = p.description || '';
  f.elements['category'].value = p.category || 'Saree';
  renderEditGallery(imgs);
  $('editRemove').value = '[]';
  $('editMsg').hidden = true;
  $('editModal').hidden = false;
}
function renderEditGallery(imgs) {
  const box = $('editGallery');
  box.innerHTML = '';
  imgs.forEach(src => {
    const wrap = document.createElement('label');
    wrap.className = 'edit-thumb';
    wrap.innerHTML = `<input type="checkbox" class="rm-check" value="${src}" /><img src="${src}" alt="" /><span>Remove</span>`;
    box.appendChild(wrap);
  });
}
$('editClose').onclick = () => $('editModal').hidden = true;
$('editModal').addEventListener('click', e => { if (e.target === $('editModal')) $('editModal').hidden = true; });

/* ---------------- Add product ---------------- */
$('addForm').addEventListener('submit', async e => {
  e.preventDefault();
  const msg = $('addMsg'); msg.hidden = true; msg.className = 'form-msg';
  const f = e.target;
  const files = [...f.elements['images'].files];
  if (!f.elements['name'].value || files.length === 0) {
    msg.hidden = false; msg.className = 'form-msg err'; msg.textContent = 'Name and at least one photo are required'; return;
  }
  try {
    if (blobEnabled) {
      const images = [];
      for (const file of files) {
        const c = await compressImage(file);
        images.push(await uploadToBlob(Date.now() + '-' + Math.random().toString(36).slice(2) + '.jpg', c));
      }
      const body = {
        name: f.elements['name'].value.trim(), price: f.elements['price'].value,
        salePrice: f.elements['salePrice'].value, category: f.elements['category'].value,
        description: f.elements['description'].value, images
      };
      const r = await fetch('/api/admin/products', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const d = await r.json().catch(() => ({}));
      if (r.ok) { msg.hidden = false; msg.textContent = '✅ Product added!'; f.reset(); loadProducts(); }
      else { msg.hidden = false; msg.className = 'form-msg err'; msg.textContent = d.error || 'Failed to add'; }
    } else {
      const fd = new FormData(f);
      fd.delete('images');
      for (const file of files) fd.append('images', toFile(await compressImage(file), file.name));
      const r = await fetch('/api/admin/products', { method: 'POST', body: fd });
      const d = await r.json().catch(() => ({}));
      if (r.ok) { msg.hidden = false; msg.textContent = '✅ Product added!'; f.reset(); loadProducts(); }
      else { msg.hidden = false; msg.className = 'form-msg err'; msg.textContent = d.error || 'Failed to add'; }
    }
  } catch (err) { msg.hidden = false; msg.className = 'form-msg err'; msg.textContent = err.message || 'Upload failed'; }
});

/* ---------------- Edit product ---------------- */
$('editForm').addEventListener('submit', async e => {
  e.preventDefault();
  const id = $('editForm').dataset.id;
  const f = e.target;
  const msg = $('editMsg'); msg.hidden = true; msg.className = 'form-msg';
  const removed = [...f.querySelectorAll('.rm-check:checked')].map(c => c.value);
  const kept = currentEditImages.filter(u => !removed.includes(u));
  const newFiles = [...f.elements['images'].files];
  try {
    if (blobEnabled) {
      const newUrls = [];
      for (const file of newFiles) {
        const c = await compressImage(file);
        newUrls.push(await uploadToBlob(Date.now() + '-' + Math.random().toString(36).slice(2) + '.jpg', c));
      }
      const body = {
        name: f.elements['name'].value.trim(), price: f.elements['price'].value,
        salePrice: f.elements['salePrice'].value, category: f.elements['category'].value,
        description: f.elements['description'].value, images: [...kept, ...newUrls], removeImages: removed
      };
      const r = await fetch('/api/admin/products/' + id, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const d = await r.json().catch(() => ({}));
      if (r.ok) { msg.hidden = false; msg.textContent = '✅ Saved!'; setTimeout(() => { $('editModal').hidden = true; loadProducts(); }, 700); }
      else { msg.hidden = false; msg.className = 'form-msg err'; msg.textContent = d.error || 'Failed to save'; }
    } else {
      const fd = new FormData(f);
      fd.delete('images');
      for (const file of newFiles) fd.append('images', toFile(await compressImage(file), file.name));
      fd.set('existingImages', JSON.stringify(kept));
      fd.set('removeImages', JSON.stringify(removed));
      const r = await fetch('/api/admin/products/' + id, { method: 'PUT', body: fd });
      const d = await r.json().catch(() => ({}));
      if (r.ok) { msg.hidden = false; msg.textContent = '✅ Saved!'; setTimeout(() => { $('editModal').hidden = true; loadProducts(); }, 700); }
      else { msg.hidden = false; msg.className = 'form-msg err'; msg.textContent = d.error || 'Failed to save'; }
    }
  } catch (err) { msg.hidden = false; msg.className = 'form-msg err'; msg.textContent = err.message || 'Upload failed'; }
});

/* ---------------- Settings ---------------- */
async function loadSettingsForm() {
  const r = await fetch('/api/settings');
  const s = await r.json();
  const f = $('settingsForm');
  f.storeName.value = s.storeName || '';
  f.tagline.value = s.tagline || '';
  f.contact.value = s.contact || '';
  f.address.value = s.address || '';
  f.upiId.value = s.upiId || '';
  if (s.paymentQr) { $('currentQr').src = s.paymentQr; $('currentQrWrap').hidden = false; }
  else $('currentQrWrap').hidden = true;
}
$('settingsForm').addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target;
  const msg = $('settingsMsg'); msg.hidden = true; msg.className = 'form-msg';
  const qrFile = f.elements['qrImage'].files[0];
  try {
    if (blobEnabled && qrFile) {
      const url = await uploadToBlob('qr-' + Date.now() + '.jpg', qrFile);
      const body = {
        storeName: f.storeName.value, tagline: f.tagline.value, contact: f.contact.value,
        address: f.address.value, upiId: f.upiId.value, paymentQr: url
      };
      const r = await fetch('/api/admin/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const d = await r.json().catch(() => ({}));
      if (r.ok) { msg.hidden = false; msg.textContent = '✅ Settings saved!'; loadSettingsForm(); }
      else { msg.hidden = false; msg.className = 'form-msg err'; msg.textContent = d.error || 'Save failed'; }
    } else {
      const fd = new FormData(f);
      const r = await fetch('/api/admin/settings', { method: 'POST', body: fd });
      const d = await r.json().catch(() => ({}));
      if (r.ok) { msg.hidden = false; msg.textContent = '✅ Settings saved!'; loadSettingsForm(); }
      else { msg.hidden = false; msg.className = 'form-msg err'; msg.textContent = d.error || 'Save failed'; }
    }
  } catch (err) { msg.hidden = false; msg.className = 'form-msg err'; msg.textContent = err.message || 'Save failed'; }
});

/* ---------------- Password ---------------- */
$('pwForm').addEventListener('submit', async e => {
  e.preventDefault();
  const msg = $('pwMsg'); msg.hidden = true; msg.className = 'form-msg';
  const fd = new FormData(e.target);
  const r = await fetch('/api/admin/change-password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ current: fd.get('current'), newPassword: fd.get('newPassword') }) });
  const d = await r.json().catch(() => ({}));
  if (r.ok) { msg.hidden = false; msg.textContent = '✅ Password updated!'; e.target.reset(); }
  else { msg.hidden = false; msg.className = 'form-msg err'; msg.textContent = d.error || 'Update failed'; }
});

/* ---------------- Orders ---------------- */
async function loadOrders() {
  const r = await fetch('/api/orders');
  const list = await r.json();
  const box = $('adminOrderList');
  if (!list.length) { box.innerHTML = '<p style="color:var(--muted)">No orders yet.</p>'; return; }
  box.innerHTML = '';
  list.forEach(o => {
    const card = document.createElement('div');
    card.className = 'order-card';
    const items = o.items.map(i => `${esc(i.name)} × ${i.qty}`).join(', ');
    card.innerHTML = `
      <div class="order-top"><span class="order-id">${o.id}</span><span class="order-status ${o.status}">${o.status}</span></div>
      <div class="order-meta">👤 ${esc(o.customerName)} • 📞 ${esc(o.customerPhone)}<br/>📍 ${esc(o.customerAddress || '—')}<br/>🕒 ${new Date(o.createdAt).toLocaleString('en-IN')}</div>
      <div class="order-items">${items}</div>
      <div class="order-foot"><span class="order-total">₹${Number(o.total).toLocaleString('en-IN')}</span>
        <select class="status-select" data-order="${o.id}">
          <option ${o.status==='Pending'?'selected':''}>Pending</option>
          <option ${o.status==='Confirmed'?'selected':''}>Confirmed</option>
          <option ${o.status==='Shipped'?'selected':''}>Shipped</option>
          <option ${o.status==='Delivered'?'selected':''}>Delivered</option>
          <option ${o.status==='Cancelled'?'selected':''}>Cancelled</option>
        </select></div>`;
    box.appendChild(card);
  });
  box.querySelectorAll('.status-select').forEach(s => {
    s.onchange = async () => {
      await fetch('/api/admin/orders/' + s.dataset.order, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: s.value }) });
      loadOrders();
    };
  });
}

function esc(str) {
  return String(str || '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
}

checkAuth();
