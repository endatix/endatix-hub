import type { INavItem } from "@/types/navigation-models";
import type { Brand, BrandLinkKey } from "@/lib/branding";
import { brandUrl } from "@/lib/branding/copy";
import {
  Building2,
  BookOpen,
  ClipboardList,
  Inbox,
  DatabaseZap,
  FileDown,
  FolderCog,
  HardDrive,
  KeyRound,
  LayoutTemplate,
  LifeBuoy,
  LineChart,
  Mail,
  Plug,
  Repeat,
  Server,
  Shield,
  ShieldCheck,
  Settings2,
  UserCog,
  Users,
  Wrench,
} from "lucide-react";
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
    url: "/integrations/webhooks",
    icon: Plug,
  },
  {
    key: "settings",
    title: "Settings",
    url: "/settings",
    icon: Settings2,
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
      },
      {
        key: "organizationOverview",
        title: "Overview",
        url: "/settings/organization/overview",
        icon: LineChart,
      },
      {
        key: "users",
        title: "Users",
        url: "/settings/organization/users",
        icon: Users,
      },
      {
        key: "roles",
        title: "Roles",
        url: "/settings/organization/roles",
        icon: UserCog,
      },
      {
        key: "exportFormats",
        title: "Export formats",
        url: "/settings/organization/export-formats",
        icon: FileDown,
      },
      {
        key: "myAccountSection",
        title: "My Account",
        url: "",
        isSectionHeader: true,
      },
      {
        key: "security",
        title: "Security",
        url: "/settings/security",
        icon: ShieldCheck,
      },
    ],
  },
  {
    key: "platformAdmin",
    title: "Platform Admin",
    url: "/admin",
    icon: Shield,
    requiredRole: SystemRoles.PlatformAdmin,
    children: [
      {
        key: "platformOverview",
        title: "Overview",
        url: "/admin",
        icon: Shield,
        requiredRole: SystemRoles.PlatformAdmin,
      },
      {
        key: "platformTenants",
        title: "Tenants",
        url: "/admin/tenants",
        icon: Building2,
        requiredRole: SystemRoles.PlatformAdmin,
      },
      {
        key: "platformAdmins",
        title: "Platform Admins",
        url: "/admin/platform-admins",
        icon: UserCog,
        requiredRole: SystemRoles.PlatformAdmin,
      },
      {
        key: "platformSignupRequests",
        title: "Signup Requests",
        url: "/admin/signup-requests",
        icon: Inbox,
        requiredRole: SystemRoles.PlatformAdmin,
      },
      {
        key: "platformSettingsSection",
        title: "Configuration",
        url: "",
        isSectionHeader: true,
        requiredRole: SystemRoles.PlatformAdmin,
      },
      {
        key: "platformStorage",
        title: "Storage",
        url: "/admin/storage",
        icon: HardDrive,
        requiredRole: SystemRoles.PlatformAdmin,
      },
      {
        key: "platformEmail",
        title: "Email",
        url: "/admin/email",
        icon: Mail,
        requiredRole: SystemRoles.PlatformAdmin,
      },
      {
        key: "platformAuth",
        title: "Auth",
        url: "/admin/auth",
        icon: KeyRound,
        requiredRole: SystemRoles.PlatformAdmin,
      },
      {
        key: "platformEnvironment",
        title: "Environment",
        url: "/admin/environment",
        icon: Server,
        requiredRole: SystemRoles.PlatformAdmin,
      },
    ],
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
