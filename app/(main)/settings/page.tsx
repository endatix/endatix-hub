import Link from "next/link";
import { redirect } from "next/navigation";
import type { Route } from "next";
import { LineChart, UserCog, Users, Wrench, FileDown } from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { auth } from "@/auth";
import { authorization } from "@/features/auth/authorization";
import { getAuthorizedNavItemKeys } from "@/features/navigation/filter-nav-by-auth/server";

// `navKey` ties a card to its entry in the left menu, which decides who sees it.
const SETTINGS_ITEMS = [
  {
    navKey: "organizationGeneral",
    title: "General",
    description:
      "Rename the organization and manage its form behavior, including folder assignment policies.",
    href: "/settings/organization/forms",
    icon: Wrench,
  },
  {
    navKey: "organizationOverview",
    title: "Overview",
    description:
      "Review organization usage across top forms, submissions, and storage.",
    href: "/settings/organization/overview",
    icon: LineChart,
  },
  {
    navKey: "users",
    title: "Users",
    description: "Invite, review, lock, and manage tenant user access.",
    href: "/settings/organization/users",
    icon: Users,
  },
  {
    navKey: "roles",
    title: "Roles",
    description: "Define organization roles and review permission coverage.",
    href: "/settings/organization/roles",
    icon: UserCog,
  },
  {
    navKey: "exportFormats",
    title: "Export formats",
    description:
      "Configure CSV, JSON, and codebook export formats for your organization.",
    href: "/settings/organization/export-formats",
    icon: FileDown,
  },
] as const;

type SettingsItem = (typeof SETTINGS_ITEMS)[number];

export default async function SettingsPage() {
  const session = await auth();
  const { requireHubAccess } = await authorization(session);
  await requireHubAccess();

  const keys = new Set(await getAuthorizedNavItemKeys());
  const items = SETTINGS_ITEMS.filter((item) => keys.has(item.navKey));
  if (items.length === 0) {
    redirect("/settings/security");
  }

  return (
    <div className="space-y-8">
      <div className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight">Settings</h1>
        <p className="max-w-3xl text-muted-foreground">
          Choose a settings area.
        </p>
      </div>

      <section className="space-y-4">
        <div className="space-y-1">
          <h2 className="text-xl font-semibold tracking-tight">Organization</h2>
          <p className="text-sm text-muted-foreground">
            Tenant-level settings shared by everyone in this organization.
          </p>
        </div>
        <Separator />
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {items.map((item) => (
            <SettingsCard key={item.href} item={item} />
          ))}
        </div>
      </section>
    </div>
  );
}

interface SettingsCardProps {
  item: SettingsItem;
}

function SettingsCard({ item }: Readonly<SettingsCardProps>) {
  return (
    <Card>
      <CardHeader>
        <div className="flex items-start gap-3">
          <div className="rounded-md border bg-muted/40 p-2">
            <item.icon className="h-4 w-4 text-muted-foreground" />
          </div>
          <div className="space-y-1">
            <CardTitle className="text-base">{item.title}</CardTitle>
            <CardDescription>{item.description}</CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <Button asChild variant="outline" size="sm">
          <Link href={item.href as Route}>Open {item.title}</Link>
        </Button>
      </CardContent>
    </Card>
  );
}
