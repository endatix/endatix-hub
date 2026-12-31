import { Permissions } from "@/features/auth/authorization/domain/permissions";
import { sitemap } from "@/lib/constants";
import { INavItem, ISitemapItem } from "@/types/navigation-models";

// The permission each Settings page checks for, so the menu lists only what opens.
const SETTINGS_PAGE_PERMISSIONS: Record<string, string> = {
  organizationGeneral: Permissions.Tenant.ManageSettings,
  organizationOverview: Permissions.Tenant.ViewSettings,
  users: Permissions.Tenant.ViewUsers,
  roles: Permissions.Tenant.ViewRoles,
  exportFormats: Permissions.Tenant.ManageSettings,
};

const settings: INavItem = {
  ...sitemap.settings,
  children: sitemap.settings.children?.map((child) => ({
    ...child,
    requiredPermission: SETTINGS_PAGE_PERMISSIONS[child.key],
  })),
};

export class SitemapService {
  public static getSitemap(): ISitemapItem[] {
    const sitemapArray: ISitemapItem[] = Object.entries(sitemap).map(
      ([, value]) => {
        const sitemapItem: ISitemapItem = {
          key: value?.key,
          title: value?.title,
          url: value?.url,
        };
        return sitemapItem;
      },
    );
    return sitemapArray;
  }

  public static getTopLevelSitemap(): INavItem[] {
    const sitemapList: INavItem[] = [
      sitemap.forms,
      sitemap.formTemplates,
      sitemap.folders,
      sitemap.dataLists,
      sitemap.documentation,
      settings,
      sitemap.platformAdmin,
    ];

    return sitemapList;
  }

  public static getSecondarySitemap(): INavItem[] {
    const sitemapList: INavItem[] = [sitemap.support];

    return sitemapList;
  }
}
