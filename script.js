const el=id=>document.getElementById(id)
function put(parent,text,tag='div',cls=''){
 const n=document.createElement(tag)
 n.className=cls
 n.textContent=text
 parent.append(n)
 return n
}
async function api(path,data={}){
 const r=await fetch('/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...data,live:state?.live})})
 const out=await r.json()

 if(!r.ok)throw Error(out.error||'請重新整理')
 return out
}
let state,editing
const mode=s=>s.wait?'今日預算暫停，等候重置':''
function render(s){
 state=s
 el('mode').textContent=mode(state)
 el('total').textContent=s.count
 el('send').querySelector('button').disabled=!s.count
 el('add').querySelector('button').disabled=false
 const mine=el('mine'),history=el('history')
 mine.replaceChildren()
 history.replaceChildren()
 if(!s.mine.length)put(mine,'尚未登記角色')
 for(const r of s.mine){
 const line=put(mine,'','div','row')
 const box=put(line,r.name)
 put(box,r.id,'small')
 const actions=put(line,'')
 put(actions,'編輯','button').onclick=()=>{
 const form=el('add')
 editing={rid:r.rid,version:r.version}
 form.elements.namedItem('name').value=r.name
 form.elements.namedItem('id').value=r.id
 form.elements.agree.checked=false
 form.querySelector('button').textContent='儲存修改'
 el('back').hidden=false
 form.scrollIntoView({block:'center'})
 }
 put(actions,'移除','button').onclick=()=>{if(confirm('移除 '+r.name+' 及所有相關紀錄？'))run('remove',{rid:r.rid,version:r.version})}
 }
 if(!s.batches.length)put(history,'提交第一組兌換碼後，可在這裡查看進度。','div','empty')
 for(const b of s.batches){
 const card=put(history,'','div','entry')
 const head=put(card,'','div','row')
 put(head,b.code,'b')
 put(head,new Date(b.created).toLocaleString('zh-TW'),'time')
 const bar=put(card,'','progress')
 bar.max=b.total||1
 bar.value=b.ok+b.demo+b.fail+b.used+b.unsure+b.canceled+b.expired+b.skipped+b.unmet+b.roleError
 const summary=[s.live?'成功 '+b.ok:'模擬完成 '+b.demo]
 for(const [label,n] of [['角色資料錯誤',b.roleError],['已領取',b.used],['未生效或不符條件',b.unmet],['已過期',b.expired],['過期略過',b.skipped],['失敗',b.fail],['已取消',b.canceled],['待核對',b.unsure]])if(n)summary.push(label+' '+n)
 summary.push('排隊或處理中 '+(b.total-bar.value))
 put(card,summary.join(' · '),'small')
 for(const x of s.history.filter(x=>x.b===b.b))put(card,x.name+'　'+x.status)
 }
}
let busy=false
function notify(text,bad=false){
 el('msg').className=bad?'bad':''
 el('msg').textContent=text
}
async function refresh(force=false){
 if(busy)return
 busy=true
 try{
 const s=await api('state',{tag:force?null:state?.tag})
 if(!s.same)render(s)
 if(el('mode').textContent==='暫時離線')el('mode').textContent=mode(state)
 }catch(e){
 el('mode').textContent='暫時離線'
 notify(e.message,true)
 }finally{busy=false}
}
async function run(path,data,form){
 if(busy){notify('同步中，請稍後再試。',true);return}
 busy=true
 try{notify((await api(path,data)).msg);form?.reset();if(form===el("add"))resetEdit()}
 catch(e){notify(e.message,true)}
 finally{busy=false}
 await refresh(true)
}
el('refresh').onclick=()=>refresh(true)
function resetEdit(){
 editing=null
 el('add').reset()
 el('add').querySelector('button').textContent='登記角色'
 el('back').hidden=true
}
el('back').onclick=resetEdit
el('add').onsubmit=e=>{
 e.preventDefault()
 const f=e.target.elements
 run(editing?'edit':'add',{...editing,name:f.namedItem('name').value,id:f.namedItem('id').value,agree:f.agree.checked},e.target)
}
el('send').onsubmit=e=>{
 e.preventDefault()
 const code=e.target.elements.code.value.trim()
 if(state&&code)run('submit',{code},e.target)
}
refresh()
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()})
setInterval(()=>{if(!document.hidden)refresh()},30000)
