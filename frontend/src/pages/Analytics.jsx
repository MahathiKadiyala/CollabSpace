import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { PageTitle, SkeletonCards } from '../components/PageStates.jsx'
import { getAnalytics } from '../utils/api.js'

function download(data) {
  const rows = [
    ['Group', 'Name or week starting', 'Open', 'Completed', 'Overdue'],
    ...data.projects.map((p) => ['Project', p.name, p.total - p.done, p.done, p.late]),
    ...data.people.map((p) => ['Assignee', p.name, p.open, p.done, p.late]),
    ...data.weeks.map((w) => ['Completion events', w.start, '', w.completed, '']),
  ]
  const escape = (value) => {
    const text = String(value)
    return '"' + (/^\s*[=+@-]/.test(text) ? "'" : '') + text.replaceAll('"', '""') + '"'
  }
  const csv = rows.map((row) => row.map(escape).join(',')).join('\r\n')
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }))
  link.download = 'collabspace-report.csv'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}

export default function Analytics() {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    getAnalytics(controller.signal).then(setData).catch((err) => {
      if (!controller.signal.aborted) setError(err.message)
    })
    return () => controller.abort()
  }, [])
  if (error) return <p role="alert">{error}</p>
  if (!data) return <SkeletonCards count={3} />
  const maximum = Math.max(1, ...data.weeks.map((item) => item.completed))
  const late = data.projects.reduce((sum, item) => sum + item.late, 0)
  return <div className="page-content">
    <PageTitle title="Analytics" eyebrow="Across your projects" description={late + ' overdue tasks across ' + data.projects.length + ' projects'}
      action={<div className="report-actions">
        <button className="button button-secondary" onClick={() => window.print()}>Print / PDF</button>
        <button className="button button-primary" onClick={() => download(data)}>Export CSV</button>
      </div>} />
    <div className="report-layout">
      <section className="surface security-box">
        <h2>Weekly completions</h2>
        <p>Tasks moved to Completed each week, including reopened tasks completed again.</p>
        <div className="week-chart">{data.weeks.map((week) => (
          <div key={week.start}>
            <strong>{week.completed}</strong>
            <span style={{ height: 3 + 116 * week.completed / maximum }} />
            <small>{new Date(week.start + 'T00:00:00').toLocaleDateString('en', { month: 'short', day: 'numeric' })}</small>
          </div>
        ))}</div>
      </section>
      <section className="surface security-box">
        <h2>Team workload</h2>
        {data.people.length === 0 && <p>Assign tasks to see workload here.</p>}
        {data.people.map((item) => <div className="report-row" key={item.id ?? 'none'}>
          <strong>{item.name}</strong><span>{item.open} open</span>
          <span className={item.late ? 'overdue-label' : ''}>{item.late} overdue</span>
        </div>)}
      </section>
      <section className="surface security-box report-projects">
        <h2>Project progress</h2>
        {data.projects.length === 0 && <Link to="/projects">Create a project</Link>}
        {data.projects.map((item) => <div className="report-row" key={item.id}>
          <Link to={'/projects/' + item.id + '?section=tasks'}>{item.name}</Link>
          <progress value={item.done} max={item.total || 1} aria-label={item.name} />
          <span>{item.done} of {item.total} done</span>
          <span className={item.late ? 'overdue-label' : ''}>{item.late} overdue</span>
        </div>)}
      </section>
    </div>
  </div>
}
