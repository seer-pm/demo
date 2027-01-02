import type { LiveFeed } from "@/lib/live-feed";
import { useQuery } from "@tanstack/react-query";

/** The Live pane's "For you" items (`live-feed`, cached at the CDN) */
export function useLiveFeed() {
  return useQuery<LiveFeed>({
    queryKey: ["useLiveFeed"],
    queryFn: async () => {
      const response = await fetch("/.netlify/functions/live-feed");
      if (!response.ok) {
        throw new Error("Failed to fetch the live feed");
      }
      return response.json();
    },
    staleTime: 10 * 60 * 1000,
  });
}
