import { useSearchParams } from "@/hooks/useSearchParams";
import { FetchMarketParams, MarketStatus, VerificationStatus } from "@seer-pm/sdk";

type MarketsOrderBy = NonNullable<FetchMarketParams["orderBy"]>;

export const MARKETS_VIEWS = ["grid", "list", "chart"] as const;
export type MarketsView = (typeof MARKETS_VIEWS)[number];

function useMarketsSearchParams() {
  const [searchParams, setSearchParams] = useSearchParams();
  const marketName = searchParams.get("marketName") ?? undefined;
  const marketStatusList =
    searchParams.getAll("marketStatus").length === 0
      ? undefined
      : (searchParams.getAll("marketStatus") as MarketStatus[]);
  const verificationStatusList =
    searchParams.getAll("verificationStatus").length === 0
      ? undefined
      : (searchParams.getAll("verificationStatus") as VerificationStatus[]);
  const chainsList = searchParams.getAll("chains").length === 0 ? undefined : searchParams.getAll("chains");
  const orderBy = (searchParams.get("orderBy") || undefined) as FetchMarketParams["orderBy"];
  const page = Number(searchParams.get("page") ?? 1);
  const showMyMarkets = searchParams.get("myMarkets") === "true";
  const showConditionalMarkets = searchParams.get("conditionalMarkets") === "true";
  const showMarketsWithRewards = searchParams.get("rewardsMarkets") === "true";
  const showFutarchyMarkets = searchParams.get("type") === "Futarchy";
  const orderDirection = (searchParams.get("orderDirection") || undefined) as "asc" | "desc";
  const minLiquidity = searchParams.get("minLiquidity") ? Number(searchParams.get("minLiquidity")) : 0;
  const viewParam = searchParams.get("view");
  const view = MARKETS_VIEWS.find((v) => v === viewParam);

  const setMarketName = (value: string) => {
    setSearchParams((params) => {
      if (!value) {
        params.delete("marketName");
      } else {
        params.set("marketName", value);
      }
      if (page > 1) {
        params.set("page", "1");
      }
      return params;
    });
  };

  const setMarketStatus = (statusList: MarketStatus[] | undefined) => {
    setSearchParams((params) => {
      params.delete("marketStatus");
      if (statusList) {
        statusList.map((x) => params.append("marketStatus", x));
      }
      if (page > 1) {
        params.set("page", "1");
      }
      return params;
    });
  };

  const setVerificationStatus = (statusList: VerificationStatus[] | undefined) => {
    setSearchParams((params) => {
      params.delete("verificationStatus");
      if (statusList) {
        statusList.map((x) => params.append("verificationStatus", x));
      }
      if (page > 1) {
        params.set("page", "1");
      }
      return params;
    });
  };

  const setChains = (chainsList: string[] | undefined) => {
    setSearchParams((params) => {
      params.delete("chains");
      if (chainsList) {
        chainsList.map((x) => params.append("chains", x));
      }
      if (page > 1) {
        params.set("page", "1");
      }
      return params;
    });
  };

  const setOrderBy = (orderBy: MarketsOrderBy | "default") => {
    setSearchParams((params) => {
      if (orderBy === "default") {
        params.delete("orderBy");
        params.delete("orderDirection");
      } else {
        params.set("orderBy", orderBy);
      }
      if (page > 1) {
        params.set("page", "1");
      }
      return params;
    });
  };

  const setOrderDirection = (orderDirection: "asc" | "desc") => {
    setSearchParams((params) => {
      params.set("orderDirection", orderDirection);
      if (page > 1) {
        params.set("page", "1");
      }
      return params;
    });
  };

  /** How the list shows; it keeps the page, since grid and list show the same one */
  const setView = (view: MarketsView) => {
    setSearchParams((params) => {
      params.set("view", view);
      return params;
    });
  };

  const setPage = (page: number) => {
    setSearchParams((params) => {
      params.set("page", page.toString());
      return params;
    });
  };

  const toggleShowMyMarkets = (showMyMarkets: boolean) => {
    setSearchParams((params) => {
      if (showMyMarkets) {
        params.set("myMarkets", "true");
      } else {
        params.delete("myMarkets");
      }
      if (page > 1) {
        params.set("page", "1");
      }
      return params;
    });
  };

  const toggleShowConditionalMarkets = (showConditionalMarkets: boolean) => {
    setSearchParams((params) => {
      if (showConditionalMarkets) {
        params.set("conditionalMarkets", "true");
      } else {
        params.delete("conditionalMarkets");
      }
      if (page > 1) {
        params.set("page", "1");
      }
      return params;
    });
  };

  const toggleShowMarketsWithRewards = (showMarketsWithRewards: boolean) => {
    setSearchParams((params) => {
      if (showMarketsWithRewards) {
        params.set("rewardsMarkets", "true");
      } else {
        params.delete("rewardsMarkets");
      }
      if (page > 1) {
        params.set("page", "1");
      }
      return params;
    });
  };

  const toggleShowFutarchyMarkets = (showFutarchyMarkets: boolean) => {
    setSearchParams((params) => {
      if (showFutarchyMarkets) {
        params.set("type", "Futarchy");
      } else {
        params.delete("type");
      }
      if (page > 1) {
        params.set("page", "1");
      }
      return params;
    });
  };

  const setMinLiquidity = (value: number) => {
    setSearchParams((params) => {
      if (!value) {
        params.delete("minLiquidity");
      } else {
        params.set("minLiquidity", value.toString());
      }
      if (page > 1) {
        params.set("page", "1");
      }
      return params;
    });
  };

  /** One navigation: each setter rebuilds the query from the current URL, so calling several in a row keeps only the last */
  const clearFilters = () => {
    setSearchParams((params) => {
      for (const key of [
        "marketStatus",
        "verificationStatus",
        "chains",
        "conditionalMarkets",
        "rewardsMarkets",
        "type",
        "minLiquidity",
      ]) {
        params.delete(key);
      }
      params.set("page", "1");
      return params;
    });
  };

  return {
    marketName,
    marketStatusList,
    verificationStatusList,
    chainsList,
    orderBy,
    page,
    limit: 24,
    showMyMarkets,
    showConditionalMarkets,
    showMarketsWithRewards,
    showFutarchyMarkets,
    type: (showFutarchyMarkets ? "Futarchy" : "Generic") as FetchMarketParams["type"],
    orderDirection,
    minLiquidity,
    view,

    setMarketName,
    setMarketStatus,
    setVerificationStatus,
    setChains,
    setOrderBy,
    setPage,
    setView,
    toggleShowMyMarkets,
    toggleShowConditionalMarkets,
    toggleShowMarketsWithRewards,
    toggleShowFutarchyMarkets,
    setOrderDirection,
    setMinLiquidity,
    clearFilters,

    hasFilters:
      verificationStatusList?.length ||
      marketStatusList?.length ||
      chainsList?.length ||
      orderBy ||
      showConditionalMarkets ||
      showMarketsWithRewards ||
      showFutarchyMarkets ||
      minLiquidity > 0,
  };
}

export default useMarketsSearchParams;
