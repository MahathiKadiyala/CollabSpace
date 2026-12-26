import { useState } from 'react'

function key(date) {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-')
}

export default function TaskCalendar({ tasks, onOpen, onCreate }) {
  const [month, setMonth] = useState(() => new Date())
  const day = (number) => new Date(month.getFullYear(), month.getMonth(), number)
  const shift = (amount) => setMonth(new Date(month.getFullYear(), month.getMonth() + amount, 1))
  const offset = (day(1).getDay() + 6) % 7
  const count = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate()
  const today = key(new Date())
  const groups = new Map()
  for (const task of tasks) {
    const date = task.deadline || ''
    if (!groups.has(date)) groups.set(date, [])
    groups.get(date).push(task)
  }
  const chips = (date) => groups.get(date)?.map((task) => (
    <button key={task.id} title={task.title} className={'date-chip ' + task.status} onClick={() => onOpen(task.id)}>
      {task.title}
    </button>
  ))
  return (
    <section className="planner">
      <header>
        <h3>{month.toLocaleDateString('en', { month: 'long', year: 'numeric' })}</h3>
        <button aria-label="Previous month" onClick={() => shift(-1)}>&lsaquo;</button>
        <button onClick={() => setMonth(new Date())}>Today</button>
        <button aria-label="Next month" onClick={() => shift(1)}>&rsaquo;</button>
      </header>
      <div className="month-scroll">
        <div className="month-grid">
          {['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map((name) => <b key={name}>{name}</b>)}
          {Array.from({ length: Math.ceil((offset + count) / 7) * 7 }, (_, i) => {
            const number = i + 1 - offset
            const date = key(day(number))
            return number < 1 || number > count ? <div key={date} className="outside" /> : (
              <div key={date} className={today === date ? 'today' : ''}>
                <time dateTime={date}>{number}</time>
                {onCreate && <button aria-label={'Add task for ' + date} onClick={() => onCreate(date)}>+</button>}
                {chips(date)}
              </div>
            )
          })}
        </div>
      </div>
      {groups.has('') && <div className="unscheduled"><b>No deadline</b>{chips('')}</div>}
    </section>
  )
}
