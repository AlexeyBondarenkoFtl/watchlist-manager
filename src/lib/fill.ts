import type { PosterProgress } from "$lib/api";

export type FillKind = "data" | "alternative" | "all";
export type FillStage = "imdb" | "posters" | "kinopoisk" | "alternative";

export type FillView = {
  done: number;
  total: number;
  added: number;
  skipped: number;
  failed: number;
};

export type FillResult = {
  kind: FillKind;
  cancelled: boolean;
  added: number;
  skipped: number;
  failed: number;
  stopped: string;
  details: string[];
};

export type FillEvent = {
  id: number;
  at: number;
  tone: "neutral" | "ok" | "warn" | "error";
  text: string;
  detail?: string;
};

export function fillDone(report: PosterProgress): number {
  return report.added + report.skipped + report.failed;
}

export function fillPercent(view: FillView | null): number {
  if (!view || view.total <= 0) {
    return 0;
  }
  return Math.min(100, Math.round((view.done / view.total) * 100));
}

export function fillKindLabel(kind: FillKind): string {
  if (kind === "data") {
    return "Заполняем данные фильмов";
  }
  if (kind === "alternative") {
    return "Загружаем альтернативные обложки";
  }
  return "Заполняем библиотеку";
}

export function fillStageLabel(stage: FillStage | null): string {
  if (stage === "imdb") {
    return "Ищем недостающие данные фильмов";
  }
  if (stage === "posters") {
    return "Загружаем обложки";
  }
  if (stage === "kinopoisk") {
    return "Ищем ссылки на Кинопоиск";
  }
  if (stage === "alternative") {
    return "Загружаем альтернативные обложки";
  }
  return "Читаем библиотеку…";
}

export function fillResultText(result: FillResult): string {
  if (result.cancelled) {
    return `Обработка отменена. Обновлено: ${result.added}. Не найдено: ${result.skipped}. Ошибок: ${result.failed}.`;
  }
  if (result.stopped) {
    return `${result.stopped} Обновлено: ${result.added}. Не найдено: ${result.skipped}. Ошибок: ${result.failed}.`;
  }
  if (result.added === 0 && result.skipped === 0 && result.failed === 0) {
    return "Нечего обновлять.";
  }
  if (result.failed > 0) {
    return `Обработка завершена с ошибками. Обновлено: ${result.added}. Не найдено: ${result.skipped}. Ошибок: ${result.failed}.`;
  }
  if (result.skipped > 0) {
    return `Обработка завершена. Обновлено: ${result.added}. Не найдено: ${result.skipped}. Ошибок: ${result.failed}.`;
  }
  return `Обработка завершена. Обновлено: ${result.added}. Не найдено: ${result.skipped}. Ошибок: ${result.failed}.`;
}

export function fillResultTone(result: FillResult): FillEvent["tone"] {
  if (result.cancelled || result.stopped || result.failed > 0) {
    return result.failed > 0 || result.stopped ? "error" : "warn";
  }
  if (result.skipped > 0) {
    return "warn";
  }
  return "ok";
}

export function eventTime(at: number): string {
  return new Date(at).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
}
