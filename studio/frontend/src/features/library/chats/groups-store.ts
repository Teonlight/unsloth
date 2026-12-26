// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026-present the Unsloth AI Inc. team. All rights reserved. See /studio/LICENSE.AGPL-3.0

// Saved sets of chats that open together as panes in a dedicated /group view. A group is a
// destination, not a param: Back returns to it and the panels rebuild from the saved members.

import { create } from "zustand";
import { persist } from "zustand/middleware";

import { syncAcrossWindows } from "../../../lib/sync-across-windows.ts";

export const CHAT_GROUPS_STORAGE_KEY = "unsloth_chat_groups";

export interface ChatGroup {
  id: string;
  /** Display name, e.g. "Chat B & Chat C". Never recomputed from members: removing a pane does
   *  not rename the group. */
  name: string;
  /** Member chat ids in display order. Order is the pane order. */
  memberIds: string[];
}

export interface ChatGroupsState {
  groups: ChatGroup[];
  createGroup: (name: string, memberIds: string[]) => ChatGroup;
  renameGroup: (id: string, name: string) => void;
  addMembers: (id: string, memberIds: string[]) => void;
  /** Drop one member. The chat itself is untouched; it returns to being an ordinary chat. */
  removeMember: (id: string, memberId: string) => void;
  dissolveGroup: (id: string) => void;
  /** Drop every reference to the given (now deleted) chat ids. A group that falls to one or zero
   *  members is dissolved: a one-chat group is not a group. Returns the ids of dissolved groups so
   *  callers can react (navigate away from a /group view that just lost its home). */
  pruneDeletedChats: (deletedIds: string[]) => string[];
}

function newGroupId(): string {
  return `group-${crypto.randomUUID()}`;
}

function readMembers(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((id): id is string => typeof id === "string")
    : [];
}

export const useChatGroupsStore = create<ChatGroupsState>()(
  persist(
    (set) => ({
      groups: [],
      createGroup: (name, memberIds) => {
        const group: ChatGroup = { id: newGroupId(), name, memberIds };
        set((state) => ({ groups: [...state.groups, group] }));
        return group;
      },
      renameGroup: (id, name) =>
        set((state) => ({
          groups: state.groups.map((group) =>
            group.id === id ? { ...group, name } : group,
          ),
        })),
      addMembers: (id, memberIds) =>
        set((state) => ({
          groups: state.groups.map((group) => {
            if (group.id !== id) {
              return group;
            }
            const additions = memberIds.filter(
              (memberId) => !group.memberIds.includes(memberId),
            );
            return additions.length > 0
              ? { ...group, memberIds: [...group.memberIds, ...additions] }
              : group;
          }),
        })),
      removeMember: (id, memberId) =>
        set((state) => ({
          groups: state.groups.map((group) =>
            group.id === id
              ? {
                  ...group,
                  memberIds: group.memberIds.filter((m) => m !== memberId),
                }
              : group,
          ),
        })),
      dissolveGroup: (id) =>
        set((state) => ({
          groups: state.groups.filter((group) => group.id !== id),
        })),
      pruneDeletedChats: (deletedIds) => {
        if (deletedIds.length === 0) {
          return [];
        }
        const deleted = new Set(deletedIds);
        const dissolved: string[] = [];
        set((state) => {
          const next: ChatGroup[] = [];
          for (const group of state.groups) {
            const remaining = group.memberIds.filter(
              (memberId) => !deleted.has(memberId),
            );
            if (remaining.length === group.memberIds.length) {
              next.push(group);
              continue;
            }
            if (remaining.length <= 1) {
              dissolved.push(group.id);
              continue;
            }
            next.push({ ...group, memberIds: remaining });
          }
          return { groups: next };
        });
        return dissolved;
      },
    }),
    {
      name: CHAT_GROUPS_STORAGE_KEY,
      merge: (persisted, current) => {
        const saved = persisted as Partial<ChatGroupsState> | undefined;
        const groups = Array.isArray(saved?.groups)
          ? (saved.groups as ChatGroup[])
              .filter(
                (group) =>
                  typeof group?.id === "string" &&
                  typeof group?.name === "string" &&
                  Array.isArray(group?.memberIds),
              )
              .map((group) => ({
                id: group.id,
                name: group.name,
                memberIds: readMembers(group.memberIds),
              }))
          : [];
        return { ...current, groups };
      },
    },
  ),
);

syncAcrossWindows(useChatGroupsStore);
