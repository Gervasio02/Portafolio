"use client";

import { useMemo, useSyncExternalStore } from "react";
import {
  parseDesk,
  readDeskServerSnapshot,
  readDeskSnapshot,
  subscribeDesk,
} from "@/lib/desk";

/** La mesa que la persona está armando, compartida por toda la tienda. */
export function useDesk() {
  const raw = useSyncExternalStore(
    subscribeDesk,
    readDeskSnapshot,
    readDeskServerSnapshot,
  );
  return useMemo(() => parseDesk(raw), [raw]);
}
