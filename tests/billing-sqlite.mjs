import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const esbuild = require(require.resolve('esbuild', { paths: [require.resolve('vite')] }))
export async function loadBilling(entry) {
  const bundled = await esbuild.build({ entryPoints: [`src/billing/${entry}.ts`], bundle: true, format: 'esm', platform: 'neutral', write: false })
  return import(`data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString('base64')}`)
}
export function database(...migrations) {
  const db = new DatabaseSync(':memory:')
  for (const migration of migrations) db.exec(readFileSync(`app-migrations/${migration}.sql`, 'utf8'))
  return {
    db,
    prepare(sql) {
      const stmt = db.prepare(sql)
      let values = []
      return {
        bind(...args) { values = args; return this },
        first() { return stmt.get(...values) ?? null },
        all() { return { results: stmt.all(...values) } },
        run() { return { meta: stmt.run(...values) } },
      }
    },
    async batch(statements) {
      db.exec('BEGIN')
      try {
        const results = statements.map(stmt => stmt.run())
        db.exec('COMMIT')
        return results
      } catch (error) { db.exec('ROLLBACK'); throw error }
    },
  }
}
export function accountDatabase() {
  const account = database('0003_entitlements', '0014_credit_lots')
  account.db.exec("CREATE TABLE app_users(id TEXT PRIMARY KEY); INSERT INTO app_users VALUES ('u1'), ('u2')")
  return account
}
