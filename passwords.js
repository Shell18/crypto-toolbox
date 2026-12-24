// Генератор паролей и примерная оценка надёжности.
const Passwords = (() => {
  // Без похожих символов (i/l/1, o/0): пароль легко продиктовать и набрать на телефоне
  const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

  // Четыре группы по пять символов, около 99 бит
  function randomPassword() {
    const limit = 256 - (256 % ALPHABET.length); // отбрасываем остаток, чтобы символы были равновероятны
    let chars = '';
    while (chars.length < 20) {
      const [byte] = crypto.getRandomValues(new Uint8Array(1));
      if (byte < limit) chars += ALPHABET[byte % ALPHABET.length];
    }
    return chars.match(/.{5}/g).join('-');
  }

  // Изредка случайные буквы складываются в подобие слов — тогда берём другой пароль
  function generate() {
    let password;
    do password = randomPassword(); while (strength(password).level < 3);
    return password;
  }

  const COMMON = ['password', 'пароль', 'parol', 'qwerty', 'йцукен', 'qazwsx', 'asdfgh', 'фывапр',
    'zxcvbn', 'ячсмит', 'admin', 'админ', 'letmein', 'welcome', 'iloveyou', 'привет', 'privet',
    'люблю', 'lublu', 'dragon', 'monkey', 'master', 'secret', 'секрет'];

  // Грубая оценка в битах. Слова угадываются легче случайных букв,
  // а повторы и ряды вроде «1234» почти ничего не добавляют.
  function estimateBits(password) {
    let rest = password.toLowerCase();
    let bits = 0;
    for (const word of COMMON) {
      if (rest.includes(word)) {
        rest = rest.split(word).join(' ');
        bits += 4;
      }
    }
    for (const run of rest.match(/\p{L}+|\p{N}+|[^\p{L}\p{N}]+/gu) || []) {
      const isWord = run.length >= 4 && /[aeiouyаеёиоуыэюя]/.test(run);
      const perChar = isWord ? 2.5 : /\p{L}/u.test(run) ? 4.5 : /\p{N}/u.test(run) ? 3.3 : 3;
      for (let i = 0; i < run.length; i++) {
        const step = i ? Math.abs(run.charCodeAt(i) - run.charCodeAt(i - 1)) : 2;
        bits += step <= 1 ? 0.5 : perChar;
      }
    }
    // «abcabcabc»: мало разных символов — мало вариантов
    return Math.min(bits, new Set(rest).size * 7);
  }

  function strength(password) {
    const bits = estimateBits(password);
    if (bits < 40) return { level: 1, label: 'Слабый пароль, его легко подобрать' };
    if (bits < 60) return { level: 2, label: 'Средний пароль, лучше сделать длиннее' };
    return { level: 3, label: 'Надёжный пароль' };
  }

  return { generate, strength };
})();
