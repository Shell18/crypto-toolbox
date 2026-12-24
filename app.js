const $ = (id) => document.getElementById(id);
const chosen = (name) => document.querySelector(`input[name="${name}"]:checked`).value;
const choose = (name, value) => {
  document.querySelector(`input[name="${name}"][value="${value}"]`).checked = true;
};
const onChoice = (name, handler) => document.querySelectorAll(`input[name="${name}"]`)
  .forEach(el => el.addEventListener('change', handler));

// --- Офлайн-режим и обновления ---
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  let updateRequested = false;

  navigator.serviceWorker.register('./sw.js').then(registration => {
    const offerUpdate = () => {
      if (registration.waiting && navigator.serviceWorker.controller) $('update').hidden = false;
    };
    offerUpdate();
    registration.addEventListener('updatefound', () => {
      registration.installing.addEventListener('statechange', offerUpdate);
    });
    $('btn-update').addEventListener('click', () => {
      updateRequested = true;
      if (registration.waiting) registration.waiting.postMessage('update');
      else location.reload(); // уже обновили в другой вкладке
    });
    // Установленное приложение могут не закрывать неделями
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) registration.update().catch(() => {}); // без сети — не страшно
    });
  }).catch(err => console.warn('Офлайн-режим недоступен:', err));

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    // Перезагружаем только по нажатию «Обновить», чтобы не потерять введённое
    if (updateRequested) location.reload();
  });
}

// --- Меню: раздел хранится в адресе (#encode), поэтому работает кнопка «Назад» ---
const SITE_URL = 'https://shell18.github.io/crypto-toolbox/';
const SECTIONS = ['encrypt', 'encode', 'hash', 'classic'];

function showSection() {
  openMessageFromLink();
  const hash = location.hash.slice(1);
  const current = SECTIONS.includes(hash) ? hash : SECTIONS[0];
  SECTIONS.forEach(name => { $('section-' + name).hidden = name !== current; });
  document.querySelectorAll('.nav a').forEach(link => {
    if (link.dataset.section === current) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  window.scrollTo(0, 0);
}

// Ссылка из QR-кода: #m=<зашифрованное сообщение>. Часть после # на сервер не уходит.
function openMessageFromLink() {
  if (!location.hash.startsWith('#m=')) return;
  let message = '';
  try {
    message = decodeURIComponent(location.hash.slice(3));
  } catch (e) { /* испорченная ссылка */ }
  history.replaceState(null, '', location.pathname + location.search);
  if (!Cipher.isMessage(message)) return showToast('В ссылке нет сообщения', true);
  removeFile();
  setInput('crypto-input', message);
}

// --- Общие элементы ---
let toastTimer;
function showToast(message, isError = false) {
  const toast = $('toast');
  toast.textContent = message;
  toast.classList.toggle('error', isError);
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 2500);
}

function setNote(id, text, isError = false) {
  $(id).textContent = text;
  $(id).classList.toggle('error', isError);
}

function setResult(id, text, note = '', isError = false) {
  $(id).textContent = text;
  $(id + '-block').hidden = !text;
  setNote(id + '-note', note, isError);
}

function setInput(id, value) {
  $(id).value = value;
  $(id).dispatchEvent(new Event('input', { bubbles: true }));
}

async function copyText(text) {
  if (navigator.clipboard) return navigator.clipboard.writeText(text);
  // На http-страницах Clipboard API недоступен
  const area = document.createElement('textarea');
  area.value = text;
  document.body.appendChild(area);
  area.select();
  const ok = document.execCommand('copy');
  area.remove();
  if (!ok) throw new Error('copy failed');
}

async function share(data) {
  try {
    await navigator.share(data);
  } catch (e) {
    if (e.name !== 'AbortError') showToast('Не удалось поделиться', true);
  }
}

document.querySelectorAll('[data-copy]').forEach(btn => btn.addEventListener('click', async () => {
  try {
    await copyText($(btn.dataset.copy).textContent);
    showToast('Скопировано');
  } catch (e) {
    showToast('Не удалось скопировать', true);
  }
}));

document.querySelectorAll('[data-share]').forEach(btn => {
  btn.hidden = !navigator.share;
  btn.addEventListener('click', () => share({ text: $(btn.dataset.share).textContent }));
});

// Одна кнопка в поле: «Вставить», пока оно пустое, и «Очистить», когда заполнено
const canPaste = Boolean(navigator.clipboard && navigator.clipboard.readText);
const fieldButtons = document.querySelectorAll('[data-field]');

function updateFieldButtons() {
  fieldButtons.forEach(btn => {
    const filled = Boolean($(btn.dataset.field).value);
    btn.textContent = filled ? 'Очистить' : 'Вставить';
    btn.hidden = !filled && !canPaste;
  });
  $('btn-erase').hidden = !hasData();
}

fieldButtons.forEach(btn => btn.addEventListener('click', async () => {
  const id = btn.dataset.field;
  if ($(id).value) {
    setInput(id, '');
    $(id).focus();
    return;
  }
  try {
    setInput(id, await navigator.clipboard.readText());
  } catch (e) {
    showToast('Браузер не дал доступ к буферу обмена', true);
  }
}));

// --- Шифрование ---
const MAX_FILE_SIZE = 100 * 1024 * 1024; // файл целиком помещается в память телефона
const MAX_QR_LENGTH = 1200;              // более плотный код камера читает плохо

let cryptoJob = 0;       // результат устаревшего задания не показываем
let sourceFile = null;
let resultFile = null;   // { name, blob }

function formatSize(bytes) {
  if (bytes < 1024) return bytes + ' Б';
  if (bytes < 1024 * 1024) return Math.round(bytes / 1024) + ' КБ';
  return (bytes / 1024 / 1024).toFixed(1).replace('.', ',') + ' МБ';
}

function setKeyVisible(visible) {
  $('crypto-key').type = visible ? 'text' : 'password';
  $('btn-toggle-key').textContent = visible ? 'Скрыть' : 'Показать';
}
$('btn-toggle-key').addEventListener('click', () => setKeyVisible($('crypto-key').type === 'password'));

function updateCrypto() {
  cryptoJob++;
  setResult('crypto-result', '');
  resultFile = null;
  $('file-result').hidden = true;

  const encrypting = chosen('crypto-mode') === 'encode';
  const key = $('crypto-key').value;
  const text = $('crypto-input').value;
  $('btn-crypto').textContent = encrypting ? 'Зашифровать' : 'Расшифровать';
  $('btn-crypto').disabled = !key || !(sourceFile || text);
  $('crypto-text-field').hidden = Boolean(sourceFile);
  $('pick-file').hidden = Boolean(sourceFile || text);
  $('picked-file').hidden = !sourceFile;
  $('btn-generate').hidden = !encrypting || Boolean(key);
  $('cipher-note').hidden = !encrypting;
  $('legacy-field').hidden = encrypting || Boolean(sourceFile) || !Cipher.isLegacyMessage(text);

  const strength = encrypting && key ? Passwords.strength(key) : { level: 0, label: '' };
  $('key-strength').textContent = strength.label;
  $('key-strength').dataset.level = strength.level;
  updateFieldButtons();
}

$('crypto-input').addEventListener('input', () => {
  // Вставили зашифрованное сообщение — сразу предлагаем расшифровать
  if (Cipher.isMessage($('crypto-input').value)) choose('crypto-mode', 'decode');
  updateCrypto();
});
onChoice('crypto-mode', updateCrypto);
['crypto-key', 'legacy-algo'].forEach(id => $(id).addEventListener('input', updateCrypto));
$('crypto-key').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') $('btn-crypto').click();
});

$('btn-generate').addEventListener('click', () => {
  setKeyVisible(true);
  setInput('crypto-key', Passwords.generate());
  showToast('Сохраните пароль: восстановить его нельзя');
});

async function setFile(file) {
  if (file.size > MAX_FILE_SIZE) return showToast('Файл больше 100 МБ', true);
  let encrypted;
  try {
    encrypted = await Cipher.isEncryptedFile(file);
  } catch (e) {
    return showToast('Не удалось прочитать файл', true); // например, это папка
  }
  sourceFile = file;
  $('crypto-input').value = '';
  $('file-name').textContent = file.name;
  $('file-size').textContent = formatSize(file.size);
  choose('crypto-mode', encrypted ? 'decode' : 'encode');
  updateCrypto();
}

function removeFile() {
  sourceFile = null;
  $('crypto-file').value = '';
  updateCrypto();
}

$('crypto-file').addEventListener('change', (e) => {
  if (e.target.files[0]) setFile(e.target.files[0]);
});
$('btn-remove-file').addEventListener('click', removeFile);

// Файл можно перетащить мышью в любое место страницы
document.addEventListener('dragover', (e) => {
  if (e.dataTransfer.types.includes('Files')) e.preventDefault();
});
document.addEventListener('drop', (e) => {
  if (!e.dataTransfer.files.length) return;
  e.preventDefault();
  location.hash = 'encrypt';
  setFile(e.dataTransfer.files[0]);
});

function showFileResult(file) {
  resultFile = file;
  $('result-name').textContent = file.name;
  $('result-size').textContent = formatSize(file.blob.size);
  const data = { files: [new File([file.blob], file.name, { type: file.blob.type })] };
  $('btn-share-file').hidden = !(navigator.canShare && navigator.canShare(data));
  $('file-result').hidden = false;
}

$('btn-crypto').addEventListener('click', async () => {
  const text = $('crypto-input').value;
  const key = $('crypto-key').value;
  const file = sourceFile;
  const encrypting = chosen('crypto-mode') === 'encode';
  updateCrypto();
  const job = cryptoJob;
  $('btn-crypto').disabled = true;
  $('btn-crypto').textContent = encrypting ? 'Шифрую…' : 'Расшифровываю…';

  let show;
  try {
    if (file && encrypting) {
      const blob = await Cipher.encryptFile(file, key);
      show = () => showFileResult({ name: 'encrypted.ctb', blob }); // настоящее имя скрыто внутри
    } else if (file) {
      const opened = await Cipher.decryptFile(file, key);
      show = () => {
        showFileResult(opened);
        setNote('crypto-result-note', 'Расшифровано, алгоритм: ' + opened.cipher);
      };
    } else if (encrypting) {
      const message = await Cipher.encryptText(text, key);
      show = () => setResult('crypto-result', message);
    } else {
      const opened = await Cipher.decryptText(text, key, $('legacy-algo').value);
      show = () => setResult('crypto-result', opened.text,
        'Расшифровано, алгоритм: ' + (opened.name === 'AES' ? 'AES-256, старый формат' : opened.name));
    }
  } catch (e) {
    show = () => setNote('crypto-result-note', encrypting
      ? 'Не удалось зашифровать'
      : 'Неверный пароль или данные повреждены', true);
  }
  if (job !== cryptoJob) return; // за это время данные изменили или стёрли
  updateCrypto();
  show();
  // QR нужен, чтобы передать зашифрованное сообщение, а не открытый текст
  $('btn-qr').hidden = !encrypting;
  ($('file-result').hidden ? $('crypto-result-note') : $('file-result')).scrollIntoView({ block: 'nearest' });
});

$('btn-save-file').addEventListener('click', () => {
  const url = URL.createObjectURL(resultFile.blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = resultFile.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
});

$('btn-share-file').addEventListener('click', () => {
  share({ files: [new File([resultFile.blob], resultFile.name, { type: resultFile.blob.type })] });
});

$('btn-qr').addEventListener('click', () => {
  const message = $('crypto-result').textContent;
  if (message.length > MAX_QR_LENGTH) {
    return showToast('Для QR-кода текст длинный, отправьте его сообщением', true);
  }
  const qr = qrcode(0, 'L');
  qr.addData(SITE_URL + '#m=' + encodeURIComponent(message));
  qr.make();
  const count = qr.getModuleCount();
  const scale = 6;
  const margin = 4; // белое поле требуется стандартом
  const canvas = $('qr-canvas');
  canvas.width = canvas.height = (count + margin * 2) * scale;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#000';
  for (let row = 0; row < count; row++) {
    for (let col = 0; col < count; col++) {
      if (qr.isDark(row, col)) ctx.fillRect((col + margin) * scale, (row + margin) * scale, scale, scale);
    }
  }
  $('qr-dialog').showModal();
});

// --- Кодирование и классические шифры: результат обновляется при вводе ---
function convert(resultId, action) {
  try {
    setResult(resultId, action());
  } catch (e) {
    setResult(resultId, '', e.message, true);
  }
}

const ENCODE_HINTS = {
  base64: 'Латинские буквы и цифры. Встречается в письмах и ссылках.',
  hex: 'Каждый байт записан двумя символами: 0–9 и a–f.',
  binary: 'Нули и единицы группами по 8.',
  reverse: 'Base64, записанный задом наперёд.',
  leet: 'Буквы заменяются похожими цифрами. Вернуть обратно нельзя.'
};

function updateEncode() {
  const method = chosen('encode-method');
  const oneWay = !Converters[method].decode;
  const mode = oneWay ? 'encode' : chosen('encode-mode');
  $('encode-hint').textContent = ENCODE_HINTS[method];
  $('encode-mode-field').hidden = oneWay;
  convert('encode-result', () => Converters[method][mode]($('encode-input').value));
  updateFieldButtons();
}
onChoice('encode-method', updateEncode);
onChoice('encode-mode', updateEncode);
$('encode-input').addEventListener('input', updateEncode);

function updateClassic() {
  const method = chosen('classic-method');
  const encrypting = chosen('classic-mode') === 'encode';
  const text = $('classic-input').value;
  const shift = Number($('caesar-shift').value);
  const key = $('vigenere-key').value;
  $('caesar-field').hidden = method !== 'caesar';
  $('vigenere-field').hidden = method !== 'vigenere';
  $('caesar-val').textContent = shift;
  updateFieldButtons();
  if (method === 'vigenere' && !key) {
    return setResult('classic-result', '', text ? 'Введите ключевое слово' : '');
  }
  convert('classic-result', () => method === 'caesar'
    ? Converters.caesar(text, shift, encrypting)
    : Converters.vigenere(text, key, encrypting));
}
onChoice('classic-method', updateClassic);
onChoice('classic-mode', updateClassic);
['classic-input', 'caesar-shift', 'vigenere-key'].forEach(id =>
  $(id).addEventListener('input', updateClassic));

// --- Хеши ---
function updateHashes() {
  const text = $('hash-input').value;
  $('hash-list').hidden = !text;
  $('hash-md5').textContent = text && CryptoJS.MD5(text).toString();
  $('hash-sha1').textContent = text && CryptoJS.SHA1(text).toString();
  $('hash-sha256').textContent = text && CryptoJS.SHA256(text).toString();
  $('hash-sha512').textContent = text && CryptoJS.SHA512(text).toString();
  updateFieldButtons();
}
$('hash-input').addEventListener('input', updateHashes);

// --- Стереть всё: по кнопке и автоматически ---
const TEXT_FIELDS = document.querySelectorAll('textarea, input[type="text"], input[type="password"]');
const IDLE_LIMIT = 5 * 60 * 1000;   // приложение открыто, но им не пользуются
const HIDDEN_LIMIT = 2 * 60 * 1000; // приложение свёрнуто

function hasData() {
  return Boolean(sourceFile) || Array.from(TEXT_FIELDS).some(el => el.value);
}

function updateAll() {
  updateCrypto();
  updateEncode();
  updateClassic();
  updateHashes();
}

function eraseAll(message) {
  TEXT_FIELDS.forEach(el => { el.value = ''; });
  document.querySelectorAll('input[type="radio"]').forEach(el => { el.checked = el.defaultChecked; });
  document.querySelectorAll('select').forEach(el => { el.selectedIndex = 0; });
  $('caesar-shift').value = 3;
  $('qr-dialog').close();
  $('qr-canvas').width = 0;
  setKeyVisible(false);
  removeFile();
  updateAll();
  showToast(message);
}
$('btn-erase').addEventListener('click', () => eraseAll('Всё стёрто'));

let lastActivity = Date.now();
let hiddenSince = null;

function eraseIfExpired() {
  const now = Date.now();
  const expired = now - lastActivity > IDLE_LIMIT || (hiddenSince && now - hiddenSince > HIDDEN_LIMIT);
  if (expired && hasData()) eraseAll('Данные стёрты: приложением не пользовались');
}
setInterval(eraseIfExpired, 5000);

const markActivity = () => { lastActivity = Date.now(); };
// Таймер мог спать вместе с телефоном, поэтому проверяем и при первом касании.
// При input проверять нельзя: стёрли бы то, что только что ввели.
['pointerdown', 'keydown'].forEach(type => document.addEventListener(type, () => {
  eraseIfExpired();
  markActivity();
}, { capture: true, passive: true }));
['input', 'change', 'drop', 'scroll'].forEach(type =>
  document.addEventListener(type, markActivity, { capture: true, passive: true }));

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    hiddenSince = Date.now();
  } else {
    eraseIfExpired();
    hiddenSince = null;
  }
});

updateAll(); // браузер мог восстановить поля после перезагрузки
window.addEventListener('hashchange', showSection);
showSection();
