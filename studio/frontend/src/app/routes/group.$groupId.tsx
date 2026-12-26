// SPDX-License-Identifier: AGPL-3.0-only
// Copyright 2026-present the Unsloth AI Inc. team. All rights reserved. See /studio/LICENSE.AGPL-3.0

import { createRoute } from "@tanstack/react-router";
import type { ReactElement } from "react";
import { lazy } from "react";
import { requireAuth } from "../auth-guards";
import { Route as rootRoute } from "./__root";

const GroupPage = lazy(() =>
  import("@/features/chat/group-page").then((m) => ({ default: m.GroupPage })),
);

export const Route = createRoute({
  getParentRoute: () => rootRoute,
  path: "/group/$groupId",
  staticData: { titleKey: "routes.group" },
  beforeLoad: () => requireAuth(),
  component: GroupPageRoute,
});

function GroupPageRoute(): ReactElement {
  const { groupId } = Route.useParams();
  return <GroupPage key={groupId} groupId={groupId} />;
}
