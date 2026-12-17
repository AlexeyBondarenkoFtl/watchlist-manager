// A typo is an insertion, a deletion, a substitution, or a swap of two adjacent
// letters (Damerau-Levenshtein). The budget is the usual search rule: one or
// two letters stay exact, three to five letters allow one edit, and a longer
// query allows two. Each word is compared with a word of the field, and with
// the start of a longer word, so a mistyped beginning still matches. A correct
// fragment in the middle of a word stays on the exact substring check. `ё` and
// `е` are the same letter and cost nothing.

/** Lower case, with `ё` folded into `е`. */
export function letters(text: string): string {
  return text.toLowerCase().replaceAll("ё", "е");
}

/** Every word of `needle` is within the typo budget of some word in `haystack`. */
export function hasTypo(haystack: string, needle: string): boolean {
  const words = tokens(needle);
  const field = tokens(haystack);
  if (words.length === 0 || field.length === 0) {
    return false;
  }
  return words.every((word) => field.some((token) => wordNear(token, word)));
}

function tokens(text: string): string[] {
  return text.split(/[^\p{L}\p{N}]+/u).filter((part) => part !== "");
}

function wordNear(token: string, word: string): boolean {
  const query = [...word];
  const limit = typoLimit(query.length);
  if (limit === 0) {
    return false;
  }
  const source = [...token];
  if (editDistance(query, source, limit) <= limit) {
    return true;
  }
  // The typed word can be a mistyped start of a longer title word.
  const maxLength = Math.min(source.length - 1, query.length + limit);
  for (let length = Math.max(1, query.length - limit); length <= maxLength; length += 1) {
    if (editDistance(query, source.slice(0, length), limit) <= limit) {
      return true;
    }
  }
  return false;
}

function typoLimit(length: number): number {
  if (length <= 2) {
    return 0;
  }
  if (length <= 5) {
    return 1;
  }
  return 2;
}

function editDistance(left: readonly string[], right: readonly string[], limit: number): number {
  const columns = right.length + 1;
  let earlier = Array.from({ length: columns }, (_, index) => index);
  let previous = earlier;
  for (let row = 1; row <= left.length; row += 1) {
    const current = [row];
    let rowMin = row;
    for (let column = 1; column < columns; column += 1) {
      const cost = left[row - 1] === right[column - 1] ? 0 : 1;
      let value = Math.min(current[column - 1] + 1, previous[column] + 1, previous[column - 1] + cost);
      if (
        row > 1 &&
        column > 1 &&
        left[row - 1] === right[column - 2] &&
        left[row - 2] === right[column - 1]
      ) {
        value = Math.min(value, earlier[column - 2] + 1);
      }
      current.push(value);
      if (value < rowMin) {
        rowMin = value;
      }
    }
    if (rowMin > limit) {
      return limit + 1;
    }
    earlier = previous;
    previous = current;
  }
  return previous[columns - 1];
}
