// This collection uses fixed, synthetic inputs and explicit collection variables.
// Disable Postman Collection's optional Faker 5 integration for this process.
import { registerHooks } from 'node:module'

const disabled = new URL('./empty-dynamic-variables.cjs', import.meta.url).href
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === './dynamic-variables' &&
        /\/node_modules\/postman-collection\/lib\/superstring\/index\.js$/.test(context.parentURL ?? '')) {
      return { url: disabled, shortCircuit: true }
    }
    return nextResolve(specifier, context)
  }
})
