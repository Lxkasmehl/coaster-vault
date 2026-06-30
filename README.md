# Coaster Vault 🍺

A PWA for managing a beer coaster collection. Photograph the front and back of a coaster — the app automatically detects whether it already exists in the collection, which brewery it belongs to, and adds it accordingly.

Works on Android and iOS (installable as a PWA), runs fully self-hosted with no external API costs.

## Features

- 📷 Camera scan of front and back
- 🔍 Automatic duplicate detection via CLIP embeddings
- 🏷️ Brewery recognition via OCR (works with old and decorative fonts)
- 📐 Automatic shape detection (Square / Round / Oval / Irregular)
- 📂 Excel import for existing collections
- 📱 PWA — installable on Android & iOS

## Tech Stack

- **Frontend:** React + Vite + TypeScript, PWA via `vite-plugin-pwa`
- **Backend:** Python FastAPI, SQLite
- **ML:** CLIP ViT-B/32 (image similarity) + EasyOCR (text recognition) — free, runs locally
- **Deployment:** Docker Compose + nginx + Let's Encrypt

---

## Local Development

### Backend

```bash
cd backend

# Install dependencies (one-time, ~550 MB due to PyTorch/CLIP/EasyOCR)
pip install -r requirements.txt

# Create .env
cp ../.env.example .env
# Edit .env: set JWT_SECRET, SHARED_PASSWORD_HASH is optional for initial testing

# Start
uvicorn app.main:app --reload
```

Backend runs at `http://localhost:8000` · API docs: `http://localhost:8000/docs`

On first start, ML models are downloaded (~550 MB). This takes a few minutes and only happens once.

### Frontend

```bash
cd frontend
npm install
npm run dev
```

Frontend runs at `http://localhost:5173` and automatically proxies `/api` to the backend.

### Generate a password hash

```bash
python -c "import bcrypt; print(bcrypt.hashpw(b'your-password', bcrypt.gensalt()).decode())"
```

Put the output into `.env` as `SHARED_PASSWORD_HASH=...`.

### Excel import

Import an existing collection: in the app under **⚙️ Settings → Upload Excel file**.  
The file must have the columns `Sorte`, `Anzahl`, `Code` (header row is skipped automatically).

---

## Deployment (Hetzner VPS)

### Prerequisites

- Hetzner CX21 or larger (2 vCPU, 4 GB RAM)
- Ubuntu 22.04
- Docker + Docker Compose installed
- A domain pointing to the server IP

### Setup

**1. Install Docker** (if not already installed):

```bash
curl -fsSL https://get.docker.com | sh
```

**2. Clone the project onto the server:**

```bash
git clone https://github.com/your-user/coaster-vault.git
cd coaster-vault
```

**3. Create `.env`:**

```bash
cp .env.example .env
nano .env
```

Fill in the fields:
- `JWT_SECRET` — long random string: `python3 -c "import secrets; print(secrets.token_hex(32))"`
- `SHARED_USERNAME` — your login username (e.g. `lukas`)
- `SHARED_PASSWORD_HASH` — generated bcrypt hash (see above)

**4. Get a TLS certificate** (once, before the first `docker compose up`):

```bash
apt install certbot
certbot certonly --standalone -d your-domain.com
```

**5. Set your domain in nginx:**

```bash
nano nginx/nginx.conf
# Replace both occurrences of YOUR_DOMAIN with your-domain.com
```

**6. Start:**

```bash
docker compose up -d --build
```

The first build takes longer because the ML models (~550 MB) are baked into the image. After that, containers start in seconds.

**Check status:**

```bash
docker compose ps
docker compose logs -f backend
```

### How the deployment stack works

```
Internet
   │ HTTPS :443
   ▼
nginx (alpine)
   ├── /api/  →  FastAPI backend :8000
   └── /      →  React frontend (static files, served by the backend)

FastAPI backend
   ├── SQLite DB    (Docker volume: coaster_db)
   ├── Images       (Docker volume: coaster_images)
   └── ML models    (baked into the Docker image)
```

The Dockerfile is a **multi-stage build**:
1. Stage 1 builds the React frontend (`npm run build`)
2. Stage 2 builds the Python backend, downloads the ML models, and copies in the frontend build

Everything ends up in a single image — no separate frontend server needed.

### Deploying updates

```bash
git pull
docker compose up -d --build
```

### Backup

All data lives in two Docker volumes:

```bash
# Backup
docker run --rm -v coaster_db:/data -v $(pwd):/backup alpine tar czf /backup/db-backup.tar.gz /data
docker run --rm -v coaster_images:/data -v $(pwd):/backup alpine tar czf /backup/images-backup.tar.gz /data
```

### Renewing the TLS certificate

Certbot renews automatically. To do it manually:

```bash
certbot renew
docker compose restart nginx
```

---

## Configuration

All settings via `.env`:

| Variable | Default | Description |
|---|---|---|
| `JWT_SECRET` | — | Random secret for JWT tokens |
| `SHARED_USERNAME` | `admin` | Login username |
| `SHARED_PASSWORD_HASH` | — | bcrypt hash of the password |
| `DUPLICATE_THRESHOLD` | `0.92` | Similarity threshold for duplicate detection (0–1) |
| `BREWERY_MATCH_THRESHOLD` | `0.85` | Fuzzy match threshold for brewery names |

Thresholds can be adjusted without redeploying if you get too many false positives or negatives.

---

## Installing the PWA

**Android (Chrome):** Browser menu → "Add to Home Screen"  
**iOS (Safari):** Share button → "Add to Home Screen"

Note: The app requires HTTPS for camera access — this only works on the live deployed server, not locally (except via `localhost`).

---

## License

MIT — see [LICENSE](LICENSE)
