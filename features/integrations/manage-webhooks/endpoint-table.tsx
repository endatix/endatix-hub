import { Ellipsis } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { EndpointDialog, EndpointRow } from "./types";

type OpenDialog = (dialog: EndpointDialog) => void;
type RowProps = { endpoint: EndpointRow; open: OpenDialog };

function ActionItems({ endpoint, open }: Readonly<RowProps>) {
  const toggle = endpoint.enabled ? "disable" : "enable";
  const select = (kind: Exclude<EndpointDialog["kind"], "create">) => open({ kind, endpoint });
  return (
    <DropdownMenuGroup>
      <DropdownMenuItem onSelect={() => select("edit")}>Edit</DropdownMenuItem>
      <DropdownMenuItem onSelect={() => select("rotate")}>Rotate secret</DropdownMenuItem>
      <DropdownMenuItem onSelect={() => select(toggle)}>{endpoint.enabled ? "Disable" : "Enable"}</DropdownMenuItem>
      <DropdownMenuItem variant="destructive" onSelect={() => select("delete")}>Delete</DropdownMenuItem>
    </DropdownMenuGroup>
  );
}

function RowActions(props: Readonly<RowProps>) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          size="icon"
          variant="ghost"
          aria-label={`Actions for ${props.endpoint.url}`}
        >
          <Ellipsis />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <ActionItems {...props} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function EndpointSummary({ endpoint }: Pick<RowProps, "endpoint">) {
  return (
    <>
      <span className="font-mono">{endpoint.url}</span>
      <p className="text-muted-foreground">{endpoint.description}</p>
      {endpoint.secretHint && <small>Signing secret hint: {endpoint.secretHint}</small>}
      {endpoint.configurationMessage && <p>{endpoint.configurationMessage}</p>}
    </>
  );
}

function WebhookRow({ endpoint, open }: Readonly<RowProps>) {
  return (
    <TableRow>
      <TableCell>
        <EndpointSummary endpoint={endpoint} />
      </TableCell>
      <TableCell>{endpoint.events.join(", ")}</TableCell>
      <TableCell>
        <Badge variant={endpoint.enabled ? "secondary" : "outline"}>
          {endpoint.enabled ? "Enabled" : "Disabled"}
        </Badge>
      </TableCell>
      <TableCell><RowActions endpoint={endpoint} open={open} /></TableCell>
    </TableRow>
  );
}

type TableProps = { endpoints: EndpointRow[]; open: OpenDialog };

export function EndpointTable({ endpoints, open }: Readonly<TableProps>) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Endpoint</TableHead>
          <TableHead>Events</TableHead>
          <TableHead>Status</TableHead>
          <TableHead className="sr-only">Actions</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {endpoints.map((endpoint) => (
          <WebhookRow key={endpoint.id} endpoint={endpoint} open={open} />
        ))}
      </TableBody>
    </Table>
  );
}
