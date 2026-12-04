export type SendJob = {
  title: string
  current: number
  total: number
  sent: number
  failed: number
  done: boolean
  lastError: string
}

let job: SendJob | null = null
const listeners = new Set<() => void>()

function emit() {
  listeners.forEach((listener) => listener())
}

export function subscribeSendJob(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function getSendJob() {
  return job
}

export function isSendJobRunning() {
  return Boolean(job && !job.done)
}

export function beginSendJob(title: string, total: number) {
  job = { title, current: 0, total, sent: 0, failed: 0, done: false, lastError: "" }
  emit()
}

export function tickSendJob(sentOk: boolean, message?: string) {
  if (!job || job.done) return
  job = {
    ...job,
    current: job.current + 1,
    sent: job.sent + (sentOk ? 1 : 0),
    failed: job.failed + (sentOk ? 0 : 1),
    lastError: sentOk ? job.lastError : message || job.lastError,
  }
  emit()
}

export function finishSendJob() {
  if (!job) return
  job = { ...job, current: job.total, done: true }
  emit()
}

export function dismissSendJob() {
  if (!job?.done) return
  job = null
  emit()
}
