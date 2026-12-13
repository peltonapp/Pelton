import { afterEach, describe, expect, it } from 'vitest'
import { Editor } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import Link from '@tiptap/extension-link'
import { ComposeImage, isAllowedImageSource, sanitizeImageStyle } from './composeimage'
import { withSignatureBlock } from './signatureblock'
import type { Signature } from './types'

let editor: Editor | null = null

afterEach(() => {
  editor?.destroy()
  editor = null
})

function open(content: string, showImages = false): Editor {
  editor = new Editor({
    element: document.createElement('div'),
    extensions: [StarterKit, Link, ComposeImage.configure({ showImages: () => showImages })],
    content,
  })
  return editor
}

function images(html: string): HTMLImageElement[] {
  const holder = document.createElement('div')
  holder.innerHTML = html
  return Array.from(holder.querySelectorAll('img'))
}

describe('compose image node', () => {
  it('keeps an https image with its attributes', () => {
    const html = open(
      '<p><img src="https://example.com/logo.png" width="240" height="80" alt="Company logo" title="Logo" style="vertical-align: middle"></p>',
    ).getHTML()

    const [img] = images(html)
    expect(img.getAttribute('src')).toBe('https://example.com/logo.png')
    expect(img.getAttribute('width')).toBe('240')
    expect(img.getAttribute('height')).toBe('80')
    expect(img.getAttribute('alt')).toBe('Company logo')
    expect(img.getAttribute('title')).toBe('Logo')
    expect(img.style.verticalAlign).toBe('middle')
  })

  it('keeps an http image and a cid image', () => {
    const html = open('<p><img src="http://example.com/a.png"><img src="cid:logo@example.com"></p>').getHTML()

    expect(images(html).map((img) => img.getAttribute('src'))).toEqual(['http://example.com/a.png', 'cid:logo@example.com'])
  })

  it('drops javascript: and data: sources', () => {
    const html = open(
      '<p>a<img src="javascript:alert(1)">b<img src="data:image/png;base64,AAAA">c<img src=" JavaScript:alert(1)"></p>',
    ).getHTML()

    expect(images(html)).toHaveLength(0)
    expect(html).toContain('abc')
  })

  it('drops an image without a source', () => {
    expect(images(open('<p><img alt="x"></p>').getHTML())).toHaveLength(0)
  })

  it('keeps only allowed style declarations and numeric sizes', () => {
    const html = open(
      '<p><img src="https://example.com/a.png" width="abc" height="50%" style="width: 120px; position: fixed; background: url(https://t.example/p); border: 1px solid #ccc; margin: 0 4px"></p>',
    ).getHTML()

    const [img] = images(html)
    expect(img.hasAttribute('width')).toBe(false)
    expect(img.getAttribute('height')).toBe('50%')
    expect(img.style.width).toBe('120px')
    expect(img.style.border).toContain('1px solid')
    expect(img.style.margin).toBe('0px 4px')
    expect(img.style.position).toBe('')
    expect(img.style.background).toBe('')
    expect(img.getAttribute('style')).not.toContain('url(')
  })

  it('drops the event handlers an image carried', () => {
    const html = open('<p><img src="https://example.com/a.png" onerror="alert(1)"></p>').getHTML()

    expect(html).not.toContain('onerror')
  })

  it('keeps the image of an html signature put into the body', () => {
    const signature: Signature = {
      id: 1,
      name: 'Work',
      kind: 'footer',
      format: 'html',
      content: '<p><img src="https://example.com/logo.png" width="240" alt="Company logo"></p>',
    }

    const body = withSignatureBlock('<p>Hello</p>', signature, 'wysiwyg')
    const html = open(body).getHTML()

    expect(images(html)[0].getAttribute('src')).toBe('https://example.com/logo.png')
  })

  it('shows a remote image as a button until it is allowed', () => {
    const ed = open('<p><img src="https://example.com/logo.png" alt="Logo"></p>')

    expect(ed.view.dom.querySelector('.compose-image img')).toBeNull()
    expect(ed.view.dom.querySelector('.compose-image button.compose-image-blocked')).not.toBeNull()
  })

  it('loads a remote image in the editor when remote images are allowed', () => {
    const ed = open('<p><img src="https://example.com/logo.png" alt="Logo"></p>', true)

    expect(ed.view.dom.querySelector('.compose-image img')?.getAttribute('src')).toBe('https://example.com/logo.png')
  })

  it('loads a blocked image when its button is clicked, without changing the document', () => {
    const ed = open('<p><img src="https://example.com/logo.png" alt="Logo"></p>')
    const before = ed.getHTML()

    ed.view.dom.querySelector<HTMLButtonElement>('button.compose-image-blocked')!.click()

    expect(ed.view.dom.querySelector('.compose-image img')).not.toBeNull()
    expect(ed.getHTML()).toBe(before)
  })
})

describe('image source and style rules', () => {
  it('accepts http, https and cid sources only', () => {
    expect(isAllowedImageSource('https://a.example/x.png')).toBe(true)
    expect(isAllowedImageSource('HTTP://a.example/x.png')).toBe(true)
    expect(isAllowedImageSource('cid:x')).toBe(true)
    expect(isAllowedImageSource('javascript:alert(1)')).toBe(false)
    expect(isAllowedImageSource('data:image/png;base64,AA')).toBe(false)
    expect(isAllowedImageSource('file:///etc/passwd')).toBe(false)
    expect(isAllowedImageSource('//a.example/x.png')).toBe(false)
    expect(isAllowedImageSource('')).toBe(false)
    expect(isAllowedImageSource(null)).toBe(false)
  })

  it('returns null when no declaration is allowed', () => {
    expect(sanitizeImageStyle('position: absolute; behavior: url(x)')).toBeNull()
    expect(sanitizeImageStyle(null)).toBeNull()
  })

  it('refuses a value that could carry a url', () => {
    expect(sanitizeImageStyle('border: url(https://t.example/p)')).toBeNull()
  })
})
