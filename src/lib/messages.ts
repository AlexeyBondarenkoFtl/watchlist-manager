const messages: Record<string, string> = {
  empty_title: "Введите название.",
  year_out_of_range: "Год должен быть от 1888 до 2100.",
  score_out_of_range: "Оценка должна быть от 1 до 10.",
  movie_not_found: "Фильм не найден. Обновите список.",
  kinopoisk_key: "Кинопоиск не принял ключ. Проверьте API-ключ.",
  kinopoisk_quota: "Исчерпан дневной лимит запросов Кинопоиска. Попробуйте завтра.",
  kinopoisk_limit: "Слишком много запросов к Кинопоиску. Попробуйте позже.",
  kinopoisk_unavailable: "Кинопоиск недоступен. Проверьте соединение или попробуйте позже.",
  fanart_key: "Fanart.tv не принял ключ. Проверьте API-ключ.",
  fanart_limit: "Слишком много запросов к Fanart.tv. Попробуйте позже.",
  fanart_unavailable: "Fanart.tv недоступен. Проверьте соединение или попробуйте позже.",
  fanart_needs_kinopoisk: "Сначала подключите Кинопоиск API.",
  dropbox_auth: "Dropbox не принял вход. Подключите его снова.",
  dropbox_unavailable: "Dropbox недоступен. Проверьте соединение или попробуйте позже.",
  io: "Не удалось прочитать или записать файл.",
};

export function messageFor(code: string): string {
  return messages[code] ?? "Что-то пошло не так.";
}
