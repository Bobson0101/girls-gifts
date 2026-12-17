const hex = bytes => Array.from(bytes, x=>x.toString(16).padStart(2,'0')).join('')
const random = () => hex(crypto.getRandomValues(new Uint8Array(20)))
const headers = {'Cache-Control':'no-store','Referrer-Policy':'same-origin','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'"}
const json = (data,status=200,auth='') => Response.json(data,{status,headers:auth?{...headers,'Set-Cookie':auth}:headers})
const ensure = (ok,message,status=400) => {if(!ok)throw json({error:message},status)}
const clean = (x,n=64) => {
 ensure(typeof x==='string'&&x.trim()&&x.length<=n&&!/[\u0000-\u001f\u007f]/.test(x),'請確認欄位內容與長度')
 return x.trim()
}
const schema=[
 "CREATE TABLE IF NOT EXISTS g41_control(k INTEGER PRIMARY KEY,rev INTEGER DEFAULT 0,paused INTEGER DEFAULT 0,day INTEGER DEFAULT -1,ms INTEGER DEFAULT 0,after_ms INTEGER DEFAULT 0)",
 "INSERT OR IGNORE INTO g41_control(k) VALUES(1)",
 "CREATE TABLE IF NOT EXISTS g41_roles(rid INTEGER PRIMARY KEY AUTOINCREMENT,id TEXT UNIQUE,name TEXT,version INTEGER DEFAULT 1,created INTEGER)",
 "CREATE TABLE IF NOT EXISTS g41_batches(b INTEGER PRIMARY KEY AUTOINCREMENT,code TEXT,created INTEGER,phase TEXT,ticket TEXT UNIQUE)",
 "CREATE INDEX IF NOT EXISTS g41_created ON g41_batches(created)",
 "CREATE INDEX IF NOT EXISTS g41_code ON g41_batches(code)",
 "CREATE TABLE IF NOT EXISTS g41_jobs(j INTEGER PRIMARY KEY AUTOINCREMENT,b INTEGER REFERENCES g41_batches(b),rid INTEGER REFERENCES g41_roles(rid) ON DELETE CASCADE,status TEXT,started INTEGER DEFAULT 0,snapshot TEXT,nonce TEXT,elapsed INTEGER,UNIQUE(b,rid))",
 "CREATE INDEX IF NOT EXISTS g41_next ON g41_jobs(status,j)",
 "CREATE INDEX IF NOT EXISTS g41_nonce ON g41_jobs(nonce)",
 "CREATE INDEX IF NOT EXISTS g41_role ON g41_jobs(rid)"
]
let initialized=false
const database=db=>(s,...args)=>args.length?db.prepare(s).bind(...args):db.prepare(s)
const day=t=>Math.floor(t/86400000)
const budget=540000
async function setup(db){
 if(!initialized){
 await db.batch(schema.map(s=>db.prepare(s)))
 initialized=true
 }
}
async function handle(req,env,assets){
 const url=new URL(req.url),path=url.pathname
 if(req.method==='GET'&&Object.hasOwn(assets,path)){
 const [type,text]=assets[path]
 return new Response(text,{headers:{...headers,'Content-Type':type+'; charset=utf-8'}})
 }
 ensure(req.method==='POST'&&req.headers.get('origin')===url.origin&&req.headers.get('content-type')==='application/json','請從本站操作',403)
 ensure(env.DB&&env.BROWSER,'請檢查 DB 和 BROWSER 設定',503)
 ensure(Number(req.headers.get('content-length')||0)<=4096,'請求過長')
 const body=await req.text()
 ensure(body.length<=4096,'請求過長')
 const d=JSON.parse(body)
 const db=env.DB,q=database(db),now=Date.now()
 await setup(db)
 if(path==='/state'){
 const info=await q('SELECT * FROM g41_control WHERE k=1').first()
 const hold=info.after_ms>now
 const tag=''+'-'+info.rev+'-'+day(now)+'-'+hold
 if(tag===d.tag)return json({same:true})
 const recent='SELECT b,code,created,phase FROM g41_batches ORDER BY b DESC LIMIT 20'
 const [total,mine,batches,history]=await db.batch([
 q('SELECT count(*) n FROM g41_roles'),
 q('SELECT rid,id,name,version FROM g41_roles ORDER BY rid'),
 q(`SELECT r.b,r.code,r.phase,r.created,count(j.j) total,
 count(CASE WHEN status='成功' THEN 1 END) ok,
 count(CASE WHEN status='已領取' THEN 1 END) used,
 count(CASE WHEN status='已過期' THEN 1 END) expired,
 count(CASE WHEN status='過期略過' THEN 1 END) skipped,
 count(CASE WHEN status='未生效或不符條件' THEN 1 END) unmet,
 count(CASE WHEN status='角色資料錯誤' THEN 1 END) roleError,
 count(CASE WHEN status='待核對' THEN 1 END) unsure,
 count(CASE WHEN status='已取消' THEN 1 END) canceled,
 count(CASE WHEN status='失敗' THEN 1 END) fail,0 demo
 FROM (${recent}) r LEFT JOIN g41_jobs j ON j.b=r.b GROUP BY r.b ORDER BY r.b DESC`),
 q(`SELECT j.b,j.snapshot AS name,j.status FROM g41_jobs j JOIN g41_roles r USING(rid) WHERE j.b IN (SELECT b FROM (${recent}))`)
 ])
 const ms=info.day===day(now)?info.ms:0
 return json({live:true,tag,paused:info.paused,wait:hold||ms>=budget,count:total.results[0].n,mine:mine.results,batches:batches.results,history:history.results})
 }
 ensure(d.live===true,'請重整頁面')
 const bump='UPDATE g41_control SET rev=rev+1 WHERE k=1'
 if(path==='/add'||path==='/edit'||path==='/remove'){
 const add=path==='/add',remove=path==='/remove'
 if(!add)ensure(Number.isSafeInteger(d.rid)&&Number.isSafeInteger(d.version),'請重新整理')
 const where="rid=? AND version=? AND NOT EXISTS(SELECT 1 FROM g41_jobs WHERE rid=g41_roles.rid AND status IN ('處理中','排隊中'))"
 let stmt
 if(remove)stmt=q('DELETE FROM g41_roles WHERE '+where,d.rid,d.version)
 else{
 const id=clean(d.id,32),name=clean(d.name)
 ensure(d.agree===true&&/^\d+$/.test(id),'需經角色本人同意，編號請填數字')
 stmt=add?q('INSERT OR IGNORE INTO g41_roles(id,name,created) SELECT ?,?,? WHERE (SELECT count(*) FROM g41_roles)<200',id,name,now):q('UPDATE OR IGNORE g41_roles SET name=?,id=?,version=version+1 WHERE '+where,name,id,d.rid,d.version)
 }
 const [r]=await db.batch([stmt,q(bump)])
 ensure(r.meta.changes,'編號重複、名單已變動、已滿 200 人或角色仍在排隊中。請更新後再試。')
 return json({msg:remove?'已移除角色及相關紀錄':add?'登記完成':'已更新角色'})
 }
 if(path==='/submit'){
 const code=clean(d.code,100),ticket=random()
 ensure(!/^(SUCCESS|TEST|USED|EXPIRED|COND|ROLE|NEXT)\d+$/i.test(code),'請使用公開禮包碼')
 const [r]=await db.batch([
 q("INSERT INTO g41_batches(code,created,phase,ticket) SELECT ?,?,'已送出',? WHERE EXISTS(SELECT 1 FROM g41_roles) AND NOT EXISTS(SELECT 1 FROM g41_batches b WHERE code=? AND (created>? OR EXISTS(SELECT 1 FROM g41_jobs WHERE g41_jobs.b=b.b AND status IN ('排隊中','處理中'))))",code,now,ticket,code,now-30000),
 q("INSERT OR IGNORE INTO g41_jobs(b,rid,status,snapshot) SELECT b,rid,'排隊中',name FROM g41_batches CROSS JOIN g41_roles WHERE ticket=? ORDER BY rid",ticket),q(bump)])
 ensure(r.meta.changes,'名單為空或相同碼仍在處理中，請稍後再試。')
 return json({msg:'已排入正式兌換，請查看下方進度。'})
 }
 return json({error:'未知操作'},404)
}
async function tick(env,execute){
 const db=env.DB,q=database(db),now=Date.now(),nonce=random()
 await setup(db)
 const bump='UPDATE g41_control SET rev=rev+1 WHERE k=1'
 const active=await q("SELECT j,started FROM g41_jobs WHERE status='處理中'").first()
 if(active){
 if(active.started<now-180000)await db.batch([q("UPDATE g41_jobs SET status='待核對' WHERE j=? AND status='處理中'",active.j),q(bump)])
 return
 }
 const claim=await q("UPDATE g41_jobs SET status='處理中',nonce=?,started=? WHERE j=(SELECT j FROM g41_jobs WHERE status='排隊中' ORDER BY j LIMIT 1) AND NOT EXISTS(SELECT 1 FROM g41_jobs WHERE status='處理中') AND EXISTS(SELECT 1 FROM g41_control WHERE k=1 AND after_ms<=? AND (day<>? OR ms<?))",nonce,now,now,day(now),budget).run()
 if(!claim.meta.changes)return
 await q(bump).run()
 const item=await q('SELECT j,b,name,id,code FROM g41_jobs JOIN g41_roles USING(rid) JOIN g41_batches USING(b) WHERE nonce=? AND status=?',nonce,'處理中').first()
 if(!item)return
 let result={}
 try{result=await execute(env,item)}catch{}
 const quota=result.clickAttempted===false&&result.reason==='瀏覽器額度或頻率限制'
 const status=quota?'排隊中':result.status==='PASS'&&result.submitted===true?result.outcome:'待核對'
 const elapsed=result.elapsedMs||Math.max(1,Date.now()-now)
 const updates=[q("UPDATE g41_jobs SET status=?,elapsed=? WHERE j=? AND nonce=? AND status='處理中'",status,elapsed,item.j,nonce),
 q('UPDATE g41_control SET rev=rev+1,ms=CASE WHEN day=? THEN ms+? ELSE ? END,day=?,after_ms=? WHERE k=1',day(now),elapsed,elapsed,day(now),quota?(day(now)+1)*86400000:0)]
 if(status==='已過期')updates.push(q("UPDATE g41_jobs SET status='過期略過' WHERE b=? AND status='排隊中'",item.b))
 await db.batch(updates)
}
export function create(assets,execute){
 return {async fetch(req,env){
 try{return await handle(req,env,assets)}
 catch(e){return e instanceof Response?e:json({error:'服務異常，請先更新紀錄確認結果。'},500)}
 },async scheduled(event,env){await tick(env,execute)}}
}
