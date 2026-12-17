import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
const db=new DatabaseSync(':memory:')
const DB={prepare(sql){
 return {args:[],bind(...args){this.args=args;return this},
 first(){return db.prepare(sql).get(...this.args)},
 run(){const stmt=db.prepare(sql)
 if(stmt.columns().length)return {results:stmt.all(...this.args)}
 return {meta:stmt.run(...this.args),results:[]}}}
},batch(queries){db.exec('begin');try{const out=queries.map(x=>x.run());db.exec('commit');return out}catch(e){db.exec('rollback');console.error(e);throw e}}}
const origin='https://demo.example.org'
import {create} from './core.js'
import assets from './assets.js'
import {classify} from './run.js'
assert.equal(classify('您已兌換過此禮包碼，請勿重複兌換！'),'已領取')
assert.equal(classify('兌換成功'),'成功')
const env={DB,BROWSER:{}}
let calls=0
const worker=create(assets,async()=>{
 const outcome=['已領取','成功','已過期','待核對','未生效或不符條件','限制'][calls++]
 if(outcome==='限制')return {clickAttempted:false,reason:'瀏覽器額度或頻率限制'}
 if(outcome==='待核對')throw Error()
 return {status:'PASS',submitted:true,outcome,elapsedMs:9000}
})
async function post(path,data={},status=200){
 const res=await worker.fetch(new Request(origin+'/'+path,{method:'POST',headers:{origin,'Content-Type':'application/json'},body:JSON.stringify({live:true,...data})}),env)
 const out=await res.json()
 assert.equal(res.status,status,JSON.stringify(out))
 return out
}
const tick=()=>worker.scheduled({},env)
const latest=async()=>(await post('state')).batches[0]
await tick()
await post('add',{id:'123',name:'甲',agree:true})
await post('add',{id:'456',name:'乙',agree:true})
const first=(await post('state')).mine[0]
const edit={...first,name:'丙',agree:true}
await post('edit',edit)
await post('edit',edit,400)
assert.equal((await post('state')).mine[0].name,'丙')
await post('submit',{code:'共用碼'})
await post('submit',{code:'共用碼'},400)
assert.equal((await latest()).total,2)
await post('remove',{rid:1,version:2},400)
await Promise.all([tick(),tick()])
assert.equal(calls,1)
await tick()
assert.equal((await latest()).used,1)
assert.equal((await latest()).ok,1)
await post('submit',{code:'已過期測試'})
await tick()
assert.equal((await latest()).skipped,1)
await post('submit',{code:'未知測試'})
await tick()
await tick()
assert.equal((await latest()).unsure,1)
assert.equal((await latest()).unmet,1)
await post('remove',{rid:1,version:2})
assert.equal((await post('state')).count,1)
db.exec('UPDATE g41_batches SET created=0')
await post('submit',{code:'共用碼'})
await tick()
await tick()
assert.equal(calls,6)
assert.equal((await post('state')).wait,true)
console.log('PASS - offline tests only')
