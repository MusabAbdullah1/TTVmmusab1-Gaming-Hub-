"use client";

import { useCallback, useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { apiFetch } from "../../../lib/api-fetch";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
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

type ChartsResponse = {
  period: Period;
  gameId: string | null;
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

export default function StatisticsCharts({ period }: { period: Period }) {
  const t = useTranslations("StatisticsCharts");
  const locale = useLocale();
  const numberFormatter = new Intl.NumberFormat(locale === "ar" ? "ar-SA" : "en-US");
  const [isOpen, setIsOpen] = useState(false);
  const [data, setData] = useState<ChartsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<"" | "load" | "generic">("");

  const loadCharts = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const response = await apiFetch(locale, 
        `${API_URL}/users/me/statistics/charts?period=${period}`,
        { credentials: "include" },
      );

      if (!response.ok) {
        throw new Error("STATISTICS_CHARTS_LOAD");
      }

      const result: ChartsResponse = await response.json();
      setData(result);
    } catch (err) {
      setError(
        err instanceof Error && err.message === "STATISTICS_CHARTS_LOAD" ? "load" : "generic",
      );
    } finally {
      setLoading(false);
    }
  }, [period, locale]);

  useEffect(() => {
    if (isOpen) {
      void loadCharts();
    }
  }, [isOpen, loadCharts]);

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
        { name: t("outcomes.wins"), count: results.wins, fill: chartColors.wins },
        { name: t("outcomes.losses"), count: results.losses, fill: chartColors.losses },
        { name: t("outcomes.draws"), count: results.draws, fill: chartColors.draws },
      ]
    : [];

  return (
    <section className="space-y-5">
      <button
        type="button"
        onClick={() => setIsOpen((current) => !current)}
        aria-expanded={isOpen}
        className="flex w-full items-center justify-between rounded-2xl border border-[#c6a66b]/20 bg-[#191a1d] p-5 text-start transition hover:border-[#c6a66b]/50"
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
          {loading && !data && (
            <div className="grid gap-4 lg:grid-cols-2">
              {[0, 1].map((item) => (
                <div
                  key={item}
                  className="h-72 animate-pulse rounded-2xl border border-white/[0.05] bg-[#191a1d]"
                />
              ))}
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="flex flex-col gap-3 rounded-2xl border border-red-500/20 bg-red-500/[0.06] p-5 text-sm text-red-300 sm:flex-row sm:items-center sm:justify-between"
            >
              <span>{t(`errors.${error}`)}</span>
              <button
                type="button"
                onClick={() => void loadCharts()}
                className="rounded-lg border border-red-400/20 px-4 py-2 transition hover:bg-red-500/10"
              >
                {t("actions.retry")}
              </button>
            </div>
          )}

          {loading && data && (
            <p className="text-xs text-gray-500">{t("actions.refreshing")}</p>
          )}

          {data && !hasResults && !loading && (
            <div className="rounded-2xl border border-dashed border-white/10 bg-[#191a1d]/60 px-6 py-12 text-center">
              <p className="font-semibold text-white">
                {t("empty.title")}
              </p>
              <p className="mt-2 text-sm text-gray-500">
                {t("empty.description")}
              </p>
            </div>
          )}

          {data && hasResults && (
            <div className="grid gap-4 lg:grid-cols-2">
              <article className="rounded-2xl border border-white/[0.07] bg-[#191a1d] p-5">
                <h3 className="font-semibold text-white">
                  {t("charts.resultsDistribution")}
                </h3>
                <p className="mt-1 text-xs text-gray-500">
                  {t("charts.distributionDescription")}
                </p>
                <div className="mt-4 h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={pieData}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={65}
                        outerRadius={95}
                        paddingAngle={3}
                      >
                        {pieData.map((entry) => (
                          <Cell key={entry.name} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip
                        contentStyle={tooltipStyle}
                        formatter={(value) => [numberFormatter.format(Number(value)), t("charts.matches")]}
                      />
                      <Legend
                        verticalAlign="bottom"
                        formatter={(value) => (
                          <span className="text-xs text-gray-300">{value}</span>
                        )}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              </article>

              <article className="rounded-2xl border border-white/[0.07] bg-[#191a1d] p-5">
                <h3 className="font-semibold text-white">
                  {t("charts.resultsComparison")}
                </h3>
                <p className="mt-1 text-xs text-gray-500">
                  {t("charts.comparisonDescription")}
                </p>
                <div className="mt-4 h-64">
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
                        formatter={(value) => [numberFormatter.format(Number(value)), t("charts.matches")]}
                      />
                      <Bar dataKey="count" name={t("charts.matches")} radius={[7, 7, 0, 0]}>
                        {barData.map((entry) => (
                          <Cell key={entry.name} fill={entry.fill} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </article>

              <article className="rounded-2xl border border-white/[0.07] bg-[#191a1d] p-5 lg:col-span-2">
                <h3 className="font-semibold text-white">
                  {t("charts.winRateTimeline")}
                </h3>
                <p className="mt-1 text-xs text-gray-500">
                  {t("charts.timelineDescription")}
                </p>
                {data.winRateTimeline.length > 0 ? (
                  <div className="mt-4 h-72">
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
                          label={{
                            value: t("charts.matchNumber"),
                            position: "insideBottom",
                            offset: -2,
                            fill: "#9ca3af",
                            fontSize: 11,
                          }}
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
                          formatter={(value) => [`${numberFormatter.format(Number(value))}%`, t("charts.winRate")]}
                          labelFormatter={(value) => `${t("charts.match")} ${numberFormatter.format(Number(value))}`}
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
                  <p className="py-12 text-center text-sm text-gray-500">
                    {t("empty.timeline")}
                  </p>
                )}
              </article>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
