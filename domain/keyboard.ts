// Wrong-layout reading: the same physical key on QWERTY and ЙЦУКЕН.
// `Ghbdtn` becomes `привет`. This is not phonetic transliteration, so `privet` stays `privet`.
// Only unshifted keys are listed. The query is already lower case, and a shifted key
// would give one Russian letter two English readings (`[` and `{` are both `х`).

const KEYS: readonly (readonly [string, string])[] = [
  ["q", "й"],
  ["w", "ц"],
  ["e", "у"],
  ["r", "к"],
  ["t", "е"],
  ["y", "н"],
  ["u", "г"],
  ["i", "ш"],
  ["o", "щ"],
  ["p", "з"],
  ["[", "х"],
  ["]", "ъ"],
  ["a", "ф"],
  ["s", "ы"],
  ["d", "в"],
  ["f", "а"],
  ["g", "п"],
  ["h", "р"],
  ["j", "о"],
  ["k", "л"],
  ["l", "д"],
  [";", "ж"],
  ["'", "э"],
  ["z", "я"],
  ["x", "ч"],
  ["c", "с"],
  ["v", "м"],
  ["b", "и"],
  ["n", "т"],
  ["m", "ь"],
  [",", "б"],
  [".", "ю"],
  ["`", "ё"],
  ["/", "."],
];

const enToRu = new Map<string, string>();
const ruToEn = new Map<string, string>();
for (const [en, ru] of KEYS) {
  enToRu.set(en, ru);
  ruToEn.set(ru, en);
}

function mapChars(text: string, table: ReadonlyMap<string, string>): string {
  let out = "";
  for (const character of text) {
    out += table.get(character) ?? character;
  }
  return out;
}

/** Readings of `text` on the other layout. The original string is not included. */
export function otherLayout(text: string): string[] {
  const asRussian = mapChars(text, enToRu);
  const asEnglish = mapChars(text, ruToEn);
  const readings: string[] = [];
  if (asRussian !== text) {
    readings.push(asRussian);
  }
  if (asEnglish !== text && asEnglish !== asRussian) {
    readings.push(asEnglish);
  }
  return readings;
}
