# Nayak Sambalpuri Bastralaya — Online Saree Store

A complete e-commerce website for **Nayak Sambalpuri Bastralaya** (Manufacturer of
Sambalpuri cotton & silk sarees). Built to deploy **free on Vercel**.

- 🛍️ Professional storefront with search, category filter, photo galleries, sale prices.
- 🛒 Add to cart + checkout with **UPI QR** (your uploaded QR **and** an auto-generated exact-amount UPI QR).
- 🔐 Password-protected **admin panel** — the store owner adds/edits/deletes products (multiple photos + price + description) himself.
- 💾 **Persistent** on Vercel via Neon Postgres (products/orders/settings) + Vercel Blob (photos).
- 📱 Responsive, WhatsApp quick-contact, order management.

## Architecture (free)
- **Host:** Vercel (Hobby plan — free)
- **Database:** Neon Postgres (free) — tables auto-create on first run
- **Images:** Vercel Blob (free) — uploaded **directly from the browser** (so they beat Vercel's 4.5 MB limit; the admin also compresses photos before upload)
- **Fallback:** With no env vars set, the same code runs locally or on Render using file-based JSON + local `uploads/` (no DB/Blob needed).

## Project structure
```
nayak-sambalpuri/
├── api/                 # Vercel serverless functions (one file per endpoint)
│   ├── settings.js  products.js  orders.js  upi-qr.js  config.js  upload.js
│   ├── admin-login.js  admin-logout.js  admin-check.js  admin-password.js
│   ├── admin-settings.js  admin-products.js  admin-products/[id].js
│   └── admin-orders/[id].js
├── lib/                 # shared logic (db, auth, handlers, storage)
├── public/              # storefront + admin (HTML/CSS/JS)
├── server.js            # local / Render runner (same handlers)
├── data/                # bundled seed: products.json (5 sample sarees) + settings
├── uploads/             # bundled seed photos (uploaded to Blob on first deploy)
└── package.json
```

## Local development
```bash
npm install
npm start
```
- Store: http://localhost:3000 · Admin: http://localhost:3000/admin · password `admin123`
- Locally it uses file storage (no DB/Blob needed), so you can test instantly.

## Deploy to Vercel (free) — step by step
1. **Push this folder to GitHub** (use GitHub Desktop so `node_modules` is skipped, or delete `node_modules` first if uploading via the website).
2. **Create a free Neon database:** go to https://neon.tech → New Project → copy the **PostgreSQL connection string** (looks like `postgresql://user:pass@ep-xxx.neon.tech/db`).
3. **Import to Vercel:** https://vercel.com → Add New → Project → import your GitHub repo.
   - Framework Preset: **Other** · Build Command: `npm install` · Output: _(none)_ · Install Command: `npm install`.
4. **Set Environment Variables** (Project → Settings → Environment Variables):
   - `DATABASE_URL` = the Neon connection string from step 2.
   - (Vercel Blob is enabled next — its token is set automatically; you don't add it manually.)
5. **Enable Vercel Blob:** Project → Storage → Create → **Blob** → connect. This auto-injects `BLOB_READ_WRITE_TOKEN`.
6. **Deploy.** On the very first deploy, the 5 sample sarees (and their photos) bundled in `data/` + `uploads/` are automatically uploaded to Blob and inserted into your Neon database, so the live store isn't empty.
7. **First admin steps:** open `yourapp.vercel.app/admin` → log in (`admin123`) → **change the password** → **Store Settings** → enter the owner's **UPI ID** (e.g. `9337424250@paytm`) and/or upload the payment QR. The owner can now add sarees himself.

### Environment variables
| Name | Required | Notes |
|------|----------|-------|
| `DATABASE_URL` | yes (for persistence) | Neon/Supabase Postgres connection string |
| `BLOB_READ_WRITE_TOKEN` | auto | Set by Vercel when you enable Blob storage |
| `PORT` | no | Auto-set by Vercel |

Without `DATABASE_URL` the app still runs (file storage) — handy for local dev and for Render.

## Adding products
The owner logs into `/admin` → **Add Product**, selects one or more photos + name/price/sale-price/category/description, and saves. Photos are compressed in the browser and stored in Vercel Blob; everything else goes to Neon Postgres. Products persist until deleted.

## Notes
- **Free tiers:** Vercel Hobby + Neon free + Blob free cover a small store. Very large traffic may incur minor Blob/Neon usage beyond free quotas.
- **Image size:** Photos are auto-compressed to ~1600 px JPEG before upload, keeping them small and fast. Original huge files are fine to select.
- **Security:** Change the default admin password. Never commit a real password.
- **Dependencies:** `@vercel/blob` pulls a transitive `undici` with published advisories; the fix is a breaking major bump. It does not affect this app's functionality, so the pinned version is kept. Run `npm audit` for details.

## Updating the code later
Push changes to GitHub and Vercel redeploys automatically. Your products/orders live in Neon (not in the repo), so they're never lost on redeploy.
