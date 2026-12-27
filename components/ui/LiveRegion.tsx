"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { ReactNode } from "react";

export type AnnouncePoliteness = "polite" | "assertive";

export type AnnounceOptions = {
  politeness?: AnnouncePoliteness;
  debounceMs?: number;
};

export type Announcer = {
  announce: (message: string, options?: AnnounceOptions) => void;
  announcePolite: (message: string, debounceMs?: number) => void;
  announceAssertive: (message: string) => void;
  clear: () => void;
};

const NOOP_ANNOUNCER: Announcer = {
  announce: () => {},
  announcePolite: () => {},
  announceAssertive: () => {},
  clear: () => {},
};

const LiveRegionContext = createContext<Announcer>(NOOP_ANNOUNCER);

type ChannelHandles = {
  debounceTimer: ReturnType<typeof setTimeout> | null;
  frameId: number | null;
  fallbackTimer: ReturnType<typeof setTimeout> | null;
};

function createHandles(): ChannelHandles {
  return { debounceTimer: null, frameId: null, fallbackTimer: null };
}

function clearHandles(handles: ChannelHandles) {
  if (handles.debounceTimer !== null) {
    clearTimeout(handles.debounceTimer);
    handles.debounceTimer = null;
  }
  if (handles.frameId !== null && typeof cancelAnimationFrame === "function") {
    cancelAnimationFrame(handles.frameId);
    handles.frameId = null;
  }
  if (handles.fallbackTimer !== null) {
    clearTimeout(handles.fallbackTimer);
    handles.fallbackTimer = null;
  }
}

/**
 * Permanently mounts visually hidden polite (role="status") and assertive (role="alert")
 * live regions so screen readers reliably announce dynamic status updates and errors.
 */
export function LiveRegionProvider({ children }: { children: ReactNode }) {
  const [politeMessage, setPoliteMessage] = useState("");
  const [assertiveMessage, setAssertiveMessage] = useState("");

  const politeHandles = useRef<ChannelHandles>(createHandles());
  const assertiveHandles = useRef<ChannelHandles>(createHandles());

  const scheduleWrite = useCallback(
    (
      message: string,
      handles: ChannelHandles,
      setter: (value: string) => void,
      debounceMs: number,
    ) => {
      const trimmed = message.trim();
      if (!trimmed) return;

      clearHandles(handles);

      const commit = () => {
        // Clear first and write on the next frame so consecutive identical messages
        // (such as repeated "Noted." confirmations) are re-announced by screen readers.
        setter("");
        if (typeof requestAnimationFrame === "function") {
          handles.frameId = requestAnimationFrame(() => {
            handles.frameId = null;
            setter(trimmed);
          });
        } else {
          handles.fallbackTimer = setTimeout(() => {
            handles.fallbackTimer = null;
            setter(trimmed);
          }, 0);
        }
      };

      if (debounceMs > 0) {
        handles.debounceTimer = setTimeout(() => {
          handles.debounceTimer = null;
          commit();
        }, debounceMs);
      } else {
        commit();
      }
    },
    [],
  );

  const announce = useCallback(
    (message: string, options?: AnnounceOptions) => {
      const politeness = options?.politeness ?? "polite";
      const debounceMs = options?.debounceMs ?? 0;
      if (politeness === "assertive") {
        scheduleWrite(
          message,
          assertiveHandles.current,
          setAssertiveMessage,
          debounceMs,
        );
      } else {
        scheduleWrite(
          message,
          politeHandles.current,
          setPoliteMessage,
          debounceMs,
        );
      }
    },
    [scheduleWrite],
  );

  const announcePolite = useCallback(
    (message: string, debounceMs = 0) => {
      scheduleWrite(
        message,
        politeHandles.current,
        setPoliteMessage,
        debounceMs,
      );
    },
    [scheduleWrite],
  );

  const announceAssertive = useCallback(
    (message: string) => {
      scheduleWrite(message, assertiveHandles.current, setAssertiveMessage, 0);
    },
    [scheduleWrite],
  );

  const clear = useCallback(() => {
    clearHandles(politeHandles.current);
    clearHandles(assertiveHandles.current);
    setPoliteMessage("");
    setAssertiveMessage("");
  }, []);

  useEffect(() => {
    const polite = politeHandles.current;
    const assertive = assertiveHandles.current;
    return () => {
      clearHandles(polite);
      clearHandles(assertive);
    };
  }, []);

  const value = useMemo<Announcer>(
    () => ({ announce, announcePolite, announceAssertive, clear }),
    [announce, announcePolite, announceAssertive, clear],
  );

  return (
    <LiveRegionContext.Provider value={value}>
      {children}
      {/* Always-mounted live regions so assistive technologies announce every dynamic update. */}
      <div
        className="sr-only"
        role="status"
        aria-live="polite"
        aria-atomic="true"
        data-live-region="polite"
      >
        {politeMessage}
      </div>
      <div
        className="sr-only"
        role="alert"
        aria-live="assertive"
        aria-atomic="true"
        data-live-region="assertive"
      >
        {assertiveMessage}
      </div>
    </LiveRegionContext.Provider>
  );
}

/**
 * Returns polite and assertive screen-reader announcement helpers.
 * Safely falls back to no-ops when called outside LiveRegionProvider.
 */
export function useAnnouncer(): Announcer {
  return useContext(LiveRegionContext);
}
