// A trailing four-digit token is the release year, so "Взвод 1964"
// still finds a movie named "Взвод". A bare year stays in the search text.
const yearSuffix = /^(.*\S)\s+(\d{4})$/;

export function readYearSuffix(typed: string): { title: string; year: string } | null {
  const matched = yearSuffix.exec(typed);
  if (matched === null) {
    return null;
  }
  const title = matched[1] ?? "";
  const year = matched[2] ?? "";
  if (title === "") {
    return null;
  }
  return { title, year };
}
