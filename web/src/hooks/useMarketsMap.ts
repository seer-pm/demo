import type { MarketsMap } from "@/types/markets-map";
import { useQuery } from "@tanstack/react-query";

/** The markets the home's "Every market on one chart" draws (`markets-map`, cached at the CDN) */
export function useMarketsMap() {
  return useQuery<MarketsMap>({
    queryKey: ["useMarketsMap"],
    queryFn: async () => {
      const response = await fetch("/.netlify/functions/markets-map");
      if (!response.ok) {
        throw new Error("Failed to fetch the markets map");
      }
      return response.json();
    },
    staleTime: 10 * 60 * 1000,
  });
}
