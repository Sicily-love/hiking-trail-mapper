import KmlWorker from './kml.worker.ts?worker&inline';
import {computeKmlProject, type KmlComputation} from '../features/files/kml-compute.ts';
import type {KmlParseModel} from '../core/types.ts';

type Reply = {ok:true; value:KmlComputation} | {ok:false; message:string};

/** Large imports offload pure computation; the same algorithm is available in restricted file environments. */
export function createKmlComputeClient() {
  let disposed = false;
  const jobs = new Set<() => void>();
  let completedInWorker = 0;
  const compute = async (model: KmlParseModel): Promise<KmlComputation> => {
    if(disposed) throw new Error('KML computation has been disposed');
    if(model.trackPoints.length < 5000 || typeof Worker === 'undefined') return computeKmlProject(model);
    let worker: Worker;
    try { worker = new KmlWorker(); } catch { return computeKmlProject(model); }
    try {
      return await new Promise<KmlComputation>((resolve, reject) => {
        const cancel = () => finish(() => reject(new Error('KML computation cancelled')));
        const timer = setTimeout(() => finish(() => reject(new Error('KML computation timed out'))), 60_000);
        const finish = (complete: () => void) => { clearTimeout(timer); jobs.delete(cancel); worker.terminate(); complete(); };
        jobs.add(cancel);
        worker.onmessage = (event: MessageEvent<Reply>) => finish(() => {
          if(event.data.ok) { completedInWorker++; resolve(event.data.value); } else reject(new Error(event.data.message));
        });
        worker.onerror = () => finish(() => reject(new Error('KML Worker unavailable')));
        worker.onmessageerror = () => finish(() => reject(new Error('KML Worker result could not be read')));
        try { worker.postMessage(model); } catch(error) { finish(() => reject(error)); }
      });
    } catch(error) {
      if(disposed) throw error;
      return computeKmlProject(model);
    }
  };
  return {compute, get completedInWorker() { return completedInWorker; }, dispose() { disposed = true; for(const cancel of [...jobs]) cancel(); }};
}
