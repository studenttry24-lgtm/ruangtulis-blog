import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js';
import { getAuth, signInAnonymously } from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js';
import {
  getFirestore,
  collection,
  doc,
  setDoc,
  deleteDoc,
  onSnapshot
} from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js';

const STORAGE_ARTICLES = 'ruangtulis_articles_v4';
const STORAGE_SESSION = 'ruangtulis_session_v4';
const STORAGE_USERS = 'ruangtulis_users_v4';
const STORAGE_THEME = 'ruangtulis_theme_v4';
const STORAGE_FB_CFG = 'ruangtulis_firebase_cfg_v4';

const DEFAULT_DEMO_USER = {
  email: 'redaksi@ruangtulis.id',
  password: 'ruangtulis2026',
  name: 'M. Farchan Rafi',
  affiliation: 'Perpustakaan dan Sains Informasi, UIN Salatiga',
  role: 'REDAKSI'
};

let articles = [];
let currentCategory = 'SEMUA';
let currentStatus = 'TERBIT';
let searchQuery = '';
let activeArticleId = null;
let editingArticleId = null;
let activeCiteFormat = 'apa';
let newlyAddedId = null;
let db = null;
let cloudMode = false;

const $ = (id) => document.getElementById(id);

function showToast(msg) {
  const box = $('toastBox');
  box.textContent = msg;
  box.classList.remove('hidden');
  clearTimeout(box._timer);
  box._timer = setTimeout(() => box.classList.add('hidden'), 3200);
}

function initTheme() {
  const saved = localStorage.getItem(STORAGE_THEME) || 'light';
  document.documentElement.setAttribute('data-theme', saved);
  $('themeLabel').textContent = saved === 'dark' ? 'TERANG' : 'GELAP';
}

$('themeToggle').addEventListener('click', () => {
  const cur = document.documentElement.getAttribute('data-theme');
  const next = cur === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  localStorage.setItem(STORAGE_THEME, next);
  $('themeLabel').textContent = next === 'dark' ? 'TERANG' : 'GELAP';
});

function getSession() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_SESSION));
  } catch {
    return null;
  }
}

function getRegisteredUsers() {
  try {
    const list = JSON.parse(localStorage.getItem(STORAGE_USERS)) || [];
    return [DEFAULT_DEMO_USER, ...list];
  } catch {
    return [DEFAULT_DEMO_USER];
  }
}

function renderAuthUI() {
  const session = getSession();
  const authArea = $('authArea');
  const openEditorBtn = $('openEditorBtn');
  const quickUploadZone = $('quickUploadZone');
  const statusTabs = $('statusTabs');

  if (session) {
    authArea.innerHTML = `
      <button class="btn-outline-sm" id="logoutBtn" title="Keluar dari sesi ${session.name}">
        ${session.name.split(' ')[0].toUpperCase()} &bull; KELUAR
      </button>
    `;
    $('logoutBtn').addEventListener('click', () => {
      localStorage.removeItem(STORAGE_SESSION);
      currentStatus = 'TERBIT';
      renderAuthUI();
      renderArticleList();
      showToast('Sesi redaksi diakhiri.');
    });
    openEditorBtn.classList.remove('hidden');
    quickUploadZone.classList.remove('hidden');
    statusTabs.classList.remove('hidden');
  } else {
    authArea.innerHTML = `<button class="btn-outline-sm" id="openLoginBtn">MASUK REDAKSI</button>`;
    $('openLoginBtn').addEventListener('click', () => $('loginModal').classList.remove('hidden'));
    openEditorBtn.classList.add('hidden');
    quickUploadZone.classList.add('hidden');
    statusTabs.classList.add('hidden');
    currentStatus = 'TERBIT';
  }
  updateReaderPermissionButtons();
}

$('closeLoginModal').addEventListener('click', () => $('loginModal').classList.add('hidden'));

document.querySelectorAll('[data-auth-tab]').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('[data-auth-tab]').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    const tab = btn.dataset.authTab;
    $('loginForm').classList.toggle('hidden', tab !== 'login');
    $('registerForm').classList.toggle('hidden', tab !== 'register');
  });
});

$('fillDemoCredsBtn').addEventListener('click', () => {
  $('loginEmail').value = DEFAULT_DEMO_USER.email;
  $('loginPassword').value = DEFAULT_DEMO_USER.password;
});

$('loginForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const email = $('loginEmail').value.trim().toLowerCase();
  const pass = $('loginPassword').value;
  const user = getRegisteredUsers().find((u) => u.email.toLowerCase() === email && u.password === pass);
  if (!user) {
    showToast('Email atau kata sandi tidak sesuai.');
    return;
  }
  localStorage.setItem(STORAGE_SESSION, JSON.stringify(user));
  $('loginModal').classList.add('hidden');
  renderAuthUI();
  renderArticleList();
  showToast(`Selamat datang, ${user.name}.`);
});

$('registerForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const newUser = {
    name: $('regName').value.trim(),
    affiliation: $('regAffiliation').value.trim(),
    email: $('regEmail').value.trim().toLowerCase(),
    password: $('regPassword').value,
    role: 'PENULIS'
  };
  const existing = JSON.parse(localStorage.getItem(STORAGE_USERS) || '[]');
  existing.push(newUser);
  localStorage.setItem(STORAGE_USERS, JSON.stringify(existing));
  localStorage.setItem(STORAGE_SESSION, JSON.stringify(newUser));
  $('loginModal').classList.add('hidden');
  renderAuthUI();
  renderArticleList();
  showToast(`Akun penulis ${newUser.name} aktif.`);
});

function setSyncIndicator(live, label) {
  const dot = $('syncDot');
  const txt = $('syncText');
  dot.classList.toggle('live', live);
  txt.textContent = label;
}

async function initDataAndSync() {
  let seedData = [];
  try {
    const resp = await fetch('data/articles.json');
    if (resp.ok) {
      seedData = await resp.json();
    }
  } catch {
    // Fallback lokal
  }

  const localSaved = JSON.parse(localStorage.getItem(STORAGE_ARTICLES) || 'null');
  if (Array.isArray(localSaved) && localSaved.length > 0) {
    articles = localSaved;
  } else if (Array.isArray(seedData) && seedData.length > 0) {
    articles = seedData;
    localStorage.setItem(STORAGE_ARTICLES, JSON.stringify(articles));
  }

  renderArticleList();

  let fbCfg = window.FIREBASE_CONFIG || null;
  if (!fbCfg) {
    try {
      fbCfg = JSON.parse(localStorage.getItem(STORAGE_FB_CFG) || 'null');
    } catch {
      fbCfg = null;
    }
  }

  if (fbCfg && fbCfg.apiKey && fbCfg.projectId) {
    try {
      const app = initializeApp(fbCfg);
      const auth = getAuth(app);
      await signInAnonymously(auth);
      db = getFirestore(app);
      cloudMode = true;

      const colRef = collection(db, 'ruangtulis_articles');
      onSnapshot(colRef, async (snapshot) => {
        if (snapshot.empty && articles.length > 0) {
          for (const item of articles) {
            await setDoc(doc(db, 'ruangtulis_articles', item.id), item);
          }
          return;
        }
        const remoteList = [];
        snapshot.forEach((docSnap) => remoteList.push(docSnap.data()));
        remoteList.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
        articles = remoteList;
        localStorage.setItem(STORAGE_ARTICLES, JSON.stringify(articles));
        renderArticleList();
        if (activeArticleId) {
          const updated = articles.find((a) => a.id === activeArticleId);
          if (updated) openReader(updated.id, false);
        }
      });

      setSyncIndicator(true, 'CLOUD REAL-TIME');
      $('statSource').textContent = 'CLOUD LIVE';
    } catch (err) {
      console.error('Firebase sync error:', err);
      setSyncIndicator(false, 'SYNC LOKAL');
    }
  } else {
    window.addEventListener('storage', (e) => {
      if (e.key === STORAGE_ARTICLES && e.newValue) {
        articles = JSON.parse(e.newValue);
        renderArticleList();
      }
    });
    setSyncIndicator(false, 'SYNC LOKAL');
  }
}

async function persistArticle(articleObj) {
  const idx = articles.findIndex((a) => a.id === articleObj.id);
  if (idx >= 0) {
    articles[idx] = articleObj;
  } else {
    articles.unshift(articleObj);
  }
  localStorage.setItem(STORAGE_ARTICLES, JSON.stringify(articles));

  if (cloudMode && db) {
    await setDoc(doc(db, 'ruangtulis_articles', articleObj.id), articleObj);
  }
}

async function removeArticleById(id) {
  articles = articles.filter((a) => a.id !== id);
  localStorage.setItem(STORAGE_ARTICLES, JSON.stringify(articles));
  if (cloudMode && db) {
    await deleteDoc(doc(db, 'ruangtulis_articles', id));
  }
}

$('configCloudBtn').addEventListener('click', () => {
  $('firebaseConfigInput').value = localStorage.getItem(STORAGE_FB_CFG) || '';
  $('cloudModal').classList.remove('hidden');
});
$('closeCloudModal').addEventListener('click', () => $('cloudModal').classList.add('hidden'));

$('saveFirebaseBtn').addEventListener('click', () => {
  try {
    const parsed = JSON.parse($('firebaseConfigInput').value.trim());
    if (!parsed.apiKey || !parsed.projectId) throw new Error('Invalid');
    localStorage.setItem(STORAGE_FB_CFG, JSON.stringify(parsed));
    $('cloudModal').classList.add('hidden');
    showToast('Konfigurasi Cloud disimpan. Memuat ulang...');
    setTimeout(() => location.reload(), 700);
  } catch {
    showToast('Format JSON Firebase Config tidak valid.');
  }
});

$('clearFirebaseBtn').addEventListener('click', () => {
  localStorage.removeItem(STORAGE_FB_CFG);
  $('cloudModal').classList.add('hidden');
  showToast('Konfigurasi Cloud dihapus.');
  setTimeout(() => location.reload(), 700);
});

function buildCoverSVG(style = 'grid') {
  const strokes = 'stroke="currentColor" stroke-width="1.3" fill="none"';
  if (style === 'arch') {
    return `<svg width="56" height="56" viewBox="0 0 64 64" ${strokes}>
      <path d="M16 54 V28 A16 16 0 0 1 48 28 V54 Z"/>
      <line x1="32" y1="12" x2="32" y2="54"/>
      <circle cx="32" cy="28" r="5"/>
    </svg>`;
  }
  if (style === 'waves') {
    return `<svg width="56" height="56" viewBox="0 0 64 64" ${strokes}>
      <path d="M8 22 Q20 12 32 22 T56 22"/>
      <path d="M8 32 Q20 22 32 32 T56 32"/>
      <path d="M8 42 Q20 32 32 42 T56 42"/>
    </svg>`;
  }
  if (style === 'nodes') {
    return `<svg width="56" height="56" viewBox="0 0 64 64" ${strokes}>
      <circle cx="18" cy="18" r="4"/><circle cx="46" cy="20" r="4"/>
      <circle cx="22" cy="46" r="4"/><circle cx="46" cy="44" r="4"/>
      <line x1="22" y1="18" x2="42" y2="20"/>
      <line x1="18" y1="22" x2="22" y2="42"/>
      <line x1="26" y1="45" x2="42" y2="44"/>
      <line x1="46" y1="24" x2="46" y2="40"/>
    </svg>`;
  }
  return `<svg width="56" height="56" viewBox="0 0 64 64" ${strokes}>
    <rect x="12" y="12" width="40" height="40" rx="4"/>
    <line x1="12" y1="26" x2="52" y2="26"/>
    <line x1="26" y1="12" x2="26" y2="52"/>
  </svg>`;
}

function estimateReadMinutes(text) {
  const words = (text || '').trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 200));
}

function escapeHtml(str) {
  return (str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

const KNOWN_SECTIONS = /^(pendahuluan|latar belakang|tinjauan pustaka|kajian pustaka|landasan teori|metode|metodologi|hasil dan pembahasan|hasil|pembahasan|analisis|kesimpulan|penutup|daftar pustaka|referensi|abstrak)$/i;

function normalizeLinesToMarkdown(lines) {
  return lines
    .map((line) => {
      const clean = line.replace(/\s+/g, ' ').trim();
      if (!clean) return '';
      if (clean.startsWith('#') || clean.startsWith('-') || clean.startsWith('*') || clean.startsWith('>')) {
        return clean;
      }
      // Deteksi judul bab umum atau baris pendek tanpa titik akhir sebagai subjudul otomatis
      if (KNOWN_SECTIONS.test(clean) || (clean.length <= 65 && !/[.?!,:;]$/.test(clean) && /^[A-Z0-9]/.test(clean))) {
        return `## ${clean}`;
      }
      return clean;
    })
    .filter(Boolean)
    .join('\n\n');
}

function renderMarkdown(md) {
  const lines = (md || '').split('\n');
  let html = '';
  let inList = false;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      if (inList) {
        html += '</ul>';
        inList = false;
      }
      continue;
    }

    const fmt = (s) =>
      escapeHtml(s)
        .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
        .replace(/\*(.+?)\*/g, '<em>$1</em>');

    if (line.startsWith('### ')) {
      if (inList) { html += '</ul>'; inList = false; }
      const txt = line.slice(4);
      const id = txt.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      html += `<h3 id="${id}">${fmt(txt)}</h3>`;
    } else if (line.startsWith('## ')) {
      if (inList) { html += '</ul>'; inList = false; }
      const txt = line.slice(3);
      const id = txt.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      html += `<h2 id="${id}">${fmt(txt)}</h2>`;
    } else if (line.startsWith('- ') || line.startsWith('* ')) {
      if (!inList) {
        html += '<ul>';
        inList = true;
      }
      html += `<li>${fmt(line.slice(2))}</li>`;
    } else if (line.startsWith('> ')) {
      if (inList) { html += '</ul>'; inList = false; }
      html += `<blockquote>${fmt(line.slice(2))}</blockquote>`;
    } else {
      if (inList) { html += '</ul>'; inList = false; }
      html += `<p>${fmt(line)}</p>`;
    }
  }
  if (inList) html += '</ul>';
  return html;
}

function renderArticleList() {
  const session = getSession();
  const filtered = articles.filter((art) => {
    const statusOk = session
      ? currentStatus === 'SEMUA' || art.status === currentStatus
      : art.status === 'TERBIT';
    const catOk = currentCategory === 'SEMUA' || art.category === currentCategory;
    const q = searchQuery.toLowerCase();
    const textOk =
      !q ||
      (art.title || '').toLowerCase().includes(q) ||
      (art.abstract || '').toLowerCase().includes(q) ||
      (art.author || '').toLowerCase().includes(q) ||
      (art.tags || []).some((t) => t.toLowerCase().includes(q));
    return statusOk && catOk && textOk;
  });

  const publishedOnly = articles.filter((a) => a.status === 'TERBIT');
  const totalWords = publishedOnly.reduce(
    (acc, a) => acc + (a.content || '').trim().split(/\s+/).filter(Boolean).length,
    0
  );
  $('statCount').textContent = String(publishedOnly.length).padStart(2, '0');
  $('statWords').textContent = totalWords.toLocaleString('id-ID');
  $('statReadTime').textContent = `${Math.max(1, Math.round(totalWords / 200))} MNT`;

  const listEl = $('articleList');
  const emptyEl = $('emptyState');

  if (filtered.length === 0) {
    listEl.innerHTML = '';
    emptyEl.classList.remove('hidden');
    return;
  }

  emptyEl.classList.add('hidden');
  listEl.innerHTML = filtered
    .map((art) => {
      const mins = estimateReadMinutes(art.content);
      const isNew = art.id === newlyAddedId;
      return `
        <article class="article-row ${isNew ? 'highlight-new' : ''}" data-id="${art.id}">
          <div class="article-thumb">${buildCoverSVG(art.coverStyle)}</div>
          <div class="article-info">
            <div class="article-meta-line">
              <span>${art.date || '2026'}</span>
              <span>&bull;</span>
              <span class="badge-cat">${escapeHtml(art.category)}</span>
              ${isNew ? '<span class="badge-baru">BARU</span>' : ''}
              ${art.status === 'DRAF' ? '<span class="badge-draft">DRAF</span>' : ''}
            </div>
            <h2 class="article-row-title">${escapeHtml(art.title)}</h2>
            <p class="article-row-excerpt">${escapeHtml(art.abstract || art.subtitle || '')}</p>
            <div class="article-row-footer">
              <span>${escapeHtml(art.author)} &bull; ${mins} MNT BACA</span>
              <span class="read-cta">BACA ARTIKEL &rarr;</span>
            </div>
          </div>
        </article>
      `;
    })
    .join('');

  listEl.querySelectorAll('.article-row').forEach((row) => {
    row.addEventListener('click', () => openReader(row.dataset.id));
  });
}

function htmlToStructuredMarkdown(htmlString) {
  const doc = new DOMParser().parseFromString(htmlString, 'text/html');
  const blocks = [];

  doc.body.querySelectorAll('h1, h2, h3, h4, p, li, blockquote').forEach((el) => {
    const tag = el.tagName.toLowerCase();
    const txt = el.textContent.replace(/\s+/g, ' ').trim();
    if (!txt) return;

    if (tag === 'h1' || tag === 'h2') {
      blocks.push(`## ${txt}`);
    } else if (tag === 'h3' || tag === 'h4') {
      blocks.push(`### ${txt}`);
    } else if (tag === 'li') {
      blocks.push(`- ${txt}`);
    } else if (tag === 'blockquote') {
      blocks.push(`> ${txt}`);
    } else {
      // Cek apakah paragraf hanya berisi teks tebal pendek (sering dipakai di Word sebagai subjudul)
      const boldOnly = el.children.length === 1 && (el.children[0].tagName === 'STRONG' || el.children[0].tagName === 'B');
      if ((boldOnly || KNOWN_SECTIONS.test(txt)) && txt.length <= 75 && !/[.?!,:;]$/.test(txt)) {
        blocks.push(`## ${txt}`);
      } else {
        blocks.push(txt);
      }
    }
  });

  return blocks.join('\n\n');
}

async function extractFileContent(file) {
  const ext = file.name.split('.').pop().toLowerCase();
  if (ext === 'docx' && window.mammoth) {
    const arrayBuffer = await file.arrayBuffer();
    const res = await window.mammoth.convertToHtml({ arrayBuffer });
    const structured = htmlToStructuredMarkdown(res.value || '');
    if (structured.trim()) return structured;
    const rawFallback = await window.mammoth.extractRawText({ arrayBuffer });
    return normalizeLinesToMarkdown((rawFallback.value || '').split('\n'));
  }
  const text = await file.text();
  if (ext === 'html') {
    return htmlToStructuredMarkdown(text);
  }
  return normalizeLinesToMarkdown(text.split('\n'));
}

async function handleQuickUpload(file) {
  if (!file) return;
  const session = getSession();
  if (!session) {
    showToast('Silakan masuk sesi redaksi terlebih dahulu.');
    return;
  }

  try {
    const structuredMd = await extractFileContent(file);
    const blocks = structuredMd
      .split('\n\n')
      .map((l) => l.trim())
      .filter(Boolean);

    const fallbackTitle = file.name.replace(/\.[^/.]+$/, '').replace(/[-_]+/g, ' ');
    const firstBlock = (blocks[0] || fallbackTitle).replace(/^#+\s*/, '');
    const detectedTitle = firstBlock.length <= 150 ? firstBlock : fallbackTitle;
    const contentBlocks = firstBlock.length <= 150 ? blocks.slice(1) : blocks;

    const plainBody = contentBlocks
      .filter((b) => !b.startsWith('#'))
      .join(' ')
      .replace(/[*>-]/g, '')
      .trim();
    const summaryText = plainBody.slice(0, 210).trim() + (plainBody.length > 210 ? '...' : '');

    const styles = ['grid', 'arch', 'waves', 'nodes'];
    const newId = 'art-' + Date.now();
    const newArticle = {
      id: newId,
      slug: detectedTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      title: detectedTitle,
      subtitle: `Naskah kajian diunggah dari ${file.name}`,
      author: session.name,
      affiliation: session.affiliation || 'Kontributor Ruangtulis',
      category: $('quickCategorySelect').value || 'RISET',
      status: 'TERBIT',
      date: new Date().toISOString().slice(0, 10),
      coverStyle: styles[articles.length % styles.length],
      tags: ['naskah unggahan', file.name.split('.').pop().toLowerCase()],
      abstract: summaryText || 'Naskah kajian lengkap tersedia pada halaman baca artikel.',
      content: contentBlocks.length > 0 ? contentBlocks.join('\n\n') : structuredMd
    };

    newlyAddedId = newId;
    await persistArticle(newArticle);
    switchView('index');
    renderArticleList();
    showToast('Naskah berhasil masuk sebagai kartu di Artikel Tersedia.');
  } catch (err) {
    console.error(err);
    showToast('Gagal membaca berkas naskah.');
  }
}

$('quickFileInput').addEventListener('change', (e) => {
  handleQuickUpload(e.target.files[0]);
  e.target.value = '';
});

const dropZone = $('quickUploadZone');
dropZone.addEventListener('dragover', (e) => {
  e.preventDefault();
  dropZone.classList.add('dragover');
});
dropZone.addEventListener('dragleave', () => dropZone.classList.remove('dragover'));
dropZone.addEventListener('drop', (e) => {
  e.preventDefault();
  dropZone.classList.remove('dragover');
  if (e.dataTransfer.files[0]) handleQuickUpload(e.dataTransfer.files[0]);
});

function switchView(viewName) {
  $('viewIndex').classList.toggle('hidden', viewName !== 'index');
  $('viewReader').classList.toggle('hidden', viewName !== 'reader');
  $('viewEditor').classList.toggle('hidden', viewName !== 'editor');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function updateReaderPermissionButtons() {
  const session = getSession();
  $('editCurrentBtn').classList.toggle('hidden', !session);
  $('deleteCurrentBtn').classList.toggle('hidden', !session);
}

function buildCitation(art, format) {
  const year = (art.date || '2026').slice(0, 4);
  const url = window.location.origin + window.location.pathname;
  if (format === 'ieee') {
    return `${art.author}, "${art.title}," RUANGTULIS Repositori Artikel & Kajian, ${art.affiliation}, ${year}. [Daring]. Tersedia: ${url}`;
  }
  if (format === 'bibtex') {
    const key = (art.id || 'ruangtulis2026').replace(/[^a-zA-Z0-9]/g, '');
    return `@article{${key},\n  author  = {${art.author}},\n  title   = {${art.title}},\n  journal = {RUANGTULIS Repositori Artikel \\& Kajian},\n  year    = {${year}},\n  note    = {${art.affiliation}}\n}`;
  }
  return `${art.author}. (${year}). ${art.title}. RUANGTULIS — Repositori Artikel & Kajian (${art.affiliation}). ${url}`;
}

function openReader(id, scroll = true) {
  const art = articles.find((a) => a.id === id);
  if (!art) return;
  activeArticleId = id;

  $('readerCat').textContent = art.category;
  $('readerDate').textContent = art.date;
  $('readerReadTime').textContent = `${estimateReadMinutes(art.content)} MNT BACA`;
  $('readerTitle').textContent = art.title;
  $('readerSubtitle').textContent = art.subtitle || '';
  $('readerAuthor').textContent = art.author;
  $('readerAffiliation').textContent = art.affiliation || '';
  $('readerAbstract').textContent = art.abstract || '';

  $('readerKeywords').innerHTML = (art.tags || [])
    .map((t) => `<span class="kw-chip">#${escapeHtml(t)}</span>`)
    .join('');

  const renderedHtml = renderMarkdown(art.content);
  $('readerBody').innerHTML = renderedHtml;

  const headings = $('readerBody').querySelectorAll('h2, h3');
  const tocList = $('readerTocList');
  if (headings.length > 0) {
    $('readerTocBox').classList.remove('hidden');
    tocList.innerHTML = Array.from(headings)
      .map((h) => `<li><a href="#${h.id}">${escapeHtml(h.textContent)}</a></li>`)
      .join('');
  } else {
    $('readerTocBox').classList.add('hidden');
  }

  $('citationOutput').textContent = buildCitation(art, activeCiteFormat);
  updateReaderPermissionButtons();
  if (scroll) switchView('reader');
}

document.querySelectorAll('.cite-tab').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.cite-tab').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    activeCiteFormat = btn.dataset.format;
    const art = articles.find((a) => a.id === activeArticleId);
    if (art) $('citationOutput').textContent = buildCitation(art, activeCiteFormat);
  });
});

$('copyCitationBtn').addEventListener('click', async () => {
  await navigator.clipboard.writeText($('citationOutput').textContent);
  showToast('Sitasi disalin ke papan klip.');
});

$('downloadMdBtn').addEventListener('click', () => {
  const art = articles.find((a) => a.id === activeArticleId);
  if (!art) return;
  const md = `# ${art.title}\n\n**Penulis:** ${art.author} (${art.affiliation})  \n**Tanggal:** ${art.date} | **Rubrik:** ${art.category}\n\n> **Abstrak:** ${art.abstract}\n\n${art.content}`;
  const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${art.slug || art.id}.md`;
  a.click();
});

$('printPdfBtn').addEventListener('click', () => window.print());

$('deleteCurrentBtn').addEventListener('click', async () => {
  if (!activeArticleId) return;
  if (!confirm('Hapus artikel ini dari repositori?')) return;
  await removeArticleById(activeArticleId);
  activeArticleId = null;
  renderArticleList();
  switchView('index');
  showToast('Artikel berhasil dihapus.');
});

function updateLivePreview() {
  $('prevCat').textContent = $('artCategory').value;
  $('prevTitle').textContent = $('artTitle').value.trim() || 'Judul Artikel Akan Muncul di Sini';
  $('prevMeta').textContent = `${$('artAuthor').value || 'Penulis'} — ${$('artAffiliation').value || 'Afiliasi'}`;
  $('prevAbstract').textContent = $('artAbstract').value.trim() || 'Abstrak ringkas artikel...';
  $('prevBody').innerHTML = renderMarkdown($('artContent').value);
}

['artTitle', 'artCategory', 'artAuthor', 'artAffiliation', 'artAbstract', 'artContent'].forEach((id) => {
  $(id).addEventListener('input', updateLivePreview);
});

function openEditor(art = null) {
  const session = getSession();
  if (!session) {
    $('loginModal').classList.remove('hidden');
    return;
  }
  editingArticleId = art ? art.id : null;
  $('editorHeading').textContent = art ? 'Sunting Naskah Artikel' : 'Naskah Artikel Baru';
  $('artTitle').value = art ? art.title : '';
  $('artSubtitle').value = art ? art.subtitle || '' : '';
  $('artCategory').value = art ? art.category : 'RISET';
  $('artCoverStyle').value = art ? art.coverStyle || 'grid' : 'grid';
  $('artAuthor').value = art ? art.author : session.name;
  $('artAffiliation').value = art ? art.affiliation || '' : session.affiliation || '';
  $('artAbstract').value = art ? art.abstract || '' : '';
  $('artTags').value = art ? (art.tags || []).join(', ') : '';
  $('artContent').value = art ? art.content || '' : '';
  updateLivePreview();
  switchView('editor');
}

$('openEditorBtn').addEventListener('click', () => openEditor(null));
$('editCurrentBtn').addEventListener('click', () => {
  const art = articles.find((a) => a.id === activeArticleId);
  if (art) openEditor(art);
});
$('cancelEditorBtn').addEventListener('click', () => switchView('index'));

$('editorImportInput').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const raw = await extractFileContent(file);
  const blocks = raw.split('\n\n').map((l) => l.trim()).filter(Boolean);
  if (!$('artTitle').value && blocks[0]) {
    $('artTitle').value = blocks[0].replace(/^#+\s*/, '');
    $('artContent').value = blocks.slice(1).join('\n\n');
  } else {
    $('artContent').value = raw;
  }
  if (!$('artAbstract').value) {
    const plain = blocks.slice(1).filter((b) => !b.startsWith('#')).join(' ');
    $('artAbstract').value = plain.slice(0, 220);
  }
  updateLivePreview();
  showToast(`Berkas ${file.name} berhasil dimuat ke editor.`);
  e.target.value = '';
});

async function saveFromEditor(status) {
  const title = $('artTitle').value.trim();
  if (!title) {
    showToast('Judul artikel wajib diisi.');
    return;
  }
  const id = editingArticleId || 'art-' + Date.now();
  const contentVal = $('artContent').value.trim();
  const abstractVal =
    $('artAbstract').value.trim() || contentVal.replace(/[#*>-]/g, '').slice(0, 200) + '...';

  const articleObj = {
    id,
    slug: title.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    title,
    subtitle: $('artSubtitle').value.trim(),
    author: $('artAuthor').value.trim() || 'Redaksi Ruangtulis',
    affiliation: $('artAffiliation').value.trim(),
    category: $('artCategory').value,
    status,
    date: new Date().toISOString().slice(0, 10),
    coverStyle: $('artCoverStyle').value,
    tags: $('artTags')
      .value.split(',')
      .map((t) => t.trim())
      .filter(Boolean),
    abstract: abstractVal,
    content: contentVal
  };

  newlyAddedId = id;
  await persistArticle(articleObj);
  renderArticleList();
  switchView('index');
  showToast(status === 'TERBIT' ? 'Artikel berhasil diterbitkan.' : 'Draf artikel disimpan.');
}

$('publishArticleBtn').addEventListener('click', () => saveFromEditor('TERBIT'));
$('saveDraftBtn').addEventListener('click', () => saveFromEditor('DRAF'));

$('brandHome').addEventListener('click', (e) => {
  e.preventDefault();
  switchView('index');
});
$('backToIndexBtn').addEventListener('click', () => switchView('index'));

document.querySelectorAll('.rubrik-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.rubrik-btn').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    currentCategory = btn.dataset.cat;
    switchView('index');
    renderArticleList();
  });
});

document.querySelectorAll('.status-tab').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.status-tab').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    currentStatus = btn.dataset.status;
    renderArticleList();
  });
});

$('searchInput').addEventListener('input', (e) => {
  searchQuery = e.target.value;
  renderArticleList();
});

$('resetFilterBtn').addEventListener('click', () => {
  currentCategory = 'SEMUA';
  searchQuery = '';
  $('searchInput').value = '';
  document.querySelectorAll('.rubrik-btn').forEach((b) => b.classList.toggle('active', b.dataset.cat === 'SEMUA'));
  renderArticleList();
});

$('exportJsonBtn').addEventListener('click', () => {
  const blob = new Blob([JSON.stringify(articles, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'articles.json';
  a.click();
  showToast('Berkas data/articles.json berhasil diunduh.');
});

$('resetDefaultBtn').addEventListener('click', () => {
  if (!confirm('Muat ulang daftar artikel bawaan dari repositori?')) return;
  localStorage.removeItem(STORAGE_ARTICLES);
  location.reload();
});

initTheme();
renderAuthUI();
initDataAndSync();
