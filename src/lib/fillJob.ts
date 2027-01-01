import { api, ApiError, type FanartStatus, type KinopoiskStatus, type PosterProgress } from "$lib/api";
import {
  fillDone,
  fillResultText,
  fillResultTone,
  type FillEvent,
  type FillKind,
  type FillResult,
  type FillStage,
  type FillView,
} from "$lib/fill";
import { messageFor } from "$lib/messages";

export function viewOf(report: PosterProgress): FillView {
  return {
    done: fillDone(report),
    total: report.total,
    added: report.added,
    skipped: report.skipped,
    failed: report.failed,
  };
}

function addReports(left: PosterProgress, right: PosterProgress): PosterProgress {
  return {
    total: left.total + right.total,
    added: left.added + right.added,
    skipped: left.skipped + right.skipped,
    failed: left.failed + right.failed,
  };
}

function detailsOf(report: PosterProgress, stopped: string): string[] {
  const lines = [
    `Обновлено: ${report.added}.`,
    `Не найдено: ${report.skipped}.`,
    `Ошибок: ${report.failed}.`,
  ];
  if (stopped) {
    lines.push(stopped);
  }
  if (report.skipped > 0) {
    lines.push("Часть фильмов не удалось однозначно сопоставить или для них нет подходящей обложки.");
  }
  if (report.failed > 0) {
    lines.push("Ошибки отдельных фильмов не остановили обработку остальных. Можно повторить попытку.");
  }
  return lines;
}

export function canStartFill(
  kind: FillKind,
  kinopoisk: KinopoiskStatus,
  fanart: FanartStatus,
  filling: boolean,
  importing: boolean,
  fanartReachable: boolean,
): boolean {
  const kinopoiskReady = kinopoisk === "connected";
  const fanartReady = kinopoiskReady && fanart.status === "connected" && fanartReachable;
  if (filling || importing) {
    return false;
  }
  if ((kind === "data" || kind === "all") && !kinopoiskReady) {
    return false;
  }
  if ((kind === "alternative" || kind === "all") && !fanartReady) {
    return false;
  }
  return true;
}

export async function runFillJob(
  kind: FillKind,
  input: {
    signal: AbortSignal;
    onStage: (stage: FillStage | null) => void;
    onView: (view: FillView) => void;
    onKinopoisk: (status: KinopoiskStatus) => void;
    onFanartInvalid: () => void;
  },
): Promise<{
  report: PosterProgress;
  result: FillResult;
  notice: string;
  tone: FillEvent["tone"];
}> {
  let report: PosterProgress = { total: 0, added: 0, skipped: 0, failed: 0 };
  let live: PosterProgress = { total: 0, added: 0, skipped: 0, failed: 0 };
  let stopped = "";
  const showView = (view: FillView) => {
    input.onView(view);
    live = {
      total: view.total,
      added: view.added,
      skipped: view.skipped,
      failed: view.failed,
    };
  };
  try {
    if (kind === "data" || kind === "all") {
      input.onStage("data");
      const data = await api.fillMissingMovieData((step) => {
        showView(viewOf(step));
      }, input.signal);
      report = addReports(report, data);
      live = report;
    }
    if ((kind === "alternative" || kind === "all") && !input.signal.aborted && !stopped) {
      input.onStage("alternative");
      const before = report;
      const posters = await api.fillMissingAlternativePosters((step) => {
        showView(
          kind === "all"
            ? {
                done: fillDone(before) + fillDone(step),
                total: before.total + step.total,
                added: before.added + step.added,
                skipped: before.skipped + step.skipped,
                failed: before.failed + step.failed,
              }
            : viewOf(step),
        );
      }, input.signal);
      report = addReports(report, posters);
      live = report;
    }
  } catch (caught) {
    if (input.signal.aborted) {
      report = live;
    } else {
      const code = caught instanceof ApiError ? caught.code : "io";
      if (code === "kinopoisk_key") {
        input.onKinopoisk("invalid");
      }
      if (code === "fanart_key") {
        input.onFanartInvalid();
      }
      stopped = messageFor(code);
    }
  }
  const result: FillResult = {
    kind,
    cancelled: input.signal.aborted,
    added: report.added,
    skipped: report.skipped,
    failed: report.failed,
    stopped,
    details: detailsOf(report, stopped),
  };
  return {
    report,
    result,
    notice: fillResultText(result),
    tone: fillResultTone(result),
  };
}
