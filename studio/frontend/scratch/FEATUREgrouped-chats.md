# FEATURE: Grouped Chats (Panel-Based Multi-Chat Viewing)

**Date:** 2026-12-25  
**Status:** In Progress — Core group functionality complete; panel focus/promotion work remaining

---

## Overview

Grouped chats let users save a named set of 2+ chats and view them side-by-side as panes at a dedicated `/group/<id>` route. Groups appear in the sidebar under Pinned, can be created/renamed/dissolved from context menus, and the panes render without the split-pane chrome used by the old `?split=` param.

---

## Completed Work

### 1. Groups Store & Persistence
- **File:** `features/library/chats/groups-store.ts`
- Zustand + persist (localStorage key `unsloth_chat_groups`)
- Interface: `{ id: string; name: string; memberIds: string[] }`
- Actions: `createGroup`, `renameGroup`, `addMembers`, `removeMember`, `dissolveGroup`
- Cross-window sync via `syncAcrossWindows`

### 2. Group Route & Page
- **File:** `app/routes/group.$groupId.tsx` (registered in `app/router.tsx`)
- Lazy-loaded `GroupPage`; extracts `groupId` from route params; `requireAuth()` guard
- **File:** `features/chat/group-page.tsx`
- Renders N `SplitPaneSlot`s in a flex row with dividers
- Per-pane `[×]` button calls `removeMember`
- **Dissolve-to-single:** when `memberIds.length <= 1`, the group dissolves and the surviving chat reloads on `/chat?thread=<id>`
- Empty group → redirect to `/chat`

### 3. Split Pane Component
- **File:** `features/chat/components/split-pane.tsx`
- Header button wired to `chatPage.splitRemovePane` i18n key
- `getStoredChatThread` import fixed (was pointing to wrong module)

### 4. Sidebar Organization
- **File:** `features/chat/stores/sidebar-organization-store.ts`
- `GROUPS_SECTION_KEY` exported
- `resolveSectionOrder` updated: Groups placed directly under Pinned, ahead of custom sections and Projects

### 5. Sidebar UI (app-sidebar.tsx)
- **File:** `components/app-sidebar.tsx` (+598 lines)
- **Group section rendering:** `renderGroupsSection()` — Collapsible section with group rows
- **Group-row menu:** Rename · "Add chats to group" · "Archive all chats" · "Delete all chats" · "Dissolve group"
- **Chat-row menu:** "Add to group" · "Remove from group" (when applicable)
- **Multi-selection menu:** "Add selected to group"
- **Dialog flow (per user decision):**
  - "Add to group" opens *chats mode* — lists existing groups as click-to-add buttons + "New group" button
  - "New group" chains into the create-group dialog, carrying the selected chat IDs
  - "Add chats to group" (from group row) opens *group mode* — checkbox list of chats to add to that group
- **State management:**
  - `addToGroupDialog: { chatIds: string[] } | null` — chats mode
  - `groupModeDialog: { groupId: string; chatIds: string[] } | null` — group mode
  - `groupCreateMoveTarget: { memberIds: string[] } | null` — create dialog
  - `renamingGroup: ChatGroup | null` — rename dialog
- **Handlers:**
  - `handleRemoveFromGroups(chatId)` — removes from group, dissolves if ≤1 remaining
  - `handleArchiveGroupMembers(group)` — archives all members, dissolves group
  - `handleDeleteGroupMembers(group)` — deletes all members, dissolves group
  - `handleDissolveGroup(groupId)` — dissolves without affecting chats
  - `handleRenameGroup(group, name)` — renames group
  - `handleAddToGroup(groupId, memberIds)` — adds chats to group
  - `handleCreateGroup(name, memberIds)` — creates new group

### 6. Dialog Components
- `GroupRenameDialogBody` — name input
- `AddToGroupDialogBody` — lists groups + "New group" button (chats mode)
- `AddChatsToGroupDialogBody` — checkbox list of chats (group mode)
- `GroupCreateDialogBody` — name input for new group

### 7. Icon Fix
- `Columns2Icon` → `Columns2` (correct export from `@hugeicons/core-free-icons`)
- Fixed in 3 usage sites

### 8. i18n
- **File:** `i18n/locales/en.ts` (+11 keys)
- `shell.selection.addToGroup`, `addToGroupPlural`, `removeFromGroup`, `renameGroup`, `newGroup`, `addChatsToGroup`, `groupOptions`, `archiveGroupMembers`, `deleteGroupMembers`, `dissolveGroup`, `alreadyInGroup`
- `shell.sections.groups`

### 9. Verification
- ✅ `tsc -b` — clean
- ✅ `biome check` — no new errors (2 pre-existing errors in app-sidebar.tsx match HEAD)
- ✅ `i18n:check` — passes parity

---

## Remaining Work (as of 2026-12-25, all four items CLOSED)

### 1. Delete-via-confirm doesn't dissolve group — DONE
- `groups-store.ts` gained `pruneDeletedChats(deletedIds)`: drops deleted ids from every group,
  dissolves any group falling to <=1 member, returns dissolved ids.
- Wired into `deleteChatWithCleanup` (every delete path funnels through it) and the `clearAll`
  branch of `commitDelete` (dissolves all groups).
- Group-page's vanished-group effect navigates away automatically.

### 2. Focus-scoped `showChat` handoff — DONE
- New `features/chat/stores/focused-pane-store.ts`: zustand, non-persisted.
  `claim(paneId, chatKey)` / `release(paneId)`.
- `SplitPaneView` claims on pointerdown+focusin inside its root; `SplitPaneSlot` releases on unmount.
- `chat-page.tsx` handoff effect (active only when `splitTargetThreadId !== null`): while a split
  pane holds the claim the drawer shows that pane's chat; when the claim clears, the drawer returns
  to the main chat. Main pane attaches a competing claim so clicking back into it takes the drawer home.
- `group-page.tsx` owns the same handoff for /group/*: no claim yet -> drawer follows the group's
  first pane; any claim -> drawer shows that pane's chat.

### 3. Control strip promotion — DONE
- `group-page.tsx` hosts its own side drawer: sets `setPanelViewsAvailable`/`setBrowserPanelAvailable`
  on mount (the same flags chat-page sets), renders a docked `BrowserPanel` host beside the panes
  (with `FloatingResizeHandles` when floating), and renders ONE promoted `BrowserToggleButton`
  strip above the pane row. Panes render no controls of their own on this route.
- `BrowserPanel` is store-driven and aui-free, so it hosts fine outside chat-page.

### 4. Retire `?split=` — DONE (alias, per judgement call)
- Sidebar "Open in split pane" (chat-row) -> `openGroupWithChat`: creates a 2+ member group and
  navigates to /group/<id>.
- Sidebar "Open selected in split pane" (selection menu) -> `openGroupFromSelection`: groups the
  selection, navigates to /group/<id>.
- `defaultGroupName(memberIds)` names automatic groups from member titles ("A & B"), falling back
  to "Group of N" / "Group".
- `?split=` stays working read-only on /chat for old links (chat-page untouched in that respect).
- Dead code removed: `openChatInSplit`, `openSelectedChatsInSplit`.

### Verification (final)
- `tsc -b`: clean
- `i18n:check`: passes parity
- `biome`: new files clean (1 pre-existing-style noVoid warning in split-pane.tsx); tracked files
  match HEAD baseline (5 errors / 39 warnings, no new errors introduced)

### Known refinements (not blockers)
- If a split pane holds focus and the user switches the MAIN chat, the drawer jumps to the new
  main chat (chat-page's layout effect fires showChat). The split pane only re-claims on its next
  interaction. Fix: re-assert the focused pane's key after a main-chat change.
- `openGroupWithChat` with only one qualifying chat is a no-op (group needs >=2 members); the menu
  item is not disabled in that case.

## Technical Notes

### Focus Model (target)
```
┌────────────────────────────────────────────────┐
│  exactly one pane is "the focused window"      │
│  focused pane ──calls──> showChat(its chat key)│
│  everything else: untouched                    │
└────────────────────────────────────────────────┘

Main pane focused:          Split/group pane focused:
┌──────────┬──────────┐     ┌──────────┬──────────┐
│ main     │ pane B   │     │ main     │ pane B   │
│  chat    │  chat    │     │ ----    │  chat B  │
│ [drawer  │          │     │ [drawer  │          │
│  A tabs] │          │     │  B tabs] │          │
└──────────┴──────────┘     └──────────┴──────────┘
 click into B ──────────────────────────────────►
 rail re-populates with B's tabs; A's state banks
```

### Control Strip Promotion (target)
```
┌──────────────────────────────────────────┐
│  [route-level header]            [▣ ▤ …] │  ← ONE set of controls,
├──────────────┬───────────────────────────┤    rendered by route shell
│              │                           │    OUTSIDE the panes
│   main pane  │        pane B             │
│              │                           │
└──────────────┴───────────────────────────┘
```

### Key Architectural Facts
1. **Drawer is already app-level** — `useBrowserStore` is global zustand; ChatPage just toggles it. Only the *button* is pane-local.
2. **`openSurface({surface})` is store-level** — any control anywhere can call it; no plumbing into panes needed.
3. **Per-chat scoping preserved automatically** — the promoted control still reads `useBrowserStore.state.chat`, populated by the focused pane via the `showChat` handoff.

---

## Testing Checklist

- [ ] Create group from chat selection -> group appears in sidebar
- [ ] Rename group -> name updates
- [ ] "Add chats to group" from group-row menu -> selected chats become panes
- [ ] Remove pane via [x] -> pane removed, rest of group persists
- [ ] Remove down to one pane -> group dissolves, surviving chat reloads on /chat
- [ ] "Add to group" from chat row -> dialog lists groups + "New group" button
- [ ] "New group" -> create dialog -> group created carrying the selected chats
- [ ] Multi-select chats -> "Add selected to group" -> dialog carries all selections
- [ ] "Archive all chats" from group menu -> all members archived, group dissolved
- [ ] "Delete all chats" from group menu -> all members deleted, group dissolved (confirm flow: see open issue #1)
- [ ] "Dissolve group" -> group entry removed, chats untouched
- [ ] Focus pane B -> drawer shows B's tabs; focus main -> main's tabs (once focus handoff lands)
- [ ] Route-level control strip appears on /group/* only (once promotion lands)
- [ ] Old ?split= surfaces behave correctly during retirement

---

## Environment

- **Repo:** `g:/git/unsloth` (fork under `Teonlight`, reset to upstream `b9e1bf0b`; clean except frontend edits)
- **Typecheck:** `node node_modules/typescript/bin/tsc -b --pretty false` in `studio/frontend` (needs `export LOCALAPPDATA="$HOME/AppData/Local"` for node to work)
- **Lint:** `node_modules/.bin/biome check <files>` (2 pre-existing errors in app-sidebar.tsx match HEAD)
- **i18n:** `node --experimental-strip-types --no-warnings src/i18n/check-parity.ts`

---

## References

- **Groups store:** Zustand + persist pattern with cross-window sync (`groups-store.ts`)
- **Focus model:** `useBrowserStore.showChat()` banks per-chat panel state (`open`, `activeTabId`, `fullView`, `floating`)
- **Control promotion:** `openSurface({surface})` is store-level, not component-level
- **Sidebar sections:** `resolveSectionOrder` places Groups directly under Pinned
- **i18n:** `useT()` is typed against `TranslationKey` — all keys used in code must exist in `en.ts` or typecheck fails

---

**End of feature spec.**

## Upstream Conflict Audit (2026-12-26)

`origin/main` is 633 commits ahead of our base (`b9e1bf0b`). Checked via `git merge-tree` (zero conflicts vs. our base) and by applying our full diff + new files onto latest `origin/main` in a throwaway worktree, then typechecking.

### Expected hand-resolutions when rebasing onto origin/main

1. **`chat-page.tsx` — one textual conflict.** Upstream added `projectId={view.projectId}` to `<SideChatHost>` (commit from side-chat-in-project work) directly above the block where our `SplitPaneSlot` render was inserted. Resolution: keep both — the upstream `SideChatHost` line with `projectId`, followed by our `splitTargetThreadId` / `SplitPaneSlot` block unchanged.
2. **`app-sidebar.tsx` — applies cleanly but breaks at compile.** Upstream commit `441d12b3` ("Studio: scrolling the chat list and switching pages cost less...") dropped the plain `ContextMenu` import and moved row wrappers to a lazy-build `RowContextMenu`. Our group section uses `<ContextMenu key={group.id}>`, so after merge `tsc` fails with `Cannot find name 'ContextMenu'`. Fix: re-add `ContextMenu` to the import block from `@/components/ui/context-menu` (the component still exists; only the sidebar's import was removed). Verified: merged tree passes `tsc -b`, i18n parity, and biome at baseline after this one-line import fix.
3. **Optional consistency upgrade:** migrate group rows to `RowContextMenu` + function-form `NonModalDropdownMenu` children (upstream's new lazy-build pattern). Buys the same perf win and removes the import fragility. Not required for correctness.

### API-compatibility audit (all clear)

- `NonModalDropdownMenu`: upstream widened `children` to `ReactNode | (() => ReactNode)` — our node form still valid.
- `newChatAsDefaultAssistant` signature changed upstream (`router.history`, `openThread`, `plain`) — our diff does not touch its call sites.
- `Thread` still accepts `hideWelcome`; `BrowserToggleButton` props unchanged.
- `useBrowserStore.showChat` / `chatKeyOfThread` untouched (store churn is additive: `isBlankTab`, `tabOnlyEdits`).
- Zero upstream churn on: `panel-availability.ts`, `prefs-store.ts`, `floating-frame.tsx`, `use-native-file-drop.ts`, `i18n/index.ts`, `router.tsx`, `chat-search.ts`, `sidebar-organization-store.ts`.
- All five new file paths are novel — no upstream file occupies them.

### Baseline verification (current working tree)

- `tsc -b`: clean. i18n parity: passes.
- Biome on the six tracked edited files: 9 errors / 64 warnings — **byte-identical to HEAD baseline** (verified by re-running biome against a HEAD worktree). Zero new issues from our edits.
