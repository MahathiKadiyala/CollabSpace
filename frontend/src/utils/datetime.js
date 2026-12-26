export function parseUtcDate(value) {
  if (!value) return null
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value
  if (typeof value !== 'string') return null

  const trimmed = value.trim()
  if (!trimmed) return null

  // SQLite and SQLAlchemy currently return naive UTC strings. Treat them as UTC,
  // while preserving explicit timezone offsets and date-only values.
  const hasTimezone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(trimmed)
  const isDateOnly = /^\d{4}-\d{2}-\d{2}$/.test(trimmed)
  const normalized = isDateOnly ? `${trimmed}T00:00:00` : hasTimezone ? trimmed : `${trimmed}Z`
  const date = new Date(normalized)
  return Number.isNaN(date.getTime()) ? null : date
}

export function formatLocalDateTime(value, options) {
  const date = parseUtcDate(value)
  if (!date) return '—'
  return date.toLocaleString(undefined, options || { dateStyle: 'medium', timeStyle: 'short' })
}
