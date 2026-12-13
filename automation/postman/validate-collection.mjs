import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import Ajv from 'ajv'

const schemaPath = process.argv[2]
assert.ok(schemaPath, 'Provide the official v2.1 draft-07 JSON Schema path')
const bytes = await readFile(schemaPath)
assert.equal(createHash('sha256').update(bytes).digest('hex'), '90a81dbfd6aae2b1605f5d987d08a2bdab51a68c2a027ecffc52b11656ef7d8b')
const ajv = new Ajv({ strict: false, allErrors: true })
const validate = ajv.compile(JSON.parse(bytes))
const content = await readFile(new URL('refunds.postman_collection.json', import.meta.url), 'utf8')
const collection = JSON.parse(content)
assert.ok(validate(collection), ajv.errorsText(validate.errors))
assert.ok(!content.includes('{{$'), 'Dynamic Postman variables require a different capability')
for (const item of collection.item) {
  assert.match(item.request.url.raw, /^\{\{base_url\}\}\/api\/(reset|order|refunds)$/)
}
console.log('Postman v2.1 schema and collection scope verified')
