// Запуск: node --test tests/app.test.js (нужен только Node.js, устанавливать ничего не надо)
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const context = vm.createContext({
  crypto: globalThis.crypto, TextEncoder, TextDecoder, Uint8Array, DataView, Blob, btoa, atob
});
for (const file of ['lib/crypto-js.min.js', 'lib/noble.min.js', 'ciphers.js', 'converters.js', 'passwords.js']) {
  vm.runInContext(read(file), context, { filename: file });
}
const [Cipher, Converters, Passwords] = vm.runInContext('[Cipher, Converters, Passwords]', context);

const TEXT = 'Привет 🔐 Hello\n z ';
const saved = JSON.parse(read('tests/messages.json'));

// Файл messages.json не пересоздавать: это сообщения от уже опубликованной версии.
// Если тест упал, пользователи не смогут прочитать свои старые сообщения.
for (const [name, message] of Object.entries(saved.messages)) {
  test(`старое сообщение читается: ${name}`, async () => {
    // Старый формат не хранит название алгоритма, его указывает пользователь
    const legacy = Cipher.isLegacyMessage(message) ? name : undefined;
    assert.equal((await Cipher.decryptText(message, saved.password, legacy)).text, saved.text);
    if (legacy) return;
    await assert.rejects(Cipher.decryptText(message, 'не тот'));
    const changed = message.slice(0, -3) + (message.at(-3) === 'A' ? 'B' : 'A') + message.slice(-2);
    await assert.rejects(Cipher.decryptText(changed, saved.password));
  });
}

test('шифрование и расшифровка текста', async () => {
  const message = await Cipher.encryptText(TEXT, 'ключ');
  assert.ok(Cipher.isMessage(message));
  assert.deepEqual({ ...await Cipher.decryptText(message, 'ключ') }, { text: TEXT, name: 'AES-256-GCM' });
});

test('файл: содержимое и имя восстанавливаются, подмена обнаруживается', async () => {
  const bytes = crypto.getRandomValues(new Uint8Array(60000));
  const file = new File([bytes], 'Фото отпуск.jpg');
  const encrypted = await Cipher.encryptFile(file, 'ключ');
  assert.ok(await Cipher.isEncryptedFile(encrypted));
  assert.ok(!(await Cipher.isEncryptedFile(file)));

  const opened = await Cipher.decryptFile(encrypted, 'ключ');
  assert.equal(opened.name, 'Фото отпуск.jpg');
  assert.deepEqual(new Uint8Array(await opened.blob.arrayBuffer()), bytes);

  await assert.rejects(Cipher.decryptFile(encrypted, 'не тот'));
  const changed = new Uint8Array(await encrypted.arrayBuffer());
  changed[changed.length - 1] ^= 1;
  await assert.rejects(Cipher.decryptFile(new Blob([changed]), 'ключ'));
});

test('пустой файл', async () => {
  const opened = await Cipher.decryptFile(await Cipher.encryptFile(new File([], 'a.txt'), 'k'), 'k');
  assert.equal(opened.blob.size, 0);
  assert.equal(opened.name, 'a.txt');
});

test('кодировки обратимы и проверяют ввод', () => {
  for (const name of ['base64', 'hex', 'binary', 'reverse']) {
    assert.equal(Converters[name].decode(Converters[name].encode(TEXT)), TEXT);
  }
  assert.throws(() => Converters.hex.decode('zz'));
  assert.throws(() => Converters.binary.decode('012'));
});

test('Цезарь и Виженер', () => {
  assert.equal(Converters.vigenere('ATTACKATDAWN', 'LEMON', true), 'LXFOPVEFRNHR');
  for (const key of ['SECRET', 'ключ', 'a1 b']) {
    assert.equal(Converters.vigenere(Converters.vigenere(TEXT, key, true), key, false), TEXT);
  }
  assert.equal(Converters.caesar(Converters.caesar(TEXT, 25, true), 25, false), TEXT);
});

test('пароли: генератор и оценка', () => {
  for (let i = 0; i < 200; i++) {
    const password = Passwords.generate();
    assert.match(password, /^([a-hjkmnp-z2-9]{5}-){3}[a-hjkmnp-z2-9]{5}$/);
    assert.equal(Passwords.strength(password).level, 3, password);
  }
  for (const weak of ['1', 'password123', 'Пароль2024', '1234567890123456', 'aaaaaaaaaaaaaaaaaaaa', 'Kiril1998']) {
    assert.equal(Passwords.strength(weak).level, 1, weak);
  }
  assert.equal(Passwords.strength('синий трактор летит через океан').level, 3);
});

test('все файлы страницы есть в офлайн-кеше', () => {
  const cached = vm.runInNewContext(read('sw.js') + ';ASSETS_TO_CACHE', { self: { addEventListener() {} } });
  const used = [...read('index.html').matchAll(/(?:src|href)="(\.\/[^"]+)"/g)].map(m => m[1]);
  for (const file of used) assert.ok(cached.includes(file), `добавьте ${file} в sw.js`);
  for (const file of cached) assert.ok(fs.existsSync(path.join(root, file)), `нет файла ${file}`);
});
