import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import type { EndpointFields } from "./types";

type Props = { initial?: EndpointFields; events: readonly string[] };

function ReceiverFields({ initial }: Pick<Props, "initial">) {
  return (
    <>
      <Label htmlFor="endpoint-url">URL (HTTPS)</Label>
      <Input
        id="endpoint-url"
        name="url"
        type="url"
        required
        pattern="https://.+"
        defaultValue={initial?.url}
      />
      <Label htmlFor="endpoint-description">Description</Label>
      <Input id="endpoint-description" name="description" defaultValue={initial?.description} />
    </>
  );
}

export function WebhookFields({ initial, events }: Readonly<Props>) {
  return (
    <>
      <ReceiverFields initial={initial} />
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium">Events</legend>
        {events.map((event) => (
          <Label key={event}>
            <Checkbox
              name="events"
              value={event}
              defaultChecked={initial?.events.includes(event)}
            />
            {event}
          </Label>
        ))}
      </fieldset>
    </>
  );
}
