import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/svelte'
import userEvent from '@testing-library/user-event'
import AgentProposals from './AgentProposals.svelte'
import { proposals } from '../../stores/agent'

// the approval modal scales in, and jsdom has no web animations.
Element.prototype.animate ??= function () {
  const animation = { onfinish: null as (() => void) | null, cancel() {}, finished: Promise.resolve() }
  queueMicrotask(() => animation.onfinish?.())
  return animation as unknown as Animation
}

vi.mock('../../lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/api')>()),
  agentProposals: vi.fn().mockResolvedValue([]),
  approveAgentProposal: vi.fn().mockResolvedValue(undefined),
  discardAgentProposal: vi.fn().mockResolvedValue(undefined),
}))

afterEach(() => {
  proposals.set([])
})

describe('AgentProposals', () => {
  it('names the message a reply proposal answers', async () => {
    proposals.set([
      {
        id: 1,
        accountId: 1,
        to: 'ada@example.com',
        cc: '',
        bcc: '',
        subject: 'Re: Plans',
        body: 'Sounds good.',
        inReplyTo: '<parent@example.com>',
        replyToSubject: 'Plans for next week',
        replyToId: 42,
        when: 'just now',
      },
    ])

    render(AgentProposals)
    await userEvent.click(screen.getByRole('button', { name: /1 awaiting you/i }))

    expect(screen.getByText('In reply to')).toBeInTheDocument()
    expect(screen.getByText('Plans for next week')).toBeInTheDocument()
    expect(screen.queryByText('<parent@example.com>')).toBeNull()
  })

  it('falls back to the message id when the answered message is gone', async () => {
    proposals.set([
      {
        id: 3,
        accountId: 1,
        to: 'ada@example.com',
        cc: '',
        bcc: '',
        subject: 'Re: Plans',
        body: 'Sounds good.',
        inReplyTo: '<parent@example.com>',
        replyToId: 7,
        when: 'just now',
      },
    ])

    render(AgentProposals)
    await userEvent.click(screen.getByRole('button', { name: /1 awaiting you/i }))

    expect(screen.getByText('<parent@example.com>')).toBeInTheDocument()
  })

  it('omits the reply row for a brand new message proposal', async () => {
    proposals.set([
      {
        id: 2,
        accountId: 1,
        to: 'bob@example.com',
        cc: '',
        bcc: '',
        subject: 'Hello',
        body: 'Hi Bob.',
        when: 'just now',
      },
    ])

    render(AgentProposals)
    await userEvent.click(screen.getByRole('button', { name: /1 awaiting you/i }))

    expect(screen.queryByText('In reply to')).toBeNull()
  })
})
