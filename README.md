# RUANGTULIS — Jurnal Digital & Arsip Publikasi (Edisi SpaceX + GitHub CMS)

Website publikasi artikel dan editor dokumen bergaya aerospace/SpaceX dengan integrasi **GitHub Repository Sync** serta tata letak responsif penuh tanpa pemotongan teks di desktop maupun mobile.

## Struktur Folder Proyek
```text
ruangtulis-spacex/
├── index.html          # Antarmuka publikasi, ruang baca, Mission Control editor & modal GitHub
├── style.css           # Tema kontras hitam pekat (#000000), sudut tajam 0px, anti-truncation & print PDF
├── app.js              # Mesin konversi .docx/.md/.txt, Command Palette (Ctrl+K), & GitHub API Sync
├── data/
│   └── articles.json   # Basis data artikel publikasi (otomatis diperbarui lewat GitHub Sync)
└── README.md           # Panduan unggah ke GitHub & deploy ke Vercel
```

## Langkah Menghubungkan ke GitHub & Vercel
1. Buat repositori baru di [GitHub](https://github.com/new) dengan nama misalnya `ruangtulis-blog`.
2. Ekstrak arsip ini dan unggah seluruh isi di dalam folder `ruangtulis-spacex/` ke repositori tersebut.
3. Buka [Vercel](https://vercel.com/new), impor repositori `ruangtulis-blog`, lalu klik **Deploy**.
4. Klik tombol **GITHUB SYNC** di pojok kanan atas website Anda, lalu masukkan Username GitHub, Nama Repositori, Branch (`main`), dan Personal Access Token (izin **Contents: Read and write**) agar setiap artikel baru otomatis tersimpan ke GitHub.
