# KathaRealm — Platform Webnovel Full-Stack

Platform webnovel modern berbasis **React + Vite + Tailwind CSS + Express + TypeScript** dengan penyimpanan persisten (`data/db.json` & `data/uploads`), panel admin (`/admin`), sistem keanggotaan VIP, komentar dengan emotikon, serta fitur terjemahan chapter otomatis menggunakan Gemini API.

---

## Daftar Isi

1. [Fitur Utama](#fitur-utama)
2. [Persyaratan Sistem](#persyaratan-sistem)
3. [Cara Menjalankan Secara Lokal](#cara-menjalankan-secara-lokal)
4. [Cara Pasang di VPS Fresh dari 0 Sampai Web Online](#cara-pasang-di-vps-fresh-dari-0-sampai-web-online)
5. [Pengelolaan, Backup, dan Update](#pengelolaan-backup-dan-update)
6. [Troubleshooting Umum](#troubleshooting-umum)

---

## Fitur Utama

- **Beranda & Direktori Novel**: Carousel slider unggulan, rilis chapter terbaru, novel populer (Hari Ini / Minggu Ini / Bulan Ini / Semua), filter genre & status, serta slot iklan.
- **Halaman Baca Chapter**: Pengaturan tema baca (Light / Sepia / Night), ukuran font, jenis font, riwayat posisi scroll otomatis, serta **Translate Chapter** (default mengikuti bahasa website, dan dapat diatur khusus oleh User, Penulis, maupun Administrator).
- **Komentar Interaktif**: Mendukung komentar pada halaman novel maupun chapter lengkap dengan **pemilih emotikon**.
- **Akun User, Penulis & VIP**: Registrasi pembaca/penulis, persetujuan penulis, halaman profil & bahasa hasil terjemahan, serta manajemen masa aktif VIP.
- **Panel Administrator (`/admin`)**: Overview statistik, User Manager, VIP Manager (durasi aktif/kedaluwarsa), Novel Manager (slider & big cover), Chapter Studio, Auto Scraper, Ads Manager, dan Site Settings/SEO.

---

## Persyaratan Sistem

- **Node.js**: versi **22 LTS** (`>= 22.18.0` disarankan agar `node server.ts` berjalan native tanpa build backend terpisah)
- **npm**: versi 10+ (otomatis terpasang bersama Node.js)
- **GEMINI_API_KEY** *(opsional untuk fitur Translate Chapter)*: didapat dari Google AI Studio

---

## Cara Menjalankan Secara Lokal

### 1. Siapkan Source Code

Jika mengambil dari Git:

```bash
git clone <URL_REPOSITORY_ANDA> katharealm
cd katharealm
```

Atau jika menggunakan file ZIP source code, ekstrak terlebih dahulu lalu masuk ke folder proyek lewat terminal:

```bash
cd path/ke/folder-proyek
```

### 2. Install Dependencies

```bash
npm install
```

### 3. Buat File `.env`

Salin template `.env.example` menjadi `.env`:

```bash
cp .env.example .env
```

Buka file `.env` dan isi nilainya:

```env
PORT=3000
APP_URL="http://localhost:3000"
GEMINI_API_KEY="ISI_API_KEY_GEMINI_ANDA"
ADMIN_PASSCODE="PasswordAdminRahasia123"
SESSION_SECRET="ganti_dengan_string_acak_minimal_32_karakter"
```

> **Catatan**:
> - Jika `ADMIN_PASSCODE` dikosongkan, saat pertama kali membuka `http://localhost:3000/admin` Anda akan melihat formulir untuk membuat password admin pertama kali.
> - `SESSION_SECRET` digunakan untuk menandatangani token login agar sesi tidak ter-reset saat server restart. Anda bisa membuat string acak dengan `openssl rand -hex 32`.

### 4. Jalankan Mode Development (Lokal)

```bash
npm run dev
```

Buka browser dan akses:
- **Website Utama**: `http://localhost:3000`
- **Panel Administrator**: `http://localhost:3000/admin`

### 5. Jalankan Mode Production di Lokal (Opsional untuk Pengujian)

```bash
npm run lint
npm run build
NODE_ENV=production npm start
```

Pada Windows (PowerShell), jalankan:

```powershell
$env:NODE_ENV="production"
npm start
```

---

## Cara Pasang di VPS Fresh dari 0 Sampai Web Online

Panduan ini disusun untuk **VPS baru (fresh install)** menggunakan **Ubuntu 22.04 LTS atau Ubuntu 24.04 LTS** hingga website online dengan **domain + HTTPS SSL gratis**.

### Langkah 1: Login SSH & Update Sistem VPS

Masuk ke VPS melalui terminal komputer Anda:

```bash
ssh root@IP_VPS_ANDA
```

Update paket sistem dan pasang utilitas dasar:

```bash
apt update && apt upgrade -y
apt install -y curl git unzip ufw build-essential
```

*(Opsional namun disarankan)* Jika VPS Anda hanya memiliki RAM 1 GB, tambahkan **swap 2 GB** agar proses `npm install` dan `npm run build` berjalan lancar tanpa kehabisan memori:

```bash
fallocate -l 2G /swapfile
chmod 600 /swapfile
mkswap /swapfile
swapon /swapfile
echo '/swapfile none swap sw 0 0' >> /etc/fstab
```

### Langkah 2: Aktifkan Firewall (UFW)

Izinkan akses SSH, HTTP (port 80), dan HTTPS (port 443):

```bash
ufw allow OpenSSH
ufw allow 'Nginx Full'
ufw --force enable
ufw status
```

### Langkah 3: Install Node.js v22 LTS

```bash
curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
apt install -y nodejs
```

Pastikan versi Node.js sudah v22+:

```bash
node -v
npm -v
```

### Langkah 4: Upload atau Clone Source Code ke VPS

Buat direktori aplikasi, misalnya di `/var/www/katharealm`:

```bash
mkdir -p /var/www/katharealm
cd /var/www/katharealm
```

**Opsi A — Menggunakan Git:**

```bash
git clone <URL_REPOSITORY_ANDA> .
```

**Opsi B — Upload dari Komputer Lokal menggunakan `scp`:**
Jalankan perintah berikut dari **terminal komputer lokal** Anda (bukan di VPS):

```bash
scp -r /path/lokal/proyek/* root@IP_VPS_ANDA:/var/www/katharealm/
```

Lalu di **VPS**, masuk kembali ke direktori proyek dan install dependencies:

```bash
cd /var/www/katharealm
npm install
```

### Langkah 5: Konfigurasi Environment (`.env`) di VPS

Buat token acak untuk `SESSION_SECRET`:

```bash
openssl rand -hex 32
```

Salin dan isi file `.env`:

```bash
cp .env.example .env
nano .env
```

Isi dengan konfigurasi produksi Anda (ganti domain dan kunci rahasia):

```env
NODE_ENV=production
PORT=3000
APP_URL="https://domainanda.com"
GEMINI_API_KEY="ISI_GEMINI_API_KEY_ANDA"
ADMIN_PASSCODE="PasswordAdminSuperKuat"
SESSION_SECRET="TEMPEL_HASIL_OPENSSL_RAND_HEX_32_DI_SINI"
```

Simpan file di `nano`: tekan `Ctrl + O`, `Enter`, lalu keluar dengan `Ctrl + X`.

### Langkah 6: Build Aplikasi Production

Jalankan pengecekan TypeScript dan build frontend ke folder `dist/`:

```bash
npm run lint
npm run build
```

Uji jalankan sebentar untuk memastikan tidak ada error:

```bash
NODE_ENV=production node server.ts
```

Jika muncul pesan `KathaRealm server running on http://0.0.0.0:3000`, berarti server berjalan normal. Tekan `Ctrl + C` untuk menghentikannya sebelum masuk ke tahap PM2.

### Langkah 7: Jalankan Aplikasi 24/7 Menggunakan PM2

Install PM2 secara global agar aplikasi tetap berjalan di background dan otomatis menyala jika VPS reboot:

```bash
npm install -g pm2
```

Jalankan aplikasi dengan PM2:

```bash
cd /var/www/katharealm
NODE_ENV=production pm2 start server.ts --name katharealm
pm2 save
```

Aktifkan auto-start PM2 saat VPS restart (jalankan perintah yang muncul setelah `pm2 startup`):

```bash
pm2 startup
```

Cek status aplikasi:

```bash
pm2 status
pm2 logs katharealm --lines 30
```

### Langkah 8: Install & Konfigurasi Nginx sebagai Reverse Proxy

Install Nginx:

```bash
apt install -y nginx
```

Buat file konfigurasi virtual host Nginx untuk domain Anda:

```bash
nano /etc/nginx/sites-available/katharealm
```

Tempel konfigurasi berikut (ganti `domainanda.com` dengan domain asli Anda):

```nginx
server {
    listen 80;
    listen [::]:80;
    server_name domainanda.com www.domainanda.com;

    # Izinkan upload cover novel, logo, dan big cover (maks server 8MB + overhead)
    client_max_body_size 15M;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
        proxy_read_timeout 120s;
    }
}
```

Aktifkan konfigurasi Nginx dan uji sintaksnya:

```bash
ln -s /etc/nginx/sites-available/katharealm /etc/nginx/sites-enabled/
rm -f /etc/nginx/sites-enabled/default
nginx -t
systemctl reload nginx
```

### Langkah 9: Arahkan Domain (DNS) & Pasang SSL HTTPS Gratis (Certbot)

1. Buka panel DNS registrar domain Anda (Cloudflare, Niagahoster, Namecheap, dll).
2. Tambahkan **A Record**:
   - Name/Host: `@` -> Value: `IP_VPS_ANDA`
   - Name/Host: `www` -> Value: `IP_VPS_ANDA`
3. Tunggu propagasi DNS beberapa menit (bisa dicek dengan `ping domainanda.com`).
4. Pasang **Certbot** untuk mengaktifkan HTTPS otomatis:

```bash
apt install -y certbot python3-certbot-nginx
certbot --nginx -d domainanda.com -d www.domainanda.com
```

Ikuti instruksi di layar (masukkan email aktif dan setujui Terms of Service). Certbot akan otomatis mengonfigurasi HTTPS dan memperbarui sertifikat secara berkala.

Cek perpanjangan otomatis SSL:

```bash
certbot renew --dry-run
```

### Langkah 10: Verifikasi Website Online

Buka browser dan kunjungi:
- **Website Publik**: `https://domainanda.com`
- **Dashboard Admin**: `https://domainanda.com/admin`
- **Sitemap XML**: `https://domainanda.com/sitemap.xml`

---

## Pengelolaan, Backup, dan Update

### Lokasi Data Penting (Jangan Dihapus)

Seluruh data aplikasi tersimpan di dalam folder `data/`:
- `data/db.json`: Database novel, chapter, akun user/penulis/VIP, komentar, iklan, dan pengaturan situs.
- `data/uploads/`: Gambar cover novel, big cover, logo, dan favicon yang diunggah.

**Backup manual cepat di VPS:**

```bash
tar -czvf /root/backup-katharealm-$(date +%F).tar.gz -C /var/www/katharealm data .env
```

### Cara Update Aplikasi di VPS

Jika ada pembaruan kode:

```bash
cd /var/www/katharealm
git pull
npm install
npm run build
pm2 restart katharealm
```

---

## Troubleshooting Umum

- **Error `GEMINI_API_KEY belum dikonfigurasi` saat klik Translate Chapter**  
  Pastikan `GEMINI_API_KEY` di file `.env` sudah diisi dengan API key yang valid, lalu jalankan `pm2 restart katharealm`.
- **Upload cover gagal dengan status `413 Request Entity Too Large`**  
  Pastikan baris `client_max_body_size 15M;` ada di blok `server` Nginx, lalu jalankan `nginx -t && systemctl reload nginx`.
- **Login selalu ter-logout setelah server restart**  
  Pastikan `SESSION_SECRET` pada `.env` sudah diisi minimal 16 karakter tetap (tidak kosong).
- **Cek log error server**  
  Jalankan `pm2 logs katharealm --lines 100` di VPS untuk melihat detail error runtime.
