import { BandTabs } from "../BandTabs";

const TABS = [
  { key: "collectors", href: "/community/", label: "Collectors" },
  { key: "ideas", href: "/ideas/", label: "Set ideas" },
  { key: "plates", href: "/plates/", label: "Backing plates" },
  { key: "news", href: "/community/news/", label: "News" },
] as const;

/** The parts of Community, as tabs at the top of each page's band. */
export function CommunityTabs({ active }: { active: (typeof TABS)[number]["key"] }) {
  return <BandTabs label="Community" tabs={TABS} active={active} />;
}
