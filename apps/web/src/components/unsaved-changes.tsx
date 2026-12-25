import { useBlocker } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { ConfirmDialog } from "./confirm-dialog";

/** Warns before leaving a page (link, back button, closing the tab) while it holds unsaved changes. */
export function useUnsavedChanges() {
  const [dirty, setState] = useState<ReadonlySet<string>>(new Set());
  /** Read by the blocker synchronously: saving clears it right before navigating away. */
  const current = useRef(dirty);
  const update = (next: ReadonlySet<string>) => {
    current.current = next;
    setState(next);
  };
  /** Pages with several forms name each one. */
  const setDirty = (value: boolean, form = "main") => {
    const next = new Set(current.current);
    if (value) next.add(form);
    else next.delete(form);
    update(next);
  };
  const blocker = useBlocker({
    shouldBlockFn: ({ current: from, next }) => current.current.size > 0 && from.pathname !== next.pathname,
    enableBeforeUnload: () => current.current.size > 0,
    withResolver: true,
  });
  const dialog = (
    <ConfirmDialog
      open={blocker.status === "blocked"}
      title="¿Salir sin guardar?"
      description="Perderás los cambios que hiciste en esta página."
      confirmLabel="Salir sin guardar"
      cancelLabel="Seguir editando"
      onConfirm={() => blocker.proceed?.()}
      onCancel={() => blocker.reset?.()}
    />
  );
  return { dirty: dirty.has("main"), setDirty, discard: () => update(new Set()), dialog };
}
