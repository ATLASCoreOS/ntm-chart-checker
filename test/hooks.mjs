export async function resolve(specifier, context, next) {
  if (/^\.\.?\//.test(specifier) && !/\.\w+$/.test(specifier)) specifier += ".js";
  return next(specifier, context);
}
export async function load(url, context, next) {
  if (/\/lib\/\w+\.js$/.test(url)) return next(url, { ...context, format: "module" });
  return next(url, context);
}
