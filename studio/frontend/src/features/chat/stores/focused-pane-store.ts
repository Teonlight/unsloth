// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026-present the Unsloth AI Inc. team. All rights reserved. See /studio/LICENSE.AGPL-3.0

// Which pane last held focus. The side drawer is a single instance (useBrowserStore); the pane
// that holds focus is the one that populates it, via a showChat() handoff performed by whoever
// owns the chat keys. Panes register with a stable id and their chat key; the store keeps only
// the focused pair, and clearing a pane drops the focus claim so the next pane to be interacted
// with takes over. Not persisted: focus does not survive a reload, and the default on load is
// whatever the main view shows.

import { create } from "zustand";

export interface FocusedPaneState {
  paneId: string | null;
  chatKey: string | null;
  /** A pane claims focus when the user interacts with it (pointerdown or focusin inside it). */
  claim: (paneId: string, chatKey: string) => void;
  /** A pane unmounts: drop the claim if it was the focused one. */
  release: (paneId: string) => void;
}

export const useFocusedPaneStore = create<FocusedPaneState>()((set) => ({
  paneId: null,
  chatKey: null,
  claim: (paneId, chatKey) =>
    set((state) =>
      state.paneId === paneId && state.chatKey === chatKey
        ? state
        : { paneId, chatKey },
    ),
  release: (paneId) =>
    set((state) =>
      state.paneId === paneId ? { paneId: null, chatKey: null } : state,
    ),
}));
