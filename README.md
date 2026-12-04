# Nizam Jewellers API

Express API that stores catalogue uploads and serves them to the website.

- **Website** reads `GET /api/catalog` and sends enquiries to `POST /api/contact`.
- **Website admin** (`/admin` on the site) signs in and uploads a product with listing and metal photos.
- **Admin panel** uploads a product with price, weight, SKU, and images to `POST /catalog`.

Published products from either place are returned by `GET /api/catalog`. Uploaded images are sent to **Cloudinary**; MongoDB stores the returned **image URLs** only. Product and contact records live in **MongoDB Atlas** (`MONGODB_URI`). Set `CLOUDINARY_URL` in `.env`. Legacy `/uploads/...` paths still work if you have old data.

## Run

```bash
npm install
npm run dev
```

API: `http://localhost:4001`

The website dev server proxies `/api` and `/uploads` to this port. Restart `ng serve` after pulling that proxy change.

The admin panel uses `http://localhost:4001` and sends header `x-admin-pin`.

## Sign in (website admin)

```http
POST /api/admin/login
Content-Type: application/json

{ "email": "admin@nizamjewellers.com", "password": "admin123" }
```

Response: `{ "token": "...", "email": "..." }`. Send `Authorization: Bearer <token>` on `/api/admin/*`.

Default PIN for the admin panel: `nizam2024`.

## Website

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/catalog` | Categories and published products |
| POST | `/api/contact` | `{ name, email, phone, subject, message }` → `{ success: true }` |

A product is included only when `published` is true. The site still keeps bracelet and bangle rows from its bundled catalogue.

## Website admin

| Method | Path |
| --- | --- |
| POST | `/api/admin/login` |
| GET | `/api/admin/me` |
| GET | `/api/admin/products` |
| GET | `/api/admin/products/:id` |
| POST | `/api/admin/products` |
| PUT | `/api/admin/products/:id` |
| DELETE | `/api/admin/products/:id` |
| GET | `/api/admin/messages` |
| GET | `/api/admin/whatsapp/requests` |
| PATCH | `/api/admin/whatsapp/requests/:id` |

Create and update use multipart fields `name`, `desc`, `categoryId`, `tag`, and files `image`, `gold`, `wtgold`, `rsgold`.

`categoryId` is `ring`, `bracelet`, `pendent`, `bangle`, `necklace`, or `earring`.

## WhatsApp send request (website)

When a visitor taps **Send request** / **Get quote**, the site should call this first so the enquiry is stored and any image becomes a Cloudinary URL in the pre-filled WhatsApp message (not a local filename).

| Method | Path | Purpose |
| --- | --- | --- |
| POST | `/api/whatsapp/request` | Multipart or JSON fields; returns `whatsappShareUrl` |

**`type`**: `product_inquiry` or `custom_design` (default `product_inquiry`).

**Product inquiry** — send as `multipart/form-data` or JSON: `productId`, `productName`, `sku`, `category`, `color`, `purity`, `ringSize`, `description`, `phone`, `email`, and either:

- `image` file, or
- `imageUrl` (absolute `https://…` catalogue image; re-uploaded to Cloudinary when needed)

**Custom design** — `name` (required), `phone` (10 digits, required), `email`, `pieceType`, `metal`, `purity`, `diamondType`, `budget`, `occasion`, `timeline`, `sizeNotes`, `description`, plus optional `image` or `imageUrl`.

Response `201`:

```json
{
  "data": {
    "id": "...",
    "imageUrl": "https://res.cloudinary.com/...",
    "message": "…full text with Image: https://…",
    "whatsappShareUrl": "https://wa.me/9180…?text=…"
  }
}
```

Open `whatsappShareUrl` in the browser (same as before).

Admin list (JWT or PIN): `GET /api/admin/whatsapp/requests`, `PATCH /api/admin/whatsapp/requests/:id` with `{ "status": "new" | "read" | "closed" }`.

## WhatsApp images

Upload jewellery photos for WhatsApp campaigns. Files go to Cloudinary; MongoDB stores the public URL and share links.

Auth: `Authorization: Bearer <token>` **or** `x-admin-pin: nizam2024`.

| Method | Path | Purpose |
| --- | --- | --- |
| POST | `/api/whatsapp/images` | Multipart `image` or `images` (up to 8). Optional `title`, `caption` |
| GET | `/api/whatsapp/images` | Recent uploads (`?limit=50`) |
| GET | `/api/whatsapp/images/:id` | One row + `whatsappShareUrl` |
| DELETE | `/api/whatsapp/images/:id` | Remove from DB and Cloudinary |

Response includes:

- `url` — HTTPS link (paste into WhatsApp or templates)
- `shareMessage` — caption + URL
- `whatsappShareUrl` — opens chat with Nizam’s number (`WHATSAPP_NUMBER` in `.env`) and pre-filled text

WhatsApp cannot attach an image from a link automatically via `wa.me`; share the **image file** from the gallery on your phone, or use the URL in catalogue messages.

## Admin panel

Send `x-admin-pin` (or the bearer token).

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/catalog` | Every uploaded product, including drafts |
| POST | `/catalog` | Multipart product + `image` and `additionalImages` |
| PUT | `/catalog/:id` | Update product (image optional; new `additionalImages` append) |
| PATCH | `/catalog/:id` | `{ "published": boolean, "featured": boolean }` |
| DELETE | `/catalog/:id` | Remove a product and its files |
| POST | `/catalog/bulk` | Word `.docx` + `.zip` (SKU folders) or multipart `images` — bulk create/update |

Panel fields: `name`, `sku`, `category`, `shortDescription`, `description`, `priceInr`, `weightGrams`, `metal`, `purity`, `published`, `featured`.

`category` is `gold-jewelry`, `diamond-jewelry`, `silver-jewelry`, `gemstone-jewelry`, `bridal-wedding`, or `gifts-occasions`. Those products show under All on the website. Use the website admin categories when the piece should appear under Ring, Necklace, and the other shop filters.
"# nizam-jewellers-api" 
