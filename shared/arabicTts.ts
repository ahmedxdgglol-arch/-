const ONES = [
  "صِفْر", "وَاحِد", "اِثْنَان", "ثَلَاثَة", "أَرْبَعَة", "خَمْسَة", "سِتَّة", "سَبْعَة", "ثَمَانِيَة", "تِسْعَة",
];
const TEENS = ["عَشَرَة", "أَحَدَ عَشَرَ", "اِثْنَا عَشَرَ", "ثَلَاثَةَ عَشَرَ", "أَرْبَعَةَ عَشَرَ", "خَمْسَةَ عَشَرَ", "سِتَّةَ عَشَرَ", "سَبْعَةَ عَشَرَ", "ثَمَانِيَةَ عَشَرَ", "تِسْعَةَ عَشَرَ"];
const TENS = ["", "", "عِشْرُون", "ثَلَاثُون", "أَرْبَعُون", "خَمْسُون", "سِتُّون", "سَبْعُون", "ثَمَانُون", "تِسْعُون"];
const HUNDREDS = ["", "مِئَة", "مِئَتَان", "ثَلَاثُمِئَة", "أَرْبَعُمِئَة", "خَمْسُمِئَة", "سِتُّمِئَة", "سَبْعُمِئَة", "ثَمَانُمِئَة", "تِسْعُمِئَة"];

function under100(value: number) {
  if (value < 10) return ONES[value];
  if (value < 20) return TEENS[value - 10];
  const tens = TENS[Math.floor(value / 10)];
  return value % 10 ? `${ONES[value % 10]} وَ${tens}` : tens;
}

export function arabicNumberToWords(value: number): string {
  const number = Math.max(0, Math.floor(value));
  if (number < 100) return under100(number);
  if (number < 1000) {
    const hundreds = HUNDREDS[Math.floor(number / 100)];
    return number % 100 ? `${hundreds} وَ${under100(number % 100)}` : hundreds;
  }
  if (number < 1_000_000) {
    const thousands = Math.floor(number / 1000);
    const suffix = thousands === 1 ? "أَلْف" : thousands === 2 ? "أَلْفَان" : `${under100(thousands)} أَلَاف`;
    return number % 1000 ? `${suffix} وَ${arabicNumberToWords(number % 1000)}` : suffix;
  }
  return String(number).split("").map((digit) => ONES[Number(digit)]).join(" ");
}

const ABBREVIATIONS: Array<[RegExp, string]> = [
  [/\bAI\b/gi, "الذَّكَاءُ الاصْطِنَاعِيُّ"],
  [/\bTTS\b/gi, "تَحْوِيلُ النَّصِّ إِلَى صَوْتٍ"],
  [/\bSEO\b/gi, "تَحْسِينُ مُحَرِّكَاتِ البَحْثِ"],
  [/\bMP4\b/gi, "إِمْ بِي أَرْبَعَة"],
  [/\bSFX\b/gi, "مُؤَثِّرَاتٌ صَوْتِيَّة"],
  [/\bDr\.?\b/gi, "دُكْتُور"],
  [/\bMr\.?\b/gi, "السَّيِّد"],
  [/\bMs\.?\b/gi, "السَّيِّدَة"],
];

export function normalizeArabicForTts(input: string) {
  let text = input.normalize("NFC");
  for (const [pattern, replacement] of ABBREVIATIONS) text = text.replace(pattern, replacement);
  text = text.replace(/(\d+(?:\.\d+)?)/g, (_match, raw: string) => {
    if (raw.includes(".")) {
      const [whole, fraction] = raw.split(".");
      return `${arabicNumberToWords(Number(whole))} فَاصِلَة ${fraction.split("").map((digit) => ONES[Number(digit)]).join(" ")}`;
    }
    return arabicNumberToWords(Number(raw));
  });
  const symbols: Record<string, string> = { "%": " فِي المِئَة ", "+": " زَائِد ", "&": " وَ", "@": " عَلَى ", "/": " أَوْ ", "#": " رَقْم ", "=": " يُسَاوِي " };
  text = text.replace(/[+%&@\/#=]/g, (symbol) => symbols[symbol] || " ");
  return text.replace(/\s+/g, " ").trim();
}
