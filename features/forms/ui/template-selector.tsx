"use client";

import { Check, ChevronsUpDown, Eye } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Drawer,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from "@/components/ui/drawer";
import { cn } from "@/lib/utils";
import { Spinner } from "@/components/loaders/spinner";
import { useMediaQuery } from "@/lib/utils/hooks/use-media-query.hook";
import { STARTER_TEMPLATES } from "@/features/forms/starter-templates/starter-templates";
import {
  isSameChoice,
  matchesSearch,
  type TemplateChoice,
} from "./template-choice";
import {
  useStoredTemplates,
  type StoredTemplates,
} from "./use-stored-templates.hook";

const STARTER_CHOICES = STARTER_TEMPLATES.map(
  (template): TemplateChoice => ({ kind: "starter", template }),
);

interface TemplateSelectorProps {
  onTemplateSelect: (choice: TemplateChoice) => void;
  onPreviewTemplate: (templateId: string) => void;
}

export default function TemplateSelector({
  onTemplateSelect,
  onPreviewTemplate,
}: Readonly<TemplateSelectorProps>) {
  const [open, setOpen] = useState(false);
  const storedTemplates = useStoredTemplates();
  const [selected, setSelected] = useState<TemplateChoice | null>(null);
  const isDesktop = useMediaQuery("(min-width: 768px)");

  const handleSelect = (choice: TemplateChoice) => {
    setSelected(choice);
    onTemplateSelect(choice);
    setOpen(false);
  };

  const trigger = (
    <Button
      variant="outline"
      role="combobox"
      aria-expanded={open}
      className="w-full justify-between"
    >
      {selected ? selected.template.name : "Select a template..."}
      <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
    </Button>
  );
  const list = (
    <TemplateList
      storedTemplates={storedTemplates}
      selected={selected}
      onSelect={handleSelect}
      onPreviewTemplate={onPreviewTemplate}
    />
  );

  return (
    <div className="flex w-full flex-col gap-2">
      {isDesktop ? (
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>{trigger}</PopoverTrigger>
          <PopoverContent
            className="w-[var(--radix-popover-trigger-width)] p-0"
            align="start"
          >
            {list}
          </PopoverContent>
        </Popover>
      ) : (
        <Drawer open={open} onOpenChange={setOpen}>
          <DrawerTrigger asChild>{trigger}</DrawerTrigger>
          <DrawerContent>
            <DrawerHeader>
              <DrawerTitle>Choose a template for your form</DrawerTitle>
            </DrawerHeader>
            <div className="mt-4 border-t">{list}</div>
          </DrawerContent>
        </Drawer>
      )}
      {selected && (
        <div className="text-sm text-muted-foreground">
          {selected.template.description || "No description available."}
        </div>
      )}
    </div>
  );
}

interface TemplateListProps {
  selected: TemplateChoice | null;
  onSelect: (choice: TemplateChoice) => void;
  onPreviewTemplate: (templateId: string) => void;
}

/** The organization's own templates first, then the starters. A failed load keeps the starters. */
function TemplateList({
  storedTemplates: { loading, error, choices },
  ...props
}: Readonly<TemplateListProps & { storedTemplates: StoredTemplates }>) {
  const [search, setSearch] = useState("");
  const stored = choices.filter((choice) => matchesSearch(choice, search));
  // Held back while loading, or the rows would move under the pointer.
  const starters = STARTER_CHOICES.filter(
    (choice) => !loading && matchesSearch(choice, search),
  );

  return (
    <Command shouldFilter={false}>
      <CommandInput
        placeholder="Search templates..."
        value={search}
        onValueChange={setSearch}
      />
      <CommandList>
        {loading && (
          <div className="flex items-center justify-center py-6">
            <Spinner className="h-6 w-6" />
          </div>
        )}
        {error && (
          <p role="alert" className="px-3 py-4 text-sm text-destructive">
            {error}
          </p>
        )}
        {!loading && !error && <CommandEmpty>No templates found.</CommandEmpty>}
        <TemplateGroup heading="Your templates" choices={stored} {...props} />
        <TemplateGroup
          heading="Starter templates"
          choices={starters}
          {...props}
        />
      </CommandList>
    </Command>
  );
}

function TemplateGroup({
  heading,
  choices,
  selected,
  onSelect,
  onPreviewTemplate,
}: Readonly<
  TemplateListProps & { heading: string; choices: TemplateChoice[] }
>) {
  if (choices.length === 0) return null;
  return (
    <CommandGroup heading={heading}>
      {choices.map((choice) => (
        <TemplateOption
          key={choice.template.id}
          choice={choice}
          isSelected={isSameChoice(selected, choice)}
          onSelect={onSelect}
          onPreviewTemplate={onPreviewTemplate}
        />
      ))}
    </CommandGroup>
  );
}

interface TemplateOptionProps {
  choice: TemplateChoice;
  isSelected: boolean;
  onSelect: (choice: TemplateChoice) => void;
  onPreviewTemplate: (templateId: string) => void;
}

function TemplateOption({
  choice,
  isSelected,
  onSelect,
  onPreviewTemplate,
}: Readonly<TemplateOptionProps>) {
  const [hovered, setHovered] = useState(false);
  const { id, name, description } = choice.template;

  return (
    <CommandItem
      value={`${choice.kind}:${id}`}
      onSelect={() => onSelect(choice)}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className="flex h-[60px] items-center justify-between"
    >
      <div className="flex min-w-0 flex-1 items-center">
        <Check
          className={cn(
            "mr-2 h-4 w-4 flex-shrink-0",
            isSelected ? "opacity-100" : "opacity-0",
          )}
        />
        <div className="flex flex-col truncate">
          <span className="truncate">{name}</span>
          {description && (
            <span className="truncate text-xs text-muted-foreground">
              {description}
            </span>
          )}
        </div>
      </div>
      {/* The preview loads a stored template by its id, and starters are not stored. */}
      {choice.kind === "stored" && (
        <div className="flex w-10 flex-shrink-0 items-center gap-2">
          {hovered && (
            <Button
              variant="ghost"
              size="icon"
              aria-label={`Preview ${name}`}
              onClick={(e) => {
                onSelect(choice);
                e.stopPropagation();
                onPreviewTemplate(id);
              }}
            >
              <Eye className="h-4 w-4" />
            </Button>
          )}
        </div>
      )}
    </CommandItem>
  );
}
