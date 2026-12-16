'use strict';
const $ = (id) => document.getElementById(id);
const audio = $('audio');

let db, songs = [], tab = 'all', currentId = null, shuffle = false, url = null;

// ---------- IndexedDB: gaan browser-e save thake ----------
function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('sur-player', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('songs', { keyPath: 'id', autoIncrement: true });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function store(mode, action) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction('songs', mode);
    const req = action(tx.objectStore('songs'));
    tx.oncomplete = () => resolve(req.result);
    tx.onabort = tx.onerror = () => reject(tx.error);
  });
}

// ---------- List ----------
function visible() {
  const q = $('search').value.trim().toLowerCase();
  return songs.filter((s) => (tab === 'all' || s.fav) && s.name.toLowerCase().includes(q));
}

function button(text, label, onClick, className) {
  const b = document.createElement('button');
  b.textContent = text;
  b.setAttribute('aria-label', label);
  b.onclick = onClick;
  if (className) b.className = className;
  return b;
}

function render() {
  const items = visible();
  $('list').replaceChildren(...items.map((song) => {
    const li = document.createElement('li');
    if (song.id === currentId) li.className = 'playing';
    li.append(
      button(song.name, `Play ${song.name}`, () => play(song.id), 'name'),
      button(song.fav ? '♥' : '♡', 'Favorite', () => toggleFav(song)),
      button('✕', `Delete ${song.name}`, () => remove(song.id)),
    );
    return li;
  }));
  $('status').textContent = items.length ? `${items.length} ta gaan` : 'Kono gaan nei. "+ Gaan add" chapun.';
}

async function addFiles(files) {
  try {
    for (const file of files) {
      const song = { name: file.name.replace(/\.[^.]+$/, ''), blob: file, fav: false };
      song.id = await store('readwrite', (s) => s.add(song));
      songs.push(song);
    }
    render();
  } catch (err) {
    render();
    $('status').textContent = 'Save hoyni. Storage full hote pare.';
  }
}

async function toggleFav(song) {
  song.fav = !song.fav;
  await store('readwrite', (s) => s.put(song));
  render();
}

async function remove(id) {
  await store('readwrite', (s) => s.delete(id));
  songs = songs.filter((s) => s.id !== id);
  if (id === currentId) {
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
    currentId = null;
    $('now').textContent = 'Kono gaan bajche na';
    $('cur').textContent = $('dur').textContent = '0:00';
    $('seek').value = 0;
  }
  render();
}

// ---------- Playback ----------
function play(id) {
  const song = songs.find((s) => s.id === id);
  if (!song) return;
  if (url) URL.revokeObjectURL(url);
  url = URL.createObjectURL(song.blob);
  audio.src = url;
  currentId = id;
  $('now').textContent = song.name;
  audio.play().catch(() => { $('status').textContent = 'Ei file play kora jacche na.'; });
  if ('mediaSession' in navigator) navigator.mediaSession.metadata = new MediaMetadata({ title: song.name });
  render();
}

function step(dir) {
  const items = visible();
  if (!items.length) return;
  const i = items.findIndex((s) => s.id === currentId);
  let next;
  if (shuffle && items.length > 1) {
    const others = items.filter((s) => s.id !== currentId);
    next = others[Math.floor(Math.random() * others.length)];
  } else {
    next = items[i === -1 ? 0 : (i + dir + items.length) % items.length];
  }
  play(next.id);
}

function toggle() {
  if (currentId === null) return step(1);
  if (audio.paused) audio.play(); else audio.pause();
}

const time = (t) => Number.isFinite(t) ? `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}` : '0:00';

audio.onplay = () => { $('play').textContent = '⏸'; };
audio.onpause = () => { $('play').textContent = '▶'; };
audio.onloadedmetadata = () => { $('dur').textContent = time(audio.duration); };
audio.ontimeupdate = () => {
  $('cur').textContent = time(audio.currentTime);
  $('seek').value = audio.duration ? (audio.currentTime / audio.duration) * 100 : 0;
};
audio.onended = () => step(1);

$('play').onclick = toggle;
$('next').onclick = () => step(1);
$('prev').onclick = () => step(-1);
$('seek').oninput = (e) => { if (audio.duration) audio.currentTime = (e.target.value / 100) * audio.duration; };
$('volume').oninput = (e) => { audio.volume = e.target.value; };
$('shuffle').onclick = (e) => { shuffle = !shuffle; e.currentTarget.setAttribute('aria-pressed', shuffle); };
$('repeat').onclick = (e) => { audio.loop = !audio.loop; e.currentTarget.setAttribute('aria-pressed', audio.loop); };
$('files').onchange = (e) => { addFiles([...e.target.files]); e.target.value = ''; };
$('search').oninput = render;

document.querySelectorAll('.tab').forEach((t) => {
  t.onclick = () => {
    tab = t.dataset.tab;
    document.querySelectorAll('.tab').forEach((x) => x.classList.toggle('active', x === t));
    render();
  };
});

$('theme').onclick = () => {
  const light = document.documentElement.classList.toggle('light');
  try { localStorage.setItem('theme', light ? 'light' : 'dark'); } catch {}
};

document.addEventListener('keydown', (e) => {
  if (e.code === 'Space' && !['INPUT', 'BUTTON'].includes(e.target.tagName)) { e.preventDefault(); toggle(); }
});

if ('mediaSession' in navigator) {
  navigator.mediaSession.setActionHandler('nexttrack', () => step(1));
  navigator.mediaSession.setActionHandler('previoustrack', () => step(-1));
}

// ---------- Start ----------
try { if (localStorage.getItem('theme') === 'light') document.documentElement.classList.add('light'); } catch {}

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(console.warn);

openDB()
  .then(async (opened) => { db = opened; songs = await store('readonly', (s) => s.getAll()); render(); })
  .catch(() => { $('status').textContent = 'Browser storage khola jacche na.'; });
