// A list number in each of Word's number formats (ST_NumberFormat), and in a custom format ("001, 002, 003, ...").
// Legal drafting reaches for many of them: roman and letters in both cases, ordinals, numbers written out ("First",
// "Twenty-first"), numbers in brackets or circles, zero-padded numbers, Devanagari digits and letters, Arabic and Hebrew
// letters, East Asian counting. A format this reader doesn't know counts in decimal, so a number never vanishes.

const roman = (n: number): string => {
  if (n <= 0 || n >= 4000) return String(n);
  const t: [number, string][] = [
    [1000, "M"],
    [900, "CM"],
    [500, "D"],
    [400, "CD"],
    [100, "C"],
    [90, "XC"],
    [50, "L"],
    [40, "XL"],
    [10, "X"],
    [9, "IX"],
    [5, "V"],
    [4, "IV"],
    [1, "I"],
  ];
  let out = "";
  for (const [v, s] of t)
    while (n >= v) {
      out += s;
      n -= v;
    }
  return out;
};

/** Word's letters: a … z, then aa … zz, aaa …, over any alphabet. */
const cycle = (n: number, alphabet: readonly string[]): string => {
  if (n <= 0) return String(n);
  const ch = alphabet[(n - 1) % alphabet.length]!;
  // a letter at most 64 times over, whatever count a file reaches
  return ch.repeat(Math.min(Math.floor((n - 1) / alphabet.length) + 1, 64));
};

/** Each letter once around, then round again (no doubling): the East Asian cycles. */
const around = (n: number, alphabet: readonly string[]): string =>
  n <= 0 ? String(n) : alphabet[(n - 1) % alphabet.length]!;

const chars = (s: string): readonly string[] => Array.from(s);
const LATIN_UPPER = chars("ABCDEFGHIJKLMNOPQRSTUVWXYZ");
const LATIN_LOWER = chars("abcdefghijklmnopqrstuvwxyz");
// the 29 letters Word counts with (ё, й, ъ, ы, ь are passed over)
const RUSSIAN = chars("абвгдежзиклмнопрстуфхцчшщэюя");
const HEBREW_LETTERS = chars("אבגדהוזחטיכלמנסעפצקרשת");
const ARABIC_ALPHA = [
  "أ",
  "ب",
  "ت",
  "ث",
  "ج",
  "ح",
  "خ",
  "د",
  "ذ",
  "ر",
  "ز",
  "س",
  "ش",
  "ص",
  "ض",
  "ط",
  "ظ",
  "ع",
  "غ",
  "ف",
  "ق",
  "ك",
  "ل",
  "م",
  "ن",
  "هـ",
  "و",
  "ي",
];
const ARABIC_ABJAD = [
  "أ",
  "ب",
  "ج",
  "د",
  "هـ",
  "و",
  "ز",
  "ح",
  "ط",
  "ي",
  "ك",
  "ل",
  "م",
  "ن",
  "س",
  "ع",
  "ف",
  "ص",
  "ق",
  "ر",
  "ش",
  "ت",
  "ث",
  "خ",
  "ذ",
  "ض",
  "ظ",
  "غ",
];
const HINDI_VOWELS = ["अ", "आ", "इ", "ई", "उ", "ऊ", "ऋ", "ए", "ऐ", "ओ", "औ", "अं", "अः"];
const HINDI_CONSONANTS = chars("कखगघङचछजझञटठडढणतथदधनपफबभमयरलवशषसह");
const THAI_LETTERS = chars("กขคฆงจฉชซฌญฎฏฐฑฒณดตถทธนบปผฝพฟภมยรลวศษสหฬอฮ");
const AIUEO = chars(
  "アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワヲン",
);
const IROHA = chars(
  "イロハニホヘトチリヌルヲワカヨタレソツネナラムウヰノオクヤマケフコエテアサキユメミシヱヒモセスン",
);
const GANADA = chars("가나다라마바사아자차카타파하");
const CHOSUNG = chars("ㄱㄴㄷㄹㅁㅂㅅㅇㅈㅊㅋㅌㅍㅎ");
const STEMS = chars("甲乙丙丁戊己庚辛壬癸");
const BRANCHES = chars("子丑寅卯辰巳午未申酉戌亥");

/** Halfwidth katakana, as Word draws aiueo and iroha (the fullwidth forms are their own formats). */
const KANA =
  "アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワ";
function half(s: string): string {
  if (s === "ン") return "ﾝ";
  if (s === "ヲ") return "ｦ";
  const i = KANA.indexOf(s);
  // ヰ and ヱ have no halfwidth forms
  return i < 0 ? s : String.fromCharCode(0xff71 + i);
}

/** Digits swapped one for one into another script's. */
const digits = (n: number, zero: number): string =>
  String(n).replace(/[0-9]/g, (d) => String.fromCodePoint(zero + Number(d)));

const IDEOGRAPH_DIGITS = chars("〇一二三四五六七八九");
const perDigit = (n: number, set: readonly string[]): string =>
  String(n).replace(/[0-9]/g, (d) => set[Number(d)]!);

type Counting = {
  d: readonly string[];
  units: readonly string[];
  oneBefore: (unit: number, lead: boolean) => boolean;
  zero?: string;
};

/** East Asian counting below ten thousand: digits with ten, hundred and thousand marks ("二十一", "百五"). */
function count(n: number, c: Counting): string {
  if (n <= 0 || n >= 10000) return perDigit(n, IDEOGRAPH_DIGITS);
  const parts: string[] = [];
  const ds = String(n).padStart(4, "0").split("").map(Number);
  let gap = false;
  ds.forEach((d, i) => {
    const unit = 3 - i;
    if (d === 0) {
      if (parts.length > 0) gap = true;
      return;
    }
    if (gap && c.zero !== undefined) parts.push(c.zero);
    gap = false;
    const lead = parts.length === 0;
    if (unit === 0) parts.push(c.d[d]!);
    else parts.push((d === 1 && !c.oneBefore(unit, lead) ? "" : c.d[d]!) + c.units[unit]!);
  });
  return parts.join("");
}

const CN = chars("〇一二三四五六七八九");
const JA_COUNT: Counting = { d: CN, units: ["", "十", "百", "千"], oneBefore: () => false };
const ZH_COUNT: Counting = {
  d: CN,
  units: ["", "十", "百", "千"],
  oneBefore: (u, lead) => u > 1 || !lead,
  zero: "〇",
};
const ZH_THOUSAND: Counting = { ...ZH_COUNT, zero: "零" };
const ZH_LEGAL: Counting = {
  d: chars("零壹贰叁肆伍陆柒捌玖"),
  units: ["", "拾", "佰", "仟"],
  oneBefore: () => true,
  zero: "零",
};
const TW_LEGAL: Counting = {
  d: chars("零壹貳參肆伍陸柒捌玖"),
  units: ["", "拾", "佰", "仟"],
  oneBefore: () => true,
  zero: "零",
};
const JA_LEGAL: Counting = {
  d: chars("〇壱弐参四伍六七八九"),
  units: ["", "拾", "百", "阡"],
  oneBefore: () => true,
};
const KO_COUNT: Counting = {
  d: ["영", "일", "이", "삼", "사", "오", "육", "칠", "팔", "구"],
  units: ["", "십", "백", "천"],
  oneBefore: () => false,
};

const KO_NATIVE_ONES = ["", "하나", "둘", "셋", "넷", "다섯", "여섯", "일곱", "여덟", "아홉"];
const KO_NATIVE_TENS = ["", "열", "스물", "서른", "마흔", "쉰", "예순", "일흔", "여든", "아흔"];
const koreanLegal = (n: number): string =>
  n <= 0 || n >= 100 ? String(n) : KO_NATIVE_TENS[Math.floor(n / 10)]! + KO_NATIVE_ONES[n % 10]!;

const ONES = [
  "",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
  "eleven",
  "twelve",
  "thirteen",
  "fourteen",
  "fifteen",
  "sixteen",
  "seventeen",
  "eighteen",
  "nineteen",
];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
const ORD_ONES: Readonly<Record<string, string>> = {
  one: "first",
  two: "second",
  three: "third",
  five: "fifth",
  eight: "eighth",
  nine: "ninth",
  twelve: "twelfth",
};

/** A number in English words: "one hundred twenty-one", as Word writes it (no "and"). */
function words(n: number): string {
  if (n === 0) return "zero";
  const out: string[] = [];
  const below1000 = (m: number) => {
    const w: string[] = [];
    if (m >= 100) {
      w.push(`${ONES[Math.floor(m / 100)]!} hundred`);
      m %= 100;
    }
    if (m >= 20) w.push(TENS[Math.floor(m / 10)]! + (m % 10 > 0 ? `-${ONES[m % 10]!}` : ""));
    else if (m > 0) w.push(ONES[m]!);
    return w.join(" ");
  };
  if (n >= 1000) {
    out.push(`${below1000(Math.floor(n / 1000))} thousand`);
    n %= 1000;
  }
  if (n > 0) out.push(below1000(n));
  return out.join(" ");
}

function ordinalWords(n: number): string {
  const w = words(n);
  return w.replace(/([a-z]+)$/, (last) => {
    const o = ORD_ONES[last];
    if (o !== undefined) return o;
    if (last.endsWith("y")) return `${last.slice(0, -1)}ieth`;
    return `${last}th`;
  });
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const ORDINAL = (n: number) => {
  const s = n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th");
  return `${n}${s}`;
};

/** Hebrew numerals (gematria), with 15 and 16 written טו and טז as custom has it. */
function hebrew(n: number): string {
  if (n <= 0 || n >= 1000) return String(n);
  const H: [number, string][] = [
    [400, "ת"],
    [300, "ש"],
    [200, "ר"],
    [100, "ק"],
    [90, "צ"],
    [80, "פ"],
    [70, "ע"],
    [60, "ס"],
    [50, "נ"],
    [40, "מ"],
    [30, "ל"],
    [20, "כ"],
    [10, "י"],
    [9, "ט"],
    [8, "ח"],
    [7, "ז"],
    [6, "ו"],
    [5, "ה"],
    [4, "ד"],
    [3, "ג"],
    [2, "ב"],
    [1, "א"],
  ];
  let out = "";
  let m = n;
  for (const [v, s] of H)
    while (m >= v) {
      if (m % 100 === 15 && v === 10) {
        out += "טו";
        m -= 15;
        continue;
      }
      if (m % 100 === 16 && v === 10) {
        out += "טז";
        m -= 16;
        continue;
      }
      out += s;
      m -= v;
    }
  return out;
}

const HINDI_WORDS = [
  "",
  "एक",
  "दो",
  "तीन",
  "चार",
  "पाँच",
  "छह",
  "सात",
  "आठ",
  "नौ",
  "दस",
  "ग्यारह",
  "बारह",
  "तेरह",
  "चौदह",
  "पंद्रह",
  "सोलह",
  "सत्रह",
  "अठारह",
  "उन्नीस",
  "बीस",
];

const THAI_D = ["", "หนึ่ง", "สอง", "สาม", "สี่", "ห้า", "หก", "เจ็ด", "แปด", "เก้า"];
/** Thai counting below a million: สิบ, ยี่สิบ, เอ็ด for a one after tens. */
function thai(n: number): string {
  if (n <= 0 || n >= 1_000_000) return digits(n, 0x0e50);
  const units = ["", "สิบ", "ร้อย", "พัน", "หมื่น", "แสน"];
  const ds = String(n).split("").map(Number);
  let out = "";
  ds.forEach((d, i) => {
    const u = ds.length - 1 - i;
    if (d === 0) return;
    if (u === 1 && d === 1) out += "สิบ";
    else if (u === 1 && d === 2) out += "ยี่สิบ";
    else if (u === 0 && d === 1 && n > 10) out += "เอ็ด";
    else out += THAI_D[d]! + units[u]!;
  });
  return out;
}

const VI = ["", "một", "hai", "ba", "bốn", "năm", "sáu", "bảy", "tám", "chín"];
function vietnamese(n: number): string {
  if (n <= 0 || n >= 100) return String(n);
  if (n < 10) return VI[n]!;
  const t = Math.floor(n / 10);
  const o = n % 10;
  const tens = t === 1 ? "mười" : `${VI[t]!} mươi`;
  if (o === 0) return tens;
  const one = o === 1 && t > 1 ? "mốt" : o === 5 ? "lăm" : VI[o]!;
  return `${tens} ${one}`;
}

/** A custom format as Word 2010 writes it ("001, 002, 003, ...", "١, ٢, ٣, ..."): the first sample's digits and
 * width. */
function custom(n: number, format: string): string {
  const sample = format.split(",")[0]?.trim() ?? "";
  const digitsOf = Array.from(sample).filter((c) => /\p{Nd}/u.test(c));
  if (digitsOf.length === 0) return String(n);
  const last = digitsOf[digitsOf.length - 1]!.codePointAt(0)!;
  // the script's zero: Unicode keeps each script's ten digits together, zero first
  const zero =
    last -
    (Number.parseInt(digitsOf[digitsOf.length - 1]!.normalize("NFKD"), 10) || (last % 16) % 10);
  const value = String(n).padStart(digitsOf.length, "0");
  const shown = value.replace(/[0-9]/g, (d) => String.fromCodePoint(zero + Number(d)));
  // the sample's text around its digits ("(001)") stays around the number
  const at = sample.search(/\p{Nd}/u);
  const end =
    sample.length -
    Array.from(sample)
      .reverse()
      .join("")
      .search(/\p{Nd}/u);
  return sample.slice(0, at) + shown + sample.slice(end);
}

/** A number in a list format; a format this reader doesn't know counts in decimal, so it never vanishes. */
export function formatNumber(n: number, fmt: string, format?: string): string {
  switch (fmt) {
    case "decimal":
    case "decimalHalfWidth":
      return String(n);
    case "decimalZero":
      return n >= 0 && n < 10 ? `0${n}` : String(n);
    case "upperRoman":
      return roman(n);
    case "lowerRoman":
      return roman(n).toLowerCase();
    case "upperLetter":
      return cycle(n, LATIN_UPPER);
    case "lowerLetter":
      return cycle(n, LATIN_LOWER);
    case "ordinal":
      return ORDINAL(n);
    case "cardinalText":
      return n > 0 && n < 1_000_000 ? capital(words(n)) : String(n);
    case "ordinalText":
      return n > 0 && n < 1_000_000 ? capital(ordinalWords(n)) : ORDINAL(n);
    case "hex":
      return n.toString(16).toUpperCase();
    case "chicago":
      return n <= 0
        ? String(n)
        : ["*", "†", "‡", "§"][(n - 1) % 4]!.repeat(Math.floor((n - 1) / 4) + 1);
    case "none":
      return "";
    case "bullet":
      return "•";
    case "numberInDash":
      return `- ${n} -`;
    case "decimalEnclosedParen":
      return n >= 1 && n <= 20 ? String.fromCodePoint(0x2473 + n) : `(${n})`;
    case "decimalEnclosedFullstop":
      return n >= 1 && n <= 20 ? String.fromCodePoint(0x2487 + n) : `${n}.`;
    case "decimalEnclosedCircle":
    case "decimalEnclosedCircleChinese":
      return n >= 1 && n <= 20 ? String.fromCodePoint(0x245f + n) : String(n);
    case "ideographEnclosedCircle":
      return n >= 1 && n <= 10 ? String.fromCodePoint(0x327f + n) : String(n);
    case "decimalFullWidth":
    case "decimalFullWidth2":
      return digits(n, 0xff10);
    case "hindiNumbers":
    case "devanagari":
      return digits(n, 0x0966);
    case "hindiVowels":
      return around(n, HINDI_VOWELS);
    case "hindiConsonants":
      return around(n, HINDI_CONSONANTS);
    case "hindiCounting":
      return n >= 1 && n <= 20 ? HINDI_WORDS[n]! : digits(n, 0x0966);
    case "thaiNumbers":
      return digits(n, 0x0e50);
    case "thaiLetters":
      return cycle(n, THAI_LETTERS);
    case "thaiCounting":
      return thai(n);
    case "arabicAlpha":
      return cycle(n, ARABIC_ALPHA);
    case "arabicAbjad":
      return cycle(n, ARABIC_ABJAD);
    case "hebrew1":
      return hebrew(n);
    case "hebrew2":
      return cycle(n, HEBREW_LETTERS);
    case "russianLower":
      return cycle(n, RUSSIAN);
    case "russianUpper":
      return cycle(n, RUSSIAN).toUpperCase();
    case "ideographDigital":
    case "taiwaneseDigital":
    case "japaneseDigitalTenThousand":
      return perDigit(n, IDEOGRAPH_DIGITS);
    case "koreanDigital2":
      return perDigit(n, chars("零一二三四五六七八九"));
    case "japaneseCounting":
      return count(n, JA_COUNT);
    case "chineseCounting":
    case "taiwaneseCounting":
      return count(n, ZH_COUNT);
    case "chineseCountingThousand":
    case "taiwaneseCountingThousand":
      return count(n, ZH_THOUSAND);
    case "chineseLegalSimplified":
      return count(n, ZH_LEGAL);
    case "ideographLegalTraditional":
      return count(n, TW_LEGAL);
    case "japaneseLegal":
      return count(n, JA_LEGAL);
    case "koreanCounting":
      return count(n, KO_COUNT);
    case "koreanDigital":
      return perDigit(n, KO_COUNT.d);
    case "koreanLegal":
      return koreanLegal(n);
    case "ganada":
      return around(n, GANADA);
    case "chosung":
      return around(n, CHOSUNG);
    case "aiueoFullWidth":
      return around(n, AIUEO);
    case "irohaFullWidth":
      return around(n, IROHA);
    case "aiueo":
      return half(around(n, AIUEO));
    case "iroha":
      return half(around(n, IROHA));
    case "ideographTraditional":
      return around(n, STEMS);
    case "ideographZodiac":
      return around(n, BRANCHES);
    case "ideographZodiacTraditional":
      return n <= 0 ? String(n) : STEMS[(n - 1) % 10]! + BRANCHES[(n - 1) % 12]!;
    case "vietnameseCounting":
      return vietnamese(n);
    case "custom":
      return format === undefined ? String(n) : custom(n, format);
    default:
      return String(n);
  }
}
