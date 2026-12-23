// Runs layer channels on several CPU cores. Results are consumed in file order by the caller.
export const poolSize = cores => Math.max(1, Math.min(6, (cores || 2) - 1));
/** JPG / WebP stills: fewer jobs on low-memory devices, since each holds a full decoded picture. */
export const imagePoolSize = (cores, memory) => Math.max(1, Math.min(memory && memory <= 4 ? 2 : 4, cores > 2 ? cores - 1 : cores || 2));
export const createImagePool = size => createChannelPool(null, size, () => new Worker(new URL('./image-worker.js', import.meta.url), { type: 'module' }));
export function createChannelPool(file, size = poolSize(globalThis.navigator?.hardwareConcurrency), make = () => new Worker(new URL('./psd-worker.js', import.meta.url), { type: 'module' })) {
  const jobs = new Map(), waiting = [], idle = [], workers = [];
  let nextId = 0, broken = false, closed = null;
  // Resolving with null asks the caller to process that channel itself.
  const giveUp = () => {
    broken = true;
    for (const worker of workers) worker.terminate();
    for (const job of jobs.values()) job.resolve(null);
    jobs.clear(); waiting.length = 0;
  };
  const pump = () => {
    while (idle.length && waiting.length) { const job = waiting.shift(), worker = idle.pop(); job.worker = worker; worker.postMessage({ id: job.id, file, ...job.task }); }
  };
  try {
    for (let i = 0; i < size; i++) {
      const worker = make(); workers.push(worker); idle.push(worker);
      worker.onerror = worker.onmessageerror = event => { event.preventDefault?.(); giveUp(); };
      worker.onmessage = ({ data }) => {
        const job = jobs.get(data.id); if (!job) return;
        if (data.percent !== undefined) { job.progress(data.percent); return; }
        jobs.delete(data.id); idle.push(worker);
        if (data.error) job.reject(new Error(data.error)); else job.resolve(data.chunks);
        pump();
      };
    }
  } catch { giveUp(); }
  return {
    size,
    run(task, progress = () => {}) {
      if (closed) return Promise.reject(closed);
      if (broken) return Promise.resolve(null);
      const promise = new Promise((resolve, reject) => { const job = { id: ++nextId, task, progress, resolve, reject }; jobs.set(job.id, job); waiting.push(job); });
      promise.catch(() => {}); // The caller may stop before it reaches this channel.
      pump(); return promise;
    },
    close(reason = new Error('處理已結束')) {
      if (closed) return; closed = reason;
      for (const worker of workers) worker.terminate();
      for (const job of jobs.values()) job.reject(reason);
      jobs.clear(); waiting.length = 0;
    }
  };
}
