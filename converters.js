// Кодировки и классические шифры. Каждая функция получает текст и возвращает текст,
// а при неверных данных бросает Error с понятным сообщением.
const Converters = (() => {
const toBytes = (text) => new TextEncoder().encode(text);

function toText(bytes) {
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch (e) {
    throw new Error('После декодирования получился не текст');
  }
}

function base64Encode(text) {
  let binary = '';
  for (const b of toBytes(text)) binary += String.fromCharCode(b);
  return btoa(binary);
}

function base64Decode(text) {
  let binary;
  try {
    binary = atob(text.trim());
  } catch (e) {
    throw new Error('Это не похоже на Base64');
  }
  return toText(Uint8Array.from(binary, c => c.charCodeAt(0)));
}

function hexEncode(text) {
  return Array.from(toBytes(text), b => b.toString(16).padStart(2, '0')).join('');
}

function hexDecode(text) {
  const hex = text.replace(/\s/g, '');
  if (!/^[0-9a-f]*$/i.test(hex)) throw new Error('В Hex допустимы только цифры 0–9 и буквы A–F');
  if (hex.length % 2 !== 0) throw new Error('В Hex должно быть чётное число символов');
  return toText(Uint8Array.from(hex.match(/../g) || [], h => parseInt(h, 16)));
}

function binaryEncode(text) {
  return Array.from(toBytes(text), b => b.toString(2).padStart(8, '0')).join(' ');
}

function binaryDecode(text) {
  const groups = text.trim().split(/\s+/).filter(Boolean);
  if (!groups.every(g => /^[01]+$/.test(g))) throw new Error('Допустимы только 0, 1 и пробелы');
  if (!groups.every(g => g.length === 8)) throw new Error('Нужны группы по 8 цифр через пробел');
  return toText(Uint8Array.from(groups, g => parseInt(g, 2)));
}

const reverse = (text) => text.split('').reverse().join('');

function leetspeak(text) {
  // Сначала похожие русские буквы заменяем латинскими, затем латинские — цифрами
  const cyrToLat = {
    'а': 'a', 'о': 'o', 'е': 'e', 'с': 'c', 'р': 'p', 'х': 'x', 'у': 'y', 'т': 't', 'в': 'b',
    'А': 'A', 'О': 'O', 'Е': 'E', 'С': 'C', 'Р': 'P', 'Х': 'X', 'У': 'Y', 'Т': 'T', 'В': 'B'
  };
  const latToNum = { a: '4', e: '3', i: '1', o: '0', s: '5', t: '7', b: '8', g: '9' };
  return Array.from(text, char => {
    const latin = cyrToLat[char] || char;
    return latToNum[latin.toLowerCase()] || latin;
  }).join('');
}

// Алфавит шифров — 32 буквы без «ё»
const withoutYo = (text) => text.replace(/ё/g, 'е').replace(/Ё/g, 'Е');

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

function vigenereCipher(str, key, encrypt) {
  key = key.toUpperCase();
  let res = '';
  let j = 0;
  for (let i = 0; i < str.length; i++) {
    let char = str[i];
    if (char.match(/[a-z]/i)) {
      let shift = key.charCodeAt(j % key.length) - 65;
      shift = ((shift % 26) + 26) % 26; // цифры и пробелы в ключе дают отрицательный сдвиг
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

return {
  base64: { encode: base64Encode, decode: base64Decode },
  hex: { encode: hexEncode, decode: hexDecode },
  binary: { encode: binaryEncode, decode: binaryDecode },
  reverse: {
    encode: (text) => reverse(base64Encode(text)),
    decode: (text) => {
      try {
        return base64Decode(reverse(text.trim()));
      } catch (e) {
        throw new Error('Это не похоже на реверс-маску');
      }
    }
  },
  leet: { encode: leetspeak },
  caesar: (text, shift, encrypt) => caesarCipher(withoutYo(text), shift, encrypt),
  vigenere: (text, key, encrypt) => vigenereCipher(withoutYo(text), withoutYo(key), encrypt)
};
})();
