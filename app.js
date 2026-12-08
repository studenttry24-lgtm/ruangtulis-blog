const STORAGE_ARTICLES = 'ruangtulis_articles_v5';
const STORAGE_SESSION = 'ruangtulis_session_v5';
const STORAGE_USERS = 'ruangtulis_users_v5';
const STORAGE_THEME = 'ruangtulis_theme_v5';
const STORAGE_GH_CFG = 'ruangtulis_github_cfg_v5';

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

const $ = (id) => document.getElementById(id);

function showToast(msg) {
  const box = $('toastBox');
  box.textContent = msg;
  box.classList.remove('hidden');
  clearTimeout(box._timer);
  box._timer = setTimeout(() => box.classList.add('hidden'), 3600);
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

/* GITHUB AUTO-COMMIT ENGINE */
function getGithubConfig() {
  try {
    const cfg = JSON.parse(localStorage.getItem(STORAGE_GH_CFG) || 'null');
    if (cfg && cfg.owner && cfg.repo && cfg.token) return cfg;
    return null;
  } catch {
    return null;
  }
}

function setSyncState(state, label) {
  const dot = $('syncDot');
  const txt = $('syncText');
  dot.classList.remove('live', 'syncing');
  if (state === 'live') dot.classList.add('live');
  if (state === 'syncing') dot.classList.add('syncing');
  txt.textContent = label;
}

function utf8ToBase64(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

function base64ToUtf8(b64) {
  const clean = (b64 || '').replace(/\n/g, '');
  const bin = atob(clean);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

async function githubGetFile(cfg, filePath) {
  const url = `https://api.github.com/repos/${cfg.owner}/${cfg.repo}/contents/${filePath}?ref=${encodeURIComponent(cfg.branch || 'main')}`;
  const resp = await fetch(url, {
    headers: {
      Authorization: `Bearer ${cfg.token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28'
    }
  });
  if (resp.status === 404) return null;
  if (!resp.ok) {
    const errBody = await resp.json().catch(() => ({}));
    throw new Error(errBody.message || `GitHub HTTP ${resp.status}`);
  }
  return await resp.json();
}

async function githubPutFile(cfg, filePath, contentText, commitMessage) {
  const existing = await githubGetFile(cfg, filePath);
  const url = `https://api.github.com/repos/${cfg.owner}/${cfg.repo}/contents/${filePath}`;
  const payload = {
    message: commitMessage,
    content: utf8ToBase64(contentText),
    branch: cfg.branch || 'main'
  };
  if (existing && existing.sha) {
    payload.sha = existing.sha;
  }
  const resp = await fetch(url, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${cfg.token}`,
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json',
      'X-GitHub-Api-Version': '2022-11-28'
    },
    body: JSON.stringify(payload)
  });
  if (!resp.ok) {
    const errBody = await resp.json().catch(() => ({}));
    throw new Error(errBody.message || `Gagal commit ${filePath} (${resp.status})`);
  }
  return await resp.json();
}

async function githubDeleteFile(cfg, filePath, commitMessage) {
  const existing = await githubGetFile(cfg, filePath);
  if (!existing || !existing.sha) return;
  const url = `https://api.github.com/repos/${cfg.owner}/${cfg.repo}/contents/${filePath}`;
  await fetch(url, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${cfg.token}`,
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json',
      'X-GitHub-Api-Version': '2022-11-28'
    },
    body: JSON.stringify({
      message: commitMessage,
      sha: existing.sha,
      branch: cfg.branch || 'main'
    })
  });
}

function formatArticleMarkdownFile(art) {
  return `---\nid: "${art.id}"\ntitle: "${(art.title || '').replace(/"/g, '\\"')}"\nauthor: "${art.author}"\naffiliation: "${art.affiliation || ''}"\ncategory: "${art.category}"\nstatus: "${art.status}"\ndate: "${art.date}"\ntags: [${(art.tags || []).map((t) => `"${t}"`).join(', ')}]\n---\n\n# ${art.title}\n\n> **Abstrak:** ${art.abstract}\n\n${art.content}\n`;
}

async function syncAllToGithub(commitMsg, changedArticle = null, deletedArticle = null) {
  const cfg = getGithubConfig();
  if (!cfg) return false;

  setSyncState('syncing', 'COMMIT GITHUB...');
  try {
    const jsonString = JSON.stringify(articles, null, 2);
    await githubPutFile(cfg, 'data/articles.json', jsonString, commitMsg);

    if (cfg.saveMd !== 'no') {
      if (changedArticle) {
        const mdPath = `posts/${changedArticle.slug || changedArticle.id}.md`;
        await githubPutFile(cfg, mdPath, formatArticleMarkdownFile(changedArticle), commitMsg);
      }
      if (deletedArticle) {
        const delPath = `posts/${deletedArticle.slug || deletedArticle.id}.md`;
        await githubDeleteFile(cfg, delPath, `Hapus arsip artikel: ${deletedArticle.title}`);
      }
    }

    setSyncState('live', 'GITHUB TERHUBUNG');
    $('statSource').textContent = `${cfg.owner}/${cfg.repo}`;
    return true;
  } catch (err) {
    console.error('GitHub commit failed:', err);
    setSyncState('local', 'GAGAL SYNC GH');
    showToast(`Gagal simpan ke GitHub: ${err.message}`);
    return false;
  }
}

async function initDataAndSync() {
  let seedData = [];
  try {
    const resp = await fetch(`data/articles.json?t=${Date.now()}`);
    if (resp.ok) {
      seedData = await resp.json();
    }
  } catch {
    // Fallback lokal
  }

  const ghCfg = getGithubConfig();
  if (ghCfg) {
    setSyncState('syncing', 'MEMUAT GITHUB...');
    try {
      const ghFile = await githubGetFile(ghCfg, 'data/articles.json');
      if (ghFile && ghFile.content) {
        const parsed = JSON.parse(base64ToUtf8(ghFile.content));
        if (Array.isArray(parsed)) {
          articles = parsed;
          localStorage.setItem(STORAGE_ARTICLES, JSON.stringify(articles));
          setSyncState('live', 'GITHUB TERHUBUNG');
          $('statSource').textContent = `${ghCfg.owner}/${ghCfg.repo}`;
          renderArticleList();
          return;
        }
      }
    } catch (err) {
      console.warn('Fallback ke cache/repo publik:', err);
    }
  }

  const localSaved = JSON.parse(localStorage.getItem(STORAGE_ARTICLES) || 'null');
  if (Array.isArray(localSaved) && localSaved.length > 0) {
    articles = localSaved;
  } else if (Array.isArray(seedData) && seedData.length > 0) {
    articles = seedData;
    localStorage.setItem(STORAGE_ARTICLES, JSON.stringify(articles));
  }

  if (ghCfg) {
    setSyncState('live', 'GITHUB TERHUBUNG');
    $('statSource').textContent = `${ghCfg.owner}/${ghCfg.repo}`;
  } else {
    setSyncState('local', 'SYNC LOKAL');
    $('statSource').textContent = 'REPO + LOCAL';
  }

  renderArticleList();
}

async function persistArticle(articleObj, actionLabel = 'Terbitkan artikel') {
  const idx = articles.findIndex((a) => a.id === articleObj.id);
  if (idx >= 0) {
    articles[idx] = articleObj;
  } else {
    articles.unshift(articleObj);
  }
  localStorage.setItem(STORAGE_ARTICLES, JSON.stringify(articles));

  const ghCfg = getGithubConfig();
  if (ghCfg) {
    const ok = await syncAllToGithub(`${actionLabel}: ${articleObj.title}`, articleObj, null);
    if (ok) {
      showToast('Tersimpan & ter-commit ke repositori GitHub.');
    }
  } else {
    showToast('Tersimpan lokal. Hubungkan GitHub agar otomatis masuk ke repo.');
  }
}

async function removeArticleById(id) {
  const target = articles.find((a) => a.id === id);
  articles = articles.filter((a) => a.id !== id);
  localStorage.setItem(STORAGE_ARTICLES, JSON.stringify(articles));

  const ghCfg = getGithubConfig();
  if (ghCfg && target) {
    const ok = await syncAllToGithub(`Hapus artikel: ${target.title}`, null, target);
    if (ok) {
      showToast('Artikel dihapus & diperbarui di GitHub.');
    }
  } else {
    showToast('Artikel dihapus dari penyimpanan lokal.');
  }
}

function openGithubModal() {
  const cfg = getGithubConfig() || {};
  $('ghOwner').value = cfg.owner || '';
  $('ghRepo').value = cfg.repo || '';
  $('ghBranch').value = cfg.branch || 'main';
  $('ghSaveMd').value = cfg.saveMd || 'yes';
  $('ghToken').value = cfg.token || '';
  $('githubModal').classList.remove('hidden');
}

$('syncStatusPill').addEventListener('click', openGithubModal);
$('configGithubBtn').addEventListener('click', openGithubModal);
$('closeGithubModal').addEventListener('click', () => $('githubModal').classList.add('hidden'));

$('githubConfigForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const cfg = {
    owner: $('ghOwner').value.trim(),
    repo: $('ghRepo').value.trim(),
    branch: $('ghBranch').value.trim() || 'main',
    saveMd: $('ghSaveMd').value,
    token: $('ghToken').value.trim()
  };

  setSyncState('syncing', 'MENGUJI KONEKSI...');
  try {
    const repoResp = await fetch(`https://api.github.com/repos/${cfg.owner}/${cfg.repo}`, {
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        Accept: 'application/vnd.github+json'
      }
    });
    if (!repoResp.ok) {
      throw new Error('Repositori tidak ditemukan atau token tidak memiliki akses.');
    }
    localStorage.setItem(STORAGE_GH_CFG, JSON.stringify(cfg));
    $('githubModal').classList.add('hidden');
    setSyncState('live', 'GITHUB TERHUBUNG');
    $('statSource').textContent = `${cfg.owner}/${cfg.repo}`;
    showToast(`Terhubung ke GitHub ${cfg.owner}/${cfg.repo}!`);
  } catch (err) {
    setSyncState('local', 'SYNC LOKAL');
    showToast(err.message);
  }
});

$('clearGithubBtn').addEventListener('click', () => {
  localStorage.removeItem(STORAGE_GH_CFG);
  $('githubModal').classList.add('hidden');
  setSyncState('local', 'SYNC LOKAL');
  $('statSource').textContent = 'REPO + LOCAL';
  showToast('Koneksi GitHub diputuskan.');
});

$('syncNowBtn').addEventListener('click', async () => {
  const ghCfg = getGithubConfig();
  if (!ghCfg) {
    openGithubModal();
    return;
  }
  const ok = await syncAllToGithub('Sinkronisasi manual data/articles.json dari Ruangtulis');
  if (ok) showToast('Seluruh daftar artikel berhasil di-commit ke GitHub.');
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

function stripHtmlTags(str) {
  return (str || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
}

function estimateReadMinutes(text) {
  const plain = stripHtmlTags(text);
  const words = plain.split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 200));
}

function escapeHtml(str) {
  return (str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

const KNOWN_SECTIONS = /^(pendahuluan|latar belakang|tinjauan pustaka|kajian pustaka|landasan teori|metode|metodologi|hasil dan pembahasan|hasil|pembahasan|analisis|kesimpulan|simpulan|penutup|daftar pustaka|referensi|abstrak|catatan transparansi)$/i;

function serializeInlineHtml(el) {
  let out = '';
  el.childNodes.forEach((node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      out += node.textContent;
    } else if (node.nodeType === Node.ELEMENT_NODE) {
      const tag = node.tagName.toLowerCase();
      const inner = serializeInlineHtml(node);
      if (tag === 'strong' || tag === 'b') {
        out += inner.trim() ? `**${inner}**` : '';
      } else if (tag === 'em' || tag === 'i') {
        out += inner.trim() ? `*${inner}*` : '';
      } else if (tag === 'a' && node.getAttribute('href')) {
        out += `[${inner.trim()}](${node.getAttribute('href')})`;
      } else if (tag === 'br') {
        out += '\n';
      } else {
        out += inner;
      }
    }
  });
  return out;
}

function sanitizeTableHtml(tableEl) {
  const cleanTable = document.createElement('table');
  const rows = tableEl.querySelectorAll('tr');
  if (!rows.length) return '';

  const thead = document.createElement('thead');
  const tbody = document.createElement('tbody');

  rows.forEach((tr, rowIdx) => {
    const cleanTr = document.createElement('tr');
    const cells = tr.querySelectorAll('th, td');
    const isHeaderRow = rowIdx === 0 || tr.parentElement?.tagName.toLowerCase() === 'thead' || tr.querySelector('th');

    cells.forEach((cell) => {
      const tagName = isHeaderRow ? 'th' : 'td';
      const cleanCell = document.createElement(tagName);
      if (cell.hasAttribute('colspan')) cleanCell.setAttribute('colspan', cell.getAttribute('colspan'));
      if (cell.hasAttribute('rowspan')) cleanCell.setAttribute('rowspan', cell.getAttribute('rowspan'));
      cleanCell.innerHTML = cell.innerHTML
        .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
        .replace(/\sstyle="[^"]*"/gi, '')
        .replace(/\sclass="[^"]*"/gi, '')
        .trim();
      cleanTr.appendChild(cleanCell);
    });

    if (isHeaderRow && rowIdx === 0) {
      thead.appendChild(cleanTr);
    } else {
      tbody.appendChild(cleanTr);
    }
  });

  if (thead.children.length > 0) cleanTable.appendChild(thead);
  if (tbody.children.length > 0) cleanTable.appendChild(tbody);
  return cleanTable.outerHTML;
}

function htmlToStructuredContent(htmlString) {
  const doc = new DOMParser().parseFromString(htmlString, 'text/html');
  const blocks = [];

  function walkChildren(parent) {
    parent.childNodes.forEach((node) => {
      if (node.nodeType !== Node.ELEMENT_NODE) return;
      const tag = node.tagName.toLowerCase();

      if (tag === 'table') {
        const tableHtml = sanitizeTableHtml(node);
        if (tableHtml) blocks.push(tableHtml);
        return;
      }

      if (tag === 'ul' || tag === 'ol') {
        const items = Array.from(node.querySelectorAll(':scope > li'));
        const listLines = items
          .map((li, idx) => {
            const txt = serializeInlineHtml(li).replace(/\s+/g, ' ').trim();
            if (!txt) return '';
            return tag === 'ol' ? `${idx + 1}. ${txt}` : `- ${txt}`;
          })
          .filter(Boolean);
        if (listLines.length) blocks.push(listLines.join('\n'));
        return;
      }

      if (tag === 'h1' || tag === 'h2') {
        const txt = node.textContent.replace(/\s+/g, ' ').trim();
        if (txt) blocks.push(`## ${txt}`);
        return;
      }

      if (tag === 'h3' || tag === 'h4') {
        const txt = node.textContent.replace(/\s+/g, ' ').trim();
        if (txt) blocks.push(`### ${txt}`);
        return;
      }

      if (tag === 'blockquote') {
        const txt = serializeInlineHtml(node).replace(/\s+/g, ' ').trim();
        if (txt) blocks.push(`> ${txt}`);
        return;
      }

      if (tag === 'img' && node.getAttribute('src')) {
        blocks.push(node.outerHTML);
        return;
      }

      if (tag === 'p') {
        const img = node.querySelector('img');
        if (img && img.getAttribute('src')) {
          blocks.push(img.outerHTML);
        }
        const plainTxt = node.textContent.replace(/\s+/g, ' ').trim();
        if (!plainTxt) return;

        const boldOnly =
          node.children.length === 1 &&
          (node.children[0].tagName === 'STRONG' || node.children[0].tagName === 'B');
        if ((boldOnly || KNOWN_SECTIONS.test(plainTxt)) && plainTxt.length <= 75 && !/[.?!,:;]$/.test(plainTxt)) {
          blocks.push(`## ${plainTxt}`);
        } else {
          blocks.push(serializeInlineHtml(node).replace(/\s+/g, ' ').trim());
        }
        return;
      }

      walkChildren(node);
    });
  }

  walkChildren(doc.body);
  return blocks.join('\n\n');
}

function normalizeLinesToMarkdown(lines) {
  const out = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i].trim();
    if (!line) {
      i++;
      continue;
    }
    if (line.toLowerCase().startsWith('<table')) {
      const tableChunk = [line];
      while (i + 1 < lines.length && !tableChunk.join('\n').toLowerCase().includes('</table>')) {
        i++;
        tableChunk.push(lines[i]);
      }
      out.push(tableChunk.join('\n'));
      i++;
      continue;
    }
    if (line.startsWith('|') && line.endsWith('|')) {
      const pipeRows = [line];
      while (i + 1 < lines.length && lines[i + 1].trim().startsWith('|')) {
        i++;
        pipeRows.push(lines[i].trim());
      }
      out.push(pipeRows.join('\n'));
      i++;
      continue;
    }
    if (/^(#{1,4}\s|[-*]\s|\d+\.\s|>\s|<img\b)/i.test(line)) {
      out.push(line);
      i++;
      continue;
    }
    const clean = line.replace(/\s+/g, ' ').trim();
    if (KNOWN_SECTIONS.test(clean) || (clean.length <= 65 && !/[.?!,:;]$/.test(clean) && /^[A-Z0-9]/.test(clean))) {
      out.push(`## ${clean}`);
    } else {
      out.push(clean);
    }
    i++;
  }
  return out.join('\n\n');
}

function formatInlineMarkdown(s) {
  return escapeHtml(s)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
}

function renderPipeTable(rows) {
  const parsed = rows
    .filter((r) => !/^\|[\s:-]+\|$/.test(r.replace(/\|[\s:-]+/g, '|---')))
    .map((r) =>
      r
        .replace(/^\|/, '')
        .replace(/\|$/, '')
        .split('|')
        .map((c) => c.trim())
    );
  if (!parsed.length) return '';
  const head = parsed[0];
  const body = parsed.slice(1);
  let html = '<div class="table-wrapper"><table><thead><tr>';
  head.forEach((cell) => {
    html += `<th>${formatInlineMarkdown(cell)}</th>`;
  });
  html += '</tr></thead>';
  if (body.length) {
    html += '<tbody>';
    body.forEach((row) => {
      html += '<tr>';
      row.forEach((cell) => {
        html += `<td>${formatInlineMarkdown(cell)}</td>`;
      });
      html += '</tr>';
    });
    html += '</tbody>';
  }
  html += '</table></div>';
  return html;
}

function renderMarkdown(md) {
  const lines = (md || '').split('\n');
  let html = '';
  let listType = null;
  let i = 0;

  const closeList = () => {
    if (listType) {
      html += `</${listType}>`;
      listType = null;
    }
  };

  while (i < lines.length) {
    const rawLine = lines[i];
    const line = rawLine.trim();

    if (!line) {
      closeList();
      i++;
      continue;
    }

    if (line.toLowerCase().startsWith('<table')) {
      closeList();
      const tableLines = [rawLine];
      while (i + 1 < lines.length && !tableLines.join('\n').toLowerCase().includes('</table>')) {
        i++;
        tableLines.push(lines[i]);
      }
      const safeTable = tableLines.join('\n').replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '');
      html += `<div class="table-wrapper">${safeTable}</div>`;
      i++;
      continue;
    }

    if (line.toLowerCase().startsWith('<img')) {
      closeList();
      html += line.replace(/on\w+="[^"]*"/gi, '');
      i++;
      continue;
    }

    if (line.startsWith('|') && line.endsWith('|')) {
      closeList();
      const pipeRows = [line];
      while (i + 1 < lines.length && lines[i + 1].trim().startsWith('|')) {
        i++;
        pipeRows.push(lines[i].trim());
      }
      html += renderPipeTable(pipeRows);
      i++;
      continue;
    }

    if (line.startsWith('### ')) {
      closeList();
      const txt = line.slice(4);
      const id = txt.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      html += `<h3 id="${id}">${formatInlineMarkdown(txt)}</h3>`;
    } else if (line.startsWith('## ')) {
      closeList();
      const txt = line.slice(3);
      const id = txt.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      html += `<h2 id="${id}">${formatInlineMarkdown(txt)}</h2>`;
    } else if (line.startsWith('- ') || line.startsWith('* ')) {
      if (listType !== 'ul') {
        closeList();
        html += '<ul>';
        listType = 'ul';
      }
      html += `<li>${formatInlineMarkdown(line.slice(2))}</li>`;
    } else if (/^\d+\.\s+/.test(line)) {
      if (listType !== 'ol') {
        closeList();
        html += '<ol>';
        listType = 'ol';
      }
      html += `<li>${formatInlineMarkdown(line.replace(/^\d+\.\s+/, ''))}</li>`;
    } else if (line.startsWith('> ')) {
      closeList();
      html += `<blockquote>${formatInlineMarkdown(line.slice(2))}</blockquote>`;
    } else {
      closeList();
      html += `<p>${formatInlineMarkdown(line)}</p>`;
    }
    i++;
  }
  closeList();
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
    (acc, a) => acc + stripHtmlTags(a.content).split(/\s+/).filter(Boolean).length,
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

async function extractFileContent(file) {
  const ext = file.name.split('.').pop().toLowerCase();
  if (ext === 'docx' && window.mammoth) {
    const arrayBuffer = await file.arrayBuffer();
    const res = await window.mammoth.convertToHtml({ arrayBuffer });
    const structured = htmlToStructuredContent(res.value || '');
    if (structured.trim()) return structured;
    const rawFallback = await window.mammoth.extractRawText({ arrayBuffer });
    return normalizeLinesToMarkdown((rawFallback.value || '').split('\n'));
  }
  const text = await file.text();
  if (ext === 'html') {
    return htmlToStructuredContent(text);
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
    const structuredContent = await extractFileContent(file);
    const blocks = structuredContent
      .split('\n\n')
      .map((l) => l.trim())
      .filter(Boolean);

    const fallbackTitle = file.name.replace(/\.[^/.]+$/, '').replace(/[-_]+/g, ' ');
    const firstBlockPlain = stripHtmlTags((blocks[0] || fallbackTitle).replace(/^#+\s*/, ''));
    const isFirstBlockTitle = blocks[0] && !blocks[0].toLowerCase().startsWith('<table') && firstBlockPlain.length <= 150;

    const detectedTitle = isFirstBlockTitle ? firstBlockPlain : fallbackTitle;
    const contentBlocks = isFirstBlockTitle ? blocks.slice(1) : blocks;

    const plainBody = contentBlocks
      .filter((b) => !b.startsWith('#') && !b.toLowerCase().startsWith('<table') && !b.startsWith('|'))
      .map((b) => stripHtmlTags(b))
      .join(' ')
      .replace(/[*>-]/g, '')
      .trim();
    const summaryText = plainBody.slice(0, 210).trim() + (plainBody.length > 210 ? '...' : '');

    const styles = ['grid', 'arch', 'waves', 'nodes'];
    const newId = 'art-' + Date.now();
    const newArticle = {
      id: newId,
      slug: detectedTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
      title: detectedTitle,
      subtitle: `Naskah kajian diunggah dari ${file.name}`,
      author: session.name,
      affiliation: session.affiliation || 'Kontributor Ruangtulis',
      category: $('quickCategorySelect').value || 'RISET',
      status: 'TERBIT',
      date: new Date().toISOString().slice(0, 10),
      coverStyle: styles[articles.length % styles.length],
      tags: ['naskah unggahan', file.name.split('.').pop().toLowerCase()],
      abstract: summaryText || 'Naskah kajian lengkap beserta tabel tersedia pada halaman baca artikel.',
      content: contentBlocks.length > 0 ? contentBlocks.join('\n\n') : structuredContent
    };

    newlyAddedId = newId;
    await persistArticle(newArticle, 'Unggah naskah baru');
    switchView('index');
    renderArticleList();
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
  const md = formatArticleMarkdownFile(art);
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
  const firstPlain = stripHtmlTags((blocks[0] || '').replace(/^#+\s*/, ''));
  if (!$('artTitle').value && blocks[0] && !blocks[0].toLowerCase().startsWith('<table') && firstPlain.length <= 150) {
    $('artTitle').value = firstPlain;
    $('artContent').value = blocks.slice(1).join('\n\n');
  } else {
    $('artContent').value = raw;
  }
  if (!$('artAbstract').value) {
    const plain = blocks
      .slice(1)
      .filter((b) => !b.startsWith('#') && !b.toLowerCase().startsWith('<table'))
      .map((b) => stripHtmlTags(b))
      .join(' ');
    $('artAbstract').value = plain.slice(0, 220);
  }
  updateLivePreview();
  showToast(`Berkas ${file.name} (termasuk tabel) dimuat ke editor.`);
  e.target.value = '';
});

async function saveFromEditor(status) {
  const title = $('artTitle').value.trim();
  if (!title) {
    showToast('Judul artikel wajib diisi.');
    return;
  }
  const isEdit = Boolean(editingArticleId);
  const id = editingArticleId || 'art-' + Date.now();
  const contentVal = $('artContent').value.trim();
  const abstractVal =
    $('artAbstract').value.trim() || stripHtmlTags(contentVal).replace(/[#*>-]/g, '').slice(0, 200) + '...';

  const articleObj = {
    id,
    slug: title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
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
  await persistArticle(
    articleObj,
    isEdit ? 'Sunting artikel' : status === 'TERBIT' ? 'Terbitkan artikel' : 'Simpan draf artikel'
  );
  renderArticleList();
  switchView('index');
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
  if (!confirm('Muat ulang daftar artikel terbaru dari repositori GitHub/Vercel?')) return;
  localStorage.removeItem(STORAGE_ARTICLES);
  location.reload();
});

initTheme();
renderAuthUI();
initDataAndSync();
