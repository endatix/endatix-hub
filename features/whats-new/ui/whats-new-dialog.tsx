"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  ResponsivePanel,
  ResponsivePanelBody,
  ResponsivePanelDescription,
  ResponsivePanelFooter,
  ResponsivePanelHeader,
  ResponsivePanelTitle,
} from "@/components/ui/responsive-panel";
import { useBrand } from "@/lib/branding/client";
import { pickReleases } from "../pick-releases";
import { RELEASES } from "../releases";
import type { ReleasePage } from "../types";

interface WhatsNewDialogProps {
  open: boolean;
  /** The edition the person had seen when the dialog opened. */
  seenBefore: number | null;
  onClose: () => void;
}

export default function WhatsNewDialog({
  open,
  seenBefore,
  onClose,
}: Readonly<WhatsNewDialogProps>) {
  const openerRef = useRef<Element | null>(null);
  return (
    <ResponsivePanel
      open={open}
      onOpenChange={(next) => !next && onClose()}
      desktopType="simple"
      dialogContentClassName="sm:max-w-xl"
      drawerContentClassName="h-auto"
      onOpenAutoFocus={() => {
        openerRef.current = document.activeElement;
      }}
      onCloseAutoFocus={(event) => {
        event.preventDefault();
        if (openerRef.current instanceof HTMLElement) openerRef.current.focus();
      }}
    >
      <WhatsNewPages seenBefore={seenBefore} onClose={onClose} />
    </ResponsivePanel>
  );
}

function WhatsNewPages({
  seenBefore,
  onClose,
}: Readonly<Pick<WhatsNewDialogProps, "seenBefore" | "onClose">>) {
  const brand = useBrand();
  const [{ index, isTurned }, setPosition] = useState({
    index: 0,
    isTurned: false,
  });
  const turnTo = (next: number) => setPosition({ index: next, isTurned: true });
  const pages = pickReleases(RELEASES, seenBefore).flatMap((release) =>
    release.pages.map((page) => ({ ...page, version: release.version })),
  );
  const page = pages[index];
  const isLast = index === pages.length - 1;

  return (
    <>
      <ResponsivePanelHeader>
        <ResponsivePanelTitle>
          What&apos;s new in {brand.shortName} {page.version}
        </ResponsivePanelTitle>
        <ResponsivePanelDescription>
          {index + 1} of {pages.length}
        </ResponsivePanelDescription>
      </ResponsivePanelHeader>
      <ResponsivePanelBody>
        <PageContent key={index} page={page} isTurned={isTurned} />
      </ResponsivePanelBody>
      <ResponsivePanelFooter>
        {!isLast && (
          <Button variant="ghost" className="sm:mr-auto" onClick={onClose}>
            Close
          </Button>
        )}
        {index > 0 && (
          <Button variant="outline" onClick={() => turnTo(index - 1)}>
            Back
          </Button>
        )}
        <Button onClick={() => (isLast ? onClose() : turnTo(index + 1))}>
          {isLast ? "Close" : "Next"}
        </Button>
      </ResponsivePanelFooter>
    </>
  );
}

/** A turned page takes the focus: a screen reader reads it, and no button that went away keeps it. */
function PageContent({
  page,
  isTurned,
}: Readonly<{ page: ReleasePage; isTurned: boolean }>) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (isTurned) headingRef.current?.focus();
  }, [isTurned]);

  return (
    <section className="grid gap-3">
      {page.image && <PageImage image={page.image} />}
      <h3
        ref={headingRef}
        tabIndex={-1}
        className="text-base font-semibold outline-none"
      >
        {page.title}
      </h3>
      {page.body.split("\n\n").map((paragraph) => (
        <p key={paragraph} className="text-sm text-muted-foreground">
          {paragraph}
        </p>
      ))}
    </section>
  );
}

/** Only the image of the theme in use is loaded: the other one is not displayed. */
function PageImage({
  image: { light, dark, alt },
}: Readonly<{ image: NonNullable<ReleasePage["image"]> }>) {
  return (
    <>
      <Image
        src={light}
        alt={alt}
        className="h-auto w-full rounded-md border dark:hidden"
      />
      <Image
        src={dark}
        alt={alt}
        className="hidden h-auto w-full rounded-md border dark:block"
      />
    </>
  );
}
