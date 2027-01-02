import assert from 'node:assert/strict'
import { test } from 'node:test'
import { database, loadBilling } from './billing-sqlite.mjs'

const { acceptedReading, readingCharge } = await loadBilling('reading-session')
const { readingPreview, maintainReadings } = await loadBilling('reading-preview')
const { registerAccount } = await loadBilling('../account-auth')
const { migrateArtworks, listArtworks, readArtworkImage } = await loadBilling('../account-artworks')
const { recordRating, readRatingStats } = await loadBilling('../reply-rating')
const origin = 'https://example.test'
const image = 'data:image/jpeg;base64,/9j/AA=='
const body = (values = {}) => ({ id: crypto.randomUUID(), story: '', consent: true, image, ...values })
const ok = () => Response.json({ letter: '看到一条线。', seen: '蓝线', privateNote: 'hidden' })
async function setup() {
  const db = database('0001_account', '0002_artworks', '0003_entitlements', '0014_credit_lots','0015_reading_attempts')
  const signup = async () => registerAccount(db, new Request(origin, { method:'POST', body: JSON.stringify({ displayName: 'Test', email: `${crypto.randomUUID()}@example.test`, password:crypto.randomUUID() }) }), new URL(origin))
  const account = await signup()
  assert.ok(account.ok,account.error)
  const env = { ACCOUNT_DB: db, READING_PREVIEW: 'enabled', READING_ENGINE: { fetch: ok }, RATE_LIMIT_API: { limit: async () => ({ success: true }) } }
  const send = (data, actor = account, timeout = 5000, from = origin) => readingPreview(new Request(`${origin}/api/account/reading-preview`, {
    method:'POST', body:JSON.stringify(data), headers: { origin:from, cookie:actor.cookie.split(';')[0], 'content-type':'application/json' },
  }), env, timeout)
  const balance = () => db.db.prepare('SELECT credits FROM app_entitlements WHERE user_id=?').get(account.user.id)?.credits
  return { db, account, signup, env, send, balance }
}

test('guest and account get a single included message after a successful opening, without transferring it', () => {
  for (const owner of ['guest','account-1']) {
    const opened = acceptedReading(null, owner, 1, '', 'reserve')
    assert.equal(readingCharge(opened, owner, 1, '  ', false), 'reserve')
    assert.equal(readingCharge(opened, owner, 1, '一次', false), 'included')
    assert.equal(readingCharge(opened, owner, 2, '新画', false), 'reserve')
    assert.equal(readingCharge(opened, 'other', 1, '同画', true), 'reserve')
    const rewritten = acceptedReading(opened, owner, 1, '', 'rewrite')
    assert.equal(readingCharge(rewritten, owner, 1, '重试', false), 'included')
    const used = acceptedReading(rewritten, owner, 1, '重试', 'included')
    assert.equal(readingCharge(used, owner, 1, '再问', false), 'reserve')
    assert.equal(readingCharge(acceptedReading(used, owner, 1, '', 'reserve'), owner, 1, '再问', false), 'reserve')
    assert.equal(acceptedReading(null,owner,1,'直接附上故事','reserve').included,false)
  }
})

test('preview fails closed before any spending for missing consent, sign-in, origin, limiter or binding', async () => {
  const {env,send,balance,account} = await setup()
  assert.equal((await send(body(),{cookie:''})).status,401)
  assert.equal((await send(body(),account,500,'https://another.test')).status,403)
  assert.equal((await send(body({ consent:false }))).status,400)
  assert.equal((await send(body({ story:'a'.repeat(221) }))).status,400)
  assert.equal((await send(body({ note:'x'.repeat(1400000) }))).status,413)
  env.RATE_LIMIT_API.limit = async () => ({success:false})
  assert.equal((await send(body())).status,429)
  delete env.RATE_LIMIT_API
  assert.equal((await send(body())).status,503)
  env.RATE_LIMIT_API={limit:async()=>({success:true})}
  env.READING_PREVIEW='disabled'
  assert.equal((await send(body())).status,503)
  env.READING_PREVIEW='enabled'
  delete env.READING_ENGINE
  assert.equal((await send(body())).status,503)
  assert.ok(balance() == null || balance() === 2)
})

test('account, image and successful opening bind a single included follow-up across concurrent requests',async () => {
  const {db,env,signup,send,balance} = await setup()
  const calls = []
  env.READING_ENGINE.fetch = async request => { calls.push(await request.json()); return ok() }
  const opening = body({note:'never send',email:'not passed'})
  const results = await Promise.all([send(opening),send(opening)])
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409])
  const success = results.find(r=>r.ok)
  assert.equal(success.headers.get('cache-control'),'no-store')
  assert.equal((await success.json()).privateNote,undefined)
  assert.equal(balance(),1)
  assert.deepEqual(calls,[{image,story:'',mode:'listen'}])
  const follow = () => body({story:'my private story',parent:opening.id})
  assert.equal((await send(follow(),await signup())).status,409)
  assert.equal((await send({...follow(),image:image.replace('AA==','AQ==')})).status,409)
  const pair=await Promise.all([send(follow()),send(follow())])
  assert.deepEqual(pair.map(r=>r.status).sort(),[200,409])
  assert.equal(balance(),1)
  assert.equal(calls.length,2)
  assert.equal((await send(body({story:'again'}))).status,200)
  assert.equal((await send(body())).status,402)
  assert.equal(db.db.prepare("SELECT COUNT(*) AS n FROM app_reading_attempts").get().n,3)
  assert.equal(calls.length,3)
  assert.equal(balance(),0)
  assert.doesNotMatch(JSON.stringify(db.db.prepare('SELECT * FROM app_reading_attempts').all()),/private story|base64|note|email/)
})

test('timeouts, incomplete replies and clarification restore credits and do not consume a follow-up',async () => {
  const {env,send,balance} = await setup()
  env.READING_ENGINE.fetch=()=>new Promise(()=>{})
  assert.equal((await send(body(),undefined,15)).status,503)
  assert.equal(balance(),2)
  env.READING_ENGINE.fetch=async()=>Response.json({seen:'blue',letter:'  '})
  assert.equal((await send(body())).status,503)
  assert.equal(balance(),2)
  env.READING_ENGINE.fetch=ok
  const opening=body()
  assert.equal((await send(opening)).status,200)
  const follow=()=>body({parent:opening.id,story:'my story'})
  for (const reason of ['clarify','paused','support']) {
    env.READING_ENGINE.fetch=async()=>Response.json({[reason]:true})
    assert.equal((await (await send(follow())).json()).charged,0)
  }
  env.READING_ENGINE.fetch=ok
  assert.equal((await send(follow())).status,200)
  assert.equal(balance(),1)
})

test('a stale reservation recovers exactly once, while an expired follow-up never silently charges',async () => {
  const {db,env,send,balance}=await setup()
  const stale=body()
  assert.equal((await send(stale)).status,200)
  db.db.prepare("UPDATE app_reading_attempts SET state='pending', started_at=? WHERE attempt_id=?").run(Date.now()-200000,stale.id)
  const opening=body()
  assert.equal((await send(opening)).status,200)
  assert.equal(balance(),1)
  assert.equal(db.db.prepare("SELECT COUNT(*) AS n FROM app_credit_events WHERE kind='release'").get().n,1)
  assert.equal((await send(stale)).status,409)
  db.db.prepare('UPDATE app_reading_attempts SET started_at=? WHERE attempt_id=?').run(Date.now()-3601000,opening.id)
  assert.equal((await send(body({parent:opening.id,story:'late'}))).status,409)
  assert.equal(balance(),1)
  env.READING_ENGINE.fetch=async () => {throw new Error('unavailable')}
  assert.equal((await send(body())).status,503)
  assert.equal(balance(),1)
})

test('client disconnect propagates to the engine and returns the reservation',async () => {
  const {env,account,balance}=await setup()
  const controller=new AbortController()
  let engineSignal
  env.READING_ENGINE.fetch=async request=>{
    engineSignal=request.signal
    queueMicrotask(()=>controller.abort())
    return new Promise(()=>{})
  }
  const request=new Request(`${origin}/api/account/reading-preview`,{method:'POST',signal:controller.signal,
    headers:{origin,cookie:account.cookie.split(';')[0],'content-type':'application/json'},body:JSON.stringify(body())})
  assert.equal((await readingPreview(request,env,1000)).status,503)
  assert.equal(engineSignal.aborted,true)
  assert.equal(balance(),2)
})

test('concurrent artwork migration and lost acknowledgement keep one complete owner-only record',async () => {
  const {db,account,signup}=await setup()
  const files=new Map()
  const bucket={put:async(k,v)=>files.set(k,v),get:async k=>files.get(k),delete:async keys=>{ for(const key of [keys].flat())files.delete(key) }}
  const user=account.user.id, other=(await signup()).user.id
  const card={id:718,first:image,last:image,letter:'a letter',aiCorrections:['first','second'],personalMeanings:[{subject:'blue',meaning:'rain'}]}
  const migrate=()=>migrateArtworks(db,bucket,user,[card])
  const batch=db.batch.bind(db)
  db.batch=async items=>{await batch(items);throw new Error('lost acknowledgement')}
  await Promise.all([migrate(),migrate()])
  assert.equal(files.size,2)
  const rows=await listArtworks(db,user,origin)
  assert.equal(rows.length,1)
  assert.deepEqual(rows[0].personalMeanings,card.personalMeanings)
  assert.deepEqual(rows[0].aiCorrections,card.aiCorrections)
  assert.equal(rows[0].letter,card.letter)
  assert.deepEqual(await listArtworks(db,other,origin),[])
  assert.equal(await readArtworkImage(db,bucket,other,rows[0].id,'last'),null)
  assert.ok(await readArtworkImage(db,bucket,user,rows[0].id,'last'))
  db.batch=batch
  const brokenPair = await migrateArtworks(db,bucket,user,[{...card,id:721,first:'',single:false}])
  assert.equal(brokenPair.failed.length,1)
  const single = await migrateArtworks(db,bucket,user,[{...card,id:720,first:''}])
  assert.equal(single.imported,1)
  const all = await listArtworks(db,user,origin)
  const restored = all.find(item=>item.sourceId===720)
  assert.equal(restored.single,true)
  assert.equal(all.find(item=>item.sourceId===718).single,false)
  assert.equal(files.size,3)
  assert.ok(await readArtworkImage(db,bucket,user,restored.id,'last'))
  db.db.exec("CREATE TRIGGER fail_reply BEFORE INSERT ON app_artwork_replies BEGIN SELECT RAISE(ABORT,'test'); END")
  const retry=await migrateArtworks(db,bucket,user,[{...card,id:719}])
  assert.equal(retry.failed.length,1)
  assert.equal(files.size,3)
  assert.equal((await listArtworks(db,user,origin)).length,2)
})

test('feedback exports counts only, accepts older records and allows changing a vote',()=>{
  let raw=JSON.stringify({vision:{yes:2,no:0},note:'secret',story:'private'})
  const original=Object.getOwnPropertyDescriptor(globalThis,'localStorage')
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:()=>raw,setItem:(_,v)=>{raw=v}}})
  try {
    recordRating('followup','no');recordRating('returnIntent','yes');recordRating('returnIntent','no','yes')
    const stats=readRatingStats()
    assert.equal(stats.vision.yes,2);assert.equal(stats.followup.no,1)
    assert.deepEqual(stats.returnIntent,{yes:0,no:1})
    assert.doesNotMatch(raw,/secret|private/)
  } finally {if(original) Object.defineProperty(globalThis,'localStorage',original);else delete globalThis.localStorage}
})

test('maintenance recovers stale reservations without a new request and preserves completed charge keys',async () => {
  const {db,env,send,balance}=await setup()
  const stale=body(), complete=body()
  assert.equal((await send(stale)).status,200)
  assert.equal((await send(complete)).status,200)
  const now=Date.now()
  db.db.prepare("UPDATE app_reading_attempts SET state='pending' WHERE attempt_id=?").run(stale.id)
  await maintainReadings(env,now+3700000)
  assert.equal(balance(),0)
  env.READING_MAINTENANCE='enabled'
  env.READING_PREVIEW='disabled'
  await maintainReadings(env,now+120000)
  assert.equal(balance(),0)
  await Promise.all([maintainReadings(env,now+3700000),maintainReadings(env,now+3700000)])
  assert.equal(balance(),1)
  assert.equal(db.db.prepare("SELECT COUNT(*) AS n FROM app_credit_events WHERE kind='release'").get().n,1)
  assert.equal(db.db.prepare("SELECT COUNT(*) AS n FROM app_reading_attempts WHERE image_key=''").get().n,2)
  env.READING_PREVIEW='enabled'
  assert.equal((await send(complete)).status,409)
  assert.equal((await send(body({story:'later',parent:complete.id}))).status,409)
  assert.equal(balance(),1)
})

test('English preview forwards only an allowed locale and returns the credit for mismatched output',async () => {
  const {env,send,balance}=await setup()
  assert.equal((await send(body({locale:'fr'}))).status,400)
  assert.equal((await send(body({locale:'en'}))).status,503)
  assert.equal(balance(),2)
  env.READING_ENGINE.fetch=async request=>{
    assert.deepEqual(await request.json(),{image,story:'',mode:'listen',locale:'en'})
    return Response.json({seen:'Blue marks',letter:'I see a blue line.'})
  }
  assert.equal((await send(body({locale:'en',other:'private'}))).status,200)
  assert.equal(balance(),1)
})
