// composeimage.ts is the compose editor's image node. It keeps the <img> of an
// html signature through the editor and into the sent html, and nothing more:
// there is no way to insert one by hand. Only http(s) and cid: sources are
// kept, so a javascript: or data: source never enters the document.

import { Node } from '@tiptap/core'

// allowedSource matches the sources an image may have in the compose editor.
const allowedSource = /^(?:https?:\/\/|cid:)/i

// styleProperties are the declarations a signature image may carry.
const styleProperties = new Set(['width', 'height', 'max-width', 'vertical-align', 'border', 'margin', 'padding'])

// styleValue is a declaration value made of plain lengths, keywords and colours.
const styleValue = /^[a-z0-9\s.%#,+-]+$/i

/** isAllowedImageSource reports whether src may be the source of an image in the editor. */
export function isAllowedImageSource(src: string | null | undefined): boolean {
  return !!src && allowedSource.test(src.trim())
}

/** sanitizeImageStyle keeps the allowed declarations of a style attribute, or returns null when none are left. */
export function sanitizeImageStyle(style: string | null | undefined): string | null {
  const kept: string[] = []
  for (const declaration of (style ?? '').split(';')) {
    const colon = declaration.indexOf(':')
    if (colon < 0) {
      continue
    }
    const property = declaration.slice(0, colon).trim().toLowerCase()
    const value = declaration.slice(colon + 1).trim()
    if (styleProperties.has(property) && styleValue.test(value)) {
      kept.push(`${property}: ${value}`)
    }
  }
  return kept.length > 0 ? kept.join('; ') : null
}

// dimension keeps a width or height attribute that is a pixel count or a percentage.
function dimension(value: string | null): string | null {
  const trimmed = value?.trim() ?? ''
  return /^\d{1,5}%?$/.test(trimmed) ? trimmed : null
}

const attributeNames = ['src', 'alt', 'title', 'width', 'height', 'style'] as const

/** ComposeImageOptions configures how the editor shows an image; the document is unaffected. */
export interface ComposeImageOptions {
  /** showImages reports whether remote images may load in the editor. */
  showImages: () => boolean
  /** showLabel is the text of the button that loads a blocked remote image. */
  showLabel: string
  /** inlineLabel stands in for a cid: image, which only exists in the sent message. */
  inlineLabel: string
}

/** ComposeImage is the inline image node of the compose editor. */
export const ComposeImage = Node.create<ComposeImageOptions>({
  name: 'image',
  group: 'inline',
  inline: true,
  atom: true,
  draggable: false,

  addOptions() {
    return { showImages: () => false, showLabel: 'Show image', inlineLabel: 'Embedded image' }
  },

  addAttributes() {
    return {
      src: { default: null, parseHTML: (el) => el.getAttribute('src') },
      alt: { default: null, parseHTML: (el) => el.getAttribute('alt') },
      title: { default: null, parseHTML: (el) => el.getAttribute('title') },
      width: { default: null, parseHTML: (el) => dimension(el.getAttribute('width')) },
      height: { default: null, parseHTML: (el) => dimension(el.getAttribute('height')) },
      style: { default: null, parseHTML: (el) => sanitizeImageStyle(el.getAttribute('style')) },
    }
  },

  parseHTML() {
    return [
      {
        tag: 'img[src]',
        getAttrs: (el) => (isAllowedImageSource((el as HTMLElement).getAttribute('src')) ? null : false),
      },
    ]
  },

  renderHTML({ HTMLAttributes }) {
    return ['img', HTMLAttributes]
  },

  addNodeView() {
    const { showImages, showLabel, inlineLabel } = this.options
    return ({ node }) => {
      const attrs = node.attrs as Record<(typeof attributeNames)[number], string | null>
      const dom = document.createElement('span')
      dom.setAttribute('contenteditable', 'false')
      dom.className = 'compose-image'

      const show = (): void => {
        const img = document.createElement('img')
        for (const name of attributeNames) {
          const value = attrs[name]
          if (value) {
            img.setAttribute(name, value)
          }
        }
        dom.replaceChildren(img)
      }

      const remote = /^https?:/i.test((attrs.src ?? '').trim())
      if (remote && showImages()) {
        show()
      } else if (remote) {
        const button = document.createElement('button')
        button.type = 'button'
        button.className = 'compose-image-blocked'
        button.textContent = showLabel
        button.title = attrs.alt ?? ''
        button.addEventListener('click', show)
        dom.append(button)
      } else {
        const stand = document.createElement('span')
        stand.className = 'compose-image-blocked'
        stand.textContent = attrs.alt || inlineLabel
        dom.append(stand)
      }

      return {
        dom,
        update: (next) => next.type === node.type && attributeNames.every((name) => next.attrs[name] === attrs[name]),
        stopEvent: (event) => event.target instanceof HTMLButtonElement,
      }
    }
  },
})
