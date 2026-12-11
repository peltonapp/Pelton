// selectbarfit.ts works out how much of the selection toolbar fits its width:
// how many action buttons stay inline before the rest fold into a "more" menu,
// and whether the "N selected" label drops to just the number.

/** Measured widths of the selection toolbar, each already including its gap. */
export interface SelectBarSizes {
  /** Inner width of the bar. Zero or less means it has not been laid out. */
  room: number
  /** Everything before the label that always stays: select-all and clear. */
  lead: number
  /** The full "N selected" label; zero when the label is turned off. */
  label: number
  /** The label as just the number; zero when the label is turned off. */
  shortLabel: number
  /** One action button. The "more" button takes the same room. */
  slot: number
}

/** What the selection toolbar shows. */
export interface SelectBarFit {
  /** How many actions stay inline; the rest go into the "more" menu. */
  shown: number
  /** Whether the label shows only the number. */
  short: boolean
}

/** Inline actions the full label keeps before it gives way to the number. */
export const minActionsWithFullLabel = 2

/** Splits the toolbar's actions between the bar and its "more" menu. */
export function fitSelectBar(sizes: SelectBarSizes, actions: number): SelectBarFit {
  const { room, lead, label, shortLabel, slot } = sizes
  if (room <= 0 || slot <= 0 || lead + label + actions * slot <= room) {
    return { shown: actions, short: false }
  }
  const inline = (labelWidth: number): number =>
    Math.min(actions - 1, Math.max(0, Math.floor((room - lead - labelWidth - slot) / slot)))
  const withLabel = inline(label)
  if (withLabel >= minActionsWithFullLabel || label === shortLabel) {
    return { shown: withLabel, short: false }
  }
  if (lead + shortLabel + actions * slot <= room) {
    return { shown: actions, short: true }
  }
  return { shown: inline(shortLabel), short: true }
}
