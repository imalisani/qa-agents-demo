import { registerHooks } from 'node:module'

// Cheerio's selector adapters still import isTag from domutils. Version 4
// leaves that predicate in domhandler. Keep the compatibility scope local.
const shim = new URL('./domutils-compat.mjs', import.meta.url).href
const selectorModule = /\/node_modules\/(?:css-select|cheerio-select)\/lib\//

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'domutils' && selectorModule.test(context.parentURL ?? '')) {
      return { url: shim, shortCircuit: true }
    }
    return nextResolve(specifier, context)
  },
})
