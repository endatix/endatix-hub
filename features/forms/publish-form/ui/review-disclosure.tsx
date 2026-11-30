import {createContext, useContext, useState, type ReactNode} from "react";

function useDisclosures() {
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const [tab,setTab] = useState("summary");
  function toggle(key:string) {
    setExpanded(previous=>{
      const next = new Set(previous);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }
  return {expanded,toggle,tab,setTab};
}

const ReviewContext = createContext<ReturnType<typeof useDisclosures> | null>(null);

/** Lives above the dialog portal so parking does not discard the author's place. */
export function ReviewDisclosureProvider({children}:Readonly<{children:ReactNode}>) {
  const disclosure = useDisclosures();
  return <ReviewContext.Provider value={disclosure}>{children}</ReviewContext.Provider>;
}

export function useReviewDisclosure(key:string) {
  const review = useContext(ReviewContext);
  const [local,setLocal] = useState(false);
  return {open:review?.expanded.has(key) ?? local, toggle:()=>review ? review.toggle(key) : setLocal(value=>!value)};
}

export function useComparisonTab() {
  const review = useContext(ReviewContext);
  return {value:review?.tab,onValueChange:review?.setTab};
}
