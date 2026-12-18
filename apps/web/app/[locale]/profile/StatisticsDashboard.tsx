"use client";

import { useCallback, useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { apiFetch } from "../../../lib/api-fetch";
import StatisticsCharts from "./StatisticsCharts";
import MatchHistory from "./MatchHistory";
import GameStatistics from "./GameStatistics";
import type { ProfileEditorUser } from "./profile-editor";

const API_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";

type Period = "all" | "7d" | "30d" | "90d";

type StatisticsSummary = {
  totalMatches: number;
  wins: number;
  losses: number;
  draws: number;
  winRate: number;
  currentPointsBalance: number;
};

type GameStatisticsItem = {
  game: {
    id: string;
    key: string;
    name: string;
    imageUrl: string | null;
  };
  totalMatches: number;
  wins: number;
  losses: number;
  draws: number;
  bestScore: number | null;
  winRate: number;
};

type SummaryResponse = {
  period: Period;
  summary: StatisticsSummary;
};

type GamesResponse = {
  period: Period;
  games: GameStatisticsItem[];
};

const periodOptions: Period[] = ["all", "7d", "30d", "90d"];

function formatNumber(value: number, locale: string) {
  return new Intl.NumberFormat(locale === "ar" ? "ar-SA" : "en-US").format(value);
}

function StatCard({
  label,
  value,
  detail,
}: {
  label: string;
  value: string;
  detail?: string;
}) {
  return (
    <div className="rounded-2xl border border-white/[0.07] bg-[#191a1d] p-5">
      <p className="text-sm text-gray-400">{label}</p>
      <p className="mt-3 text-3xl font-bold tracking-tight text-white">
        {value}
      </p>
      {detail && <p className="mt-2 text-xs text-gray-500">{detail}</p>}
    </div>
  );
}

export default function StatisticsDashboard({ user }: { user: ProfileEditorUser | null }) {
  const t = useTranslations("StatisticsDashboard");
  const locale = useLocale();
  const [period, setPeriod] = useState<Period>("all");
  const [summary, setSummary] = useState<StatisticsSummary | null>(null);
  const [games, setGames] = useState<GameStatisticsItem[]>([]);
  const [summaryLoading, setSummaryLoading] = useState(true);
  const [gamesLoading, setGamesLoading] = useState(false);
  const [error, setError] = useState<"" | "summary" | "games" | "generic">("");
  const [selectedGameId, setSelectedGameId] = useState<string | null>(null);

  const loadStatistics = useCallback(async (selectedPeriod: Period) => {
    setSummaryLoading(true);
    setGamesLoading(false);
    setError("");
    setSummary(null);
    setGames([]);

    try {
      const summaryResponse = await apiFetch(locale, 
        `${API_URL}/users/me/statistics/summary?period=${selectedPeriod}`,
        { credentials: "include" },
      );

      if (!summaryResponse.ok) {
        throw new Error("STATISTICS_SUMMARY_LOAD");
      }

      const summaryData: SummaryResponse = await summaryResponse.json();
      setSummary(summaryData.summary);
      setSummaryLoading(false);

      setGamesLoading(true);

      const gamesResponse = await apiFetch(locale, 
        `${API_URL}/users/me/statistics/games?period=${selectedPeriod}`,
        { credentials: "include" },
      );

      if (!gamesResponse.ok) {
        throw new Error("STATISTICS_SUMMARY_LOAD");
      }

      const gamesData: GamesResponse = await gamesResponse.json();
      setGames(gamesData.games);
    } catch (err) {
      const message = err instanceof Error ? err.message : "";
      if (message === "STATISTICS_SUMMARY_LOAD") {
        setError("summary");
      } else if (message === "STATISTICS_GAMES_LOAD") {
        setError("games");
      } else {
        setError("generic");
      }
    } finally {
      setSummaryLoading(false);
      setGamesLoading(false);
    }
  }, [locale]);

  useEffect(() => {
    void loadStatistics(period);
  }, [period, loadStatistics]);

  return (
    <section className="space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm text-[#c6a66b]">{t("header.eyebrow")}</p>
          <h1 className="mt-2 text-3xl font-bold text-white">{t("header.title")}</h1>
          <p className="mt-2 text-sm text-gray-400">{t("header.description")}</p>
        </div>

        <select
          value={period}
          onChange={(event) => setPeriod(event.target.value as Period)}
          aria-label={t("header.periodLabel")}
          className="min-w-40 rounded-xl border border-white/10 bg-[#191a1d] px-4 py-3 text-sm text-white outline-none transition focus:border-[#c6a66b]"
        >
          {periodOptions.map((option) => (<option key={option} value={option}>{t(`periods.${option}`)}</option>))}
        </select>
      </div>

      {error && (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-2xl border border-red-500/20 bg-red-500/[0.06] p-5 text-sm text-red-300 sm:flex-row sm:items-center sm:justify-between"
        >
          <span>{t(`errors.${error}`)}</span>
          <button
            type="button"
            onClick={() => void loadStatistics(period)}
            className="rounded-lg border border-red-400/20 px-4 py-2 transition hover:bg-red-500/10"
          >{t("header.retry")}</button>
        </div>
      )}

      <div>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-white">{t("summary.title")}</h2>
          {summaryLoading && (<span className="text-xs text-gray-500">{t("summary.loading")}</span>
          )}
        </div>

        {summaryLoading && !summary ? (
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, index) => (
              <div
                key={index}
                className="h-32 animate-pulse rounded-2xl border border-white/[0.05] bg-[#191a1d]"
              />
            ))}
          </div>
        ) : summary ? (
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
            <StatCard
              label={t("summary.totalMatches")}
              value={formatNumber(summary.totalMatches, locale)}
              detail={t("summary.completedMatches")}
            />
            <StatCard
              label={t("summary.wins")}
              value={formatNumber(summary.wins, locale)}
              detail={t("summary.firstPlace")}
            />
            <StatCard
              label={t("summary.winRate")}
              value={`${summary.winRate}%`}
              detail={t("summary.completedMatches")}
            />
            <StatCard
              label={t("summary.losses")}
              value={formatNumber(summary.losses, locale)}
            />
            <StatCard
              label={t("summary.draws")}
              value={formatNumber(summary.draws, locale)}
            />
            <StatCard
              label={t("summary.pointsBalance")}
              value={formatNumber(summary.currentPointsBalance, locale)}
              detail={t("summary.currentBalance")}
            />
          </div>
        ) : null}
      </div>

      <div>
        <div className="mb-4 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-white">{t("games.title")}</h2>
            <p className="mt-1 text-xs text-gray-500">
              {t("games.description")}</p>
          </div>
          {gamesLoading && (
            <span className="text-xs text-gray-500">{t("games.loading")}</span>
          )}
        </div>

        {gamesLoading && games.length === 0 ? (
          <div className="grid gap-4 sm:grid-cols-2">
            {[0, 1].map((item) => (
              <div
                key={item}
                className="h-44 animate-pulse rounded-2xl border border-white/[0.05] bg-[#191a1d]"
              />
            ))}
          </div>
        ) : games.length === 0 && !gamesLoading ? (
          <div className="rounded-2xl border border-dashed border-white/10 bg-[#191a1d]/60 px-6 py-14 text-center">
            <div className="text-3xl text-[#c6a66b]"></div>
            <h3 className="mt-4 font-semibold text-white">
              {t("games.emptyTitle")}</h3>
            <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-gray-500">
              {t("games.emptyDescription")}</p>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {games.map((item) => (
              <article
                key={item.game.id}
                className="overflow-hidden rounded-2xl border border-white/[0.07] bg-[#191a1d] transition hover:border-[#c6a66b]/30"
              >
                <div className="flex gap-4 p-5">
                  {item.game.imageUrl ? (
                    <img
                      src={item.game.imageUrl}
                      alt=""
                      className="h-20 w-20 shrink-0 rounded-xl border border-white/10 object-cover"
                    />
                  ) : (
                    <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/[0.03] text-2xl text-[#c6a66b]">
                      ??
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <h3 className="truncate text-lg font-semibold text-white">
                      {item.game.name}
                    </h3>
                    <p className="mt-1 text-sm text-gray-400">
                      {formatNumber(item.totalMatches, locale)} {t("gameCard.matches")}</p>
                    <p className="mt-3 text-sm text-[#d9bb83]">
                      {t("gameCard.winRate")} {formatNumber(item.winRate, locale)}%
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-3 border-t border-white/[0.06]">
                  <div className="p-3 text-center">
                    <p className="text-lg font-semibold text-white">
                      {formatNumber(item.wins, locale)}
                    </p>
                    <p className="mt-1 text-xs text-gray-500">{t("gameCard.wins")}</p>
                  </div>
                  <div className="border-x border-white/[0.06] p-3 text-center">
                    <p className="text-lg font-semibold text-white">
                      {formatNumber(item.losses, locale)}
                    </p>
                    <p className="mt-1 text-xs text-gray-500">{t("gameCard.losses")}</p>
                  </div>
                  <div className="p-3 text-center">
                    <p className="text-lg font-semibold text-white">
                      {formatNumber(item.draws, locale)}
                    </p>
                    <p className="mt-1 text-xs text-gray-500">{t("gameCard.draws")}</p>
                  </div>
                </div>

                {item.bestScore !== null && (
                  <div className="border-t border-white/[0.06] px-5 py-3 text-sm text-gray-400">
                    {t("gameCard.bestScore")}{" "}<span className="font-semibold text-[#d9bb83]">
                      {formatNumber(item.bestScore, locale)}
                    </span>
                  </div>
                )}

                <div className="border-t border-white/[0.06] p-4">
                  <button
                    type="button"
                    onClick={() => setSelectedGameId(item.game.id)}
                    className="w-full rounded-xl border border-[#c6a66b]/30 bg-[#c6a66b]/[0.08] px-4 py-3 text-sm font-semibold text-[#d9bb83] transition hover:border-[#c6a66b]/60 hover:bg-[#c6a66b]/[0.14]"
                  >
                    {t("gameCard.details")}</button>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
      <StatisticsCharts period={period} />
      <MatchHistory period={period} />

      {selectedGameId && (
        <GameStatistics
          gameId={selectedGameId}
          period={period}
          onClose={() => setSelectedGameId(null)}
        />
      )}
    </section>
  );
}




