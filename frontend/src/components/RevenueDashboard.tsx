
import { useState } from "react";

import {
  Wallet,
  TrendingUp,
  TrendingDown,
  Trophy,
  ChartNoAxesColumnIncreasing,
  CircleDollarSign,
  Info,
  LoaderCircle,
  Inbox,
} from "lucide-react";

import type {
  OpportunityStats,
  OpportunityCurrency,
} from "../types/opportunity";

import {
  OPPORTUNITY_STAGES,
} from "../types/opportunity";

import "./RevenueDashboard.css";

interface RevenueDashboardProps {
  stats: OpportunityStats | null;
  loading?: boolean;
}

function formatMoney(
  value: string | number,
  currency: string
): string {
  const amount = Number(value);

  if (!Number.isFinite(amount)) {
    return `${currency} —`;
  }

  return `${currency} ${amount.toLocaleString(
    "en-US",
    {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }
  )}`;
}

function safeAmount(
  value: string | number
): number {
  const amount = Number(value);

  return Number.isFinite(amount)
    ? Math.max(0, amount)
    : 0;
}

export default function RevenueDashboard({
  stats,
  loading = false,
}: RevenueDashboardProps) {
  const [
    selectedCurrency,
    setSelectedCurrency,
  ] = useState<OpportunityCurrency | "">("");

  const currencyStats =
    stats?.revenue_by_currency ?? [];

  const activeCurrency =
    currencyStats.some(
      (item) =>
        item.currency === selectedCurrency
    )
      ? selectedCurrency
      : currencyStats[0]?.currency ?? "";

  const selectedStats =
    currencyStats.find(
      (item) =>
        item.currency === activeCurrency
    );

  const pipelineValue =
    selectedStats?.total_pipeline_value ?? "0";

  const weightedValue =
    selectedStats?.weighted_pipeline_value ?? "0";

  const wonValue =
    selectedStats?.closed_won_value ?? "0";

  const lostValue =
    selectedStats?.closed_lost_value ?? "0";

  const metrics = [
    {
      label: "Open Pipeline",
      value: pipelineValue,
      description: "Total value of active deals",
      icon: Wallet,
      color: "#2563eb",
      background: "#eff6ff",
    },
    {
      label: "Weighted Forecast",
      value: weightedValue,
      description: "Probability-adjusted value",
      icon: TrendingUp,
      color: "#9333ea",
      background: "#faf5ff",
    },
    {
      label: "Closed-Won Value",
      value: wonValue,
      description: "Successfully won opportunities",
      icon: Trophy,
      color: "#16a34a",
      background: "#f0fdf4",
    },
    {
      label: "Closed-Lost Value",
      value: lostValue,
      description: "Value of unsuccessful deals",
      icon: TrendingDown,
      color: "#dc2626",
      background: "#fef2f2",
    },
  ];

  const maximumRevenue = Math.max(
    ...metrics.map(
      (metric) => safeAmount(metric.value)
    ),
    1
  );

  const stageData =
    OPPORTUNITY_STAGES.map((stage) => ({
      ...stage,
      count: stats?.[stage.value] ?? 0,
    }));

  const maximumStageCount = Math.max(
    ...stageData.map((stage) => stage.count),
    1
  );

  const totalClosed =
    (stats?.closed_won ?? 0) +
    (stats?.closed_lost ?? 0);

  const winRate = Math.min(
    100,
    Math.max(0, stats?.win_rate ?? 0)
  );

  const radius = 55;

  const circumference =
    2 * Math.PI * radius;

  const winLength =
    circumference * winRate / 100;

  const pipelineAmount =
    safeAmount(pipelineValue);

  const forecastRatio =
    pipelineAmount > 0
      ? Math.min(
          100,
          safeAmount(weightedValue) /
            pipelineAmount *
            100
        )
      : 0;

  if (loading && !stats) {
    return (
      <section className="rd-section">
        <div className="rd-loading">
          <LoaderCircle
            size={30}
            className="rd-spinner"
          />

          <p>
            Loading revenue intelligence...
          </p>
        </div>
      </section>
    );
  }

  if (!stats) {
    return (
      <section className="rd-section">
        <div className="rd-empty">
          <Info size={28} />

          <h3>Revenue data unavailable</h3>

          <p>
            Refresh the sales pipeline
            to retrieve financial statistics.
          </p>
        </div>
      </section>
    );
  }

  return (
    <section
      className="rd-section"
      aria-label="Revenue intelligence"
      aria-busy={loading}
    >
      <header className="rd-header">
        <div>
          <div className="rd-heading">
            <CircleDollarSign size={24} />

            <h2>Revenue Intelligence</h2>
          </div>

          <p>
            Commercial performance and
            probability-weighted forecasting.
          </p>
        </div>

        {currencyStats.length > 0 && (
          <div className="rd-currency-control">
            <label htmlFor="rd-currency">
              Reporting Currency
            </label>

            <select
              id="rd-currency"
              value={activeCurrency}
              disabled={loading}
             
onChange={(event) => {
  setSelectedCurrency(
    event.target.value as OpportunityCurrency
  );
}}
  
            >
              {currencyStats.map((item) => (
                <option
                  key={item.currency}
                  value={item.currency}
                >
                  {item.currency}
                </option>
              ))}
            </select>
          </div>
        )}
      </header>

      {loading && (
        <div
          className="rd-refreshing"
          role="status"
        >
          <LoaderCircle
            size={15}
            className="rd-spinner"
          />

          Updating revenue statistics...
        </div>
      )}

      {selectedStats ? (
        <>
          <div className="rd-metrics">
            {metrics.map((metric) => {
              const MetricIcon = metric.icon;

              return (
                <article
                  key={metric.label}
                  className="rd-metric"
                >
                  <div
                    className="rd-metric-icon"
                    style={{
                      color: metric.color,
                      background:
                        metric.background,
                    }}
                  >
                    <MetricIcon size={23} />
                  </div>

                  <span className="rd-metric-label">
                    {metric.label}
                  </span>

                  <strong
                    className="rd-metric-value"
                    style={{
                      color: metric.color,
                    }}
                  >
                    {formatMoney(
                      metric.value,
                      activeCurrency
                    )}
                  </strong>

                  <small>
                    {metric.description}
                  </small>
                </article>
              );
            })}
          </div>

          <div className="rd-charts">
            <article className="rd-panel">
              <h3>
                Revenue Breakdown
                {" — "}
                {activeCurrency}
              </h3>

              <p className="rd-panel-subtitle">
                Commercial value by outcome
                and forecast.
              </p>

              <div className="rd-revenue-bars">
                {metrics.map((metric) => {
                  const percentage =
                    safeAmount(metric.value) /
                    maximumRevenue *
                    100;

                  return (
                    <div
                      key={metric.label}
                      className="rd-bar-row"
                    >
                      <div className="rd-bar-label">
                        <span>
                          {metric.label}
                        </span>

                        <strong>
                          {formatMoney(
                            metric.value,
                            activeCurrency
                          )}
                        </strong>
                      </div>

                      <div
                        className="rd-bar-track"
                        aria-hidden="true"
                      >
                        <div
                          className="rd-bar-fill"
                          style={{
                            width:
                              `${percentage}%`,
                            background:
                              metric.color,
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="rd-note">
                <Info size={15} />

                <span>
                  Weighted forecast is part
                  of the open pipeline,
                  not additional revenue.
                </span>
              </div>
            </article>

            <article className="rd-panel">
              <h3>Forecast Coverage</h3>

              <p className="rd-panel-subtitle">
                Weighted forecast as a share
                of open pipeline value.
              </p>

              <div className="rd-coverage">
                <strong>
                  {pipelineAmount > 0
                    ? `${forecastRatio.toFixed(1)}%`
                    : "—"}
                </strong>

                <span>
                  {pipelineAmount > 0
                    ? "Probability-weighted coverage"
                    : "No open pipeline value"}
                </span>
              </div>

              <div className="rd-coverage-track">
                <div
                  style={{
                    width:
                      `${forecastRatio}%`,
                  }}
                />
              </div>

              <div className="rd-coverage-details">
                <div>
                  <span>Open pipeline</span>

                  <strong>
                    {formatMoney(
                      pipelineValue,
                      activeCurrency
                    )}
                  </strong>
                </div>

                <div>
                  <span>Weighted forecast</span>

                  <strong>
                    {formatMoney(
                      weightedValue,
                      activeCurrency
                    )}
                  </strong>
                </div>
              </div>

              <div className="rd-formula">
                Deal value × Sales probability
              </div>
            </article>
          </div>
        </>
      ) : (
        <div className="rd-empty">
          <Inbox size={32} />

          <h3>No financial data yet</h3>

          <p>
            Revenue forecasts will appear
            when opportunities are created.
          </p>
        </div>
      )}

      <div className="rd-charts">
        <article className="rd-panel">
          <div className="rd-panel-heading">
            <ChartNoAxesColumnIncreasing
              size={20}
            />

            <h3>Sales Stage Distribution</h3>
          </div>

          <p className="rd-panel-subtitle">
            All opportunities across
            all currencies.
          </p>

          <div className="rd-stage-chart">
            {stageData.map((stage) => (
              <div
                className="rd-stage-item"
                key={stage.value}
              >
                <div className="rd-stage-track">
                  <div
                    className="rd-stage-bar"
                    style={{
                      height:
                        `${
                          stage.count /
                          maximumStageCount *
                          100
                        }%`,
                      background: stage.color,
                    }}
                  >
                    {stage.count > 0 && (
                      <span>
                        {stage.count}
                      </span>
                    )}
                  </div>

                  {stage.count === 0 && (
                    <span className="rd-zero">
                      0
                    </span>
                  )}
                </div>

                <span className="rd-stage-label">
                  {stage.label}
                </span>
              </div>
            ))}
          </div>

          <div className="rd-chart-total">
            Total opportunities

            <strong>
              {stats.total_opportunities}
            </strong>
          </div>
        </article>

        <article className="rd-panel">
          <h3>Sales Win Rate</h3>

          <p className="rd-panel-subtitle">
            Won opportunities divided
            by all closed opportunities.
          </p>

          <div className="rd-win-layout">
            <svg
              className="rd-donut"
              viewBox="0 0 150 150"
              role="img"
              aria-label={
                totalClosed > 0
                  ? `Sales win rate ${winRate}%`
                  : "No closed opportunities"
              }
            >
              <circle
                cx="75"
                cy="75"
                r={radius}
                fill="none"
                stroke={
                  totalClosed > 0
                    ? "#fecaca"
                    : "#e2e8f0"
                }
                strokeWidth="16"
              />

              {totalClosed > 0 && (
                <circle
                  cx="75"
                  cy="75"
                  r={radius}
                  fill="none"
                  stroke="#16a34a"
                  strokeWidth="16"
                  strokeDasharray={
                    `${winLength} ${circumference}`
                  }
                  transform="rotate(-90 75 75)"
                />
              )}

              <text
                x="75"
                y="74"
                textAnchor="middle"
                className="rd-donut-value"
              >
                {totalClosed > 0
                  ? `${winRate}%`
                  : "—"}
              </text>

              <text
                x="75"
                y="92"
                textAnchor="middle"
                className="rd-donut-label"
              >
                Win Rate
              </text>
            </svg>

            <div className="rd-legend">
              <div>
                <span
                  className="rd-dot"
                  style={{
                    background: "#16a34a",
                  }}
                />

                <span>Closed Won</span>

                <strong>
                  {stats.closed_won}
                </strong>
              </div>

              <div>
                <span
                  className="rd-dot"
                  style={{
                    background: "#dc2626",
                  }}
                />

                <span>Closed Lost</span>

                <strong>
                  {stats.closed_lost}
                </strong>
              </div>

              <div>
                <span
                  className="rd-dot"
                  style={{
                    background: "#2563eb",
                  }}
                />

                <span>Open Deals</span>

                <strong>
                  {stats.open_opportunities}
                </strong>
              </div>

              <div className="rd-legend-total">
                <span>Total Closed</span>

                <strong>{totalClosed}</strong>
              </div>
            </div>
          </div>
        </article>
      </div>

      {currencyStats.length > 0 && (
        <article className="rd-panel rd-table-panel">
          <h3>Multi-Currency Revenue Summary</h3>

          <p className="rd-panel-subtitle">
            Financial values are reported
            separately for each currency.
          </p>

          <div className="rd-table-scroll">
            <table className="rd-table">
              <thead>
                <tr>
                  <th>Currency</th>
                  <th>Open Pipeline</th>
                  <th>Weighted Forecast</th>
                  <th>Closed Won</th>
                  <th>Closed Lost</th>
                </tr>
              </thead>

              <tbody>
                {currencyStats.map((item) => (
                  <tr key={item.currency}>
                    <td>
                      <span className="rd-currency-badge">
                        {item.currency}
                      </span>
                    </td>

                    <td>
                      {formatMoney(
                        item.total_pipeline_value,
                        item.currency
                      )}
                    </td>

                    <td className="rd-purple">
                      {formatMoney(
                        item.weighted_pipeline_value,
                        item.currency
                      )}
                    </td>

                    <td className="rd-green">
                      {formatMoney(
                        item.closed_won_value,
                        item.currency
                      )}
                    </td>

                    <td className="rd-red">
                      {formatMoney(
                        item.closed_lost_value,
                        item.currency
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </article>
      )}

      <div className="rd-disclaimer">
        <Info size={16} />

        <span>
          Forecasts are estimates based on
          sales-stage probabilities.
          Closed-won values represent won deals,
          not verified payments or recognized
          accounting revenue.
          No currency conversion is applied.
        </span>
      </div>
    </section>
  );
}
