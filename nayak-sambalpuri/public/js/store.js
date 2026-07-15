/* Customer storefront logic */
const state = {
  settings: null,
  products: [],
  categories: [],
  activeCat: 'All',
  search: '',
  cart: JSON.parse(localStorage.getItem('nsb_cart') || '[]')
};

const $ = id => document.getElementById(id);
const effPrice = p => (p.salePrice && p.salePrice < p.price) ? p.salePrice : p.price;
const hasSale = p => (p.salePrice && p.salePrice < p.price);

/* ---------------- Load data ---------------- */
async function loadSettings() {
  state.settings = await fetch('/api/settings').then(r => r.json());
  applySettings();
}
function applySettings() {
  const s = state.settings;
  document.title = s.storeName;
  $('storeName').textContent = s.storeName;
  $('storeTagline').textContent = s.tagline;
  $('fStoreName').textContent = s.storeName;
  $('fTagline').textContent = s.tagline;
  $('fPhone').textContent = s.contact;
  $('fPhone').href = 'tel:' + s.contact;
  $('fAddress').textContent = s.address;
  $('year').textContent = new Date().getFullYear();
  const waNum = '91' + s.contact.replace(/\D/g, '');
  const waUrl = 'https://wa.me/' + waNum + '?text=' + encodeURIComponent('Hello ' + s.storeName + ', I would like to enquire about your sarees.');
  $('waLink').href = waUrl;
  $('fWa').href = waUrl;
}

async function loadProducts() {
  state.products = await fetch('/api/products').then(r => r.json());
  buildCategories();
  renderProducts();
}

function buildCategories() {
  const set = new Set(state.products.map(p => p.category || 'Saree'));
  state.categories = ['All', ...[...set]];
  const nav = $('categoryNav');
  nav.innerHTML = '';
  state.categories.forEach(cat => {
    const b = document.createElement('button');
    b.className = 'cat-pill' + (cat === state.activeCat ? ' active' : '');
    b.textContent = cat;
    b.onclick = () => { state.activeCat = cat; buildCategories(); renderProducts(); };
    nav.appendChild(b);
  });
}

/* ---------------- Render products ---------------- */
function priceHTML(p) {
  if (hasSale(p)) {
    return `<span class="price sale">₹${formatPrice(effPrice(p))}</span>
            <span class="price-old">₹${formatPrice(p.price)}</span>`;
  }
  return `<span class="price">₹${formatPrice(p.price)}</span>`;
}

function renderProducts() {
  const grid = $('productGrid');
  const q = state.search.trim().toLowerCase();
  const list = state.products.filter(p => {
    const matchCat = state.activeCat === 'All' || (p.category || 'Saree') === state.activeCat;
    const matchSearch = !q || (p.name + ' ' + (p.description || '') + ' ' + (p.category || '')).toLowerCase().includes(q);
    return matchCat && matchSearch;
  });
  grid.innerHTML = '';
  $('emptyState').hidden = list.length > 0;
  list.forEach(p => {
    const card = document.createElement('div');
    card.className = 'card';
    card.innerHTML = `
      <div class="card-img-wrap">
        ${hasSale(p) ? '<span class="sale-badge">SALE</span>' : ''}
        <img class="card-img" src="${p.image}" alt="${escapeHtml(p.name)}" loading="lazy" />
      </div>
      <div class="card-body">
        <span class="card-cat">${escapeHtml(p.category || 'Saree')}</span>
        <h3 class="card-name">${escapeHtml(p.name)}</h3>
        <p class="card-desc">${escapeHtml(p.description || '')}</p>
        <div class="card-foot">
          <div class="price-col">${priceHTML(p)}</div>
          <button class="add-btn" data-id="${p.id}">Add to Cart</button>
        </div>
      </div>`;
    card.querySelector('.card-img').onclick = () => openProduct(p.id);
    card.querySelector('.add-btn').onclick = (e) => { e.stopPropagation(); addToCart(p.id); };
    grid.appendChild(card);
  });
}

/* ---------------- Product quick view ---------------- */
let pvQty = 1;
function openProduct(id) {
  const p = state.products.find(x => x.id === id);
  if (!p) return;
  const imgs = (p.images && p.images.length) ? p.images : [p.image];
  $('pvCat').textContent = p.category || 'Saree';
  $('pvName').textContent = p.name;
  $('pvDesc').textContent = p.description || '';
  $('pvPrice').innerHTML = hasSale(p)
    ? `<span class="price sale">₹${formatPrice(effPrice(p))}</span> <span class="price-old">₹${formatPrice(p.price)}</span>`
    : `<span class="price">₹${formatPrice(p.price)}</span>`;
  const main = $('pvMain');
  const thumbs = $('pvThumbs');
  main.src = imgs[0];
  thumbs.innerHTML = '';
  imgs.forEach((src, i) => {
    const t = document.createElement('img');
    t.src = src; t.className = 'pv-thumb' + (i === 0 ? ' active' : '');
    t.onclick = () => { main.src = src; thumbs.querySelectorAll('.pv-thumb').forEach(x => x.classList.remove('active')); t.classList.add('active'); };
    thumbs.appendChild(t);
  });
  pvQty = 1; $('pvQty').textContent = pvQty;
  $('pvAdd').onclick = () => { for (let i = 0; i < pvQty; i++) addToCart(p.id, true); openCart(); };
  $('productModal').hidden = false;
}
$('productClose').onclick = () => $('productModal').hidden = true;

/* ---------------- Cart ---------------- */
function saveCart() { localStorage.setItem('nsb_cart', JSON.stringify(state.cart)); }
function cartCount() { return state.cart.reduce((n, i) => n + i.qty, 0); }
function cartTotal() { return state.cart.reduce((s, i) => s + i.price * i.qty, 0); }

function addToCart(id, silent) {
  const p = state.products.find(x => x.id === id);
  if (!p) return;
  const existing = state.cart.find(i => i.id === id);
  if (existing) existing.qty++;
  else state.cart.push({ id: p.id, name: p.name, price: effPrice(p), image: p.image, qty: 1 });
  saveCart(); updateCartUI();
  if (!silent) openCart();
}
function changeQty(id, delta) {
  const i = state.cart.find(x => x.id === id);
  if (!i) return;
  i.qty += delta;
  if (i.qty <= 0) state.cart = state.cart.filter(x => x.id !== id);
  saveCart(); updateCartUI(); renderCartItems();
}
function removeFromCart(id) {
  state.cart = state.cart.filter(x => x.id !== id);
  saveCart(); updateCartUI(); renderCartItems();
}

function updateCartUI() {
  $('cartCount').textContent = cartCount();
  const total = cartTotal();
  $('cartTotal').textContent = '₹' + formatPrice(total);
  $('checkoutBtn').disabled = state.cart.length === 0;
  const empty = state.cart.length === 0;
  $('cartEmpty').style.display = empty ? 'block' : 'none';
  $('cartItems').style.display = empty ? 'none' : 'flex';
}
function renderCartItems() {
  const box = $('cartItems');
  box.innerHTML = '';
  state.cart.forEach(i => {
    const row = document.createElement('div');
    row.className = 'cart-item';
    row.innerHTML = `
      <img src="${i.image}" alt="${escapeHtml(i.name)}" />
      <div class="ci-info">
        <div class="ci-name">${escapeHtml(i.name)}</div>
        <div class="ci-price">₹${formatPrice(i.price)}</div>
        <div class="qty">
          <button data-act="dec">−</button>
          <span>${i.qty}</span>
          <button data-act="inc">+</button>
          <button class="ci-remove" data-act="rm">Remove</button>
        </div>
      </div>`;
    row.querySelector('[data-act=dec]').onclick = () => changeQty(i.id, -1);
    row.querySelector('[data-act=inc]').onclick = () => changeQty(i.id, 1);
    row.querySelector('[data-act=rm]').onclick = () => removeFromCart(i.id);
    box.appendChild(row);
  });
  updateCartUI();
}

/* ---------------- Cart open/close ---------------- */
function openCart() { $('cartDrawer').classList.add('open'); $('cartDrawer').setAttribute('aria-hidden','false'); $('cartOverlay').hidden = false; }
function closeCart() { $('cartDrawer').classList.remove('open'); $('cartDrawer').setAttribute('aria-hidden','true'); $('cartOverlay').hidden = true; }

/* ---------------- Checkout ---------------- */
async function openCheckout() {
  if (state.cart.length === 0) return;
  closeCart();
  renderCheckoutItems();
  const total = cartTotal();
  $('qrFallback').hidden = true;
  $('qrImg').style.display = 'none';
  if (state.settings.upiId) {
    try {
      const r = await fetch('/api/upi-qr?amount=' + total + '&note=' + encodeURIComponent('Order from ' + state.settings.storeName));
      const data = await r.json();
      if (data.dataUrl) {
        $('qrImg').src = data.dataUrl;
        $('qrImg').style.display = 'block';
        $('upiNote').textContent = 'UPI ID: ' + state.settings.upiId + '  •  Amount: ₹' + formatPrice(total);
      }
    } catch (e) { /* ignore */ }
  } else if (state.settings.paymentQr) {
    $('qrImg').src = state.settings.paymentQr;
    $('qrImg').style.display = 'block';
    $('upiNote').textContent = 'Scan to pay ₹' + formatPrice(total);
  } else {
    $('qrFallback').hidden = false;
    $('upiNote').textContent = '';
  }
  $('orderMsg').hidden = true;
  $('checkoutModal').hidden = false;
}
function renderCheckoutItems() {
  const box = $('checkoutItems');
  box.innerHTML = '';
  state.cart.forEach(i => {
    const row = document.createElement('div');
    row.className = 'co-item';
    row.innerHTML = `<span>${escapeHtml(i.name)} × ${i.qty}</span><span>₹${formatPrice(i.price * i.qty)}</span>`;
    box.appendChild(row);
  });
  $('checkoutTotal').textContent = '₹' + formatPrice(cartTotal());
}
async function placeOrder() {
  const btn = $('placeOrderBtn');
  const name = $('cName').value.trim();
  const phone = $('cPhone').value.trim();
  const address = $('cAddress').value.trim();
  const msg = $('orderMsg');
  if (!name || !phone) { msg.hidden = false; msg.className = 'order-msg err'; msg.textContent = 'Please enter your name and phone.'; return; }
  btn.disabled = true; btn.textContent = 'Placing…';
  try {
    const r = await fetch('/api/orders', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items: state.cart.map(i => ({ id: i.id, qty: i.qty })), customerName: name, customerPhone: phone, customerAddress: address })
    });
    const data = await r.json();
    if (!r.ok) throw new Error(data.error || 'Failed');
    msg.hidden = false; msg.className = 'order-msg'; msg.textContent = '✅ Order placed! ID: ' + data.orderId + '. Please complete the UPI payment.';
    state.cart = []; saveCart(); updateCartUI(); renderCartItems();
    $('cName').value = ''; $('cPhone').value = ''; $('cAddress').value = '';
    setTimeout(() => { $('checkoutModal').hidden = true; }, 3500);
  } catch (e) {
    msg.hidden = false; msg.className = 'order-msg err'; msg.textContent = e.message;
  } finally {
    btn.disabled = false; btn.textContent = 'Place Order';
  }
}

/* ---------------- Utils ---------------- */
function formatPrice(n) { return Number(n).toLocaleString('en-IN'); }
function escapeHtml(str) {
  return String(str || '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
}

/* ---------------- Events ---------------- */
$('cartBtn').onclick = openCart;
$('cartClose').onclick = closeCart;
$('cartOverlay').onclick = closeCart;
$('checkoutBtn').onclick = openCheckout;
$('checkoutClose').onclick = () => $('checkoutModal').hidden = true;
$('placeOrderBtn').onclick = placeOrder;
$('searchInput').addEventListener('input', e => { state.search = e.target.value; renderProducts(); });
$('pvMinus').onclick = () => { if (pvQty > 1) { pvQty--; $('pvQty').textContent = pvQty; } };
$('pvPlus').onclick = () => { pvQty++; $('pvQty').textContent = pvQty; };
$('productModal').addEventListener('click', e => { if (e.target === $('productModal')) $('productModal').hidden = true; });

/* ---------------- Init ---------------- */
(async function init() {
  await loadSettings();
  await loadProducts();
  updateCartUI();
  renderCartItems();
})();
