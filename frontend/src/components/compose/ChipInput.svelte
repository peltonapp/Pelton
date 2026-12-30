<script context="module" lang="ts">
  // the chip fields on screen by their text input, so a send can commit what
  // is still being typed in them.
  const typing = new Map<HTMLInputElement, () => void>()

  /** Commits the text still being typed in the recipient fields inside root as chips. */
  export function commitTyped(root: Element): void {
    for (const [input, commit] of typing) {
      if (root.contains(input)) {
        commit()
      }
    }
  }
</script>

<script lang="ts">
  // a recipient field that renders addresses as removable chips. it keeps the
  // store contract simple by emitting a comma-separated string (which the send
  // path already parses); chips are just the display layer. typing a comma,
  // semicolon, Enter or Tab commits the current token; Backspace on an empty
  // input removes the last chip.
  import { createEventDispatcher } from 'svelte'
  import { IconX } from '@tabler/icons-svelte'
  import { searchAddresses } from '../../lib/api'
  import type { AddressBookEntry } from '../../lib/types'
  import { t } from '../../lib/i18n'
  import { onDestroy } from 'svelte'
  import { parseAddressList, splitAddressList } from '../../lib/mailcompose'
  import { isMobile } from '../../lib/platform'

  // a phone's on-screen keyboard is told the field takes addresses: the
  // address layout, no capitals, no autocorrect. Desktop fields stay as they were.
  const phoneKeys = isMobile()
    ? { inputmode: 'email' as const, autocapitalize: 'off' as const, autocorrect: 'off' as const, spellcheck: false }
    : {}

  export let value = ''
  export let label: string
  export let id: string
  export let chipsEnabled = true
  export let autocompleteEnabled = true
  // field names the recipient field (to, cc or bcc) for chips moved between
  // fields; movable lets its chips take focus and be dragged to another field.
  export let field = ''
  export let movable = false

  const dispatch = createEventDispatcher<{
    change: string
    dropchip: { value: string; from: string }
    dragchip: boolean
  }>()

  // the data a dragged chip carries, so only a chip can be dropped on a field.
  const chipType = 'application/x-pelton-recipient'
  let dropping = false

  function onChipDragStart(event: DragEvent, value: string): void {
    event.dataTransfer?.setData(chipType, JSON.stringify({ value, from: field }))
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move'
    }
    dispatch('dragchip', true)
  }

  function carriesChip(event: DragEvent): boolean {
    return movable && (event.dataTransfer?.types ?? []).includes(chipType)
  }

  function onDragOver(event: DragEvent): void {
    if (!carriesChip(event)) {
      return
    }
    event.preventDefault()
    event.stopPropagation()
    dropping = true
  }

  function onDrop(event: DragEvent): void {
    dropping = false
    if (!carriesChip(event)) {
      return
    }
    event.preventDefault()
    event.stopPropagation()
    try {
      const data = JSON.parse(event.dataTransfer?.getData(chipType) ?? '') as { value: string; from: string }
      if (data.from !== field) {
        dispatch('dropchip', data)
      }
    } catch {
      // not a chip of ours.
    }
  }

  function onChipKeydown(event: KeyboardEvent, index: number): void {
    if (event.key === 'Backspace' || event.key === 'Delete') {
      event.preventDefault()
      removeAt(index)
    }
  }

  let draft = ''

  // autocomplete against the harvested address book. queries are debounced and a
  // highlighted suggestion commits on Enter; the list also commits on click.
  let suggestions: AddressBookEntry[] = []
  let highlight = -1
  let debounce: ReturnType<typeof setTimeout> | undefined

  $: chips = splitAddressList(value)

  function emit(next: string[]): void {
    dispatch('change', next.join(', '))
  }

  function onInput(): void {
    const q = draft.trim()
    if (debounce) {
      clearTimeout(debounce)
    }
    if (!autocompleteEnabled || q.length < 1) {
      suggestions = []
      highlight = -1
      return
    }
    debounce = setTimeout(async () => {
      const request = ++searchSeq
      try {
        const found = await searchAddresses(q, 6)
        // a commit or a newer search while this one was out makes its answer
        // stale: showing it would reopen the list over an empty field.
        if (request !== searchSeq || draft.trim() !== q) {
          return
        }
        // drop any already added as a chip, by address: a chip may carry a
        // display name around it.
        const added = new Set(parseAddressList(value).map((a) => a.email.toLowerCase()))
        suggestions = found.filter((e) => !added.has(e.email.toLowerCase()))
        highlight = suggestions.length > 0 ? 0 : -1
      } catch {
        suggestions = []
      }
    }, 140)
  }

  // searchSeq numbers the searches so a late answer can be told from the
  // current one.
  let searchSeq = 0

  function closeSuggest(): void {
    clearTimeout(debounce)
    searchSeq++
    suggestions = []
    highlight = -1
  }
  onDestroy(() => clearTimeout(debounce))

  function commit(): void {
    const token = draft.trim().replace(/[,;]+$/, '').trim()
    if (token) {
      emit([...chips, token])
    }
    draft = ''
    closeSuggest()
  }

  function commitSuggestion(entry: AddressBookEntry): void {
    emit([...chips, entry.email])
    draft = ''
    closeSuggest()
  }

  function removeAt(index: number): void {
    emit(chips.filter((_, i) => i !== index))
  }

  function onKeydown(event: KeyboardEvent): void {
    if (suggestions.length > 0 && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      event.preventDefault()
      const delta = event.key === 'ArrowDown' ? 1 : -1
      highlight = (highlight + delta + suggestions.length) % suggestions.length
      return
    }
    if (event.key === 'Escape' && suggestions.length > 0) {
      event.preventDefault()
      closeSuggest()
      return
    }
    if (event.key === 'Enter' || event.key === ',' || event.key === ';' || event.key === 'Tab') {
      if (suggestions.length > 0 && highlight >= 0 && event.key !== ',' && event.key !== ';') {
        event.preventDefault()
        commitSuggestion(suggestions[highlight])
        return
      }
      if (draft.trim()) {
        event.preventDefault()
        commit()
      }
    } else if (event.key === 'Backspace' && draft === '' && chips.length > 0) {
      event.preventDefault()
      removeAt(chips.length - 1)
    }
  }

  // commit on blur, but let a suggestion click land first.
  function onBlur(): void {
    setTimeout(() => {
      commit()
    }, 120)
  }

  function track(input: HTMLInputElement): { destroy: () => void } {
    typing.set(input, commit)
    return { destroy: () => typing.delete(input) }
  }

  // a light validity hint: a chip without an @ is probably incomplete.
  function looksValid(addr: string): boolean {
    return addr.includes('@')
  }
</script>

{#if chipsEnabled}
  <div
    class="chips"
    class:dropping
    role="group"
    aria-label={label}
    on:dragover={onDragOver}
    on:dragleave={() => (dropping = false)}
    on:drop={onDrop}
  >
    {#each chips as chip, index (chip + index)}
      {#if movable}
        <span
          class="chip movable"
          class:invalid={!looksValid(chip)}
          role="button"
          tabindex="0"
          draggable="true"
          aria-label={$t('recipients.chip').replace('{who}', chip).replace('{field}', label)}
          data-chip={chip}
          data-chip-field={field}
          on:keydown={(e) => onChipKeydown(e, index)}
          on:dragstart={(e) => onChipDragStart(e, chip)}
          on:dragend={() => dispatch('dragchip', false)}
        >
          <span class="chip-text">{chip}</span>
          <button type="button" class="chip-x" tabindex="-1" aria-label={`${$t('compose.attach.remove')} ${chip}`} on:click={() => removeAt(index)}>
            <IconX size={11} stroke={2} />
          </button>
        </span>
      {:else}
      <span class="chip" class:invalid={!looksValid(chip)}>
        <span class="chip-text">{chip}</span>
        <button type="button" class="chip-x" aria-label={`${$t('compose.attach.remove')} ${chip}`} on:click={() => removeAt(index)}>
          <IconX size={11} stroke={2} />
        </button>
      </span>
      {/if}
    {/each}
    <div class="input-wrap">
      <input
        {id}
        type="text"
        autocomplete="off"
        {...phoneKeys}
        bind:value={draft}
        placeholder={chips.length === 0 ? $t('compose.chipInput.placeholder') : ''}
        on:input={onInput}
        on:keydown={onKeydown}
        on:blur={onBlur}
        use:track
      />
      {#if suggestions.length > 0}
        <ul class="suggest" role="listbox">
          {#each suggestions as s, i (s.email)}
            <!-- svelte-ignore a11y-click-events-have-key-events a11y-no-noninteractive-element-interactions -->
            <li
              class="suggest-item"
              class:active={i === highlight}
              role="option"
              aria-selected={i === highlight}
              on:mousedown|preventDefault={() => commitSuggestion(s)}
              on:mouseenter={() => (highlight = i)}
            >
              <span class="s-name">{s.name || s.email}</span>
              {#if s.name}<span class="s-addr">{s.email}</span>{/if}
            </li>
          {/each}
        </ul>
      {/if}
    </div>
  </div>
{:else}
  <input
    {id}
    type="text"
    autocomplete="off"
    {...phoneKeys}
    class="plain"
    {value}
    placeholder={$t('compose.chipInput.placeholderMulti')}
    on:input={(e) => dispatch('change', e.currentTarget.value)}
  />
{/if}

<style>
  .chips {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
    flex: 1;
    min-width: 0;
  }

  .chip {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
    padding: 1px var(--space-1) 1px var(--space-2);
    border-radius: 999px;
    background: var(--surface-sunken);
    border: var(--hairline) solid var(--border-subtle);
    font-size: var(--fz-meta);
    max-width: 100%;
  }

  .chip.invalid {
    border-color: var(--warning);
  }

  .chip.movable {
    cursor: grab;
    transition:
      border-color var(--motion-fast) var(--ease-out),
      background-color var(--motion-fast) var(--ease-out);
  }

  .chip.movable:focus-visible {
    outline: none;
    border-color: var(--accent);
    background: var(--selection-bg);
  }

  .chips.dropping {
    border-radius: var(--radius-control);
    box-shadow: 0 0 0 var(--hairline) var(--accent);
    background: var(--selection-bg);
  }

  .chip-text {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .chip-x {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border: none;
    background: transparent;
    color: var(--text-tertiary);
    cursor: var(--cursor-action);
    padding: 1px;
    border-radius: 999px;
    flex-shrink: 0;
  }

  .chip-x:hover {
    color: var(--danger);
  }

  .input-wrap {
    position: relative;
    flex: 1;
    min-width: 80px;
    display: flex;
  }

  input {
    flex: 1;
    min-width: 80px;
    border: none;
    background: transparent;
    outline: none;
    font-size: var(--fz-body);
  }

  input.plain {
    width: 100%;
  }

  .suggest {
    position: absolute;
    top: calc(100% + 4px);
    left: 0;
    z-index: 120;
    min-width: 240px;
    max-width: 360px;
    margin: 0;
    padding: var(--space-1);
    list-style: none;
    border: var(--hairline) solid var(--border-default);
    border-radius: var(--radius-card);
    background: var(--surface-overlay);
    box-shadow: var(--shadow-overlay);
  }

  .suggest-item {
    display: flex;
    flex-direction: column;
    padding: var(--space-2) var(--space-3);
    border-radius: var(--radius-control);
    cursor: var(--cursor-action);
  }
  .suggest-item.active {
    background: var(--surface-hover);
  }
  .s-name,
  .s-addr {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .s-name {
    font-size: var(--fz-label);
    color: var(--text-primary);
  }
  .s-addr {
    font-size: var(--fz-meta);
    color: var(--text-tertiary);
  }
</style>
