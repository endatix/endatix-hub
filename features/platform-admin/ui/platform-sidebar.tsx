"use client";

import Link from "next/link";
import {
  ArrowLeft,
  Building2,
  FileText,
  HardDrive,
  Inbox,
  KeyRound,
  Mail,
  Server,
  Shield,
  ShieldCheck,
  UserCog,
} from "lucide-react";
import { SidebarAccount } from "@/components/layout-ui/sidebar/sidebar-account";
import { SidebarNavItem } from "@/components/layout-ui/sidebar/sidebar-nav-item";
import { Badge } from "@/components/ui/badge";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar";
import { BrandLogo } from "@/lib/branding/client";
import type { INavItem } from "@/types/navigation-models";

const ACCESS: INavItem[] = [
  { key: "overview", title: "Overview", url: "/platform", icon: Shield },
  {
    key: "tenants",
    title: "Tenants",
    url: "/platform/tenants",
    icon: Building2,
  },
  {
    key: "signupRequests",
    title: "Sign-up requests",
    url: "/platform/signup-requests",
    icon: Inbox,
  },
  {
    key: "admins",
    title: "Platform admins",
    url: "/platform/admins",
    icon: UserCog,
  },
];

const LEGAL: INavItem[] = [
  {
    key: "terms",
    title: "Terms of Service",
    url: "/platform/terms",
    icon: FileText,
  },
  {
    key: "privacy",
    title: "Privacy notice",
    url: "/platform/privacy",
    icon: ShieldCheck,
  },
];

const CONFIGURATION: INavItem[] = [
  {
    key: "auth",
    title: "Auth",
    url: "/platform/configuration/auth",
    icon: KeyRound,
  },
  {
    key: "email",
    title: "Email",
    url: "/platform/configuration/email",
    icon: Mail,
  },
  {
    key: "storage",
    title: "Storage",
    url: "/platform/configuration/storage",
    icon: HardDrive,
  },
  {
    key: "environment",
    title: "Environment",
    url: "/platform/configuration/environment",
    icon: Server,
  },
];

interface PlatformSidebarProps {
  /** Sign-up requests come with the SaaS add-on. */
  showSaasPages: boolean;
  /** Legal also needs terms acceptance. */
  showLegalPages: boolean;
  /** Absent during a support session: the way back would lead to the customer. */
  backLabel?: string;
}

function PlatformSidebarHeader({
  backLabel,
}: Readonly<{ backLabel?: string }>) {
  return (
    <SidebarHeader>
      <div className="flex items-center gap-2 py-2 group-data-[collapsible=icon]:justify-center">
        <span className="hidden group-data-[collapsible=icon]:flex">
          <BrandLogo variant="icon" className="size-8 shrink-0" />
        </span>
        <span className="flex min-w-0 items-center gap-2 group-data-[collapsible=icon]:hidden">
          <BrandLogo variant="lockup" priority />
          <Badge variant="secondary">Platform</Badge>
        </span>
      </div>
      {backLabel && (
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton asChild tooltip={backLabel}>
              <Link href="/forms">
                <ArrowLeft />
                <span>{backLabel}</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      )}
    </SidebarHeader>
  );
}

/** The Admin area's own menu, which takes the place of the organization's. */
export function PlatformSidebar({
  showSaasPages,
  showLegalPages,
  backLabel,
}: Readonly<PlatformSidebarProps>) {
  const isCollapsed = useSidebar().state === "collapsed";
  const access = showSaasPages
    ? ACCESS
    : ACCESS.filter((item) => item.key !== "signupRequests");
  const groups = [
    { label: "Tenants and access", items: access },
    ...(showLegalPages ? [{ label: "Legal", items: LEGAL }] : []),
    { label: "Configuration", items: CONFIGURATION },
  ];

  return (
    <Sidebar collapsible="icon">
      <PlatformSidebarHeader backLabel={backLabel} />
      <SidebarContent>
        {groups.map((group) => (
          <SidebarGroup key={group.label}>
            <SidebarGroupLabel>{group.label}</SidebarGroupLabel>
            <SidebarMenu>
              {group.items.map((item) => (
                <SidebarNavItem
                  key={item.key}
                  item={item}
                  isCollapsed={isCollapsed}
                />
              ))}
            </SidebarMenu>
          </SidebarGroup>
        ))}
      </SidebarContent>
      <SidebarAccount isPlatformAdmin />
      <SidebarRail />
    </Sidebar>
  );
}
