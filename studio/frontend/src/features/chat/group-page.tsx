// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026-present the Unsloth AI Inc. team. All rights reserved. See /studio/LICENSE.AGPL-3.0

// A saved group of chats, opened as panes side by side. The group is a destination: Back returns
// here and the panels rebuild from the saved members. Removing a pane drops that member from the
// group (the chat itself is untouched); removing the last pane returns to the remaining chat on
// /chat, so an emptied group never leaves a blank screen.
//
// This route hosts its own side drawer: the browser panel is a single instance (useBrowserStore),
// fed by whichever pane holds focus. Panes claim focus through focused-pane-store; the handoff
// below turns the claim into a showChat() for that pane's chat. One control strip above the pane
// row summons the drawer for every pane — the panel is outside the panels, as it is on /chat.

import { BrowserToggleButton } from "@/features/browser/browser-toggle";
import { FloatingResizeHandles } from "@/features/browser/floating-frame";
import {
  setBrowserPanelAvailable,
  setPanelViewsAvailable,
} from "@/features/browser/panel-availability";
import { useBrowserPrefsStore } from "@/features/browser/prefs-store";
import { chatKeyOfThread, useBrowserStore } from "@/features/browser/store";
import { useChatGroupsStore } from "@/features/library/chats/groups-store";
import { useNavigate } from "@tanstack/react-router";
import type { ReactElement } from "react";
import { Suspense, lazy, useEffect } from "react";
import { SplitPaneSlot } from "./components/split-pane";
import { useFocusedPaneStore } from "./stores/focused-pane-store";

const BrowserPanel = lazy(() =>
  import("@/features/browser/browser-panel").then((module) => ({
    default: module.BrowserPanel,
  })),
);

export function GroupPage({ groupId }: { groupId: string }): ReactElement {
  const navigate = useNavigate();
  const group = useChatGroupsStore((state) =>
    state.groups.find((candidate) => candidate.id === groupId),
  );
  const dissolveGroup = useChatGroupsStore((state) => state.dissolveGroup);

  // The group vanished (dissolved from the sidebar, or cleared in another window): leave the view.
  useEffect(() => {
    if (group === undefined) {
      navigate({ to: "/chat" });
    }
  }, [group, navigate]);

  // Removing a pane can drop the group below two chats. A one-chat group is not a group: dissolve
  // the entry and reload the surviving chat as the main thread. An emptied group also lands on /chat.
  useEffect(() => {
    if (group === undefined) {
      return;
    }
    if (group.memberIds.length <= 1) {
      dissolveGroup(groupId);
      const [only] = group.memberIds;
      navigate({ to: "/chat", search: only ? { thread: only } : {} });
    }
  }, [group, groupId, dissolveGroup, navigate]);

  // The side drawer belongs to this route: the chat surface declares itself available, the way
  // chat-page does, so the side panel announcement and agent toggles behave as they do on /chat.
  useEffect(() => {
    setPanelViewsAvailable(true);
    setBrowserPanelAvailable(true);
    return () => {
      setPanelViewsAvailable(false);
      setBrowserPanelAvailable(false);
    };
  }, []);

  // One drawer, fed by the focused pane. No pane has claimed focus yet (fresh load, or the claim
  // was released with its pane): the drawer follows the group's first pane. A claim from any pane
  // moves the drawer to that pane's chat; the store banks each chat's panel state, so every pane
  // keeps its own drawer contents.
  const focusedChatKey = useFocusedPaneStore((state) => state.chatKey);
  useEffect(() => {
    if (group === undefined || group.memberIds.length === 0) {
      return;
    }
    const key = focusedChatKey ?? chatKeyOfThread(group.memberIds[0]);
    const store = useBrowserStore.getState();
    if (key !== store.chat) {
      store.closeChatPages();
      store.showChat(key);
    }
  }, [group, focusedChatKey]);

  if (group === undefined) {
    // Rendering nothing for one frame while the effect above navigates away.
    return <div className="flex min-h-0 flex-1" />;
  }

  return <GroupView group={group} groupId={groupId} />;
}

function GroupView({
  group,
  groupId,
}: {
  group: { id: string; memberIds: string[] };
  groupId: string;
}): ReactElement {
  const removeMember = useChatGroupsStore((state) => state.removeMember);
  const panelOpen = useBrowserStore((state) => state.open);
  const browserFloating = useBrowserStore((state) => state.floating);
  const panelOnRight = useBrowserPrefsStore(
    (state) => state.chatSide !== "right",
  );
  const showBrowserPanel = panelOpen;
  const docked = showBrowserPanel && !browserFloating;

  return (
    <div className="flex min-h-0 min-w-0 flex-1 overflow-hidden">
      <div className="flex min-h-0 min-w-0 flex-1 basis-0 flex-col overflow-hidden">
        {/* The one control strip: outside the panes, summoning the drawer for whichever pane
            holds focus. Panes render no controls of their own on this route. */}
        <div className="flex h-[calc(36px*var(--ui-space-scale,1))] shrink-0 items-center gap-1 border-b border-border/70 px-2">
          {panelOnRight ? <span className="min-w-0 flex-1" /> : null}
          <BrowserToggleButton
            active={true}
            besideChat={docked}
            overlaid={false}
          />
          {panelOnRight ? null : <span className="min-w-0 flex-1" />}
        </div>
        <div className="flex min-h-0 min-w-0 flex-1 overflow-hidden">
          {group.memberIds.map((memberId, index) => (
            <div key={memberId} className="contents">
              {index > 0 ? (
                <div
                  aria-hidden={true}
                  className="w-px shrink-0 self-stretch bg-border"
                />
              ) : null}
              <SplitPaneSlot
                threadId={memberId}
                active={true}
                onClose={() => removeMember(groupId, memberId)}
              />
            </div>
          ))}
        </div>
      </div>
      {/* The single side drawer, beside every pane. It reads the chat the focused pane fed it. */}
      {showBrowserPanel ? (
        <div
          data-side-panel-inset=""
          className="chat-artifact-pop-surface flex h-full min-h-0 w-[min(42vw,40rem)] shrink-0 flex-col overflow-visible border-l border-border/70"
        >
          <Suspense fallback={null}>
            <BrowserPanel
              active={true}
              floating={browserFloating}
              floatable={true}
            />
            {browserFloating ? <FloatingResizeHandles /> : null}
          </Suspense>
        </div>
      ) : null}
    </div>
  );
}
