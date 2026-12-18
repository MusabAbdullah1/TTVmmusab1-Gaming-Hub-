
"use client";

import { useCallback, useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { apiFetch } from "../../../lib/api-fetch";

const API_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";

type Period = "all" | "7d" | "30d" | "90d";
type Outcome =
  | "all"
  | "WIN"
  | "LOSS"
  | "DRAW"
  | "CANCELLED"
  | "INCOMPLETE";

type ParticipantStatus =
  | "ACTIVE"
  | "COMPLETED"
  | "WITHDRAWN"
  | "DISCONNECTED"
  | "CANCELLED";

type Participant = {
  displayName: string;
  participantType: string;
  status: string;
  score: number;
  placement: number | null;
};

type Match = {
  matchId: string;
  game: {
    id: string;
    key: string;
    name: string;
    imageUrl: string | null;
  };
  status: string;
  outcome: Exclude<Outcome, "all">;
  createdAt: string;
  endedAt: string | null;
  playerResult: {
    score: number;
    placement: number | null;
  } | null;
  participants: Participant[];
};

type HistoryResponse = {
  period: Period;
  order: "newest" | "oldest";
  outcome: Outcome;
  items: Match[];
  nextCursor: string | null;
  hasMore: boolean;
};

const outcomeOptions: {
  value: Outcome;
  key: "all" | "win" | "loss" | "draw" | "cancelled" | "incomplete";
}[] = [
  { value: "all", key: "all" },
  { value: "WIN", key: "win" },
  { value: "LOSS", key: "loss" },
  { value: "DRAW", key: "draw" },
  { value: "CANCELLED", key: "cancelled" },
  { value: "INCOMPLETE", key: "incomplete" },
];

const outcomeStyles: Record<Exclude<Outcome, "all">, string> = {
  WIN: "border-green-500/20 bg-green-500/10 text-green-300",
  LOSS: "border-red-500/20 bg-red-500/10 text-red-300",
  DRAW: "border-[#c6a66b]/20 bg-[#c6a66b]/10 text-[#d9bb83]",
  CANCELLED: "border-white/10 bg-white/[0.05] text-gray-400",
  INCOMPLETE: "border-orange-500/20 bg-orange-500/10 text-orange-300",
};

const outcomeLabels: Record<
  Exclude<Outcome, "all">,
  "win" | "loss" | "draw" | "cancelled" | "incomplete"
> = {
  WIN: "win",
  LOSS: "loss",
  DRAW: "draw",
  CANCELLED: "cancelled",
  INCOMPLETE: "incomplete",
};

function formatDate(value: string, locale: string) {
  return new Intl.DateTimeFormat(locale === "ar" ? "ar-SA" : "en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function formatNumber(value: number, locale: string) {
  return new Intl.NumberFormat(locale === "ar" ? "ar-SA" : "en-US").format(value);
}

export default function MatchHistory({ period }: { period: Period }) {
  const t = useTranslations("MatchHistory");
  const locale = useLocale();
  const [isOpen, setIsOpen] = useState(false);
  const [outcome, setOutcome] = useState<Outcome>("all");
  const [order, setOrder] = useState<"newest" | "oldest">("newest");
  const [items, setItems] = useState<Match[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [selectedMatch, setSelectedMatch] = useState<Match | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<
    "load" | "loadMore" | "generic" | "genericMore" | ""
  >("");

  const loadHistory = useCallback(async () => {
    setLoading(true);
    setError("");
    setItems([]);
    setNextCursor(null);
    setHasMore(false);

    try {
      const params = new URLSearchParams({
        period,
        outcome,
        order,
        limit: "20",
      });

      const response = await apiFetch(locale, 
        `${API_URL}/users/me/statistics/matches?${params.toString()}`,
        { credentials: "include" },
      );

      if (!response.ok) {
        throw new Error("MATCH_HISTORY_LOAD");
      }

      const result: HistoryResponse = await response.json();
      setItems(result.items);
      setNextCursor(result.nextCursor);
      setHasMore(result.hasMore);
    } catch (err) {
      setError(
        err instanceof Error && err.message === "MATCH_HISTORY_LOAD"
          ? "load"
          : "generic",
      );
    } finally {
      setLoading(false);
    }
  }, [period, outcome, order, locale]);

  const loadMore = async () => {
    if (!nextCursor || loadingMore) return;

    setLoadingMore(true);
    setError("");

    try {
      const params = new URLSearchParams({
        period,
        outcome,
        order,
        limit: "20",
        cursor: nextCursor,
      });

      const response = await apiFetch(locale, 
        `${API_URL}/users/me/statistics/matches?${params.toString()}`,
        { credentials: "include" },
      );

      if (!response.ok) {
        throw new Error("MATCH_HISTORY_LOAD_MORE");
      }

      const result: HistoryResponse = await response.json();
      setItems((current) => [...current, ...result.items]);
      setNextCursor(result.nextCursor);
      setHasMore(result.hasMore);
    } catch (err) {
      setError(
        err instanceof Error && err.message === "MATCH_HISTORY_LOAD_MORE"
          ? "loadMore"
          : "genericMore",
      );
    } finally {
      setLoadingMore(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      void loadHistory();
    }
  }, [isOpen, loadHistory]);

  useEffect(() => {
    if (!selectedMatch) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSelectedMatch(null);
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selectedMatch]);

  const getParticipantStatusLabel = (status: string) => {
    const statuses: ParticipantStatus[] = [
      "ACTIVE",
      "COMPLETED",
      "WITHDRAWN",
      "DISCONNECTED",
      "CANCELLED",
    ];

    if (statuses.includes(status as ParticipantStatus)) {
      return t(`participantStatus.${status}` as
        | "participantStatus.ACTIVE"
        | "participantStatus.COMPLETED"
        | "participantStatus.WITHDRAWN"
        | "participantStatus.DISCONNECTED"
        | "participantStatus.CANCELLED");
    }

    return status;
  };

  return (
    <section className="space-y-5">
      <button
        type="button"
        onClick={() => setIsOpen((current) => !current)}
        aria-expanded={isOpen}
        className="flex w-full items-center justify-between rounded-2xl border border-[#c6a66b]/20 bg-[#191a1d] p-5 text-right transition hover:border-[#c6a66b]/50"
      >
        <span>
          <span className="block font-semibold text-white">
            {t("title")}
          </span>
          <span className="mt-1 block text-sm text-gray-500">
            {t("description")}
          </span>
        </span>
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#c6a66b]/10 text-xl text-[#d9bb83]">
          {isOpen ? "\u2212" : "+"}
        </span>
      </button>

      {isOpen && (
        <div className="space-y-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <label className="flex items-center gap-2 text-sm text-gray-400">
              {t("filters.result")}
              <select
                value={outcome}
                onChange={(event) => setOutcome(event.target.value as Outcome)}
                className="rounded-xl border border-white/10 bg-[#191a1d] px-3 py-2 text-sm text-white outline-none focus:border-[#c6a66b]"
              >
                {outcomeOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {t(`outcomes.${option.key}`)}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex items-center gap-2 text-sm text-gray-400">
              {t("filters.order")}
              <select
                value={order}
                onChange={(event) =>
                  setOrder(event.target.value as "newest" | "oldest")
                }
                className="rounded-xl border border-white/10 bg-[#191a1d] px-3 py-2 text-sm text-white outline-none focus:border-[#c6a66b]"
              >
                <option value="newest">{t("filters.newest")}</option>
                <option value="oldest">{t("filters.oldest")}</option>
              </select>
            </label>
          </div>

          {error && (
            <div
              role="alert"
              className="flex flex-col gap-3 rounded-2xl border border-red-500/20 bg-red-500/[0.06] p-5 text-sm text-red-300 sm:flex-row sm:items-center sm:justify-between"
            >
              <span>{t(`errors.${error}`)}</span>
              <button
                type="button"
                onClick={() => void loadHistory()}
                className="rounded-lg border border-red-400/20 px-4 py-2 transition hover:bg-red-500/10"
              >
                {t("actions.retry")}
              </button>
            </div>
          )}

          {loading ? (
            <div className="grid gap-3 sm:grid-cols-2">
              {[0, 1, 2, 3].map((item) => (
                <div
                  key={item}
                  className="h-36 animate-pulse rounded-2xl border border-white/[0.05] bg-[#191a1d]"
                />
              ))}
            </div>
          ) : items.length === 0 && !error ? (
            <div className="rounded-2xl border border-dashed border-white/10 bg-[#191a1d]/60 px-6 py-12 text-center">
              <p className="font-semibold text-white">
                {t("empty.title")}
              </p>
              <p className="mt-2 text-sm text-gray-500">
                {t("empty.description")}
              </p>
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {items.map((match) => (
                <button
                  key={match.matchId}
                  type="button"
                  onClick={() => setSelectedMatch(match)}
                  className="rounded-2xl border border-white/[0.07] bg-[#191a1d] p-4 text-right transition hover:border-[#c6a66b]/40"
                >
                  <div className="flex items-start gap-3">
                    {match.game.imageUrl ? (
                      <img
                        src={match.game.imageUrl}
                        alt=""
                        className="h-14 w-14 shrink-0 rounded-xl border border-white/10 object-cover"
                      />
                    ) : (
                      <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/[0.03] text-xl text-[#c6a66b]">
                        {"\u25c8"}
                      </div>
                    )}

                    <div className="min-w-0 flex-1">
                      <h3 className="truncate font-semibold text-white">
                        {match.game.name}
                      </h3>
                      <p className="mt-1 text-xs text-gray-500">
                        {formatDate(match.createdAt, locale)}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-lg border px-2.5 py-1 text-xs ${outcomeStyles[match.outcome]}`}
                    >
                      {t(`outcomes.${outcomeLabels[match.outcome]}`)}
                    </span>
                  </div>

                  <div className="mt-4 flex items-center justify-between border-t border-white/[0.06] pt-3 text-sm">
                    <span className="text-gray-500">
                      {t("points")}
                    </span>
                    <span className="font-semibold text-[#d9bb83]">
                      {match.playerResult
                        ? formatNumber(match.playerResult.score, locale)
                        : "\u2014"}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          )}

          {hasMore && !loading && (
            <div className="text-center">
              <button
                type="button"
                onClick={() => void loadMore()}
                disabled={loadingMore}
                className="rounded-xl border border-[#c6a66b]/30 bg-[#c6a66b]/10 px-6 py-3 text-sm font-semibold text-[#d9bb83] transition hover:bg-[#c6a66b]/20 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {loadingMore
                  ? t("actions.loading")
                  : t("actions.loadMore")}
              </button>
            </div>
          )}
        </div>
      )}

      {selectedMatch && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={() => setSelectedMatch(null)}
          role="presentation"
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="match-details-title"
            className="max-h-[85vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-white/10 bg-[#151619] p-5 shadow-2xl sm:p-6"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2
                  id="match-details-title"
                  className="text-lg font-bold text-white"
                >
                  {t("details")}
                </h2>
                <p className="mt-1 text-sm text-gray-500">
                  {selectedMatch.game.name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedMatch(null)}
                aria-label={t("actions.close")}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/10 text-gray-400 transition hover:bg-white/5 hover:text-white"
              >
                {"\u2715"}
              </button>
            </div>

            <div className="mt-5 grid grid-cols-2 gap-3">
              <div className="rounded-xl border border-white/[0.06] bg-[#191a1d] p-4">
                <p className="text-xs text-gray-500">
                  {t("result")}
                </p>
                <p
                  className={`mt-2 inline-block rounded-lg border px-3 py-1 text-sm ${outcomeStyles[selectedMatch.outcome]}`}
                >
                  {t(`outcomes.${outcomeLabels[selectedMatch.outcome]}`)}
                </p>
              </div>
              <div className="rounded-xl border border-white/[0.06] bg-[#191a1d] p-4">
                <p className="text-xs text-gray-500">
                  {t("points")}
                </p>
                <p className="mt-2 text-xl font-bold text-[#d9bb83]">
                  {selectedMatch.playerResult
                    ? formatNumber(selectedMatch.playerResult.score, locale)
                    : "\u2014"}
                </p>
              </div>
              <div className="rounded-xl border border-white/[0.06] bg-[#191a1d] p-4">
                <p className="text-xs text-gray-500">
                  {t("placement")}
                </p>
                <p className="mt-2 text-lg font-semibold text-white">
                  {selectedMatch.playerResult?.placement ?? "\u2014"}
                </p>
              </div>
              <div className="rounded-xl border border-white/[0.06] bg-[#191a1d] p-4">
                <p className="text-xs text-gray-500">
                  {t("matchDate")}
                </p>
                <p className="mt-2 text-sm text-white">
                  {formatDate(selectedMatch.createdAt, locale)}
                </p>
              </div>
            </div>

            <div className="mt-6">
              <h3 className="mb-3 font-semibold text-white">
                {t("participants")}
              </h3>
              <div className="space-y-2">
                {selectedMatch.participants.map((participant, index) => (
                  <div
                    key={`${participant.displayName}-${index}`}
                    className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.06] bg-[#191a1d] p-3"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-white">
                        {participant.displayName}
                      </p>
                      <p className="mt-1 text-xs text-gray-500">
                        {participant.placement !== null
                          ? `${t("placement")} ${formatNumber(participant.placement, locale)}`
                          : getParticipantStatusLabel(participant.status)}
                      </p>
                    </div>
                    <span className="shrink-0 text-sm font-semibold text-[#d9bb83]">
                      {formatNumber(participant.score, locale)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </section>
        </div>
      )}
    </section>
  );
}
