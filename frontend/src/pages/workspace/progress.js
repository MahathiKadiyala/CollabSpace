export const formatProjectStatus = (status) =>
  (status || 'planning')
    .replaceAll('_', ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase())

export const calculateTaskProgress = (tasks) => tasks.length
  ? Math.round((tasks.filter((task) => task.status === 'completed').length / tasks.length) * 100)
  : 0
