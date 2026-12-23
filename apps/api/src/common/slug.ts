/**
 * A branch's address, in letters a person can read out loud and type.
 *
 * A UUID is unreadable on a printed card and impossible to say over the phone,
 * so every branch carries a slug instead: «صالون النخيل» becomes salon-al-nakhil.
 * The rules below are the whole of it, and they are deliberately boring, because
 * a slug is printed on paper and cannot be changed afterwards.
 */

/** Arabic letters as Egyptians say them, not as the academy writes them. */
const LETTERS: Record<string, string> = {
  ا: 'a', أ: 'a', إ: 'e', آ: 'a', ء: '', ب: 'b', ت: 't', ث: 'th', ج: 'g', ح: 'h',
  خ: 'kh', د: 'd', ذ: 'z', ر: 'r', ز: 'z', س: 's', ش: 'sh', ص: 's', ض: 'd', ط: 't',
  ظ: 'z', ع: 'a', غ: 'gh', ف: 'f', ق: 'q', ك: 'k', ل: 'l', م: 'm', ن: 'n', ه: 'h',
  و: 'w', ي: 'y', ى: 'a', ة: 'a', ئ: 'e', ؤ: 'o', ﻻ: 'la',
};

/**
 * Words that already have a Latin form everybody uses. A dictionary beats a
 * letter map for these: «صالون» by letters alone is salwn, and nobody would type
 * that, while salon is what the sign outside says.
 */
const WORDS: Record<string, string> = {
  صالون: 'salon',
  مركز: 'markaz',
  عياده: 'eyada',
  كوافير: 'coiffeur',
  مطعم: 'restaurant',
  كافيه: 'cafe',
  كافيهات: 'cafes',
  جيم: 'gym',
  صيدليه: 'pharmacy',
  مخبز: 'bakery',
  فرع: 'branch',
  حلاق: 'barber',
  حلاقه: 'barber',
  سبا: 'spa',
  ستوديو: 'studio',
  معمل: 'lab',
  تحاليل: 'lab',
};

const VOWELS = new Set(['a', 'e', 'i', 'o', 'u']);

/** Two letters that are one sound, so a vowel never lands between them. */
const DIGRAPHS = new Set(['kh', 'sh', 'th', 'gh']);

/** Split a Latin run into consonant units, keeping digraphs whole. */
const consonantUnits = (run: string): string[] => {
  const units: string[] = [];
  let index = 0;
  while (index < run.length) {
    const pair = run.slice(index, index + 2);
    if (DIGRAPHS.has(pair)) {
      units.push(pair);
      index += 2;
    } else {
      units.push(run[index]);
      index += 1;
    }
  }
  return units;
};

/**
 * Arabic writes its short vowels as marks, and nobody types them, so a name read
 * letter by letter comes out as a wall of consonants. This puts the 'a' back where
 * it is said: n-kh-i-l is nakhil, sh-r-k is shark, and kh and sh count as one
 * sound so the vowel never splits them.
 */
const insertVowels = (word: string): string => {
  let out = '';
  let index = 0;
  while (index < word.length) {
    if (VOWELS.has(word[index])) {
      out += word[index];
      index += 1;
      continue;
    }
    let end = index;
    while (end < word.length && !VOWELS.has(word[end])) end += 1;
    const run = word.slice(index, end);
    // Digits are not consonants: صيدلية 24 keeps its 24.
    if (/^\d+$/.test(run)) {
      out += run;
      index = end;
      continue;
    }
    const units = consonantUnits(run);
    if (units.length < 2) {
      out += units.join('');
    } else if (units.length === 2) {
      out += `${units[0]}a${units[1]}`;
    } else if (DIGRAPHS.has(units[0])) {
      out += `${units[0]}a${units.slice(1).join('')}`;
    } else if (units.length === 3) {
      out += `${units[0]}${units[1]}a${units[2]}`;
    } else {
      out += `${units[0]}a${units.slice(1, 3).join('')}a${units.slice(3).join('')}`;
    }
    index = end;
  }
  return out;
};

const transliterateWord = (word: string): string => {
  if (WORDS[word]) return WORDS[word];
  // The definite article reads as "al" and belongs to the word after it.
  if (word.length > 3 && word.startsWith('ال')) {
    return `al-${transliterateWord(word.slice(2))}`;
  }
  let latin = '';
  for (const char of word) {
    latin += LETTERS[char] ?? (/[a-z0-9]/i.test(char) ? char.toLowerCase() : '');
  }
  // A long و or ي after a consonant is a vowel, and that is what makes صالون read
  // as salon; after a vowel it stays a consonant, so باور is bawr and not baor.
  latin = latin.replace(/(?<=[^aeiou])w(?=[^aeiou]|$)/g, 'o').replace(/(?<=[^aeiou])y(?=[^aeiou]|$)/g, 'i');
  return insertVowels(latin);
};

const clean = (value: string): string =>
  value
    .normalize('NFKC')
    // A tag in brackets is a note to the staff, not part of the address: the demo
    // centre is stored as «[بيانات تجريبية] صالون النخيل» and its card must still
    // read salon-al-nakhil.
    .replace(/^\s*(?:[\[(][^\])]*[\])]\s*)+/g, '')
    .replace(/\s*(?:[\[(][^\])]*[\])]\s*)+$/g, '')
    .replace(/[\u064B-\u0652\u0670\u0640]/g, '') // diacritics and tatweel say nothing in a URL
    .replace(/[إأآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ');

/** The slug a name would get on its own, before uniqueness is considered. */
export const slugifyArabic = (name: string): string => {
  const words = clean(name).split(' ').filter(Boolean);
  const parts = words.map((word) => transliterateWord(word)).filter(Boolean);
  const slug = parts
    .join('-')
    .replace(/[^a-z0-9-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48)
    .replace(/-$/, '');
  return slug || 'branch';
};

/**
 * Slugs that would collide with a route of the app or with something a browser
 * or a host treats specially. A centre cannot have one of these.
 */
const RESERVED = new Set([
  'b', 'api', 'admin', 'app', 'www', 'static', 'assets', 'public', 'docs', 'health',
  'login', 'signin', 'signup', 'card', 'qr', 'new', 'edit', 'me', 'help', 'support',
]);

/**
 * The slug a branch gets, made unique against the slugs already taken.
 *
 * A collision gets a number rather than a random tail: two centres called صالون
 * النخيل in two cities become salon-al-nakhil and salon-al-nakhil-2, which is
 * still something a person can read out. The caller passes the taken set, which
 * includes the slug it is about to write, so a branch keeping its own slug is not
 * pushed to -2 by itself.
 */
export const uniqueSlug = (base: string, taken: Iterable<string>): string => {
  const used = new Set(taken);
  let candidate = RESERVED.has(base) ? `${base}-centre` : base;
  let counter = 2;
  while (used.has(candidate)) {
    candidate = `${base}-${counter}`;
    counter += 1;
  }
  return candidate;
};

/**
 * Stable by design: a slug is generated once, when the branch is created, and is
 * never regenerated when the centre renames itself. It is printed on cards and
 * encoded inside QR codes, so a rename that moved it would silently kill every
 * card already on a counter. Renaming a business is a normal thing to do; the
 * address it printed is not allowed to follow it.
 */
export const SLUG_IS_PERMANENT = true;
