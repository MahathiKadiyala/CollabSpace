import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import Analytics from './Analytics.jsx'
import Recover from './Recover.jsx'
import { getAnalytics, account } from '../utils/api.js'

vi.mock('../utils/api.js', () => ({ getAnalytics: vi.fn(), account: vi.fn() }))
afterEach(cleanup)

it('shows scoped workload and links progress to project tasks', async () => {
  getAnalytics.mockResolvedValue({
    projects: [{ id: 9, name: 'Launch', total: 5, done: 3, late: 1 }],
    people: [{ id: 1, name: 'Maya', open: 2, done: 3, late: 1 }],
    weeks: [{ start: '2026-12-21', completed: 3 }],
  })
  render(<MemoryRouter><Analytics /></MemoryRouter>)
  expect(await screen.findByText('Maya')).toBeTruthy()
  expect(screen.getByText('3 of 5 done')).toBeTruthy()
  expect(screen.getByRole('link', { name: 'Launch' }).getAttribute('href')).toBe('/projects/9?section=tasks')
})

it('preserves email through recovery and submits a new password once', async () => {
  const user = userEvent.setup()
  account.mockResolvedValue(null)
  render(<MemoryRouter><Recover /></MemoryRouter>)
  await user.type(screen.getByLabelText('Email address'), 'maya@example.com')
  await user.click(screen.getByText('Send recovery code'))
  await user.type(screen.getByLabelText('Email code'), 'sample12345')
  await user.type(screen.getByLabelText('New password'), 'new-password-for-test')
  await user.click(screen.getByRole('button', { name: 'Reset password' }))
  expect(await screen.findByText('Password updated')).toBeTruthy()
  expect(account).toHaveBeenLastCalledWith('/reset', {
    email: 'maya@example.com', code: 'sample12345', password: 'new-password-for-test',
  })
})
