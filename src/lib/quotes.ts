import raw from "./quotes.txt?raw";

const quotes = raw
  .split("\n")
  .map((line) => line.trim())
  .filter((line) => line.length > 0);

export function pickQuote(): string {
  if (quotes.length === 0) {
    return "";
  }
  const index = Math.floor(Math.random() * quotes.length);
  return quotes[index] ?? "";
}
