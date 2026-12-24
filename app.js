// --- Офлайн-режим (PWA) ---
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js')
      .catch(err => console.warn('Офлайн-режим недоступен:', err));
  });
}

const $ = (id) => document.getElementById(id);
const chosen = (name) => document.querySelector(`input[name="${name}"]:checked`).value;
const onChoice = (name, handler) => document.querySelectorAll(`input[name="${name}"]`)
  .forEach(el => el.addEventListener('change', handler));

// --- Меню: раздел хранится в адресе (#encode), поэтому работает кнопка «Назад» ---
const SECTIONS = ['encrypt', 'encode', 'hash', 'classic'];

function showSection() {
  const hash = location.hash.slice(1);
  const current = SECTIONS.includes(hash) ? hash : SECTIONS[0];
  SECTIONS.forEach(name => { $('section-' + name).hidden = name !== current; });
  document.querySelectorAll('.nav a').forEach(link => {
    if (link.dataset.section === current) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', showSection);

// --- Общие элементы ---
let toastTimer;
function showToast(message, isError = false) {
  const toast = $('toast');
  toast.textContent = message;
  toast.classList.toggle('error', isError);
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 3000);
}

function setResult(id, text, note = '', isError = false) {
  $(id).textContent = text;
  $(id + '-note').textContent = note;
  $(id + '-note').classList.toggle('error', isError);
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

document.querySelectorAll('[data-copy]').forEach(btn => btn.addEventListener('click', async () => {
  const text = $(btn.dataset.copy).textContent;
  if (!text) return showToast('Пока нечего копировать', true);
  try {
    await copyText(text);
    showToast('Скопировано');
  } catch (e) {
    showToast('Не удалось скопировать', true);
  }
}));

document.querySelectorAll('[data-share]').forEach(btn => {
  btn.hidden = !navigator.share;
  btn.addEventListener('click', async () => {
    const text = $(btn.dataset.share).textContent;
    if (!text) return showToast('Пока нечем делиться', true);
    try {
      await navigator.share({ text });
    } catch (e) {
      if (e.name !== 'AbortError') showToast('Не удалось поделиться', true);
    }
  });
});

function setInput(id, value) {
  $(id).value = value;
  $(id).dispatchEvent(new Event('input'));
}

document.querySelectorAll('[data-paste]').forEach(btn => {
  btn.hidden = !(navigator.clipboard && navigator.clipboard.readText);
  btn.addEventListener('click', async () => {
    try {
      setInput(btn.dataset.paste, await navigator.clipboard.readText());
    } catch (e) {
      showToast('Браузер не дал доступ к буферу обмена', true);
    }
  });
});

document.querySelectorAll('[data-clear]').forEach(btn => btn.addEventListener('click', () => {
  setInput(btn.dataset.clear, '');
  $(btn.dataset.clear).focus();
}));

// --- Шифрование ---
let cryptoJob = 0; // результат устаревшего задания не показываем

function setKeyVisible(visible) {
  $('crypto-key').type = visible ? 'text' : 'password';
  $('btn-toggle-key').textContent = visible ? 'Скрыть' : 'Показать';
}
$('btn-toggle-key').addEventListener('click', () => setKeyVisible($('crypto-key').type === 'password'));

function updateCrypto() {
  cryptoJob++;
  setResult('crypto-result', '');
  const encrypting = chosen('crypto-mode') === 'encode';
  $('btn-crypto').textContent = encrypting ? 'Зашифровать' : 'Расшифровать';
  $('btn-crypto').disabled = false;
  $('algo-field').hidden = !encrypting;
  $('legacy-field').hidden = encrypting || !TextCipher.isLegacyMessage($('crypto-input').value);
  $('crypto-warning').hidden = !TextCipher.isLegacy($('crypto-algo').value);
}
onChoice('crypto-mode', updateCrypto);
['crypto-input', 'crypto-key', 'crypto-algo', 'legacy-algo'].forEach(id =>
  $(id).addEventListener('input', updateCrypto));

$('btn-crypto').addEventListener('click', async () => {
  const text = $('crypto-input').value;
  const key = $('crypto-key').value;
  if (!text) return showToast('Введите текст', true);
  if (!key) return showToast('Введите пароль', true);

  const encrypting = chosen('crypto-mode') === 'encode';
  const job = ++cryptoJob;
  setResult('crypto-result', '', 'Считаю…');
  $('btn-crypto').disabled = true;
  try {
    let result, note;
    if (encrypting) {
      result = await TextCipher.encrypt(text, key, $('crypto-algo').value);
      note = 'Готово. Пароль передавайте отдельно от сообщения.';
    } else {
      const opened = await TextCipher.decrypt(text, key, $('legacy-algo').value);
      result = opened.text;
      note = 'Расшифровано, алгоритм: ' + opened.name;
    }
    if (job === cryptoJob) setResult('crypto-result', result, note);
  } catch (e) {
    if (job === cryptoJob) {
      setResult('crypto-result', '', encrypting
        ? 'Не удалось зашифровать'
        : 'Не получилось: неверный пароль или сообщение повреждено', true);
    }
  } finally {
    if (job === cryptoJob) $('btn-crypto').disabled = false;
  }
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
  base64: 'Текст латинскими буквами и цифрами. Часто встречается в письмах и ссылках.',
  hex: 'Каждый байт записан двумя символами 0–9 и a–f.',
  binary: 'Текст нулями и единицами, группами по 8.',
  reverse: 'Base64, записанный задом наперёд.',
  leet: 'Похожие буквы заменяются цифрами: «test» → «7357». Обратно вернуть нельзя.'
};

function updateEncode() {
  const method = chosen('encode-method');
  const oneWay = !Converters[method].decode;
  const mode = oneWay ? 'encode' : chosen('encode-mode');
  $('encode-method-hint').textContent = ENCODE_HINTS[method];
  $('encode-mode-field').hidden = oneWay;
  convert('encode-result', () => Converters[method][mode]($('encode-input').value));
}
onChoice('encode-method', updateEncode);
onChoice('encode-mode', updateEncode);
$('encode-input').addEventListener('input', updateEncode);

const CLASSIC_HINTS = {
  caesar: 'Каждая буква сдвигается по алфавиту на одно и то же число.',
  vigenere: 'Сдвиг каждой буквы задаёт ключевое слово.'
};

function updateClassic() {
  const method = chosen('classic-method');
  const encrypting = chosen('classic-mode') === 'encode';
  const text = $('classic-input').value;
  const shift = Number($('caesar-shift').value);
  const key = $('vigenere-key').value;
  $('classic-method-hint').textContent = CLASSIC_HINTS[method];
  $('caesar-field').hidden = method !== 'caesar';
  $('vigenere-field').hidden = method !== 'vigenere';
  $('caesar-val').textContent = shift;
  if (method === 'vigenere' && text && !key) {
    return setResult('classic-result', '', 'Введите ключевое слово', true);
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
  $('hash-md5').textContent = text && CryptoJS.MD5(text).toString();
  $('hash-sha1').textContent = text && CryptoJS.SHA1(text).toString();
  $('hash-sha256').textContent = text && CryptoJS.SHA256(text).toString();
  $('hash-sha512').textContent = text && CryptoJS.SHA512(text).toString();
}
$('hash-input').addEventListener('input', updateHashes);

// --- Стереть всё ---
function updateAll() {
  updateCrypto();
  updateEncode();
  updateClassic();
  updateHashes();
}

$('btn-panic').addEventListener('click', () => {
  document.querySelectorAll('textarea, input[type="text"], input[type="password"]')
    .forEach(el => { el.value = ''; });
  document.querySelectorAll('input[type="radio"]').forEach(el => { el.checked = el.defaultChecked; });
  document.querySelectorAll('select').forEach(el => { el.selectedIndex = 0; });
  $('caesar-shift').value = 3;
  setKeyVisible(false);
  updateAll();
  console.clear();
  showToast('Все данные стёрты');
});

showSection();
updateAll(); // браузер мог восстановить поля после перезагрузки
