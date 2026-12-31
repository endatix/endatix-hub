import { useCallback, useEffect, useState } from "react";
import type {
  LegalDocumentKind,
  LegalVersionEntry,
} from "@/lib/endatix-api/legal/types";
import type { LegalVersionsPage } from "@/lib/endatix-api/legal/legal";
import { Result, type ResultType } from "@/lib/result";
import { listLegalVersionsAction } from "../list-versions.action";

interface Versions {
  items: readonly LegalVersionEntry[];
  page: number;
  totalPages: number;
  loading: boolean;
  error?: string;
}

const FAILED = "Could not load the history.";

export function useVersions(kind: LegalDocumentKind) {
  const [versions, setVersions] = useState<Versions>({
    items: [],
    page: 0,
    totalPages: 1,
    loading: true,
  });

  const load = useCallback(
    async (page: number) => {
      setVersions((shown) => ({ ...shown, loading: true, error: undefined }));
      const result = await listLegalVersionsAction(kind, page).catch(
        (): ResultType<LegalVersionsPage> => Result.error(FAILED),
      );
      setVersions(
        (shown): Versions =>
          Result.isError(result)
            ? { ...shown, loading: false, error: result.message }
            : {
                items:
                  page === 1
                    ? result.value.items
                    : [...shown.items, ...result.value.items],
                page,
                totalPages: result.value.totalPages,
                loading: false,
              },
      );
    },
    [kind],
  );

  useEffect(() => {
    void load(1);
  }, [load]);

  return { ...versions, loadOlder: () => load(versions.page + 1) };
}
