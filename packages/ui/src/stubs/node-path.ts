// Browser stub for node:path
export const join = (...parts: string[]) => parts.filter(Boolean).join('/').replace(/\/+/g, '/');
export const resolve = (...parts: string[]) => '/' + parts.filter(Boolean).join('/');
export const dirname = (p: string) => {
  const norm = p.replace(/\\/g, '/');
  const idx = norm.lastIndexOf('/');
  return idx > 0 ? norm.slice(0, idx) : '/';
};
export const basename = (p: string, ext?: string) => {
  const norm = p.replace(/\\/g, '/');
  let name = norm.split('/').pop() || '';
  if (ext) name = name.replace(new RegExp(ext.replace(/\./g, '\\.') + '$'), '');
  return name;
};
export const extname = (p: string) => {
  const m = p.match(/\.([^.\\/]+)$/);
  return m ? '.' + m[1] : '';
};
export const isAbsolute = (p: string) => p.startsWith('/') || p.startsWith('\\') || /^[A-Za-z]:/.test(p);
export const relative = (from: string, to: string) => to;
export const normalize = (p: string) => p.replace(/\\/g, '/').replace(/\/+/g, '/');
export const sep = '/';
export const delimiter = ':';
export const format = (o: any) => o.root || '';
export const parse = (p: string) => ({ root: '/', dir: dirname(p), base: basename(p), ext: extname(p), name: basename(p, extname(p)) });

export default { join, resolve, dirname, basename, extname, isAbsolute, relative, normalize, sep, delimiter, format, parse };
