<script lang="ts">
  // the unified cross-account views at the top of the sidebar. unified inbox is
  // the default selection. flagged shows a total (flagged are not "unread"), the
  // others show unread counts. rows drag to reorder; the order is stored as a
  // list of view keys, since the views themselves are computed, not rows.
  import { IconTrash, IconPin, IconPinnedOff, IconPaperclip } from '@tabler/icons-svelte'
  import { attachmentsOpen, openAttachments } from '../../stores/attachments'
  import { unifiedViewIcon } from '../../lib/unifiedviewicons'
  import SidebarRow from './SidebarRow.svelte'
  import type { UnifiedView, ViewKey } from '../../lib/types'
  import { selection, selectView } from '../../stores/selection'
  import { prefs, railPinIds, toggleRailPin } from '../../stores/prefs'
  import { reorder, type ReorderDetail } from '../../lib/reorder'
  import { refreshSidebar, sidebar } from '../../stores/accounts'
  import { openContextMenu, type MenuEntry } from '../../stores/contextmenu'
  import { openEmptyAllTrash } from '../../stores/folderdialog'
  import { reorderUnifiedViews } from '../../lib/api'
  import { toastError, errorMessage } from '../../stores/toast'
  import { t } from '../../lib/i18n'

  export let views: UnifiedView[]

  async function onReorder(event: CustomEvent<ReorderDetail>): Promise<void> {
    try {
      await reorderUnifiedViews(event.detail.ids)
    } catch (err) {
      toastError(errorMessage(err))
    }
    // reload either way, so the rows end up showing what was actually stored.
    await refreshSidebar()
  }

  // flagged and drafts read better as totals; the rest show unread. the flagged
  // count (and its bold styling, which follows count > 0) can be hidden while the
  // entry stays, via the setting.
  function badgeCount(view: UnifiedView, showFlagged: boolean): number {
    if (view.key === 'flagged') {
      return showFlagged ? view.totalCount : 0
    }
    // the unified inbox is the default view and its unread count is already
    // on each account's inbox and the dock badge; a third copy is noise.
    if (view.key === 'inbox') {
      return 0
    }
    return view.key === 'drafts' ? view.totalCount : view.unreadCount
  }

  // the built-in view names are localized here by key; the backend's English
  // label is only a fallback for an unexpected key. inbox reads "Unified Inbox"
  // to match its role as the merged, cross-account default.
  function viewLabel(view: UnifiedView): string {
    const key = view.key === 'inbox' ? 'sidebar.unifiedInbox' : `sidebar.view.${view.key}`
    const translated = $t(key)
    return translated === key ? view.label : translated
  }

  // the cast lives in script; inline ts casts in markup confuse the parser.
  function choose(view: UnifiedView): void {
    selectView(view.key as ViewKey, viewLabel(view))
  }

  // the unified Bin offers to empty the trash of every account at once, the
  // way each account's own trash folder does.
  function onContext(event: MouseEvent, view: UnifiedView): void {
    const entries: MenuEntry[] = []
    // the new design can keep a view one click away on the rail.
    if ($prefs.design !== 'classic') {
      const id = `u:${view.key}`
      const pinned = railPinIds($prefs.railPins).includes(id)
      entries.push({
        label: pinned ? $t('rail.unpin') : $t('rail.pin'),
        icon: pinned ? IconPinnedOff : IconPin,
        action: () => toggleRailPin(id),
      })
    }
    if (view.key === 'trash') {
      const trashes = Object.values($sidebar.data?.foldersByAccount ?? {})
        .flat()
        .filter((f) => f.role === 'trash' && f.totalCount > 0)
      if (trashes.length > 0) {
        entries.push({ label: $t('folders.emptyTrash'), icon: IconTrash, danger: true, action: () => openEmptyAllTrash(trashes) })
      }
    }
    if (entries.length > 0) {
      openContextMenu(event.clientX, event.clientY, entries)
    }
  }
</script>

<nav class="views" aria-label={$t('sidebar.unifiedViews.ariaLabel')}>
  <header class="group-head">{$t('sidebar.unifiedViews.heading')}</header>
  <div class="list" use:reorder on:reorder={onReorder}>
    {#each views as view (view.key)}
      <SidebarRow
        label={viewLabel(view)}
        count={badgeCount(view, $prefs.showFlaggedCount)}
        active={!$attachmentsOpen && $selection.kind === 'view' && $selection.view === view.key}
        reorderable
        reorderId={view.key}
        on:select={() => choose(view)}
        on:contextmenu={(e) => onContext(e.detail, view)}
      >
        <svelte:component this={unifiedViewIcon(view.key)} size={15} stroke={1.6} />
      </SidebarRow>
    {/each}
  </div>
  {#if $prefs.design !== 'classic'}
    <SidebarRow label={$t('attachments.title')} active={$attachmentsOpen} on:select={() => openAttachments()}>
      <IconPaperclip size={15} stroke={1.6} />
    </SidebarRow>
  {/if}
</nav>

<style>
  .views {
    display: flex;
    flex-direction: column;
    gap: 1px;
  }

  .group-head {
    padding: var(--space-2) var(--space-3);
    font-size: var(--fz-label);
    font-weight: var(--fw-semibold);
    color: var(--text-tertiary);
  }

  .list {
    display: flex;
    flex-direction: column;
    gap: 1px;
  }

  /* the new design: rows abut, so their indent guides join into one line. */
  :global(:root[data-design='new']) .views,
  :global(:root[data-design='new']) .list {
    gap: 0;
  }
</style>
