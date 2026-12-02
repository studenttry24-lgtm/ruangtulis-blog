const STORAGE_KEY = 'ruangtulis_spacex_v4';
const GH_CONFIG_KEY = 'ruangtulis_github_cfg_v1';
const THEME_KEY = 'ruangtulis_spacex_theme';

const AEROSPACE_COVERS = [
  'https://images.unsplash.com/photo-1507842217343-583bb7270b66?auto=format&fit=crop&w=1400&q=80',
  'https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&w=1400&q=80',
  'https://images.unsplash.com/photo-1451187580459-43490279c0fa?auto=format&fit=crop&w=1400&q=80',
  'https://images.unsplash.com/photo-1446776811953-b23d57bd21aa?auto=format&fit=crop&w=1400&q=80'
];

let articles = [];
let selectedCategory = 'SEMUA';
let selectedStatus = 'published';
let selectedTag = '';
let searchQuery = '';
let activeArticleId = null;
let editingArticleId = null;
let currentCoverData = '';
let isPreviewMode = false;

const mainHeader = document.getElementById('mainHeader');
const mainFooter = document.getElementById('mainFooter');
const viewHome = document.getElementById('viewHome');
const viewReader = document.getElementById('viewReader');
const viewEditor = document.getElementById('viewEditor');

function slugify(text) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, 80);
}

function stripHtml(html) {
  const d = document.createElement('div');
  d.innerHTML = html;
  return (d.textContent || d.innerText || '').trim();
}

function wordCount(html) {
  return stripHtml(html).split(/\s+/).filter(Boolean).length;
}

function estimateReadTime(html) {
  return `${Math.max(1, Math.ceil(wordCount(html) / 200))} MNT`;
}

function formatDateUpper() {
  return new Date()
    .toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })
    .toUpperCase();
}

function autoResizeTextarea(el) {
  if (!el) return;
  el.style.height = 'auto';
  el.style.height = el.scrollHeight + 'px';
}

function showToast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.remove('hidden');
  clearTimeout(t._timer);
  t._timer = setTimeout(() => t.classList.add('hidden'), 3200);
}

function wrapTables(container) {
  container.querySelectorAll('table').forEach((tbl) => {
    if (!tbl.parentElement.classList.contains('sx-table-wrap')) {
      const wrap = document.createElement('div');
      wrap.className = 'sx-table-wrap';
      tbl.parentNode.insertBefore(wrap, tbl);
      wrap.appendChild(tbl);
    }
  });
}

async function loadArticles() {
  let repoArticles = [];
  try {
    const res = await fetch('data/articles.json?t=' + Date.now());
    if (res.ok) {
      repoArticles = await res.json();
      document.getElementById('statSource').textContent = 'GITHUB REPO';
    }
  } catch {
    document.getElementById('statSource').textContent = 'LOCAL STORAGE';
  }

  const localRaw = localStorage.getItem(STORAGE_KEY);
  if (localRaw) {
    try {
      const localList = JSON.parse(localRaw);
      const map = new Map();
      repoArticles.forEach((a) => map.set(a.id, a));
      localList.forEach((a) => map.set(a.id, a));
      articles = Array.from(map.values());
    } catch {
      articles = repoArticles;
    }
  } else {
    articles = repoArticles;
    saveLocalArticles();
  }
}

function saveLocalArticles() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(articles));
}

function getGhConfig() {
  try {
    return JSON.parse(localStorage.getItem(GH_CONFIG_KEY) || '{}');
  } catch {
    return {};
  }
}

function updateGhDot() {
  const cfg = getGhConfig();
  const dot = document.getElementById('ghStatusDot');
  dot.classList.toggle('connected', Boolean(cfg.owner && cfg.repo && cfg.token));
}

function utf8ToBase64(str) {
  return btoa(unescape(encodeURIComponent(str)));
}

function base64ToUtf8(b64) {
  return decodeURIComponent(escape(atob(b64.replace(/\n/g, ''))));
}

async function pushArticlesToGithub(silent = false) {
  const cfg = getGhConfig();
  if (!cfg.owner || !cfg.repo || !cfg.token) {
    if (!silent) showToast('KONFIGURASI GITHUB BELUM LENGKAP.');
    return false;
  }

  const branch = cfg.branch || 'main';
  const apiUrl = `https://api.github.com/repos/${cfg.owner}/${cfg.repo}/contents/data/articles.json`;
  const headers = {
    Authorization: `Bearer ${cfg.token}`,
    Accept: 'application/vnd.github+json',
    'Content-Type': 'application/json'
  };

  try {
    let sha = null;
    const checkRes = await fetch(`${apiUrl}?ref=${encodeURIComponent(branch)}`, { headers });
    if (checkRes.ok) {
      const existing = await checkRes.json();
      sha = existing.sha;
    }

    const payload = {
      message: `chore(ruangtulis): update articles (${new Date().toISOString()})`,
      content: utf8ToBase64(JSON.stringify(articles, null, 2)),
      branch
    };
    if (sha) payload.sha = sha;

    const putRes = await fetch(apiUrl, {
      method: 'PUT',
      headers,
      body: JSON.stringify(payload)
    });

    if (!putRes.ok) {
      const err = await putRes.json();
      throw new Error(err.message || 'Gagal push ke GitHub');
    }

    document.getElementById('statSource').textContent = 'GITHUB SYNCED';
    showToast('BERHASIL PUSH KE GITHUB — VERCEL AKAN DEPLOY OTOMATIS.');
    return true;
  } catch (err) {
    console.error(err);
    showToast(`GITHUB SYNC GAGAL: ${err.message}`);
    return false;
  }
}

async function pullArticlesFromGithub() {
  const cfg = getGhConfig();
  if (!cfg.owner || !cfg.repo || !cfg.token) {
    showToast('ISI USERNAME, REPO, DAN TOKEN GITHUB TERLEBIH DAHULU.');
    return;
  }
  const branch = cfg.branch || 'main';
  const apiUrl = `https://api.github.com/repos/${cfg.owner}/${cfg.repo}/contents/data/articles.json?ref=${encodeURIComponent(branch)}`;
  try {
    const res = await fetch(apiUrl, {
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        Accept: 'application/vnd.github+json'
      }
    });
    if (!res.ok) throw new Error('Berkas data/articles.json tidak ditemukan di repo.');
    const data = await res.json();
    const parsed = JSON.parse(base64ToUtf8(data.content));
    if (Array.isArray(parsed)) {
      articles = parsed;
      saveLocalArticles();
      renderHome();
      showToast(`BERHASIL MENARIK ${articles.length} ARTIKEL DARI GITHUB.`);
    }
  } catch (err) {
    showToast(`GAGAL TARIK DATA: ${err.message}`);
  }
}

function updateTelemetry() {
  const published = articles.filter((a) => a.status === 'published');
  const totalWords = published.reduce((acc, a) => acc + wordCount(a.content), 0);
  const totalMins = Math.max(1, Math.ceil(totalWords / 200));

  document.getElementById('statLogs').textContent = String(published.length).padStart(2, '0');
  document.getElementById('statWords').textContent = totalWords.toLocaleString('id-ID');
  document.getElementById('statMinutes').textContent = `${totalMins} MNT`;
}

function switchView(name) {
  viewHome.classList.add('hidden');
  viewReader.classList.add('hidden');
  viewEditor.classList.add('hidden');

  if (name === 'editor') {
    mainHeader.classList.add('hidden');
    mainFooter.classList.add('hidden');
    viewEditor.classList.remove('hidden');
  } else {
    mainHeader.classList.remove('hidden');
    mainFooter.classList.remove('hidden');
    if (name === 'home') {
      viewHome.classList.remove('hidden');
      renderHome();
    } else if (name === 'reader') {
      viewReader.classList.remove('hidden');
    }
  }
  window.scrollTo({ top: 0 });
}

function renderHome() {
  updateTelemetry();

  const filtered = articles.filter((art) => {
    const matchCat = selectedCategory === 'SEMUA' || art.category === selectedCategory;
    const matchStat = selectedStatus === 'all' || art.status === selectedStatus;
    const matchTag = !selectedTag || (art.tags || []).some((t) => t.toLowerCase() === selectedTag.toLowerCase());
    const q = searchQuery.toLowerCase();
    const matchSearch =
      !q ||
      art.title.toLowerCase().includes(q) ||
      art.author.toLowerCase().includes(q) ||
      (art.tags || []).some((t) => t.toLowerCase().includes(q)) ||
      stripHtml(art.content).toLowerCase().includes(q);
    return matchCat && matchStat && matchTag && matchSearch;
  });

  const featuredSection = document.getElementById('featuredSection');
  const grid = document.getElementById('articlesGrid');
  const empty = document.getElementById('emptyState');
  const activeTagBar = document.getElementById('activeTagBar');

  activeTagBar.classList.toggle('hidden', !selectedTag);
  if (selectedTag) {
    document.getElementById('activeTagName').textContent = `#${selectedTag.toUpperCase()}`;
  }

  const isDefaultHero =
    selectedCategory === 'SEMUA' && !searchQuery && !selectedTag && selectedStatus === 'published' && filtered.length > 0;

  if (isDefaultHero) {
    const lead = filtered[0];
    featuredSection.innerHTML = `
      <section class="sx-hero" style="background-image:url('${lead.cover || AEROSPACE_COVERS[0]}')">
        <div class="sx-container">
          <div class="sx-hero-content">
            <span class="sx-mono-tag sx-accent">LOG 01 // ${lead.category}</span>
            <h1 class="sx-hero-title">${lead.title}</h1>
            <p class="sx-hero-sub">${lead.subtitle || stripHtml(lead.content)}</p>
            <div class="sx-hero-meta">
              <span>PENULIS: ${lead.author.toUpperCase()}</span>
              <span>//</span>
              <span>${lead.date}</span>
              <span>//</span>
              <span>${estimateReadTime(lead.content)}</span>
            </div>
            <button type="button" class="sx-btn" id="btnHeroRead"><span>BACA KAJIAN LENGKAP</span></button>
          </div>
        </div>
      </section>
    `;
    document.getElementById('btnHeroRead').addEventListener('click', () => openReader(lead.id));
  } else {
    featuredSection.innerHTML = '';
  }

  if (filtered.length === 0) {
    grid.innerHTML = '';
    empty.classList.remove('hidden');
    return;
  }

  empty.classList.add('hidden');
  grid.innerHTML = filtered
    .map((art, idx) => {
      const logNum = String(idx + 1).padStart(2, '0');
      return `
        <article class="sx-log-row" data-id="${art.id}">
          <div class="sx-log-code">LOG ${logNum}</div>
          <div class="sx-log-row-main">
            <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
              <span class="sx-mono-tag sx-accent">${art.category}</span>
              ${art.status === 'draft' ? '<span class="sx-draft-badge">DRAF</span>' : ''}
            </div>
            <h3 class="sx-log-row-title">${art.title}</h3>
            <p class="sx-log-row-excerpt">${art.subtitle || stripHtml(art.content)}</p>
          </div>
          <div class="sx-log-row-right">
            <span>${art.author.toUpperCase()}</span>
            <span>${art.date}</span>
            <span>${estimateReadTime(art.content)}</span>
          </div>
        </article>
      `;
    })
    .join('');

  grid.querySelectorAll('.sx-log-row').forEach((row) => {
    row.addEventListener('click', () => openReader(row.dataset.id));
  });
}

function openReader(idOrSlug) {
  const idx = articles.findIndex((a) => a.id === idOrSlug || a.slug === idOrSlug);
  if (idx === -1) return;
  const art = articles[idx];
  activeArticleId = art.id;

  if (art.slug) {
    history.replaceState(null, '', '#' + art.slug);
  }

  document.getElementById('readerLogCode').textContent = `LOG ${String(idx + 1).padStart(2, '0')}`;
  document.getElementById('readerCategory').textContent = art.category;
  document.getElementById('readerStatusBadge').classList.toggle('hidden', art.status !== 'draft');
  document.getElementById('readerTitle').textContent = art.title;

  const sub = document.getElementById('readerSubtitle');
  sub.textContent = art.subtitle || '';
  sub.classList.toggle('hidden', !art.subtitle);

  document.getElementById('readerAuthor').textContent = art.author;
  document.getElementById('readerAffiliation').textContent = art.affiliation || 'Kontributor Mandiri';
  document.getElementById('readerDate').textContent = art.date;
  document.getElementById('readerReadTime').textContent = estimateReadTime(art.content);

  const coverWrap = document.getElementById('readerCoverWrap');
  if (art.cover) {
    document.getElementById('readerCoverImg').src = art.cover;
    coverWrap.classList.remove('hidden');
  } else {
    coverWrap.classList.add('hidden');
  }

  const contentEl = document.getElementById('readerContent');
  contentEl.innerHTML = art.content;
  wrapTables(contentEl);

  const tocEl = document.getElementById('readerToc');
  const headings = contentEl.querySelectorAll('h2, h3');
  if (headings.length > 0) {
    tocEl.innerHTML = Array.from(headings)
      .map((h, i) => {
        const hid = `sec-${i}`;
        h.id = hid;
        return `<li><a href="#${hid}">${h.textContent}</a></li>`;
      })
      .join('');
    tocEl.querySelectorAll('a').forEach((a) => {
      a.addEventListener('click', (e) => {
        e.preventDefault();
        const target = document.getElementById(a.getAttribute('href').slice(1));
        if (target) target.scrollIntoView({ behavior: 'smooth' });
      });
    });
  } else {
    tocEl.innerHTML = '<li><span class="sx-mono-tag">DOKUMEN TUNGGAL</span></li>';
  }

  const tagsList = document.getElementById('readerTagsList');
  const tags = art.tags || [];
  tagsList.innerHTML = tags.length
    ? tags.map((t) => `<button type="button" class="sx-tag-chip" data-tag="${t}">#${t.toUpperCase()}</button>`).join('')
    : '<span class="sx-mono-tag">-</span>';

  tagsList.querySelectorAll('.sx-tag-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      selectedTag = chip.dataset.tag;
      history.replaceState(null, '', window.location.pathname);
      switchView('home');
    });
  });

  const related = articles.filter((a) => a.id !== art.id && a.status === 'published').slice(0, 2);
  const relGrid = document.getElementById('relatedGrid');
  relGrid.innerHTML = related
    .map(
      (r) => `
      <div class="sx-related-card" data-id="${r.id}">
        <span class="sx-mono-tag sx-accent">${r.category} // ${r.date}</span>
        <h4>${r.title}</h4>
        <p class="sx-log-row-excerpt">${r.subtitle || stripHtml(r.content)}</p>
      </div>
    `
    )
    .join('');
  relGrid.querySelectorAll('.sx-related-card').forEach((c) => {
    c.addEventListener('click', () => openReader(c.dataset.id));
  });

  switchView('reader');
}

function openEditor(articleToEdit = null) {
  editingArticleId = articleToEdit ? articleToEdit.id : null;
  isPreviewMode = false;

  const titleEl = document.getElementById('inputTitle');
  const subEl = document.getElementById('inputSubtitle');
  titleEl.value = articleToEdit ? articleToEdit.title : '';
  subEl.value = articleToEdit ? articleToEdit.subtitle || '' : '';

  document.getElementById('inputAuthor').value = articleToEdit ? articleToEdit.author : 'M. Farchan Rafi';
  document.getElementById('inputAffiliation').value = articleToEdit
    ? articleToEdit.affiliation || ''
    : 'Perpustakaan dan Sains Informasi, UIN Salatiga';
  document.getElementById('inputCategory').value = articleToEdit ? articleToEdit.category : 'RISET';
  document.getElementById('inputTags').value = articleToEdit ? (articleToEdit.tags || []).join(', ') : '';
  document.getElementById('richEditor').innerHTML = articleToEdit ? articleToEdit.content : '';

  setEditorCover(articleToEdit ? articleToEdit.cover || '' : '');
  updatePreviewMode();
  switchView('editor');
  requestAnimationFrame(() => {
    autoResizeTextarea(titleEl);
    autoResizeTextarea(subEl);
  });
}

function setEditorCover(url) {
  currentCoverData = url;
  const prev = document.getElementById('editorCoverPreview');
  const btnRem = document.getElementById('btnRemoveCover');
  if (url) {
    document.getElementById('editorCoverImg').src = url;
    prev.classList.remove('hidden');
    btnRem.classList.remove('hidden');
  } else {
    prev.classList.add('hidden');
    btnRem.classList.add('hidden');
  }
}

function updatePreviewMode() {
  const writePane = document.getElementById('editorWritePane');
  const prevPane = document.getElementById('editorPreviewPane');
  const btnPrev = document.getElementById('btnTogglePreview');

  if (!isPreviewMode) {
    writePane.classList.remove('hidden');
    prevPane.classList.add('hidden');
    btnPrev.textContent = 'PRATINJAU';
  } else {
    document.getElementById('prevTitle').textContent = document.getElementById('inputTitle').value.trim() || 'JUDUL ARTIKEL';
    document.getElementById('prevSubtitle').textContent = document.getElementById('inputSubtitle').value.trim();
    const prevContent = document.getElementById('prevContent');
    prevContent.innerHTML = document.getElementById('richEditor').innerHTML || '<p>Belum ada isi naskah.</p>';
    wrapTables(prevContent);

    const prevCover = document.getElementById('prevCoverWrap');
    if (currentCoverData) {
      document.getElementById('prevCoverImg').src = currentCoverData;
      prevCover.classList.remove('hidden');
    } else {
      prevCover.classList.add('hidden');
    }

    writePane.classList.add('hidden');
    prevPane.classList.remove('hidden');
    btnPrev.textContent = 'KEMBALI MENULIS';
  }
}

async function saveFromEditor(status) {
  const title = document.getElementById('inputTitle').value.trim();
  const subtitle = document.getElementById('inputSubtitle').value.trim();
  const author = document.getElementById('inputAuthor').value.trim() || 'M. Farchan Rafi';
  const affiliation = document.getElementById('inputAffiliation').value.trim();
  const category = document.getElementById('inputCategory').value;
  const tags = document
    .getElementById('inputTags')
    .value.split(',')
    .map((t) => t.trim())
    .filter(Boolean);
  const content = document.getElementById('richEditor').innerHTML.trim();

  if (!title) {
    showToast('ISI JUDUL ARTIKEL TERLEBIH DAHULU.');
    return;
  }
  if (!stripHtml(content)) {
    showToast('ISI ARTIKEL TIDAK BOLEH KOSONG.');
    return;
  }

  if (editingArticleId) {
    const idx = articles.findIndex((a) => a.id === editingArticleId);
    if (idx !== -1) {
      articles[idx] = {
        ...articles[idx],
        title,
        slug: slugify(title),
        subtitle,
        author,
        affiliation,
        category,
        tags,
        status,
        cover: currentCoverData,
        content
      };
    }
  } else {
    articles.unshift({
      id: 'art-' + Date.now(),
      slug: slugify(title),
      title,
      subtitle,
      author,
      affiliation,
      category,
      tags,
      status,
      date: formatDateUpper(),
      year: String(new Date().getFullYear()),
      cover: currentCoverData,
      content
    });
  }

  saveLocalArticles();
  selectedStatus = status;
  document.querySelectorAll('.sx-tab').forEach((t) => t.classList.toggle('active', t.dataset.status === status));

  const cfg = getGhConfig();
  if (cfg.owner && cfg.repo && cfg.token) {
    await pushArticlesToGithub(true);
  } else {
    showToast(status === 'published' ? 'ARTIKEL DITERBITKAN DI LOKAL.' : 'DRAF TERSIMPAN.');
  }

  switchView('home');
}

function markdownToHtml(md) {
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  let html = '';
  let inList = false;
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) {
      if (inList) { html += '</ul>'; inList = false; }
      continue;
    }
    if (line.startsWith('### ')) {
      if (inList) { html += '</ul>'; inList = false; }
      html += `<h3>${line.slice(4)}</h3>`;
    } else if (line.startsWith('## ') || line.startsWith('# ')) {
      if (inList) { html += '</ul>'; inList = false; }
      html += `<h2>${line.replace(/^#+\s+/, '')}</h2>`;
    } else if (line.startsWith('> ')) {
      if (inList) { html += '</ul>'; inList = false; }
      html += `<blockquote>${line.slice(2)}</blockquote>`;
    } else if (line.startsWith('- ') || line.startsWith('* ')) {
      if (!inList) { html += '<ul>'; inList = true; }
      html += `<li>${line.slice(2)}</li>`;
    } else {
      if (inList) { html += '</ul>'; inList = false; }
      html += `<p>${line}</p>`;
    }
  }
  if (inList) html += '</ul>';
  return html;
}

async function handleDocumentUpload(file) {
  if (!file) return;
  const ext = file.name.split('.').pop().toLowerCase();
  const baseTitle = file.name.replace(/\.[^/.]+$/, '').replace(/[-_]+/g, ' ');

  try {
    if (ext === 'docx') {
      const buffer = await file.arrayBuffer();
      const res = await mammoth.convertToHtml({ arrayBuffer: buffer });
      applyExtracted(baseTitle, res.value);
      showToast(`DOKUMEN "${file.name}" BERHASIL DIEKSTRAK.`);
    } else if (ext === 'md' || ext === 'markdown') {
      const text = await file.text();
      const h1 = text.match(/^#\s+(.+)$/m);
      const title = h1 ? h1[1].trim() : baseTitle;
      const body = h1 ? text.replace(/^#\s+.+$/m, '').trim() : text;
      applyExtracted(title, markdownToHtml(body));
      showToast(`MARKDOWN "${file.name}" BERHASIL DIMUAT.`);
    } else if (ext === 'txt') {
      const text = await file.text();
      const paras = text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
      const title = paras.length > 1 && paras[0].length < 120 ? paras.shift() : baseTitle;
      applyExtracted(title, paras.map((p) => `<p>${p}</p>`).join(''));
      showToast(`TEKS "${file.name}" BERHASIL DIMUAT.`);
    } else if (ext === 'html' || ext === 'htm') {
      const doc = new DOMParser().parseFromString(await file.text(), 'text/html');
      const h1 = doc.querySelector('h1');
      const title = (h1 ? h1.textContent : doc.title || baseTitle).trim();
      if (h1) h1.remove();
      applyExtracted(title, doc.body.innerHTML);
      showToast(`HTML "${file.name}" BERHASIL DIMUAT.`);
    } else {
      showToast('GUNAKAN FORMAT .DOCX, .MD, .TXT, ATAU .HTML.');
    }
  } catch (err) {
    console.error(err);
    showToast('GAGAL MEMBACA DOKUMEN.');
  }
}

function applyExtracted(title, html) {
  const titleEl = document.getElementById('inputTitle');
  if (!titleEl.value.trim()) {
    titleEl.value = title;
    autoResizeTextarea(titleEl);
  }
  const editor = document.getElementById('richEditor');
  editor.innerHTML = html;
  wrapTables(editor);
  isPreviewMode = false;
  updatePreviewMode();
}

function openCommandPalette() {
  const modal = document.getElementById('cmdModal');
  const input = document.getElementById('cmdInput');
  modal.classList.remove('hidden');
  input.value = '';
  renderCommandItems('');
  input.focus();
}

function renderCommandItems(query) {
  const q = query.toLowerCase();
  const commands = [
    { label: 'PERINTAH: BUKA MISSION CONTROL (TULIS / UNGGAH DOKUMEN)', tag: 'ACTION', run: () => openEditor() },
    { label: 'PERINTAH: SINKRONISASI GITHUB & VERCEL', tag: 'GITHUB', run: () => openGithubModal() },
    { label: 'PERINTAH: UBAH TEMA DARK / LIGHT TELEMETRY', tag: 'DISPLAY', run: () => toggleTheme() }
  ];

  const artItems = articles.map((a) => ({
    label: `LOG: ${a.title}`,
    tag: a.category,
    run: () => openReader(a.id)
  }));

  const combined = [...commands, ...artItems].filter((item) => item.label.toLowerCase().includes(q));
  const box = document.getElementById('cmdResults');
  box.innerHTML = combined
    .slice(0, 8)
    .map(
      (item, i) => `
      <div class="sx-cmd-item" data-idx="${i}">
        <span>${item.label}</span>
        <span class="sx-mono-tag">${item.tag}</span>
      </div>
    `
    )
    .join('');

  box.querySelectorAll('.sx-cmd-item').forEach((el) => {
    el.addEventListener('click', () => {
      document.getElementById('cmdModal').classList.add('hidden');
      combined[Number(el.dataset.idx)].run();
    });
  });
}

function openGithubModal() {
  const cfg = getGhConfig();
  document.getElementById('ghOwner').value = cfg.owner || '';
  document.getElementById('ghRepo').value = cfg.repo || '';
  document.getElementById('ghBranch').value = cfg.branch || 'main';
  document.getElementById('ghToken').value = cfg.token || '';
  document.getElementById('githubModal').classList.remove('hidden');
}

function toggleTheme() {
  const isLight = document.body.classList.toggle('light-mode');
  localStorage.setItem(THEME_KEY, isLight ? 'light' : 'dark');
}

function exportJsonLocal() {
  const blob = new Blob([JSON.stringify(articles, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'articles.json';
  a.click();
  showToast('BERKAS ARTICLES.JSON DIUNDUH.');
}

async function init() {
  if (localStorage.getItem(THEME_KEY) === 'light') {
    document.body.classList.add('light-mode');
  }

  await loadArticles();
  updateGhDot();

  const titleEl = document.getElementById('inputTitle');
  const subEl = document.getElementById('inputSubtitle');
  titleEl.addEventListener('input', () => autoResizeTextarea(titleEl));
  subEl.addEventListener('input', () => autoResizeTextarea(subEl));
  window.addEventListener('resize', () => {
    autoResizeTextarea(titleEl);
    autoResizeTextarea(subEl);
  });

  window.addEventListener('scroll', () => {
    const h = document.documentElement.scrollHeight - document.documentElement.clientHeight;
    const pct = h > 0 ? (window.scrollY / h) * 100 : 0;
    document.getElementById('readProgress').style.width = pct + '%';
  });

  document.querySelectorAll('.sx-nav-link').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedCategory = btn.dataset.category;
      selectedTag = '';
      document.querySelectorAll('.sx-nav-link').forEach((b) => {
        b.classList.toggle('active', b.dataset.category === selectedCategory);
      });
      history.replaceState(null, '', window.location.pathname);
      switchView('home');
    });
  });

  document.getElementById('btnHomeLogo').addEventListener('click', (e) => {
    e.preventDefault();
    selectedCategory = 'SEMUA';
    selectedTag = '';
    history.replaceState(null, '', window.location.pathname);
    switchView('home');
  });

  document.getElementById('searchInput').addEventListener('input', (e) => {
    searchQuery = e.target.value;
    renderHome();
  });

  document.querySelectorAll('.sx-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      selectedStatus = tab.dataset.status;
      document.querySelectorAll('.sx-tab').forEach((t) => t.classList.remove('active'));
      tab.classList.add('active');
      renderHome();
    });
  });

  document.getElementById('btnClearTag').addEventListener('click', () => {
    selectedTag = '';
    renderHome();
  });

  document.getElementById('btnThemeToggle').addEventListener('click', toggleTheme);
  document.getElementById('btnOpenGithubModal').addEventListener('click', openGithubModal);
  document.getElementById('btnFooterGithub').addEventListener('click', openGithubModal);
  document.getElementById('btnOpenCmd').addEventListener('click', openCommandPalette);
  document.getElementById('cmdInput').addEventListener('input', (e) => renderCommandItems(e.target.value));

  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      openCommandPalette();
    } else if (e.key === 'Escape') {
      document.getElementById('cmdModal').classList.add('hidden');
      document.getElementById('githubModal').classList.add('hidden');
    }
  });

  document.querySelectorAll('[data-close-modal]').forEach((el) => {
    el.addEventListener('click', () => {
      document.getElementById(el.dataset.closeModal).classList.add('hidden');
    });
  });

  document.getElementById('btnSaveAndPushGh').addEventListener('click', async () => {
    const cfg = {
      owner: document.getElementById('ghOwner').value.trim(),
      repo: document.getElementById('ghRepo').value.trim(),
      branch: document.getElementById('ghBranch').value.trim() || 'main',
      token: document.getElementById('ghToken').value.trim()
    };
    localStorage.setItem(GH_CONFIG_KEY, JSON.stringify(cfg));
    updateGhDot();
    await pushArticlesToGithub(false);
  });
  document.getElementById('btnPullFromGh').addEventListener('click', pullArticlesFromGithub);
  document.getElementById('btnExportJson').addEventListener('click', exportJsonLocal);
  document.getElementById('btnFooterExport').addEventListener('click', exportJsonLocal);
  document.getElementById('btnFooterReset').addEventListener('click', () => {
    if (confirm('Muat ulang artikel bawaan dari repositori?')) {
      localStorage.removeItem(STORAGE_KEY);
      location.reload();
    }
  });

  document.getElementById('btnNewArticle').addEventListener('click', () => openEditor());
  document.getElementById('btnEmptyCreate').addEventListener('click', () => openEditor());
  document.getElementById('btnCancelEditor').addEventListener('click', () => switchView('home'));
  document.getElementById('btnBackFromReader').addEventListener('click', () => {
    history.replaceState(null, '', window.location.pathname);
    switchView('home');
  });

  document.getElementById('btnShareLink').addEventListener('click', async () => {
    await navigator.clipboard.writeText(window.location.href);
    showToast('TAUTAN ARTIKEL DISALIN.');
  });

  document.getElementById('btnCopyCitation').addEventListener('click', async () => {
    const art = articles.find((a) => a.id === activeArticleId);
    if (!art) return;
    const apa = `${art.author}. (${art.year || '2026'}). ${art.title}. RuangTulis. ${window.location.href}`;
    await navigator.clipboard.writeText(apa);
    showToast('SITASI APA 7TH DISALIN.');
  });

  document.getElementById('btnDownloadMd').addEventListener('click', () => {
    const art = articles.find((a) => a.id === activeArticleId);
    if (!art) return;
    const md = `# ${art.title}\n\n*Oleh ${art.author} (${art.date})*\n\n${stripHtml(art.content)}`;
    const blob = new Blob([md], { type: 'text/markdown' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${art.slug || 'artikel'}.md`;
    a.click();
  });

  document.getElementById('btnPrintPdf').addEventListener('click', () => window.print());

  document.getElementById('btnEditCurrent').addEventListener('click', () => {
    const art = articles.find((a) => a.id === activeArticleId);
    if (art) openEditor(art);
  });

  document.getElementById('btnDeleteCurrent').addEventListener('click', async () => {
    if (!activeArticleId) return;
    if (confirm('Hapus artikel ini secara permanen?')) {
      articles = articles.filter((a) => a.id !== activeArticleId);
      saveLocalArticles();
      const cfg = getGhConfig();
      if (cfg.owner && cfg.repo && cfg.token) await pushArticlesToGithub(true);
      showToast('LOG ARTIKEL DIHAPUS.');
      switchView('home');
    }
  });

  document.getElementById('btnTogglePreview').addEventListener('click', () => {
    isPreviewMode = !isPreviewMode;
    updatePreviewMode();
  });
  document.getElementById('btnSaveDraft').addEventListener('click', () => saveFromEditor('draft'));
  document.getElementById('btnPublishArticle').addEventListener('click', () => saveFromEditor('published'));

  document.querySelectorAll('.sx-tool[data-cmd]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.getElementById('richEditor').focus();
      document.execCommand(btn.dataset.cmd, false, btn.dataset.val || null);
    });
  });

  document.getElementById('btnInsertLink').addEventListener('click', () => {
    const url = prompt('Masukkan URL tautan:');
    if (url) {
      document.getElementById('richEditor').focus();
      document.execCommand('createLink', false, url);
    }
  });

  const coverInput = document.getElementById('coverFileInput');
  document.getElementById('btnUploadCover').addEventListener('click', () => coverInput.click());
  coverInput.addEventListener('change', (e) => {
    const f = e.target.files[0];
    if (!f) return;
    const r = new FileReader();
    r.onload = () => setEditorCover(r.result);
    r.readAsDataURL(f);
  });
  document.getElementById('btnRandomCover').addEventListener('click', () => {
    setEditorCover(AEROSPACE_COVERS[Math.floor(Math.random() * AEROSPACE_COVERS.length)]);
  });
  document.getElementById('btnRemoveCover').addEventListener('click', () => setEditorCover(''));

  const docInput = document.getElementById('docFileInput');
  const dropZone = document.getElementById('dropZone');
  document.getElementById('btnChooseDoc').addEventListener('click', () => docInput.click());
  document.getElementById('btnDropChoose').addEventListener('click', () => docInput.click());
  docInput.addEventListener('change', (e) => {
    if (e.target.files[0]) {
      handleDocumentUpload(e.target.files[0]);
      docInput.value = '';
    }
  });
  dropZone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropZone.classList.add('dragover');
  });
  dropZone.addEventListener('dragleave', () => dropZone.classList.remove('dragover'));
  dropZone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropZone.classList.remove('dragover');
    if (e.dataTransfer.files[0]) handleDocumentUpload(e.dataTransfer.files[0]);
  });

  const hash = window.location.hash.replace('#', '');
  if (hash && articles.some((a) => a.slug === hash || a.id === hash)) {
    openReader(hash);
  } else {
    renderHome();
  }
}

init();
