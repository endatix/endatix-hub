"use client";

import { useState } from "react";
import { TriangleAlert } from "lucide-react";
import { TextDiff } from "@/components/text-diff";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

interface ConflictBannerProps {
  documentName: string;
  theirs: string;
  mine: string;
  onUseTheirs: () => void;
  onKeepMine: () => void;
}

interface ConflictChoicesProps {
  comparing: boolean;
  onCompare: () => void;
  onUseTheirs: () => void;
  onKeepMine: () => void;
}

function ConflictChoices({
  comparing,
  onCompare,
  onUseTheirs,
  onKeepMine,
}: Readonly<ConflictChoicesProps>) {
  return (
    <div className="flex flex-wrap gap-2">
      <Button
        type="button"
        variant="outline"
        size="sm"
        aria-expanded={comparing}
        onClick={onCompare}
      >
        Compare
      </Button>
      <Button type="button" variant="outline" size="sm" onClick={onUseTheirs}>
        Use their text
      </Button>
      <Button type="button" size="sm" onClick={onKeepMine}>
        Keep mine
      </Button>
    </div>
  );
}

export function ConflictBanner({
  documentName,
  theirs,
  mine,
  onUseTheirs,
  onKeepMine,
}: Readonly<ConflictBannerProps>) {
  const [comparing, setComparing] = useState(false);
  return (
    <Alert variant="warning">
      <TriangleAlert aria-hidden />
      <AlertTitle className="line-clamp-none">
        The {documentName} draft changed since you opened it.
      </AlertTitle>
      <AlertDescription className="gap-3">
        <p>
          Another platform admin saved it. Your text is still here and is not
          saved.
        </p>
        <ConflictChoices
          comparing={comparing}
          onCompare={() => setComparing(!comparing)}
          onUseTheirs={onUseTheirs}
          onKeepMine={onKeepMine}
        />
        {comparing && (
          <div className="w-full">
            <TextDiff
              before={theirs}
              after={mine}
              beforeLabel="Their text"
              afterLabel="Your text"
              aria-label="Their text compared with yours"
            />
          </div>
        )}
      </AlertDescription>
    </Alert>
  );
}
