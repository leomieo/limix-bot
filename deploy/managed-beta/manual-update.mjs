import { newer } from './updater.mjs';
const requestId=/^[0-9a-f-]{36}$/;
const version=/^\d{1,5}\.\d{1,5}\.\d{1,5}$/;
const readyImage=/^sha256:[a-f0-9]{64}$/;

/** Explicit staged update for just one home. Host owns the registry, labels and image digest. */
export function createManualUpdateStager() {
  const active = new Map();
  return (options) => {
    if (active.has(options.id)) return active.get(options.id);
    const task = Promise.resolve().then(() => serviceManualUpdate(options));
    active.set(options.id, task);
    const clear = () => active.delete(options.id);
    void task.then(clear, clear);
    return task;
  };
}

export async function serviceManualUpdate({ id, intent, store, latest, pull, apply, report, now=Date.now() }) {
  if (!intent || !['check','hold','install','idle'].includes(intent.mode)) return;
  const entry=store.state.homes[id] ||= {};
  let job=entry.manual;
  if (intent.mode==='idle') {
    // Failed starts restore the old container, which loses its in-memory ticket.
    if (job?.rollback && await report({ id:job.id, phase:'rolled-back', target:job.tag.slice(1) })) {
      delete entry.manual; store.save();
    }
    return;
  }
  if (!requestId.test(intent.id) || !version.test(intent.current)) return;
  if (intent.mode==='hold') return;
  if (intent.mode==='install') {
    if (!job || job.id!==intent.id || job.tag!=='v'+intent.target || !readyImage.test(job.image)) {
      await report({ id:intent.id, phase:'install-failed' });
      return;
    }
    if (entry.blocked===job.tag) {
      job.rollback=true;store.save();
      await report({ id:job.id, phase:'rolled-back', target:job.tag.slice(1) });
      return;
    }
    try {
      await apply({ id, target:job.image, tag:job.tag, requestId:job.id });
      if (entry.version===job.tag) { delete entry.manual;store.save(); }
    } catch(error) {
      if (entry.pending) throw error; // existing recovery journal must stop the host cycle if restore failed
      if (entry.blocked===job.tag) {
        job.rollback=true;store.save();
        await report({ id:job.id, phase:'rolled-back', target:job.tag.slice(1) });
      } else await report({ id:job.id, phase:'install-failed' });
    }
    return;
  }
  if (!job || job.id!==intent.id) {
    job=entry.manual={id:intent.id,tries:0,next:0};
    store.save();
  }
  if (job.image) {
    await report({ id:job.id, phase:'ready', target:job.tag.slice(1), notes:job.notes });
    return;
  }
  if (job.next>now) return;
  job.next=now+60_000;job.tries+=1;store.save();
  try {
    const {tag,notes}=await latest();
    if (!newer(tag,'v'+intent.current)) { await report({ id:job.id, phase:'current' }); return; }
    if (entry.blocked===tag) { await report({ id:job.id, phase:'rolled-back', target:tag.slice(1) }); return; }
    if (!await report({ id:job.id, phase:'downloading', target:tag.slice(1), notes })) return;
    const digest=await pull(tag);
    if (!readyImage.test(digest)) throw new Error('Invalid staged image');
    Object.assign(job,{tag,notes,image:digest});
    store.save();
    await report({ id:job.id, phase:'ready', target:tag.slice(1), notes });
  } catch {
    // A release can be public before its Cloud image finishes. Retry without claiming it has downloaded.
    if(job.tries>=2) await report({ id:job.id, phase:'error' });
  }
}
