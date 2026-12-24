// Шифрование текста и файлов паролем.
//
// Текст: "CTB1." + base64url( заголовок | шифротекст )
// Файл:  "CTBF1" | заголовок | шифротекст( длина имени (2) | имя | содержимое )
// Заголовок: id алгоритма (1 байт) | итерации PBKDF2 (4) | соль (16) | nonce
// Заголовок тоже защищён от подмены, поэтому алгоритм при расшифровке
// определяется автоматически, а любая правка шифра приводит к ошибке.
const Cipher = (() => {
  const PREFIX = 'CTB1.';
  const LEGACY_PREFIX = 'U2FsdGVkX1'; // "Salted__" в Base64, формат crypto-js
  const ITERATIONS = 210000;          // PBKDF2-HMAC-SHA512
  const MAX_ITERATIONS = 5000000;     // чтобы чужой шифр не подвесил браузер
  const FILE_MAGIC = new TextEncoder().encode('CTBF1');
  const SALT_LENGTH = 16;
  const HEADER_LENGTH = 5 + SALT_LENGTH;
  const TAG_LENGTH = 32;

  const concat = (...parts) => {
    const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let offset = 0;
    for (const p of parts) { out.set(p, offset); offset += p.length; }
    return out;
  };

  const equal = (a, b) => {
    if (a.length !== b.length) return false;
    let diff = 0;
    for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
    return diff === 0;
  };

  // Шифры со встроенной проверкой целостности
  const aead = (fn) => ({
    seal: (key, nonce, header, data) => fn(key.subarray(0, 32), nonce, header).encrypt(data),
    open: (key, nonce, header, data) => fn(key.subarray(0, 32), nonce, header).decrypt(data)
  });

  // Встроенный в браузер AES-GCM: тот же результат, но намного быстрее на больших файлах
  const softwareGcm = aead(Noble.gcm);
  const nativeGcm = (usage) => async (key, nonce, header, data) => {
    if (!crypto.subtle) return softwareGcm[usage === 'encrypt' ? 'seal' : 'open'](key, nonce, header, data);
    const aesKey = await crypto.subtle.importKey('raw', key.subarray(0, 32), 'AES-GCM', false, [usage]);
    return new Uint8Array(await crypto.subtle[usage](
      { name: 'AES-GCM', iv: nonce, additionalData: header }, aesKey, data));
  };

  // CBC и CTR сами подмену не замечают, поэтому добавляем HMAC (encrypt-then-MAC)
  const withHmac = (fn) => {
    const mac = (key, header, data) =>
      Noble.hmac(Noble.sha256, key.subarray(32, 64), concat(header, data));
    return {
      seal: (key, nonce, header, data) => {
        const encrypted = fn(key.subarray(0, 32), nonce).encrypt(data);
        return concat(encrypted, mac(key, header, encrypted));
      },
      open: (key, nonce, header, data) => {
        if (data.length < TAG_LENGTH) throw new Error('Шифр обрезан');
        const encrypted = data.subarray(0, -TAG_LENGTH);
        if (!equal(mac(key, header, encrypted), data.subarray(-TAG_LENGTH))) {
          throw new Error('Неверный HMAC');
        }
        return fn(key.subarray(0, 32), nonce).decrypt(encrypted);
      }
    };
  };

  // id записан внутри зашифрованных сообщений: существующие номера не менять!
  const MODERN = {
    'AES-256-GCM':        { id: 1, nonceLength: 12, seal: nativeGcm('encrypt'), open: nativeGcm('decrypt') },
    'AES-256-GCM-SIV':    { id: 2, nonceLength: 12, ...aead(Noble.gcmsiv) },
    'AES-256-CBC-HMAC':   { id: 3, nonceLength: 16, ...withHmac(Noble.cbc) },
    'AES-256-CTR-HMAC':   { id: 4, nonceLength: 16, ...withHmac(Noble.ctr) },
    'ChaCha20-Poly1305':  { id: 5, nonceLength: 12, ...aead(Noble.chacha20poly1305) },
    'XChaCha20-Poly1305': { id: 6, nonceLength: 24, ...aead(Noble.xchacha20poly1305) }
  };

  // Старый формат crypto-js: слабая защита пароля и нет проверки целостности
  const LEGACY = {
    'AES': CryptoJS.AES,
    'TripleDES': CryptoJS.TripleDES,
    'Blowfish': CryptoJS.Blowfish,
    'Rabbit': CryptoJS.Rabbit,
    'RC4': CryptoJS.RC4
  };

  async function deriveKey(password, salt, iterations) {
    const bytes = new TextEncoder().encode(password);
    if (globalThis.crypto.subtle) {
      const base = await crypto.subtle.importKey('raw', bytes, 'PBKDF2', false, ['deriveBits']);
      return new Uint8Array(await crypto.subtle.deriveBits(
        { name: 'PBKDF2', hash: 'SHA-512', salt, iterations }, base, 512));
    }
    // WebCrypto выключен на http-страницах: тот же результат, но медленнее
    return Noble.pbkdf2Async(Noble.sha512, bytes, salt, { c: iterations, dkLen: 64 });
  }

  function toBase64Url(bytes) {
    let binary = '';
    for (const b of bytes) binary += String.fromCharCode(b);
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function fromBase64Url(str) {
    const binary = atob(str.replace(/-/g, '+').replace(/_/g, '/'));
    return Uint8Array.from(binary, c => c.charCodeAt(0));
  }

  // magic отличает файл от текста и тоже защищён от подмены
  async function seal(data, password, name, magic = new Uint8Array(0)) {
    const algo = MODERN[name];
    const prefix = new Uint8Array(5);
    prefix[0] = algo.id;
    new DataView(prefix.buffer).setUint32(1, ITERATIONS);
    const salt = crypto.getRandomValues(new Uint8Array(SALT_LENGTH));
    const nonce = crypto.getRandomValues(new Uint8Array(algo.nonceLength));
    const header = concat(prefix, salt, nonce);
    const key = await deriveKey(password, salt, ITERATIONS);
    return { header, data: await algo.seal(key, nonce, concat(magic, header), data) };
  }

  async function open(bytes, password, magic = new Uint8Array(0)) {
    const found = Object.entries(MODERN).find(([, a]) => a.id === bytes[0]);
    if (!found) throw new Error('Неизвестный алгоритм');
    const [name, algo] = found;
    const headerLength = HEADER_LENGTH + algo.nonceLength;
    if (bytes.length <= headerLength) throw new Error('Шифр обрезан');
    const iterations = new DataView(bytes.buffer, bytes.byteOffset).getUint32(1);
    if (iterations < 1 || iterations > MAX_ITERATIONS) throw new Error('Неверный заголовок');

    const header = bytes.slice(0, headerLength);
    const salt = bytes.slice(5, HEADER_LENGTH);
    const nonce = bytes.slice(HEADER_LENGTH, headerLength);
    const key = await deriveKey(password, salt, iterations);
    const data = await algo.open(key, nonce, concat(magic, header), bytes.subarray(headerLength));
    return { data, name };
  }

  async function encryptText(text, password, name) {
    if (Object.hasOwn(LEGACY, name)) {
      return LEGACY[name].encrypt(text, password).toString();
    }
    const sealed = await seal(new TextEncoder().encode(text), password, name);
    return PREFIX + toBase64Url(concat(sealed.header, sealed.data));
  }

  // Возвращает { text, name }: name — алгоритм, которым удалось расшифровать
  async function decryptText(input, password, legacyName = 'AES') {
    const clean = input.replace(/\s+/g, ''); // мессенджеры любят добавлять переносы
    if (clean.startsWith(LEGACY_PREFIX)) {
      const text = LEGACY[legacyName].decrypt(clean, password).toString(CryptoJS.enc.Utf8);
      if (!text) throw new Error('Неверный ключ');
      return { text, name: legacyName };
    }
    if (!clean.startsWith(PREFIX)) throw new Error('Неизвестный формат');
    const { data, name } = await open(fromBase64Url(clean.slice(PREFIX.length)), password);
    return { text: new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(data), name };
  }

  // Имя файла шифруется вместе с содержимым
  async function encryptFile(file, password) {
    const name = new TextEncoder().encode(file.name);
    const nameLength = new Uint8Array(2);
    new DataView(nameLength.buffer).setUint16(0, name.length);
    const plain = new Uint8Array(await new Blob([nameLength, name, file]).arrayBuffer());
    const { header, data } = await seal(plain, password, 'AES-256-GCM', FILE_MAGIC);
    return new Blob([FILE_MAGIC, header, data], { type: 'application/octet-stream' });
  }

  async function decryptFile(file, password) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!equal(bytes.subarray(0, FILE_MAGIC.length), FILE_MAGIC)) throw new Error('Неизвестный формат');
    const { data } = await open(bytes.subarray(FILE_MAGIC.length), password, FILE_MAGIC);
    const nameEnd = 2 + new DataView(data.buffer, data.byteOffset).getUint16(0);
    return {
      name: new TextDecoder().decode(data.subarray(2, nameEnd)),
      blob: new Blob([data.subarray(nameEnd)], { type: 'application/octet-stream' })
    };
  }

  async function isEncryptedFile(file) {
    const start = new Uint8Array(await file.slice(0, FILE_MAGIC.length).arrayBuffer());
    return equal(start, FILE_MAGIC);
  }

  const isLegacyMessage = (text) => text.trimStart().startsWith(LEGACY_PREFIX);

  return {
    encryptText,
    decryptText,
    encryptFile,
    decryptFile,
    isEncryptedFile,
    isLegacy: (name) => Object.hasOwn(LEGACY, name),
    isLegacyMessage,
    isMessage: (text) => text.trimStart().startsWith(PREFIX) || isLegacyMessage(text)
  };
})();
