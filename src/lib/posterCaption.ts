import type { PosterReport } from "$lib/posters";

export function captionFor(report: PosterReport | null): string {
  if (!report) {
    return "Проверяется обложка";
  }
  if (report.fanart === "pending" && report.source === "kinopoisk" && report.phase === "shown") {
    return "Показана обложка Кинопоиска, повторная загрузка Fanart";
  }
  if (report.fanart === "failed" && report.source === "kinopoisk" && report.phase === "loading") {
    return "Fanart не загрузился, загружается обложка Кинопоиска";
  }
  if (report.fanart === "failed" && report.source === "kinopoisk" && report.phase === "shown") {
    return "Fanart не загрузился, показана обложка Кинопоиска";
  }
  if (report.fanart === "failed" && report.source === "kinopoisk" && report.phase === "failed") {
    return "Fanart и Кинопоиск не загрузились";
  }
  if (report.fanart === "failed" && report.phase === "failed") {
    return "Обложка Fanart не загрузилась";
  }
  if (report.fanart === "missing" && report.source === "kinopoisk" && report.phase === "loading") {
    return "Обложки Fanart нет, загружается обложка Кинопоиска";
  }
  if (report.fanart === "missing" && report.source === "kinopoisk" && report.phase === "shown") {
    return "Обложки Fanart нет, показана обложка Кинопоиска";
  }
  if (report.fanart === "missing" && report.source === "kinopoisk" && report.phase === "failed") {
    return "Обложки Fanart нет, обложка Кинопоиска не загрузилась";
  }
  if (report.source === "fanart" && report.phase === "loading") {
    return "Загружается обложка Fanart";
  }
  if (report.source === "fanart" && report.phase === "shown") {
    return "Обложка Fanart";
  }
  if (report.source === "kinopoisk" && report.phase === "loading") {
    return "Загружается обложка Кинопоиска";
  }
  if (report.source === "kinopoisk" && report.phase === "shown") {
    return "Обложка Кинопоиска";
  }
  if (report.source === "kinopoisk" && report.phase === "failed") {
    return "Обложка Кинопоиска не загрузилась";
  }
  return "Обложки нет";
}
