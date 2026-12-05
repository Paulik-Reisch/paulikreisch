"use server";

import { revalidateTag } from 'next/cache';
import { assertWorthaftMutationOrigin, getWorthaftManagementSession } from '@/lib/worthaft-management-session';
import { WORTHAFT_WORD_LISTS_CACHE_TAG } from '@/lib/worthaft-cache-policy';
import { saveWorthaftLists, dismissWorthaftEntry, type SaveListsRequest, type ModerationKind } from '@/lib/worthaft-editor-service';
import { resolveWorthaftSuggestion } from '@/lib/worthaft-suggestion-resolution';
import { commitWorthaftLists, deleteWorthaftModerationEntry, resolveWorthaftSuggestionEntry, loadWorthaftEditorLists, loadWorthaftModeration } from '@/lib/worthaft-editor-repository';

const dependencies = {
  authorize: async () => {
    await assertWorthaftMutationOrigin();
    return (await getWorthaftManagementSession())?.user ?? null;
  },
  commitLists: commitWorthaftLists,
  expireLists: () => revalidateTag(WORTHAFT_WORD_LISTS_CACHE_TAG, { expire: 0 }),
  deleteEntry: deleteWorthaftModerationEntry,
};

export async function saveListsAction(request: SaveListsRequest) {
  return saveWorthaftLists(request, dependencies);
}
export async function dismissEntryAction(kind: unknown, id: unknown, revision: unknown) {
  return dismissWorthaftEntry(kind, id, revision, dependencies);
}
export async function reloadListsAction() {
  await assertWorthaftMutationOrigin();
  return loadWorthaftEditorLists();
}
export async function loadModerationAction(kind: ModerationKind, cursor: string | null) {
  await assertWorthaftMutationOrigin();
  return loadWorthaftModeration(kind, cursor);
}
export async function resolveSuggestionAction(kind: unknown, id: unknown, revision: unknown, decision: unknown, acknowledgeSchedule: unknown) {
  return resolveWorthaftSuggestion(kind, id, revision, decision, acknowledgeSchedule, {
    authorize: dependencies.authorize,
    resolve: resolveWorthaftSuggestionEntry,
    expireLists: dependencies.expireLists,
  });
}
