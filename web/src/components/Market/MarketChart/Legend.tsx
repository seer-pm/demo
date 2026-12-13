import { Market } from "@seer-pm/sdk";
import { EfIcon } from "@seer-pm/ui-kit";
import { useEffect, useRef, useState } from "react";
import { IOutcomeData } from "./MarketChart";
import { formatChartValue } from "./format";

interface LegendProps {
  outcomesData: IOutcomeData[];
  visibleOutcomes: Set<string>;
  onToggleOutcome: (outcomeName: string) => void;
  market: Market;
}

const Legend: React.FC<LegendProps> = ({ outcomesData, visibleOutcomes, onToggleOutcome, market }) => {
  const scrollContainerRef = useRef<HTMLUListElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  if (outcomesData.length === 0) {
    return null;
  }

  const checkScrollButtons = () => {
    if (scrollContainerRef.current) {
      const { scrollLeft, scrollWidth, clientWidth } = scrollContainerRef.current;
      setCanScrollLeft(scrollLeft > 0);
      setCanScrollRight(scrollLeft < scrollWidth - clientWidth);
    }
  };

  const scrollLeft = () => {
    if (scrollContainerRef.current) {
      const container = scrollContainerRef.current;
      const scrollAmount = container.clientWidth;
      container.scrollBy({ left: -scrollAmount, behavior: "smooth" });
    }
  };

  const scrollRight = () => {
    if (scrollContainerRef.current) {
      const container = scrollContainerRef.current;
      const scrollAmount = container.clientWidth;
      container.scrollBy({ left: scrollAmount, behavior: "smooth" });
    }
  };

  useEffect(() => {
    checkScrollButtons();
    const container = scrollContainerRef.current;
    if (container) {
      container.addEventListener("scroll", checkScrollButtons);
      return () => container.removeEventListener("scroll", checkScrollButtons);
    }
  }, [outcomesData]);

  return (
    <div className="mk-pchart-key">
      <ul ref={scrollContainerRef} className="if-chart-key">
        {outcomesData.map(({ outcome, data }) => {
          const isVisible = visibleOutcomes.has(outcome.name);
          const lastValue = data.slice(-1)?.[0]?.value;
          const decimalPlaces = market.type === "Futarchy" ? 3 : 1;
          return (
            <li key={outcome.name}>
              <button
                type="button"
                aria-pressed={isVisible}
                title={isVisible ? `Hide ${outcome.name}` : `Show ${outcome.name}`}
                onClick={() => onToggleOutcome(outcome.name)}
              >
                <i style={{ background: outcome.color }} />
                <span className="mk-pchart-kname">{outcome.name}</span>
                <b>{formatChartValue(market, lastValue ?? 0, decimalPlaces)}</b>
              </button>
            </li>
          );
        })}
      </ul>
      {(canScrollLeft || canScrollRight) && (
        <div className="mk-pchart-arrows">
          <button
            type="button"
            className="ef-btn ef-btn--icon ef-btn--ghost ef-btn--sm"
            aria-label="Earlier outcomes"
            onClick={scrollLeft}
            disabled={!canScrollLeft}
          >
            <EfIcon name="chevron-right" style={{ transform: "rotate(180deg)" }} />
          </button>
          <button
            type="button"
            className="ef-btn ef-btn--icon ef-btn--ghost ef-btn--sm"
            aria-label="More outcomes"
            onClick={scrollRight}
            disabled={!canScrollRight}
          >
            <EfIcon name="chevron-right" />
          </button>
        </div>
      )}
    </div>
  );
};

export default Legend;
