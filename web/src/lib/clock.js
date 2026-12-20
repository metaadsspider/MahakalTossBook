// Live time is anchored to the gateway. performance.now() measures elapsed
// milliseconds independently of changes to the device's calendar clock.
let sample;
export function syncClock(serverMs, processingMs, start) {
  const received=performance.now();
  if (!Number.isSafeInteger(serverMs) || serverMs<=0 || !Number.isFinite(processingMs) || processingMs<0) return;
  const latency=Math.max(0,received-start-processingMs);
  if (latency>5000 || (sample && start < sample.start)) return;
  sample={start,received,epoch:serverMs+latency/2};
}

export function serverNow() {
  if (!sample) return NaN;
  const elapsed=performance.now()-sample.received;
  return elapsed>=0 && elapsed<120000 ? sample.epoch+elapsed : NaN;
}
