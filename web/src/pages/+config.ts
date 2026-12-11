import vikeReact from "vike-react/config";
import type { Config } from "vike/types";
import Layout from "../components/Layout/Layout";

// Default config (can be overridden by pages)
export default {
  Layout,
  extends: vikeReact,
  passToClient: ["dehydratedState"],
  title: "Seer | A Next Generation Prediction Marketplace",
  description: "Efficient on-chain prediction markets.",
  image: "https://cdn.kleros.link/ipfs/Qmbxw66xbRG9hLt7jh5hERqULkQmeiEYT3sJx7wriapGwA/seer-twitter-card-v2.jpg",
  bodyAttributes: {
    // if-app clears the fixed top bar (ef/infofi.css)
    class: "if-app min-h-screen",
  },
  meta: {
    onBeforeRender: {
      env: { server: true, client: true },
    },
  },
  prerender: false,
} satisfies Config;
