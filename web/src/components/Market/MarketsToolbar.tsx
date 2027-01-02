import { PillTabs } from "@/components/PillTabs";
import useMarketsSearchParams, { type MarketsView } from "@/hooks/useMarketsSearchParams";
import { useMenu } from "@/hooks/useMenu";
import { SUPPORTED_CHAINS } from "@/lib/chains";
import { STATUS_BADGE } from "@/lib/market-status";
import { type FetchMarketParams, MarketStatus, type VerificationStatus } from "@seer-pm/sdk";
import { EfIcon, Sheet } from "@seer-pm/ui-kit";
import clsx from "clsx";
import debounce from "lodash.debounce";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";

type Option = { value: string; label: string };

const STATUS_OPTIONS: Option[] = Object.values(MarketStatus).map((s) => ({ value: s, label: STATUS_BADGE[s].label }));
const CHAIN_OPTIONS: Option[] = Object.values(SUPPORTED_CHAINS).map((c) => ({ value: String(c.id), label: c.name }));
const VERIFICATION_OPTIONS: Option[] = [
  { value: "verified", label: "Verified" },
  { value: "verifying", label: "Verifying" },
  { value: "challenged", label: "Challenged" },
  { value: "not_verified", label: "Not verified" },
];
const SORT_OPTIONS: { value: NonNullable<FetchMarketParams["orderBy"]> | "default"; label: string }[] = [
  { value: "default", label: "Verified, then liquidity" },
  { value: "liquidityUSD", label: "Liquidity" },
  { value: "volumeUSD", label: "Volume" },
  { value: "outcomesSupply", label: "Open interest" },
  { value: "openingTs", label: "Opening date" },
  { value: "creationDate", label: "Creation date" },
];
/** Liquidity floors in USD; a floor from an older link that is not listed still shows and clears */
const LIQUIDITY_OPTIONS = [
  { value: 0, label: "Any" },
  { value: 100, label: "$100+" },
  { value: 1000, label: "$1K+" },
  { value: 10000, label: "$10K+" },
];
const liquidityLabel = (v: number) => LIQUIDITY_OPTIONS.find((o) => o.value === v)?.label ?? `$${v.toLocaleString()}+`;

/** The liquidity floor: one pick, so its menu items are radios */
function LiquidityFacet({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const { open, setOpen, ref } = useMenu();
  return (
    <div ref={ref} className="mk-facet-w">
      <button
        type="button"
        className={clsx("ef-pill-btn mk-facet", value > 0 && "is-on")}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <span>{value > 0 ? `Liquidity ${liquidityLabel(value)}` : "Liquidity"}</span>
        <EfIcon name="chevron-down" className="ef-chev" />
      </button>
      {open && (
        <div className="ef-menu mk-menu" role="menu" aria-label="Minimum liquidity">
          {LIQUIDITY_OPTIONS.map((o) => (
            <button
              key={o.value}
              type="button"
              role="menuitemradio"
              aria-checked={o.value === value}
              className="ef-menu-item mk-opt"
              onClick={() => {
                onChange(o.value);
                setOpen(false);
              }}
            >
              <span className="mk-check" aria-hidden="true">
                <EfIcon name="check" size={14} />
              </span>
              <span className="mk-opt-l">{o.label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** A facet as the design draws it: a pill that opens a menu of checkable options */
function Facet({
  label,
  options,
  selected,
  onChange,
}: { label: string; options: Option[]; selected: string[]; onChange: (values: string[] | undefined) => void }) {
  const { open, setOpen, ref } = useMenu();
  const toggle = (v: string) => {
    const next = selected.includes(v) ? selected.filter((x) => x !== v) : [...selected, v];
    onChange(next.length === 0 ? undefined : next);
  };
  return (
    <div ref={ref} className="mk-facet-w">
      <button
        type="button"
        className={clsx("ef-pill-btn mk-facet", selected.length > 0 && "is-on")}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <span>{label}</span>
        {selected.length > 0 && <span className="mk-facet-n">{selected.length}</span>}
        <EfIcon name="chevron-down" className="ef-chev" />
      </button>
      {open && (
        <div className="ef-menu mk-menu" role="menu" aria-label={label}>
          {options.map((o) => {
            const on = selected.includes(o.value);
            return (
              <button
                key={o.value}
                type="button"
                role="menuitemcheckbox"
                aria-checked={on}
                className="ef-menu-item mk-opt"
                onClick={() => toggle(o.value)}
              >
                <span className="mk-check" aria-hidden="true">
                  <EfIcon name="check" size={14} />
                </span>
                <span className="mk-opt-l">{o.label}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function Toggle({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      className={clsx("ef-pill-btn mk-toggle", on && "mk-facet is-on")}
      aria-pressed={on}
      onClick={onClick}
    >
      <EfIcon name="check" size={14} />
      {children}
    </button>
  );
}

/** A sheet group as the design draws it on phones: a label over a row of pressable chips */
function ChipGroup({
  label,
  options,
  selected,
  onChange,
}: { label: string; options: Option[]; selected: string[]; onChange: (values: string[] | undefined) => void }) {
  return (
    <fieldset className="mk-fgroup">
      <legend className="mk-flabel">{label}</legend>
      <div className="mk-fchips">
        {options.map((o) => {
          const on = selected.includes(o.value);
          return (
            <button
              key={o.value}
              type="button"
              className="ef-chip"
              aria-pressed={on}
              onClick={() => {
                const next = on ? selected.filter((x) => x !== o.value) : [...selected, o.value];
                onChange(next.length === 0 ? undefined : next);
              }}
            >
              {o.label}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

/** Below 768px the facets collapse into one "Filters" button that opens them in a sheet */
function FiltersSheet({ p }: { p: ReturnType<typeof useMarketsSearchParams> }) {
  const [open, setOpen] = useState(false);
  const n =
    (p.chainsList?.length ?? 0) +
    (p.marketStatusList?.length ?? 0) +
    (p.verificationStatusList?.length ?? 0) +
    Number(p.showFutarchyMarkets) +
    Number(!!p.showConditionalMarkets) +
    Number(!!p.showMarketsWithRewards) +
    Number(p.minLiquidity > 0);
  const flag = (on: boolean) => (on ? ["on"] : []);
  return (
    <>
      <button type="button" className="ef-pill-btn mk-fbtn" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        Filters
        {n > 0 && <span className="mk-fbtn-n">{n}</span>}
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Filters" closeLabel="Close filters" className="mk-sheet">
        <div className="mk-sheet-body">
          <ChipGroup label="Chain" options={CHAIN_OPTIONS} selected={p.chainsList ?? []} onChange={p.setChains} />
          <ChipGroup
            label="Status"
            options={STATUS_OPTIONS}
            selected={p.marketStatusList ?? []}
            onChange={(v) => p.setMarketStatus(v as MarketStatus[] | undefined)}
          />
          <ChipGroup
            label="Verification"
            options={VERIFICATION_OPTIONS}
            selected={p.verificationStatusList ?? []}
            onChange={(v) => p.setVerificationStatus(v as VerificationStatus[] | undefined)}
          />
          <ChipGroup
            label="Type"
            options={[{ value: "on", label: "Futarchy" }]}
            selected={flag(p.showFutarchyMarkets)}
            onChange={(v) => p.toggleShowFutarchyMarkets(!!v)}
          />
          <ChipGroup
            label="Show only"
            options={[{ value: "on", label: "Conditional" }]}
            selected={flag(!!p.showConditionalMarkets)}
            onChange={(v) => p.toggleShowConditionalMarkets(!!v)}
          />
          <ChipGroup
            label="Rewards"
            options={[{ value: "on", label: "Liquidity rewards" }]}
            selected={flag(!!p.showMarketsWithRewards)}
            onChange={(v) => p.toggleShowMarketsWithRewards(!!v)}
          />
          <fieldset className="mk-fgroup">
            <legend className="mk-flabel">Minimum liquidity</legend>
            <div className="mk-fchips">
              {LIQUIDITY_OPTIONS.map((o) => (
                <button
                  key={o.value}
                  type="button"
                  className="ef-chip"
                  aria-pressed={o.value === p.minLiquidity}
                  onClick={() => p.setMinLiquidity(o.value)}
                >
                  {o.label}
                </button>
              ))}
            </div>
          </fieldset>
        </div>
        <div className="mk-sheet-foot">
          <button type="button" className="ef-btn ef-btn--secondary ef-btn--pill" onClick={p.clearFilters}>
            Clear all
          </button>
          <button type="button" className="ef-btn ef-btn--primary ef-btn--pill" onClick={() => setOpen(false)}>
            Show markets
          </button>
        </div>
      </Sheet>
    </>
  );
}

const VIEW_OPTIONS: { value: MarketsView; label: string }[] = [
  { value: "grid", label: "Grid" },
  { value: "list", label: "List" },
];

/** Search, facets, sort and view of the markets list */
export function MarketsToolbar({
  count,
  view,
  onViewChange,
}: { count?: number; view: MarketsView; onViewChange: (view: MarketsView) => void }) {
  const p = useMarketsSearchParams();
  const [name, setName] = useState(p.marketName ?? "");
  useEffect(() => setName(p.marketName ?? ""), [p.marketName]);
  const asc = !!p.orderBy && p.orderDirection === "asc";
  // One debounced instance serves the whole mount, and calls the setter of the last render: each setter writes on
  // top of the query it was made with, so an older one would drop the filters added since
  const setMarketNameRef = useRef(p.setMarketName);
  setMarketNameRef.current = p.setMarketName;
  const pushName = useMemo(() => debounce((v: string) => setMarketNameRef.current(v), 300), []);
  useEffect(() => () => pushName.cancel(), [pushName]);

  /** Every applied filter as a removable chip, with the setter value that drops just that one */
  const without = <T,>(list: T[] | undefined, x: T) => {
    const rest = list?.filter((v) => v !== x);
    return rest?.length ? rest : undefined;
  };
  const active: { label: string; clear: () => void }[] = [
    ...(p.chainsList ?? []).map((c) => ({
      label: CHAIN_OPTIONS.find((o) => o.value === c)?.label ?? c,
      clear: () => p.setChains(without(p.chainsList, c)),
    })),
    ...(p.marketStatusList ?? []).map((s) => ({
      label: STATUS_BADGE[s].label,
      clear: () => p.setMarketStatus(without(p.marketStatusList, s)),
    })),
    ...(p.verificationStatusList ?? []).map((v) => ({
      label: VERIFICATION_OPTIONS.find((o) => o.value === v)?.label ?? v,
      clear: () => p.setVerificationStatus(without(p.verificationStatusList, v)),
    })),
    ...(p.minLiquidity > 0
      ? [{ label: `${liquidityLabel(p.minLiquidity)} liquidity`, clear: () => p.setMinLiquidity(0) }]
      : []),
  ];

  return (
    <>
      <div className="mk-tools">
        <form className="mk-search" onSubmit={(e) => e.preventDefault()}>
          <label className="ef-sr-only" htmlFor="mk-q">
            Search markets
          </label>
          <div className="mk-search-box">
            <span className="mk-search-ic" aria-hidden="true">
              <svg className="ef-icon" viewBox="0 0 24 24" focusable="false">
                <circle cx="11" cy="11" r="7" />
                <path d="m20 20-3.5-3.5" />
              </svg>
            </span>
            <input
              id="mk-q"
              type="search"
              autoComplete="off"
              spellCheck={false}
              placeholder="Search questions, outcomes and collections"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                pushName(e.target.value);
              }}
            />
          </div>
        </form>
        <fieldset className="mk-facets" aria-label="Filters">
          <Facet label="Chain" options={CHAIN_OPTIONS} selected={p.chainsList ?? []} onChange={p.setChains} />
          <Facet
            label="Status"
            options={STATUS_OPTIONS}
            selected={p.marketStatusList ?? []}
            onChange={(v) => p.setMarketStatus(v as MarketStatus[] | undefined)}
          />
          <Facet
            label="Verification"
            options={VERIFICATION_OPTIONS}
            selected={p.verificationStatusList ?? []}
            onChange={(v) => p.setVerificationStatus(v as VerificationStatus[] | undefined)}
          />
          <LiquidityFacet value={p.minLiquidity} onChange={p.setMinLiquidity} />
          <Toggle on={p.showFutarchyMarkets} onClick={() => p.toggleShowFutarchyMarkets(!p.showFutarchyMarkets)}>
            Futarchy
          </Toggle>
          <Toggle
            on={!!p.showConditionalMarkets}
            onClick={() => p.toggleShowConditionalMarkets(!p.showConditionalMarkets)}
          >
            Conditional
          </Toggle>
          <Toggle
            on={!!p.showMarketsWithRewards}
            onClick={() => p.toggleShowMarketsWithRewards(!p.showMarketsWithRewards)}
          >
            Rewards
          </Toggle>
        </fieldset>
        <FiltersSheet p={p} />
      </div>
      <div className="mk-bar">
        <div className="mk-state">
          {count !== undefined && <p className="mk-count">{count.toLocaleString()} markets</p>}
          {active.length > 0 && (
            <div className="mk-active">
              {active.map((a) => (
                <button
                  key={a.label}
                  type="button"
                  className="ef-chip mk-achip"
                  aria-label={`Remove ${a.label} filter`}
                  onClick={a.clear}
                >
                  {a.label}
                  <span className="ef-chip-x" aria-hidden="true">
                    <EfIcon name="x" size={14} />
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="mk-controls">
          <label className="mk-sort">
            Sort
            <select
              className="ef-input"
              value={p.orderBy ?? "default"}
              onChange={(e) => p.setOrderBy(e.target.value as (typeof SORT_OPTIONS)[number]["value"])}
            >
              {SORT_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
          {/* The default order (verified first, then liquidity) has no direction to flip */}
          <button
            type="button"
            className="if-iconbtn mk-dir"
            disabled={!p.orderBy}
            aria-label={asc ? "Ascending order, switch to descending" : "Descending order, switch to ascending"}
            title={p.orderBy ? (asc ? "Ascending" : "Descending") : "The default order has one direction"}
            onClick={() => p.setOrderDirection(asc ? "desc" : "asc")}
          >
            <svg className="ef-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              {asc ? <path d="M12 19V5M6 11l6-6 6 6" /> : <path d="M12 5v14M6 13l6 6 6-6" />}
            </svg>
          </button>
          <PillTabs
            kind="radios"
            label="Show as"
            className="mk-view"
            value={view}
            onChange={onViewChange}
            options={VIEW_OPTIONS}
          />
        </div>
      </div>
    </>
  );
}
