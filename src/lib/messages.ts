const messages: Record<string, string> = {
  empty_title: "Введите название.",
  year_out_of_range: "Год должен быть от 1888 до 2100.",
  movie_not_found: "Фильм не найден. Обновите список.",
  io: "Не удалось прочитать или записать файл.",
};

export function messageFor(code: string): string {
  return messages[code] ?? "Что-то пошло не так.";
}
