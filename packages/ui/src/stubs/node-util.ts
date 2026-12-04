// Browser stub for node:util
// In browser, only promisify is needed (for execFile wrapping).
// Real work is done server-side; browser just loads the module graph.

export function promisify(fn: any): any {
  // If fn is a function that accepts a callback, wrap it in a Promise.
  // For our use case (execFile), just return the original — it won't be called in browser.
  if (typeof fn === 'function') {
    return function (...args: any[]) {
      return new Promise((resolve, reject) => {
        const cb = (err: any, result: any) => {
          if (err) reject(err);
          else resolve(result);
        };
        args.push(cb);
        try {
          fn.apply(this, args);
        } catch (e: any) {
          reject(e);
        }
      });
    };
  }
  return fn;
}

export function types(): any {
  // Return a Proxy-like object that accepts any property
  return new Proxy({}, { get: () => ({ isAny: () => true }) });
}

export default { promisify, types };
