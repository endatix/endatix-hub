import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import type { EndpointFields } from "./types";

type Props = { initial?: EndpointFields; events: readonly string[] };

/** Pre-selected for a new endpoint, as in the endpoint design. */
const DEFAULT_EVENT = "submission_completed";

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

/** The catalog's events, plus any the endpoint already receives that the catalog no longer offers, so a save keeps them. */
function eventChoices({ initial, events }: Props) {
  const kept = initial?.events.filter(event => !events.includes(event)) ?? [];
  return [...events, ...kept];
}

function isSelected(event: string, initial: Props["initial"]) {
  return initial ? initial.events.includes(event) : event === DEFAULT_EVENT;
}

export function WebhookFields({ initial, events }: Readonly<Props>) {
  return (
    <>
      <ReceiverFields initial={initial} />
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium">Events</legend>
        {eventChoices({ initial, events }).map((event) => (
          <Label key={event}>
            <Checkbox name="events" value={event} defaultChecked={isSelected(event, initial)} />
            {event}
          </Label>
        ))}
      </fieldset>
    </>
  );
}
