import { describe, expect, it } from 'vitest'
import { convertEditorBody, htmlForQuote, textToHtml } from './richtext'

describe('htmlForQuote', () => {
  it('keeps formatting and drops what a quote must not carry', () => {
    const out = htmlForQuote(
      '<style>p{color:red}</style><div style="display: none">preheader</div><p>Hi <b>you</b></p><script>x()</script><form><input value="a"></form>',
    )
    expect(out).toBe('<p>Hi <b>you</b></p>')
  })

  it('is empty when nothing readable is left', () => {
    expect(htmlForQuote('<style>a{}</style><div hidden>x</div>  ')).toBe('')
  })

  it('leaves out a large embedded picture and keeps a small one', () => {
    const small = `<img src="data:image/png;base64,${'A'.repeat(100)}">`
    const large = `<img src="data:image/png;base64,${'A'.repeat(300_000)}">`
    expect(htmlForQuote(`<p>a</p>${small}${large}`)).toBe(`<p>a</p>${small}`)
  })
})

describe('textToHtml', () => {
  it('keeps line breaks and paragraphs', () => {
    expect(textToHtml('one\ntwo\n\nthree')).toBe('<p>one<br>two</p><p>three</p>')
  })

  it('escapes markup', () => {
    expect(textToHtml('a <b> & "c"')).toBe('<p>a &lt;b&gt; &amp; "c"</p>')
  })

  it('turns "> " quoting into nested blockquotes', () => {
    expect(textToHtml('top\n> one\n> > two\n> back')).toBe(
      '<p>top</p><blockquote><p>one</p><blockquote><p>two</p></blockquote><p>back</p></blockquote>',
    )
  })

  it('reads ">>" and a bare ">" as quote levels', () => {
    expect(textToHtml('>> deep\n>\n> next')).toBe(
      '<blockquote><blockquote><p>deep</p></blockquote><p>next</p></blockquote>',
    )
  })
})
describe('convertEditorBody', () => {
  it('preserves Markdown quote line breaks when entering Rich', () => {
    const html = convertEditorBody('> First line\n> Second line', 'markdown', 'wysiwyg')
    const doc = new DOMParser().parseFromString(html, 'text/html')
    expect(doc.querySelectorAll('blockquote br')).toHaveLength(1)
  })

  it('keeps the trailing space of the signature delimiter when leaving Rich', () => {
    const html = convertEditorBody('body\n\n-- \nJan', 'plaintext', 'wysiwyg')
    expect(convertEditorBody(html, 'wysiwyg', 'plaintext')).toBe('body\n\n-- \nJan')
  })

  it('keeps the delimiter directly above a signature that is its own paragraph', () => {
    expect(convertEditorBody('<p>body</p><p>-- </p><p>Jan</p>', 'wysiwyg', 'plaintext')).toBe('body\n\n-- \nJan')
  })

  it('carries the empty lines above a reply quote into Rich and back', () => {
    const html = convertEditorBody('\n\nOn x wrote:\n> hi', 'plaintext', 'wysiwyg')
    expect(html).toMatch(/^<p><\/p><p>On x wrote:<\/p>/)
    expect(convertEditorBody(html, 'wysiwyg', 'plaintext')).toMatch(/^\n\nOn x wrote:/)
  })
})
