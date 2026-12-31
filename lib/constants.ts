import type { INavItem } from "@/types/navigation-models";
import type { Brand, BrandLinkKey } from "@/lib/branding";
import { brandUrl } from "@/lib/branding/copy";
import {
  BookOpen,
  ClipboardList,
  DatabaseZap,
  FileDown,
  FolderCog,
  LayoutTemplate,
  LifeBuoy,
  LineChart,
  Plug,
  Repeat,
  Settings2,
  UserCog,
  Users,
  Wrench,
} from "lucide-react";
import { Permissions } from "@/features/auth/authorization/domain/permissions";
import { SystemRoles } from "@/features/auth/authorization/domain/system-roles";

export const HOME_ROUTE_PATH = "/";

const sitemapArray: INavItem[] = [
  {
    key: "forms",
    title: "Forms",
    url: "/forms",
    icon: ClipboardList,
  },
  {
    key: "formTemplates",
    title: "Form Templates",
    url: "/forms/templates",
    icon: LayoutTemplate,
  },
  {
    key: "folders",
    title: "Folders",
    url: "/folders",
    icon: FolderCog,
  },
  {
    key: "dataLists",
    title: "Data Lists",
    url: "/data-lists",
    icon: DatabaseZap,
  },
  /* eslint-disable no-restricted-syntax -- the built-in docs tree; helpMenuItems(brand) swaps it for a pack's own link */
  {
    key: "documentation",
    title: "Documentation",
    url: "https://docs.endatix.com",
    icon: BookOpen,
    external: true,
    children: [
      {
        key: "getting-started",
        title: "Getting started",
        url: "https://docs.endatix.com/docs/form-builder/?utm_source=endatix-hub&utm_medium=product",
        external: true,
      },
      {
        key: "question-loops",
        title: "Question loops",
        url: "https://docs.endatix.com/docs/end-users/forms/form-builder/question-loops/?utm_source=endatix-hub&utm_medium=product",
        external: true,
      },
      {
        key: "randomize-choices",
        title: "Randomize choices",
        url: "https://docs.endatix.com/docs/end-users/forms/form-builder/randomization-of-choices/?utm_source=endatix-hub&utm_medium=product",
        external: true,
      },
      {
        key: "translation",
        title: "Localize your forms",
        url: "https://docs.endatix.com/docs/end-users/forms/translation-and-localization/?utm_source=endatix-hub&utm_medium=product",
        external: true,
      },
    ],
  },
  /* eslint-enable no-restricted-syntax */
  {
    key: "analytics",
    title: "Analytics",
    url: "/",
    icon: LineChart,
  },
  {
    key: "workflows",
    title: "Workflows",
    url: "/",
    icon: Repeat,
  },
  {
    key: "integrations",
    title: "Integrations",
    url: "/",
    icon: Plug,
  },
  {
    key: "settings",
    title: "Settings",
    url: "/settings",
    icon: Settings2,
    hideWhenEmpty: true,
    children: [
      {
        key: "organizationSection",
        title: "Organization",
        url: "",
        isSectionHeader: true,
      },
      {
        key: "organizationGeneral",
        title: "General",
        url: "/settings/organization/forms",
        icon: Wrench,
        requiredPermission: Permissions.Tenant.ManageSettings,
      },
      {
        key: "organizationOverview",
        title: "Overview",
        url: "/settings/organization/overview",
        icon: LineChart,
        requiredPermission: Permissions.Tenant.ViewSettings,
      },
      {
        key: "users",
        title: "Users",
        url: "/settings/organization/users",
        icon: Users,
        requiredPermission: Permissions.Tenant.ViewUsers,
      },
      {
        key: "roles",
        title: "Roles",
        url: "/settings/organization/roles",
        icon: UserCog,
        requiredPermission: Permissions.Tenant.ViewRoles,
      },
      {
        key: "exportFormats",
        title: "Export formats",
        url: "/settings/organization/export-formats",
        icon: FileDown,
        requiredPermission: Permissions.Tenant.ManageSettings,
      },
    ],
  },
  {
    key: "platformAdmin",
    title: "Admin",
    url: "/platform",
    requiredRole: SystemRoles.PlatformAdmin,
  },
  {
    key: "support",
    title: "Support",
    // eslint-disable-next-line no-restricted-syntax -- the built-in support link; helpMenuItems(brand) swaps it for a pack's own
    url: "https://github.com/endatix/endatix/issues",
    icon: LifeBuoy,
    external: true,
  },
];

type Sitemap = {
  [key: string]: INavItem;
};

export const sitemap: Sitemap = sitemapArray.reduce((acc, item) => {
  acc[item.key] = item;
  return acc;
}, {} as Sitemap);

type HelpMenuKey = "documentation" | "support";

/**
 * The help links for a brand: the built-in documentation tree and support
 * link while the brand's links are the built-in ones; otherwise the brand's
 * own docs and support links, with no children. A link the brand lacks is
 * undefined, so the menu hides it.
 */
export function helpMenuItems(
  brand: Pick<Brand, "links">,
): Record<HelpMenuKey, INavItem | undefined> {
  return {
    documentation: brandedItem(sitemap.documentation, brand, "docs"),
    support: brandedItem(sitemap.support, brand, "support"),
  };
}

function brandedItem(
  item: INavItem,
  brand: Pick<Brand, "links">,
  key: BrandLinkKey,
): INavItem | undefined {
  const url = brandUrl(brand, key, item.url);
  if (url === undefined) return undefined;
  if (url === item.url) return item;
  return { ...item, url, children: undefined };
}

/** `items` with the help links replaced by the brand's, and dropped where it has none. */
export function withBrandHelpLinks(
  items: readonly INavItem[],
  brand: Pick<Brand, "links">,
): INavItem[] {
  const help = helpMenuItems(brand);
  return items.flatMap((item) => {
    if (!(item.key in help)) return [item];
    const branded = help[item.key as HelpMenuKey];
    return branded ? [branded] : [];
  });
}
