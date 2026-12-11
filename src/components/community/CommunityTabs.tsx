import { BandTabs } from "../BandTabs";

const TABS = [
  { key: "collectors", href: "/community/", label: "Collectors" },
  { key: "ideas", href: "/ideas/", label: "Set ideas" },
] as const;

/** The two halves of Community, as tabs at the top of each page's band. */
export function CommunityTabs({ active }: { active: "collectors" | "ideas" }) {
  return <BandTabs label="Community" tabs={TABS} active={active} />;
}
