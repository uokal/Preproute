import { useCallback, useEffect, useRef } from "react";
import { useBlocker } from "react-router-dom";

const MESSAGE = "You have unsaved changes. Are you sure you want to leave?";

export const useUnsavedChanges = (enabled: boolean) => {
  const allowNextNavigation = useRef(false);
  const blocker = useBlocker(enabled);

  useEffect(() => {
    if (!enabled) return undefined;

    const beforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = MESSAGE;
      return MESSAGE;
    };

    window.addEventListener("beforeunload", beforeUnload);

    return () => {
      window.removeEventListener("beforeunload", beforeUnload);
    };
  }, [enabled]);

  useEffect(() => {
    if (blocker.state !== "blocked") return;
    if (allowNextNavigation.current) {
      allowNextNavigation.current = false;
      blocker.proceed();
      return;
    }
    if (window.confirm(MESSAGE)) blocker.proceed();
    else blocker.reset();
  }, [blocker]);

  const confirmNavigation = useCallback(
    (onConfirm: () => void) => {
      if (!enabled) {
        onConfirm();
        return;
      }
      if (window.confirm(MESSAGE)) {
        allowNextNavigation.current = true;
        onConfirm();
      }
    },
    [enabled]
  );

  const bypassNavigation = useCallback((navigate: () => void) => {
    if (enabled) allowNextNavigation.current = true;
    navigate();
  }, [enabled]);

  return { confirmNavigation, bypassNavigation };
};
