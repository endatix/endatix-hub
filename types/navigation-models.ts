import { LucideIcon } from "lucide-react";

interface ISitemapItem {
  key: string;
  title: string;
  url: string;
  external?: boolean;
  isSectionHeader?: boolean;
  requiredRole?: string;
  requiredPermission?: string;
  /** Leaves the item out when none of its pages is left to show. */
  hideWhenEmpty?: boolean;
}
interface INavItem extends ISitemapItem {
  icon?: LucideIcon;
  children?: INavItem[];
}

export type { ISitemapItem, INavItem };
