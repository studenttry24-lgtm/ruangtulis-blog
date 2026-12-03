# RUANGTULIS — Jurnal Digital & Arsip Publikasi

Website publikasi artikel dan editor dokumen dengan daftar kartu bergaya editorial thumbnail (gambar persegi membulat di kiri, tanggal dan judul di kanan, garis pemisah putus-putus) serta sinkronisasi otomatis ke GitHub & Vercel.

## Struktur Folder Proyek
```text
ruangtulis-spacex/
├── index.html          # Antarmuka publikasi, ruang baca, editor artikel & modal GitHub
├── style.css           # Tema kontras gelap (#18191b), kartu thumbnail persegi membulat & pemisah putus-putus
├── app.js              # Mesin konversi .docx/.md/.txt, thumbnail otomatis, & GitHub API Sync
├── data/
│   └── articles.json   # Basis data artikel publikasi
└── README.md           # Panduan penggunaan
```
