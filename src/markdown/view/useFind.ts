import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { clearHighlights, findRanges, paintHighlights } from "./find";

export function useFind(root: RefObject<HTMLElement | null>, active: boolean, contentKey: unknown) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [matchCase, setMatchCase] = useState(false);
  const [index, setIndex] = useState(0);
  const [focusKey, setFocusKey] = useState(0);
  const ranges = useRef<Range[]>([]);
  const [total, setTotal] = useState(0);

  // Recompute on query or content change.
  useEffect(() => {
    if (!open || !active || !root.current) {
      clearHighlights();
      return;
    }
    ranges.current = findRanges(root.current, query, matchCase);
    setTotal(ranges.current.length);
    setIndex(0);
    paintHighlights(ranges.current, 0);
  }, [open, active, query, matchCase, root, contentKey]);

  const go = useCallback((delta: number) => {
    const n = ranges.current.length;
    if (n === 0) return;
    setIndex((i) => {
      const next = (i + delta + n) % n;
      paintHighlights(ranges.current, next);
      return next;
    });
  }, []);

  return {
    open,
    show: () => {
      setOpen(true);
      setFocusKey((k) => k + 1);
    },
    bar: {
      query,
      matchCase,
      current: total === 0 ? 0 : index + 1,
      total,
      focusKey,
      onQuery: setQuery,
      onMatchCase: setMatchCase,
      onNext: () => go(1),
      onPrevious: () => go(-1),
      onClose: () => {
        setOpen(false);
        clearHighlights();
      },
    },
  };
}
