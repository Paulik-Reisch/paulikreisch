"use server";

import { revalidateTag } from "next/cache";
import { redirect } from "next/navigation";
import { assertWorthaftMutationOrigin, getWorthaftManagementSession } from '@/lib/worthaft-management-session';
import { refreshWorthaftWordLists } from "@/lib/worthaft-refresh";

/**
 * Drops the cached Worthaft word lists so the next game request reads them
 * again from Firestore. Needed after editing the lists in the Firebase console,
 * which cannot notify the app. Admin session required.
 */
export async function refreshWorthaftWordListsAction(): Promise<void> {
  await assertWorthaftMutationOrigin();
  const result = await refreshWorthaftWordLists({
    getSession: getWorthaftManagementSession,
    expireTag: (tag) => revalidateTag(tag, { expire: 0 }),
  });

  if (result === "unauthenticated") {
    redirect("/worthaft"); // Old admin opens /login; m shows the Studio sign-in link.
  }

  redirect("/worthaft?refreshed=1");
}
