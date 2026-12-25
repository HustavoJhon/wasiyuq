import { useBlocker } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { ConfirmDialog } from "./confirm-dialog";

/** Warns before leaving a page (link, back button, closing the tab) while it holds unsaved changes. */
export function useUnsavedChanges() {
  const [dirty, setState] = useState(false);
  /** Read by the blocker synchronously: saving clears it right before navigating away. */
  const current = useRef(false);
  const setDirty = (value: boolean) => {
    current.current = value;
    setState(value);
  };
  const blocker = useBlocker({
    shouldBlockFn: ({ current: from, next }) => current.current && from.pathname !== next.pathname,
    enableBeforeUnload: () => current.current,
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
  return { dirty, setDirty, dialog };
}
