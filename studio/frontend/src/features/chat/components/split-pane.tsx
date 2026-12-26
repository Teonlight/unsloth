// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026-present the Unsloth AI Inc. team. All rights reserved. See /studio/LICENSE.AGPL-3.0

// A second chat beside the open one, in its own runtime. SideChatInstance in side-chat.tsx is the
// pattern this follows: a detached provider beside the main one, never nested inside it. Unlike a
// side chat, the split holds a whole conversation, so it gets its own header and a title.

import { Thread } from "@/components/assistant-ui/thread";
import { chatKeyOfThread } from "@/features/browser/store";
import { getStoredChatThread } from "@/features/chat/utils/chat-history-storage";
import { useNativeFileDrop } from "@/features/native-intents/use-native-file-drop";
import { useT } from "@/i18n";
import { cn } from "@/lib/utils";
import { useAui } from "@assistant-ui/react";
import { Cancel02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ReactElement } from "react";
import { ChatActiveContext, ChatRuntimeProvider } from "../runtime-provider";
import { useFocusedPaneStore } from "../stores/focused-pane-store";
import { trackThreadScroll } from "../thread-scroll-flag";

/** Panes already floor themselves and the container only divides, so there is no width policy here:
 *  what is too narrow to use, the user narrows away. This is only the pre-resize starting point. */
const SPLIT_PANE_MIN_WIDTH = "22rem";

function SplitPaneHeader({
  title,
  onClose,
}: {
  title: string | null;
  onClose: () => void;
}): ReactElement {
  const t = useT();
  return (
    <div className="flex h-[calc(36px*var(--ui-space-scale,1))] shrink-0 items-center gap-1 px-2">
      <span className="min-w-0 flex-1 truncate text-ui-13 leading-ui-18 text-muted-foreground">
        {title ?? t("chatPage.splitUntitled")}
      </span>
      <button
        type="button"
        aria-label={t("chatPage.splitRemovePane")}
        onClick={onClose}
        className="inline-flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
      >
        <HugeiconsIcon
          icon={Cancel02Icon}
          strokeWidth={1.75}
          className="size-4"
        />
      </button>
    </div>
  );
}

/** Read once on mount: a rename elsewhere must not re-render a pane that may be running. */
function useSplitPaneTitle(threadId: string): string | null {
  const [title, setTitle] = useState<string | null>(null);
  useEffect(() => {
    let canceled = false;
    void getStoredChatThread(threadId)
      .then((record) => {
        if (!canceled) {
          setTitle(record?.title ?? null);
        }
      })
      .catch(() => undefined);
    return () => {
      canceled = true;
    };
  }, [threadId]);
  return title;
}

function SplitPaneView({
  threadId,
  title,
  active,
  onClose,
}: {
  threadId: string;
  title: string | null;
  active: boolean;
  onClose: () => void;
}): ReactElement {
  const aui = useAui();
  const { ref: nativeDrop } = useNativeFileDrop({
    onFiles: async (files) => {
      await Promise.all(
        files.map((file) => aui.composer().addAttachment(file)),
      );
    },
  });
  const attach = useCallback(
    (element: HTMLDivElement | null) => {
      nativeDrop(element);
      const stop = trackThreadScroll(element);
      return () => {
        stop?.();
        nativeDrop(null);
      };
    },
    [nativeDrop],
  );
  // Event-based chords belong to the pane that last held focus: a bubbling listener on this root
  // only fires from inside it, so Esc closes the split only while focus is in the split pane.
  // The main pane and the sidebar keep their own Esc handling untouched.
  const rootRef = useRef<HTMLDivElement | null>(null);
  // One side drawer, fed by the focused pane: interacting inside this pane claims focus, which the
  // route's handoff turns into a showChat() for this pane's chat key. The thread id is the pane's
  // identity; it cannot change while the pane lives.
  const claimFocus = useCallback(() => {
    useFocusedPaneStore
      .getState()
      .claim(`split:${threadId}`, chatKeyOfThread(threadId));
  }, [threadId]);
  const attachRef = useCallback(
    (element: HTMLDivElement | null) => {
      rootRef.current = element;
      attach(element);
    },
    [attach],
  );
  useEffect(() => {
    const element = rootRef.current;
    if (!element) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) {
        return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) {
        return;
      }
      // Radix and the composers preventDefault what they handle; an unclaimed Escape is this pane's.
      event.preventDefault();
      onClose();
    };
    element.addEventListener("keydown", onKeyDown);
    element.addEventListener("pointerdown", claimFocus);
    element.addEventListener("focusin", claimFocus);
    return () => {
      element.removeEventListener("keydown", onKeyDown);
      element.removeEventListener("pointerdown", claimFocus);
      element.removeEventListener("focusin", claimFocus);
    };
  }, [onClose, claimFocus]);
  return (
    <ChatActiveContext.Provider value={active}>
      <div
        ref={attachRef}
        data-thread-scroll-host=""
        data-split-pane=""
        className="relative flex size-full min-h-0 min-w-0 flex-col overflow-hidden bg-background"
      >
        <SplitPaneHeader title={title} onClose={onClose} />
        <Thread hideWelcome={true} />
      </div>
    </ChatActiveContext.Provider>
  );
}

/** The split half of the pair. Detached, so it owns neither the active thread nor the model
 *  picker's claim on it: the main pane stays the chat the app reports as open. */
function SplitPane({
  threadId,
  active,
  onClose,
}: {
  threadId: string;
  active: boolean;
  onClose: () => void;
}): ReactElement {
  const title = useSplitPaneTitle(threadId);
  return (
    <ChatRuntimeProvider
      modelType="base"
      detached={true}
      syncActiveThreadId={false}
      listThreads={false}
      initialThreadId={threadId}
    >
      <SplitPaneView
        threadId={threadId}
        title={title}
        active={active}
        onClose={onClose}
      />
    </ChatRuntimeProvider>
  );
}

/** One chat, in the pane beside the open one. Exported so ChatPage can render it as a sibling of
 *  the base view: each provider runs its own runtime, and nesting one inside another throws. */
export function SplitPaneSlot({
  threadId,
  active,
  onClose,
}: {
  threadId: string;
  active: boolean;
  onClose: () => void;
}): ReactElement {
  // A removed pane must not stay the focused one: drop the claim on unmount so the drawer's next
  // showChat() comes from a pane that still exists.
  useEffect(() => {
    const paneId = `split:${threadId}`;
    return () => useFocusedPaneStore.getState().release(paneId);
  }, [threadId]);
  return (
    <div
      data-split-pane-slot=""
      className={cn(
        "flex min-h-0 min-w-0 flex-1 basis-0 flex-col overflow-hidden",
      )}
      style={{ minWidth: SPLIT_PANE_MIN_WIDTH }}
    >
      <SplitPane threadId={threadId} active={active} onClose={onClose} />
    </div>
  );
}
