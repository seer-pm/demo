import { useChartData } from "@/hooks/chart/useChartData";
import { type ChartData, buildChartData } from "@/hooks/chart/utils";
import { useTheme } from "@/hooks/useTheme";
import { formatDate } from "@/lib/date";
import { ExportIcon } from "@/lib/icons";
import { downloadCsv } from "@/lib/utils";
import { Market, MarketTypes, fetchChartData, getMarketType } from "@seer-pm/sdk";
import { INVALID_RESULT_OUTCOME_TEXT } from "@seer-pm/sdk";
import { ChartTip } from "@seer-pm/ui-kit";
import { useMutation } from "@tanstack/react-query";
import clsx from "clsx";
import { differenceInDays, format } from "date-fns";
import { LineSeries, LineStyle, UTCTimestamp, createChart } from "lightweight-charts";
import { useEffect, useMemo, useRef, useState } from "react";
import slug from "slug";
import { PillTabs } from "../../PillTabs";
import DateRangePicker from "../../Portfolio/DateRangePicker";
import { Spinner } from "../../Spinner";
import Tooltip from "../../Tooltip";
import Legend from "./Legend";
import { formatChartValue } from "./format";

export interface IOutcomeData {
  outcome: {
    name: string;
    color: string;
  };
  data: Array<{ time: UTCTimestamp; value: number }>;
}

export const CHART_COLORS = [
  "#f58231",
  "#4363d8",
  "#3cb44b",
  "#e6194B",
  "#42d4f4",
  "#fabed4",
  "#469990",
  "#dcbeff",
  "#9A6324",
  "#ffe119",
  "#FF6F61",
  "#6B7280",
  "#FBBF24",
  "#34D399",
  "#3B82F6",
  "#EC4899",
  "#F97316",
  "#22D3EE",
  "#84CC16",
  "#A855F7",
  "#EF4444",
  "#10B981",
  "#6366F1",
  "#F59E0B",
  "#06B6D4",
  "#8B5CF6",
  "#D97706",
  "#14B8A6",
  "#7C3AED",
  "#F87171",
  "#4ADE80",
  "#2563EB",
  "#FBBF24",
  "#0EA5E9",
  "#A78BFA",
  "#EF6C00",
  "#2DD4BF",
  "#7E22CE",
  "#DC2626",
  "#22C55E",
  "#1D4ED8",
  "#EAB308",
  "#0891B2",
  "#9333EA",
  "#C2410C",
  "#14B8A6",
  "#6D28D9",
  "#B91C1C",
  "#16A34A",
  "#1E40AF",
  "#D97706",
  "#0E7490",
  "#7C3AED",
  "#991B1B",
  "#15803D",
  "#1E3A8A",
  "#B45309",
  "#0E7490",
  "#6B21A8",
  "#7F1D1D",
  "#047857",
];

/** The design's chart colours from the current theme; the canvas cannot read CSS variables itself */
function readChartPalette() {
  if (typeof document === "undefined") {
    return { series: [] as string[], grid: "#E6E6EB", axis: "#5C5C66", cross: "#5C5C66", font: "sans-serif" };
  }
  const css = getComputedStyle(document.documentElement);
  const v = (name: string) => css.getPropertyValue(name).trim();
  return {
    series: [1, 2, 3, 4, 5, 6].map((i) => v(`--chart-${i}`)),
    grid: v("--chart-grid"),
    axis: v("--chart-axis"),
    cross: v("--text-2"),
    font: v("--font-sans") || "sans-serif",
  };
}

type ChartPalette = ReturnType<typeof readChartPalette>;

const CHART_OPTION_PERIODS = {
  "1D": {
    dayCount: 1,
    interval: 60 * 5,
  },
  "1W": {
    dayCount: 7,
    interval: 60 * 30,
  },
  "1M": {
    dayCount: 30,
    interval: 60 * 60 * 3,
  },
  All: { dayCount: 365 * 10, interval: 60 * 30 },
};

type ChartOptionPeriod = keyof typeof CHART_OPTION_PERIODS;

function getSeries(market: Market, chartData: ChartData["chartData"]) {
  if (market.type === "Futarchy") {
    return chartData
      .map((x, index) => {
        return {
          ...x,
          data: x.data,
          originalIndex: index,
        };
      })
      .sort((a, b) => b.data[b.data.length - 1][1] - a.data[a.data.length - 1][1]);
  }

  if (getMarketType(market) === MarketTypes.SCALAR) {
    return chartData;
  }

  return chartData
    .filter((x) => x.name !== INVALID_RESULT_OUTCOME_TEXT)
    .sort((a, b) => b.data[b.data.length - 1][1] - a.data[a.data.length - 1][1]);
}

/**
 * Outcome names in the order that gives them their colours: by latest price. It does not depend on the range
 * on screen, so an outcome keeps its colour across ranges and in the seats chart.
 */
export function useOutcomeColorOrder(market: Market): string[] {
  const { dayCount, interval } = CHART_OPTION_PERIODS.All;
  const { data } = useChartData(market, dayCount, interval, undefined);
  return useMemo(() => getSeries(market, data?.chartData ?? []).map((s) => s.name), [market, data]);
}

function getFilteredSeries(market: Market, chartData: ChartData["chartData"]) {
  const rawSeries = getSeries(market, chartData);
  if (!rawSeries.length) return rawSeries;

  let validStartIndex = 0;
  const dataLength = rawSeries[0].data.length;

  for (let i = 0; i < dataLength; i++) {
    const hasExtreme = rawSeries.some((series) => {
      const value = series.data[i][1];
      return value > 99.9 || value < 0.1;
    });

    if (!hasExtreme && i > 0) {
      validStartIndex = i;
      break;
    }
  }
  if (validStartIndex > 0) {
    return rawSeries.map((series) => ({
      ...series,
      data: series.data.slice(validStartIndex),
    }));
  }

  return rawSeries;
}

function filterSeriesByOutcome(market: Market, series: ChartData["chartData"], outcomeIndex: number | undefined) {
  if (outcomeIndex === undefined) return series;
  const name = market.outcomes[outcomeIndex];
  return series.filter((s) => s.name === name);
}

async function fetchDailyChartHistory(market: Market) {
  const poolHourDataSets = await fetchChartData(market);
  return await buildChartData(market, poolHourDataSets!, 365 * 10, 60 * 60 * 24, undefined);
}

async function exportData(market: Market) {
  // Use resolved date for export if available
  const { chartData, timestamps }: ChartData = await fetchDailyChartHistory(market);
  const series = getSeries(market, chartData);
  const headers = [
    {
      key: "date",
      title: "Date (UTC)",
    },
    {
      key: "timestamp",
      title: "Timestamp (UTC)",
    },
    ...series.map((x) => ({ key: x.name, title: x.name })),
  ];
  const rows = timestamps.map((timestamp, index) => {
    return {
      date: formatDate(timestamp, "MM-dd-yyyy HH:mm"),
      timestamp,
      ...series.reduce(
        (acc, curr) => {
          acc[curr.name] = curr.data[index][1];
          return acc;
        },
        {} as { [key: string]: number },
      ),
    };
  });
  downloadCsv(headers, rows, `seer-price-data-${slug(market.marketName).slice(0, 80)}`);
}

function getChartTimeConfig(period: ChartOptionPeriod, startDate: Date | undefined, endDate: Date | undefined) {
  if (startDate) {
    const endDateForCalc = endDate || new Date();
    const dayCount = differenceInDays(endDateForCalc, startDate);
    return {
      dayCount,
      interval: 60 * 60 * 3,
    };
  }
  if (endDate) {
    return {
      dayCount: 365 * 10,
      interval: 60 * 60 * 3,
    };
  }
  return {
    dayCount: CHART_OPTION_PERIODS[period].dayCount,
    interval: CHART_OPTION_PERIODS[period].interval,
  };
}

function MarketChart({
  market,
  outcomeIndex,
  embedded,
}: {
  market: Market;
  outcomeIndex?: number;
  embedded?: boolean;
}) {
  const [period, setPeriod] = useState<ChartOptionPeriod>("All");
  const [startDate, setStartDate] = useState<Date | undefined>();
  const [endDate, setEndDate] = useState<Date | undefined>();
  const [isShowDateRangePicker, setShowDateRangePicker] = useState(false);
  const onChangeDate = (dates: (Date | null)[]) => {
    const [start, end] = dates;
    if (!start && !end) {
      setPeriod("All");
    }
    setStartDate(start ?? undefined);
    setEndDate(end ?? undefined);
  };

  const chartTimeConfig = getChartTimeConfig(period, startDate, endDate);

  const { data, isPending: isPendingChart } = useChartData(
    market,
    chartTimeConfig.dayCount,
    chartTimeConfig.interval,
    endDate,
  );

  const { chartData = [] } = data ?? {};

  const series = useMemo(() => {
    const filtered = getFilteredSeries(market, chartData);
    return filterSeriesByOutcome(market, filtered, outcomeIndex);
  }, [market, chartData, outcomeIndex]);

  const mutateExport = useMutation({ mutationFn: () => exportData(market) });
  const { theme } = useTheme();
  const palette = useMemo(() => readChartPalette(), [theme]);

  const colorOrder = useOutcomeColorOrder(market);
  const chartSeries = useMemo(() => {
    return series.map((serie) => {
      const colorIndex = colorOrder.indexOf(serie.name);
      return {
        outcome: { name: serie.name, color: palette.series[colorIndex] || CHART_COLORS[colorIndex] || palette.axis },
        data: serie.data.map((d) => ({ time: d[0] as UTCTimestamp, value: d[1] })),
      };
    });
  }, [series, palette, colorOrder]);

  const isCustom = Boolean(startDate || endDate);
  const customLabel = isCustom
    ? `${startDate ? format(startDate, "d MMM yyyy") : "…"} to ${endDate ? format(endDate, "d MMM yyyy") : "…"}`
    : "Custom";

  return (
    <div className={clsx("if-chart mk-pchart", embedded && "mk-pchart--embedded", isShowDateRangePicker && "z-30")}>
      <div className="if-chart-head">
        <div className="mk-pchart-ranges">
          <PillTabs<ChartOptionPeriod | "Custom">
            kind="radios"
            label="Chart range"
            className="ef-tabs if-chart-ranges"
            value={isCustom ? "Custom" : period}
            onChange={(option) => {
              if (option === "Custom") {
                setShowDateRangePicker((open) => !open);
                return;
              }
              setPeriod(option);
              setStartDate(undefined);
              setEndDate(undefined);
              setShowDateRangePicker(false);
            }}
            options={[
              ...(Object.keys(CHART_OPTION_PERIODS) as ChartOptionPeriod[]).map((option) => ({
                value: option,
                label: option,
              })),
              { value: "Custom" as const, label: customLabel },
            ]}
          />
          {isShowDateRangePicker && (
            <div className="mk-pchart-picker">
              <DateRangePicker
                startDate={startDate}
                endDate={endDate}
                onChange={onChangeDate}
                onClose={() => setShowDateRangePicker(false)}
              />
            </div>
          )}
          <Tooltip
            trigger={
              <button type="button" className="ef-tip-trigger mk-pchart-help">
                What does it show?
              </button>
            }
            content="The chart represents the token distribution in the liquidity pool over time and may not fully align with the outcome odds, which are calculated based on potential token purchases."
          />
        </div>
        {!embedded && (
          <button
            type="button"
            className="ef-btn ef-btn--ghost ef-btn--sm"
            onClick={() => mutateExport.mutate()}
            disabled={mutateExport.isPending}
          >
            {mutateExport.isPending ? <Spinner /> : <ExportIcon />}
            Export CSV
          </button>
        )}
      </div>
      {isPendingChart ? (
        <div className="w-full h-[300px] shimmer-container rounded-card" />
      ) : series.length > 0 ? (
        <LightweightChart
          series={chartSeries}
          market={market}
          palette={palette}
          showLegend={outcomeIndex === undefined}
        />
      ) : (
        <div className="mk-pchart-frame">
          <p className="if-chart-note">No price history yet.</p>
        </div>
      )}
    </div>
  );
}

function LightweightChart({
  series,
  market,
  palette,
  showLegend = true,
}: {
  series: IOutcomeData[];
  market: Market;
  palette: ChartPalette;
  showLegend?: boolean;
}) {
  const outcomeNames = useMemo(() => series.map(({ outcome }) => outcome.name), [series]);

  const [visibleOutcomes, setVisibleOutcomes] = useState<Set<string>>(new Set(outcomeNames));
  const [tooltipData, setTooltipData] = useState<{
    time: UTCTimestamp;
    values: Array<{ name: string; value: number; color: string }>;
    x: number;
    y: number;
  } | null>(null);

  useEffect(() => {
    setVisibleOutcomes(new Set(outcomeNames));
  }, [outcomeNames]);
  const truncateOutcomeName = (name: string, maxLength = 12) => {
    if (!name) return "";

    if (name.length <= maxLength) return name;

    return `${name.slice(0, maxLength - 2)}…`;
  };
  const handleToggleOutcome = (outcomeName: string) => {
    setVisibleOutcomes((prev) => {
      const newSet = new Set(prev);
      if (newSet.has(outcomeName)) {
        newSet.delete(outcomeName);
      } else {
        newSet.add(outcomeName);
      }
      return newSet;
    });
  };

  const chartContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!chartContainerRef.current) return;

    const handleResize = () => {
      chart.applyOptions({ width: chartContainerRef?.current?.clientWidth });
    };

    const chart = createChart(chartContainerRef?.current, {
      layout: {
        background: {
          color: "transparent",
        },
        textColor: palette.axis,
        fontFamily: palette.font,
        fontSize: 12,
      },
      width: chartContainerRef?.current?.clientWidth,
      height: 300,
      autoSize: true,
      rightPriceScale: {
        borderVisible: false,
        visible: true,
      },
      leftPriceScale: {
        borderVisible: false,
        visible: false,
      },
      timeScale: {
        borderVisible: false,
        timeVisible: true,
        minBarSpacing: 0.001,
      },
      grid: {
        vertLines: { visible: false },
        horzLines: { color: palette.grid, style: LineStyle.Solid },
      },
      crosshair: {
        vertLine: { color: palette.cross, style: LineStyle.Dashed, labelBackgroundColor: palette.cross },
        horzLine: { color: palette.cross, style: LineStyle.Dashed, labelBackgroundColor: palette.cross },
      },
    });
    chart.timeScale().fitContent();

    const seriesInstances: Array<{ data: IOutcomeData; color: string }> = [];
    for (const outcomeData of series) {
      if (visibleOutcomes.has(outcomeData.outcome.name)) {
        const series = chart.addSeries(LineSeries, {
          color: outcomeData.outcome.color,
          lineWidth: 2,
          priceLineVisible: false,
          title: truncateOutcomeName(outcomeData.outcome.name),
          priceFormat: {
            type: "price",
            precision: market.type === "Futarchy" ? 3 : 2,
            minMove: 0.001,
          },
        });
        series.setData(outcomeData.data);
        seriesInstances.push({ data: outcomeData, color: outcomeData.outcome.color });
      }
    }

    // Add crosshair move event listener for tooltip
    chart.subscribeCrosshairMove((param) => {
      if (
        param.point === undefined ||
        !param.time ||
        param.point.x < 0 ||
        param.point.x > chartContainerRef.current!.clientWidth ||
        param.point.y < 0 ||
        param.point.y > chartContainerRef.current!.clientHeight
      ) {
        setTooltipData(null);
        return;
      }

      const time = param.time as UTCTimestamp;
      const values: Array<{ name: string; value: number; color: string }> = [];

      for (const { data, color } of seriesInstances) {
        if (visibleOutcomes.has(data.outcome.name)) {
          const dataPoint = data.data.find((d: { time: UTCTimestamp; value: number }) => d.time === time);
          if (dataPoint) {
            values.push({
              name: data.outcome.name,
              value: dataPoint.value,
              color: color || "#000",
            });
          }
        }
      }

      if (values.length > 0) {
        setTooltipData({
          time,
          values,
          x: param.point.x,
          y: param.point.y,
        });
      } else {
        setTooltipData(null);
      }
    });

    window.addEventListener("resize", handleResize);

    return () => {
      window.removeEventListener("resize", handleResize);

      chart.remove();
    };
  }, [series, palette, Array.from(visibleOutcomes).join(",")]);

  return (
    <>
      {showLegend && (
        <Legend
          outcomesData={series}
          visibleOutcomes={visibleOutcomes}
          onToggleOutcome={handleToggleOutcome}
          market={market}
        />
      )}
      {/* The design's chart frame. The padding sits outside .if-chart-plot, which places the tip from its own corner */}
      <div className="mk-pchart-frame">
        <div className="if-chart-plot">
          <div ref={chartContainerRef} />
          {tooltipData && (
            <ChartTip x={tooltipData.x} y={tooltipData.y}>
              <span className="text-fg-2">{format(new Date(tooltipData.time * 1000), "d MMM yyyy, HH:mm")}</span>
              {tooltipData.values.map((item) => (
                <span key={item.name} className="grid min-w-0 grid-cols-[10px_minmax(0,1fr)_auto] items-center gap-1.5">
                  <i className="h-[3px] w-2.5 rounded-sm" style={{ backgroundColor: item.color }} />
                  <span className="truncate">{item.name}</span>
                  <b className="pl-2 font-mono font-medium">
                    {formatChartValue(market, item.value, market.type === "Futarchy" ? 3 : 2)}
                  </b>
                </span>
              ))}
            </ChartTip>
          )}
        </div>
      </div>
    </>
  );
}

export default MarketChart;
