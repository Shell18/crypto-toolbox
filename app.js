// --- PWA Registration ---
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').then(reg => {
      console.log('ServiceWorker registration successful');
    }).catch(err => {
      console.log('ServiceWorker registration failed: ', err);
    });
  });
}

// --- UI Logic ---
document.addEventListener('DOMContentLoaded', () => {
  // Tabs
  const tabBtns = document.querySelectorAll('.tab-btn');
  const modules = document.querySelectorAll('.module');

  tabBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      tabBtns.forEach(b => b.classList.remove('active'));
      modules.forEach(m => m.classList.remove('active'));
      
      btn.classList.add('active');
      document.getElementById(btn.dataset.target).classList.add('active');
    });
  });

  // Copy to clipboard
  const copyBtns = document.querySelectorAll('[data-copy-target]');
  copyBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const targetId = btn.dataset.copyTarget;
      const targetEl = document.getElementById(targetId);
      const text = targetEl ? targetEl.innerText.trim() : '';
      if (!text || text === '-' || text === 'Здесь будет результат...') {
        showToast('Нечего копировать!', true);
        return;
      }
      navigator.clipboard.writeText(text).then(() => {
        showToast('Скопировано в буфер обмена!');
      }).catch(err => {
        showToast('Ошибка копирования', true);
      });
    });
  });

  // Share functionality
  const shareBtns = document.querySelectorAll('.btn-share');
  shareBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const targetId = btn.dataset.shareTarget;
      const targetEl = document.getElementById(targetId);
      const text = targetEl ? targetEl.innerText.trim() : '';
      if (!text || text === '-' || text === 'Здесь будет результат...') {
        showToast('Нечем делиться!', true);
        return;
      }
      if (navigator.share) {
        navigator.share({
          title: 'Crypto-Toolbox Результат',
          text: text
        }).catch(err => {
          console.error('Ошибка шаринга', err);
        });
      } else {
        showToast('Шаринг не поддерживается на этом устройстве', true);
      }
    });
  });

  // Panic Button
  const btnPanic = document.getElementById('btn-panic');
  if (btnPanic) {
    btnPanic.addEventListener('click', () => {
      document.querySelectorAll('textarea').forEach(el => el.value = '');
      document.querySelectorAll('input[type="text"], input[type="password"]').forEach(el => el.value = '');
      document.querySelectorAll('.result-text').forEach(el => el.innerText = 'Здесь будет результат...');
      document.querySelectorAll('.hash-val').forEach(el => el.innerText = '-');
      document.getElementById('caesar-shift').value = 3;
      document.getElementById('caesar-val').innerText = 3;
      console.clear();
      showToast('Все данные стерты!');
    });
  }

  // Show/Hide Password
  const toggleKeyBtn = document.getElementById('btn-toggle-key');
  const cryptoKeyInput = document.getElementById('crypto-key');
  if (toggleKeyBtn && cryptoKeyInput) {
    toggleKeyBtn.addEventListener('click', () => {
      if (cryptoKeyInput.type === 'password') {
        cryptoKeyInput.type = 'text';
        toggleKeyBtn.innerText = '🙈';
      } else {
        cryptoKeyInput.type = 'password';
        toggleKeyBtn.innerText = '👁️';
      }
    });
  }

  // Caesar Slider
  const caesarShift = document.getElementById('caesar-shift');
  const caesarVal = document.getElementById('caesar-val');
  if (caesarShift && caesarVal) {
    caesarShift.addEventListener('input', (e) => {
      caesarVal.innerText = e.target.value;
    });
  }
});

// Toast notification
function showToast(message, isError = false) {
  const toast = document.getElementById('toast');
  toast.innerText = message;
  if (isError) {
    toast.classList.add('error');
  } else {
    toast.classList.remove('error');
  }
  toast.classList.add('show');
  setTimeout(() => {
    toast.classList.remove('show');
  }, 3000);
}

// Helpers
function utf8_to_b64(str) {
  return window.btoa(unescape(encodeURIComponent(str)));
}
function b64_to_utf8(str) {
  return decodeURIComponent(escape(window.atob(str)));
}

// --- Anti-Noob Module ---
const anInput = document.getElementById('antinoob-input');
const anResult = document.getElementById('antinoob-result');

document.getElementById('btn-base64-enc').addEventListener('click', () => {
  try {
    anResult.innerText = utf8_to_b64(anInput.value);
  } catch (e) {
    showToast('Ошибка кодирования', true);
  }
});

document.getElementById('btn-base64-dec').addEventListener('click', () => {
  try {
    anResult.innerText = b64_to_utf8(anInput.value);
  } catch (e) {
    showToast('Ошибка декодирования Base64', true);
  }
});

document.getElementById('btn-hex-enc').addEventListener('click', () => {
  const hex = Array.from(new TextEncoder().encode(anInput.value))
    .map(b => b.toString(16).padStart(2, '0')).join('');
  anResult.innerText = hex;
});

document.getElementById('btn-hex-dec').addEventListener('click', () => {
  try {
    const hex = anInput.value.replace(/\s/g, '');
    if (hex.length % 2 !== 0) { throw new Error('Неверная длина Hex-строки'); }
    const bytes = new Uint8Array(hex.length / 2);
    for (let i = 0; i < hex.length; i += 2) {
      bytes[i / 2] = parseInt(hex.substring(i, i + 2), 16);
    }
    anResult.innerText = new TextDecoder().decode(bytes);
  } catch (e) {
    showToast(e.message || 'Ошибка декодирования Hex', true);
  }
});

document.getElementById('btn-revmask').addEventListener('click', () => {
  try {
    // Check if it's already a reversed mask (if it can be decoded after reverse)
    const val = anInput.value;
    // We will try to reverse and decode. If fail, we encode and reverse.
    // Actually, "Reverse-Mask" button will just toggle or perform encode/reverse.
    // We'll make it always encode->reverse. Wait, requirement says:
    // "Переводит текст в Base64, а затем полностью переворачивает строку задом наперед, и наоборот для декодирования"
    // Let's see if it looks like b64 but reversed.
    const reversed = val.split('').reverse().join('');
    try {
      // Try to decode
      const decoded = b64_to_utf8(reversed);
      // If it decoded successfully and input was not empty
      if (val.length > 0 && /^[A-Za-z0-9+/=]+$/.test(reversed)) {
        anResult.innerText = decoded;
        showToast('Реверс-маска снята!');
        return;
      }
    } catch (e) {}
    
    // If not decoded, then encode and reverse
    const b64 = utf8_to_b64(val);
    anResult.innerText = b64.split('').reverse().join('');
    showToast('Реверс-маска применена!');
  } catch (e) {
    showToast('Ошибка реверс-маски', true);
  }
});

document.getElementById('btn-leetspeak').addEventListener('click', () => {
  // Двухэтапный Leetspeak
  let text = anInput.value;
  // Этап 1: Кириллица -> Латиница
  const cyrToLat = {
    'а': 'a', 'о': 'o', 'е': 'e', 'с': 'c', 'р': 'p', 'х': 'x', 'у': 'y', 'т': 't', 'в': 'b',
    'А': 'A', 'О': 'O', 'Е': 'E', 'С': 'C', 'Р': 'P', 'Х': 'X', 'У': 'Y', 'Т': 'T', 'В': 'B'
  };
  let intermediate = '';
  for (let char of text) {
    intermediate += cyrToLat[char] || char;
  }
  
  // Этап 2: Латиница -> Цифры
  const latToNum = {
    'a': '4', 'e': '3', 'i': '1', 'o': '0', 's': '5', 't': '7', 'b': '8', 'g': '9',
    'A': '4', 'E': '3', 'I': '1', 'O': '0', 'S': '5', 'T': '7', 'B': '8', 'G': '9'
  };
  let res = '';
  for (let char of intermediate) {
    res += latToNum[char] || char;
  }
  anResult.innerText = res;
});


// --- Crypto-Pro Module ---
const cryptoInput = document.getElementById('crypto-input');
const cryptoKey = document.getElementById('crypto-key');
const cryptoAlgo = document.getElementById('crypto-algo');
const cryptoResult = document.getElementById('crypto-result');

document.getElementById('btn-encrypt').addEventListener('click', () => {
  const text = cryptoInput.value;
  const key = cryptoKey.value;
  if (!text || !key) {
    showToast('Введите текст и ключ!', true);
    return;
  }
  
  try {
    let encrypted = '';
    if (cryptoAlgo.value === 'AES') {
      encrypted = CryptoJS.AES.encrypt(text, key).toString();
    } else {
      encrypted = CryptoJS.TripleDES.encrypt(text, key).toString();
    }
    cryptoResult.innerText = encrypted;
  } catch (e) {
    showToast('Ошибка шифрования', true);
  }
});

document.getElementById('btn-decrypt').addEventListener('click', () => {
  const text = cryptoInput.value;
  const key = cryptoKey.value;
  if (!text || !key) {
    showToast('Введите текст и ключ!', true);
    return;
  }

  try {
    let decrypted = '';
    if (cryptoAlgo.value === 'AES') {
      const bytes = CryptoJS.AES.decrypt(text, key);
      decrypted = bytes.toString(CryptoJS.enc.Utf8);
    } else {
      const bytes = CryptoJS.TripleDES.decrypt(text, key);
      decrypted = bytes.toString(CryptoJS.enc.Utf8);
    }
    
    if (!decrypted) throw new Error('Bad key');
    cryptoResult.innerText = decrypted;
  } catch (e) {
    showToast('Ошибка дешифрования. Неверный ключ или поврежденный шифр!', true);
  }
});


// --- Hashing Module ---
const hashInput = document.getElementById('hash-input');
const hMd5 = document.getElementById('hash-md5');
const hSha1 = document.getElementById('hash-sha1');
const hSha256 = document.getElementById('hash-sha256');
const hSha512 = document.getElementById('hash-sha512');

hashInput.addEventListener('input', () => {
  const text = hashInput.value;
  if (!text) {
    hMd5.innerText = '-';
    hSha1.innerText = '-';
    hSha256.innerText = '-';
    hSha512.innerText = '-';
    return;
  }
  
  hMd5.innerText = CryptoJS.MD5(text).toString();
  hSha1.innerText = CryptoJS.SHA1(text).toString();
  hSha256.innerText = CryptoJS.SHA256(text).toString();
  hSha512.innerText = CryptoJS.SHA512(text).toString();
});


// --- Text Tools Module ---
const ttInput = document.getElementById('tt-input');
const ttResult = document.getElementById('tt-result');

// Binary
document.getElementById('btn-bin-enc').addEventListener('click', () => {
  const text = ttInput.value;
  let res = '';
  for (let i = 0; i < text.length; i++) {
    res += text.charCodeAt(i).toString(2).padStart(8, '0') + ' ';
  }
  ttResult.innerText = res.trim();
});

document.getElementById('btn-bin-dec').addEventListener('click', () => {
  try {
    const rawInput = ttInput.value.trim();
    if (!rawInput) {
      ttResult.innerText = '';
      return;
    }
    // Строгая валидация на бинарный ввод (0, 1 и пробелы)
    if (!/^[01\s]+$/.test(rawInput)) {
      throw new Error('Недопустимые символы. Разрешены только 0, 1 и пробелы.');
    }
    const text = rawInput.split(/\s+/);
    let res = '';
    for (let i = 0; i < text.length; i++) {
      if (text[i].length !== 8 && text[i].length > 0) {
        throw new Error('Группы должны состоять из 8 бит.');
      }
      if (text[i]) {
        res += String.fromCharCode(parseInt(text[i], 2));
      }
    }
    ttResult.innerText = res;
  } catch (e) {
    showToast(e.message || 'Ошибка декодирования Binary', true);
  }
});

// Caesar
document.getElementById('btn-caesar-enc').addEventListener('click', () => {
  const shift = parseInt(document.getElementById('caesar-shift').value);
  const text = ttInput.value.replace(/ё/g, 'е').replace(/Ё/g, 'Е');
  ttResult.innerText = caesarCipher(text, shift, true);
});

document.getElementById('btn-caesar-dec').addEventListener('click', () => {
  const shift = parseInt(document.getElementById('caesar-shift').value);
  const text = ttInput.value.replace(/ё/g, 'е').replace(/Ё/g, 'Е');
  ttResult.innerText = caesarCipher(text, shift, false);
});

function caesarCipher(str, shift, encrypt) {
  let res = '';
  for (let i = 0; i < str.length; i++) {
    let char = str[i];
    if (char.match(/[a-z]/i)) {
      let currentShift = encrypt ? shift : (26 - (shift % 26)) % 26;
      let code = str.charCodeAt(i);
      // Uppercase letters
      if ((code >= 65) && (code <= 90))
        char = String.fromCharCode(((code - 65 + currentShift) % 26) + 65);
      // Lowercase letters
      else if ((code >= 97) && (code <= 122))
        char = String.fromCharCode(((code - 97 + currentShift) % 26) + 97);
    } else if (char.match(/[а-яё]/i)) {
      // Cyrillic
      let currentShift = encrypt ? shift : (32 - (shift % 32)) % 32;
      let code = str.charCodeAt(i);
      if (code >= 1040 && code <= 1071) { // uppercase
        char = String.fromCharCode(((code - 1040 + currentShift) % 32) + 1040);
      } else if (code >= 1072 && code <= 1103) { // lowercase
        char = String.fromCharCode(((code - 1072 + currentShift) % 32) + 1072);
      }
    }
    res += char;
  }
  return res;
}

// Vigenere
document.getElementById('btn-vigenere-enc').addEventListener('click', () => {
  const key = document.getElementById('vigenere-key').value;
  if (!key) {
    showToast('Введите ключевое слово!', true);
    return;
  }
  const text = ttInput.value.replace(/ё/g, 'е').replace(/Ё/g, 'Е');
  ttResult.innerText = vigenereCipher(text, key.replace(/ё/g, 'е').replace(/Ё/g, 'Е'), true);
});

document.getElementById('btn-vigenere-dec').addEventListener('click', () => {
  const key = document.getElementById('vigenere-key').value;
  if (!key) {
    showToast('Введите ключевое слово!', true);
    return;
  }
  const text = ttInput.value.replace(/ё/g, 'е').replace(/Ё/g, 'Е');
  ttResult.innerText = vigenereCipher(text, key.replace(/ё/g, 'е').replace(/Ё/g, 'Е'), false);
});

function vigenereCipher(str, key, encrypt) {
  key = key.toUpperCase();
  let res = '';
  let j = 0;
  for (let i = 0; i < str.length; i++) {
    let char = str[i];
    if (char.match(/[a-z]/i)) {
      let shift = key.charCodeAt(j % key.length) - 65;
      shift = shift % 26;
      if (!encrypt) shift = ((26 - shift) % 26 + 26) % 26;
      let code = str.charCodeAt(i);
      if ((code >= 65) && (code <= 90)) {
        char = String.fromCharCode(((code - 65 + shift) % 26) + 65);
        j++;
      } else if ((code >= 97) && (code <= 122)) {
        char = String.fromCharCode(((code - 97 + shift) % 26) + 97);
        j++;
      }
    } else if (char.match(/[а-яё]/i)) { // Cyrillic support
      // Need a key from cyrillic
      let shift = key.charCodeAt(j % key.length);
      if (shift >= 1040 && shift <= 1071) shift -= 1040;
      else if (shift >= 65 && shift <= 90) shift -= 65; // fallback to latin
      else shift = 0;
      
      shift = shift % 32;
      if (!encrypt) shift = ((32 - shift) % 32 + 32) % 32;
      let code = str.charCodeAt(i);
      
      if (code >= 1040 && code <= 1071) {
        char = String.fromCharCode(((code - 1040 + shift) % 32) + 1040);
        j++;
      } else if (code >= 1072 && code <= 1103) {
        char = String.fromCharCode(((code - 1072 + shift) % 32) + 1072);
        j++;
      }
    } else {
      res += char;
      continue;
    }
    res += char;
  }
  return res;
}
