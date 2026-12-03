# RUANGTULIS — Repositori Artikel & Kajian

Portal penerbitan dan repositori artikel ilmiah bergaya editorial minimalis (*Ghost CMS style*) dengan sesi login redaksi, unggah cepat naskah (`.docx`, `.md`, `.txt`, `.html`), generator sitasi otomatis (**APA 7th**, **IEEE**, **BibTeX**), dan dukungan sinkronisasi *real-time* lintas perangkat.

## Struktur Folder
```text
ruangtulis-artikel-v4/
├── index.html          # Struktur antarmuka utama, ruang baca, editor, & modal sesi
├── style.css           # Gaya editorial minimalis (Light Mode default + Dark Mode)
├── app.js              # Logika sesi login, parser .docx, sitasi, & Firebase real-time sync
├── data/
│   └── articles.json   # Data artikel bawaan repositori
└── README.md           # Panduan penggunaan & deployment
```

## Cara Unggah ke GitHub & Deploy ke Vercel
1. Pastikan seluruh isi folder ini diunggah ke repositori GitHub dengan mempertahankan struktur folder **`data/articles.json`** (jangan meletakkan `articles.json` di luar folder `data`).
2. Hubungkan repositori ke **Vercel** (Framework Preset: *Other* / Static Site).
3. Untuk masuk ke mode redaksi/penulis:
   - Klik **`MASUK REDAKSI`** di bilah navigasi atas.
   - Klik **`[ISI KREDENSIAL UJI COBA]`** (`redaksi@ruangtulis.id` / `ruangtulis2026`) atau buat akun penulis baru.
4. Untuk mengaktifkan **Sinkronisasi Real-Time Lintas Perangkat** di seluruh HP & laptop:
   - Buat proyek gratis di **Firebase Console** -> aktifkan **Firestore Database** dan **Authentication (Anonymous)**.
   - Klik **`KONFIGURASI CLOUD SYNC`** di bagian footer website dan tempel JSON `firebaseConfig` Anda.
