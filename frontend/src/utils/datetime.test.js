import { describe, expect, it } from 'vitest'
import { formatLocalDateTime, parseUtcDate } from './datetime.js'

describe('UTC timestamp handling', () => {
  it('converts an explicitly UTC announcement time to the browser timezone', () => {
    const options = {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      timeZone: 'Asia/Kolkata',
    }
    const formatted = formatLocalDateTime('2026-11-27T14:23:00Z', options)
    // 14:23 UTC is 19:53 in Kolkata. Let the runner choose the date order and hour cycle.
    const expected = new Date('2026-11-27T19:53:00Z').toLocaleString(undefined, {
      ...options, timeZone: 'UTC',
    })
    expect(formatted).toBe(expected)
  })

  it('continues to interpret existing timezone-less timestamps as UTC', () => {
    const parsed = parseUtcDate('2026-11-27T14:23:00')
    expect(parsed?.toISOString()).toBe('2026-11-27T14:23:00.000Z')
  })
})
