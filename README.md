# RUANGTULIS — Repositori Artikel & Kajian (GitHub Auto-Commit)

Setiap artikel yang ditulis atau diunggah melalui antarmuka redaksi langsung tersimpan permanen ke repositori GitHub melalui GitHub Contents REST API (`PUT /repos/{owner}/{repo}/contents/...`), sehingga memicu build otomatis di Vercel untuk seluruh pengunjung.

## Struktur Berkas
- `index.html` — Antarmuka utama, ruang baca, editor naskah, dan modal konfigurasi GitHub.
- `style.css` — Gaya editorial minimalis dengan dukungan tabel responsif dan mode gelap/terang.
- `app.js` — Mesin parser `.docx`/`.md`/`.html`, perender tabel, serta konektor auto-commit ke GitHub.
- `data/articles.json` — Basis data utama artikel yang dibaca oleh seluruh pengunjung publik.
- `posts/*.md` — Arsip cadangan setiap artikel dalam format Markdown beserta YAML frontmatter.
