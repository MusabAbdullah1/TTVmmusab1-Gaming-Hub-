"use client";

import { useCallback, useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { apiFetch } from "../../../lib/api-fetch";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

const API_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";

type Period = "all" | "7d" | "30d" | "90d";

type GameDetailsResponse = {
  period: Period;
  game: {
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
  } | null;
  resultsChart: {
    wins: number;
    losses: number;
    draws: number;
  };
  winRateTimeline: {
    matchNumber: number;
    winRate: number;
    endedAt: string;
  }[];
  recentMatches: {
    matchId: string;
    outcome: "WIN" | "LOSS" | "DRAW";
    score: number;
    placement: number;
    endedAt: string | null;
  }[];
};

const chartColors = {
  wins: "#70b88a",
  losses: "#d97878",
  draws: "#c6a66b",
};

const tooltipStyle = {
  backgroundColor: "#202124",
  border: "1px solid rgba(255,255,255,0.1)",
  borderRadius: "12px",
  color: "#fff",
};

function formatNumber(value: number, locale: string) {
  return new Intl.NumberFormat(locale === "ar" ? "ar-SA" : "en-US").format(value);
}

function formatDate(value: string | null, locale: string) {
  if (!value) return "—";

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";

  return new Intl.DateTimeFormat(locale === "ar" ? "ar-SA" : "en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

const outcomeLabels = {
  WIN: "win",
  LOSS: "loss",
  DRAW: "draw",
} as const;

const outcomeColors = {
  WIN: "text-[#70b88a] bg-[#70b88a]/10",
  LOSS: "text-[#d97878] bg-[#d97878]/10",
  DRAW: "text-[#c6a66b] bg-[#c6a66b]/10",
};

function DetailCard({
  label,
  value,
}: {
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-xl border border-white/[0.07] bg-[#191a1d] p-4">
      <p className="text-xs text-gray-500">{label}</p>
      <p className="mt-2 text-2xl font-bold text-white">{value}</p>
    </div>
  );
}

export default function GameStatistics({
  gameId,
  period,
  onClose,
}: {
  gameId: string;
  period: Period;
  onClose: () => void;
}) {
  const t = useTranslations("GameStatistics");
  const locale = useLocale();
  const [data, setData] = useState<GameDetailsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<"load" | "generic" | "">("");

  const loadDetails = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const response = await apiFetch(locale, 
        `${API_URL}/users/me/statistics/games/${encodeURIComponent(gameId)}?period=${period}`,
        { credentials: "include" },
      );

      if (!response.ok) {
        throw new Error("GAME_STATISTICS_LOAD");
      }

      const result: GameDetailsResponse = await response.json();
      setData(result);
    } catch (err) {
      setError(
        err instanceof Error && err.message === "GAME_STATISTICS_LOAD"
          ? "load"
          : "generic",
      );
    } finally {
      setLoading(false);
    }
  }, [gameId, period, locale]);

  useEffect(() => {
    void loadDetails();
  }, [loadDetails]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const game = data?.game;
  const results = data?.resultsChart;

  const hasResults = Boolean(
    results && results.wins + results.losses + results.draws > 0,
  );

  const pieData = results
    ? [
        { name: t("outcomes.win"), value: results.wins, color: chartColors.wins },
        { name: t("outcomes.loss"), value: results.losses, color: chartColors.losses },
        { name: t("outcomes.draw"), value: results.draws, color: chartColors.draws },
      ]
    : [];

  const barData = results
    ? [
        { name: t("outcomes.win"), count: results.wins, fill: chartColors.wins },
        { name: t("outcomes.loss"), count: results.losses, fill: chartColors.losses },
        { name: t("outcomes.draw"), count: results.draws, fill: chartColors.draws },
      ]
    : [];

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/75 p-3 backdrop-blur-sm sm:p-6"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="game-statistics-title"
        className="max-h-[92vh] w-full max-w-5xl overflow-y-auto rounded-2xl border border-white/10 bg-[#111214] shadow-2xl"
      >
        <header className="sticky top-0 z-10 flex items-center justify-between gap-4 border-b border-white/[0.07] bg-[#111214]/95 p-5 backdrop-blur">
          <div className="flex min-w-0 items-center gap-3">
            {game?.game.imageUrl && (
              <img
                src={game.game.imageUrl}
                alt=""
                className="h-12 w-12 shrink-0 rounded-xl border border-white/10 object-cover"
              />
            )}
            <div className="min-w-0">
              <h2
                id="game-statistics-title"
                className="truncate text-lg font-bold text-white"
              >
                {game?.game.name ?? t("title")}
              </h2>
              <p className="mt-1 text-xs text-gray-500">
                {t("description")}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={t("actions.close")}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/10 text-xl text-gray-400 transition hover:border-[#c6a66b]/40 hover:text-white"
          >
            ×
          </button>
        </header>

        <div className="space-y-6 p-5 sm:p-6">
          {loading && !data && (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {[0, 1, 2, 3].map((item) => (
                <div
                  key={item}
                  className="h-24 animate-pulse rounded-xl bg-[#191a1d]"
                />
              ))}
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="flex flex-col gap-3 rounded-xl border border-red-500/20 bg-red-500/[0.06] p-5 text-sm text-red-300 sm:flex-row sm:items-center sm:justify-between"
            >
              <span>{t(`errors.${error}`)}</span>
              <button
                type="button"
                onClick={() => void loadDetails()}
                className="rounded-lg border border-red-400/20 px-4 py-2 hover:bg-red-500/10"
              >
                {t("actions.retry")}
              </button>
            </div>
          )}

          {loading && data && (
            <p className="text-xs text-gray-500">{t("actions.refreshing")}</p>
          )}

          {data && !game && !loading && (
            <div className="rounded-xl border border-dashed border-white/10 bg-[#191a1d]/60 px-5 py-12 text-center">
              <p className="font-semibold text-white">
                {t("empty.noStatistics")}
              </p>
            </div>
          )}

          {game && (
            <>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <DetailCard
                  label={t("stats.totalMatches")}
                  value={formatNumber(game.totalMatches, locale)}
                />
                <DetailCard
                  label={t("stats.wins")}
                  value={formatNumber(game.wins, locale)}
                />
                <DetailCard
                  label={t("stats.winRate")}
                  value={`${game.winRate}%`}
                />
                <DetailCard
                  label={t("stats.bestScore")}
                  value={
                    game.bestScore === null
                      ? "—"
                      : formatNumber(game.bestScore, locale)
                  }
                />
              </div>

              {hasResults && (
                <div className="grid gap-4 lg:grid-cols-2">
                  <article className="rounded-2xl border border-white/[0.07] bg-[#191a1d] p-5">
                    <h3 className="font-semibold text-white">
                      {t("charts.resultsDistribution")}
                    </h3>
                    <div className="mt-4 h-60">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={pieData}
                            dataKey="value"
                            nameKey="name"
                            cx="50%"
                            cy="50%"
                            innerRadius={60}
                            outerRadius={88}
                            paddingAngle={3}
                          >
                            {pieData.map((entry) => (
                              <Cell key={entry.name} fill={entry.color} />
                            ))}
                          </Pie>
                          <Tooltip
                            contentStyle={tooltipStyle}
                            formatter={(value) => [value, t("charts.matches")]}
                          />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                    <div className="flex flex-wrap justify-center gap-4 text-xs">
                      <span className="text-[#70b88a]">● {t("outcomes.win")} {formatNumber(results?.wins ?? 0, locale)}</span>
                      <span className="text-[#d97878]">● {t("outcomes.loss")} {formatNumber(results?.losses ?? 0, locale)}</span>
                      <span className="text-[#c6a66b]">● {t("outcomes.draw")} {formatNumber(results?.draws ?? 0, locale)}</span>
                    </div>
                  </article>

                  <article className="rounded-2xl border border-white/[0.07] bg-[#191a1d] p-5">
                    <h3 className="font-semibold text-white">
                      {t("charts.resultsComparison")}
                    </h3>
                    <div className="mt-4 h-60">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={barData}
                          margin={{ top: 12, right: 8, left: -18, bottom: 4 }}
                        >
                          <CartesianGrid
                            stroke="rgba(255,255,255,0.07)"
                            vertical={false}
                          />
                          <XAxis
                            dataKey="name"
                            tick={{ fill: "#9ca3af", fontSize: 12 }}
                            axisLine={false}
                            tickLine={false}
                          />
                          <YAxis
                            allowDecimals={false}
                            tick={{ fill: "#9ca3af", fontSize: 12 }}
                            axisLine={false}
                            tickLine={false}
                          />
                          <Tooltip
                            contentStyle={tooltipStyle}
                            formatter={(value) => [value, t("charts.matches")]}
                          />
                          <Bar dataKey="count" radius={[7, 7, 0, 0]}>
                            {barData.map((entry) => (
                              <Cell key={entry.name} fill={entry.fill} />
                            ))}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </article>
                </div>
              )}

              <article className="rounded-2xl border border-white/[0.07] bg-[#191a1d] p-5">
                <h3 className="font-semibold text-white">
                  {t("charts.winRateTimeline")}
                </h3>
                <p className="mt-1 text-xs text-gray-500">
                  {t("charts.timelineDescription")}
                </p>

                {data.winRateTimeline.length > 0 ? (
                  <div className="mt-4 h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart
                        data={data.winRateTimeline}
                        margin={{ top: 12, right: 12, left: -12, bottom: 4 }}
                      >
                        <CartesianGrid
                          stroke="rgba(255,255,255,0.07)"
                          vertical={false}
                        />
                        <XAxis
                          dataKey="matchNumber"
                          tick={{ fill: "#9ca3af", fontSize: 12 }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <YAxis
                          domain={[0, 100]}
                          tickFormatter={(value) => `${value}%`}
                          tick={{ fill: "#9ca3af", fontSize: 12 }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <Tooltip
                          contentStyle={tooltipStyle}
                          formatter={(value) => [`${value}%`, t("charts.winRate")]}
                          labelFormatter={(value) => `${t("charts.matchNumber")} ${formatNumber(Number(value), locale)}`}
                        />
                        <Line
                          type="monotone"
                          dataKey="winRate"
                          name={t("charts.winRate")}
                          stroke="#c6a66b"
                          strokeWidth={3}
                          dot={false}
                          activeDot={{ r: 5, fill: "#d9bb83" }}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <p className="py-10 text-center text-sm text-gray-500">
                    {t("empty.noTimeline")}
                  </p>
                )}
              </article>

              <article className="rounded-2xl border border-white/[0.07] bg-[#191a1d] p-5">
                <div className="mb-4 flex items-center justify-between gap-3">
                  <h3 className="font-semibold text-white">
                    {t("recentMatches.title")}
                  </h3>
                  <span className="text-xs text-gray-500">
                    {formatNumber(data.recentMatches.length, locale)} {t("recentMatches.countLabel")}
                  </span>
                </div>

                {data.recentMatches.length > 0 ? (
                  <div className="space-y-3">
                    {data.recentMatches.map((match) => (
                      <div
                        key={match.matchId}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.05] bg-[#111214] p-4"
                      >
                        <div>
                          <span
                            className={`inline-flex rounded-lg px-3 py-1 text-xs font-semibold ${outcomeColors[match.outcome]}`}
                          >
                            {t(`outcomes.${outcomeLabels[match.outcome]}`)}
                          </span>
                          <p className="mt-2 text-xs text-gray-500">
                            {formatDate(match.endedAt, locale)}
                          </p>
                        </div>

                        <div className="flex gap-5 text-start">
                          <div>
                            <p className="text-xs text-gray-500">{t("recentMatches.result")}</p>
                            <p className="mt-1 font-semibold text-white">
                              {formatNumber(match.score, locale)}
                            </p>
                          </div>
                          <div>
                            <p className="text-xs text-gray-500">{t("recentMatches.placement")}</p>
                            <p className="mt-1 font-semibold text-[#d9bb83]">
                              {formatNumber(match.placement, locale)}
                            </p>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="py-8 text-center text-sm text-gray-500">
                    {t("empty.noRecentMatches")}
                  </p>
                )}
              </article>
            </>
          )}
        </div>
      </section>
    </div>
  );
}
