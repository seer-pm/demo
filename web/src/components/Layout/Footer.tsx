import { paths } from "@/lib/paths";
import { AppFooter, SEER_FOOTER_COLUMNS } from "@seer-pm/ui-kit";

const COLUMNS = [
  {
    title: "Seer app",
    links: [
      { label: "Markets", href: "/" },
      { label: "Leaderboard", href: "/leaderboard" },
      { label: "Create market", href: "/create-market" },
      { label: "Portfolio", href: "/portfolio" },
      { label: "DApp guide", href: paths.dappGuide() },
    ],
  },
  ...SEER_FOOTER_COLUMNS.slice(1),
];

export default function Footer() {
  // The top bar's Products menu lists the other apps
  return <AppFooter appId="seer" apps={false} columns={COLUMNS} />;
}
