import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
} from "@/components/ui/sidebar";
import { INavItem } from "@/types/navigation-models";
import { ChevronRight } from "lucide-react";
import { Route } from "next";
import Link from "next/link";
import { usePathname } from "next/navigation";

interface SidebarNavItemProps extends React.ComponentProps<
  typeof SidebarMenuButton
> {
  item: INavItem;
  isCollapsed?: boolean;
}

/** A parent is current on its own page and on any of its children's. */
function isCurrent(item: INavItem, pathname: string): boolean {
  return (
    pathname === item.url ||
    (item.children?.some(
      (child) => !child.isSectionHeader && pathname === child.url,
    ) ??
      false)
  );
}

/** A function, not a component: `asChild` hands its props to the `Link` itself. */
function renderLink(item: INavItem, iconClassName: string) {
  return (
    <Link
      href={item.url as Route}
      target={item.external ? "_blank" : undefined}
    >
      {item.icon && <item.icon className={iconClassName} />}
      <span>{item.title}</span>
    </Link>
  );
}

function SidebarNavSubItem({
  item,
  pathname,
}: Readonly<{ item: INavItem; pathname: string }>) {
  if (item.isSectionHeader) {
    return (
      <SidebarMenuSubItem>
        <div className="px-2 py-2 text-[0.68rem] font-semibold tracking-wider text-muted-foreground uppercase">
          {item.title}
        </div>
      </SidebarMenuSubItem>
    );
  }

  return (
    <SidebarMenuSubItem>
      <SidebarMenuSubButton asChild isActive={pathname === item.url}>
        {renderLink(item, "h-4 w-4")}
      </SidebarMenuSubButton>
    </SidebarMenuSubItem>
  );
}

export function SidebarNavItem({
  item,
  isCollapsed = false,
  ...props
}: Readonly<SidebarNavItemProps>) {
  const pathname = usePathname();
  const hasChildren = (item.children?.length ?? 0) > 0;
  const isActive = isCurrent(item, pathname);

  if (hasChildren && isCollapsed && item.url) {
    return (
      <SidebarMenuItem>
        <SidebarMenuButton asChild tooltip={item.title} {...props}>
          {renderLink(item, "h-5 w-5")}
        </SidebarMenuButton>
      </SidebarMenuItem>
    );
  }

  if (hasChildren) {
    return (
      <Collapsible asChild defaultOpen={isActive} className="group/collapsible">
        <SidebarMenuItem>
          <div className="flex items-center gap-1">
            <SidebarMenuButton
              asChild
              isActive={isActive}
              tooltip={item.title}
              className="flex-1"
              {...props}
            >
              {renderLink(item, "h-5 w-5")}
            </SidebarMenuButton>
            <CollapsibleTrigger asChild>
              <SidebarMenuButton
                type="button"
                tooltip={`Toggle ${item.title}`}
                className="w-8 shrink-0 justify-center px-0"
              >
                <ChevronRight className="transition-transform duration-200 group-data-[state=open]/collapsible:rotate-90" />
              </SidebarMenuButton>
            </CollapsibleTrigger>
          </div>
          <CollapsibleContent>
            <SidebarMenuSub>
              {item.children?.map((subItem) => (
                <SidebarNavSubItem
                  key={subItem.title}
                  item={subItem}
                  pathname={pathname}
                />
              ))}
            </SidebarMenuSub>
          </CollapsibleContent>
        </SidebarMenuItem>
      </Collapsible>
    );
  }

  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        asChild
        isActive={isActive}
        tooltip={item.title}
        {...props}
      >
        {renderLink(item, "h-5 w-5")}
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}
