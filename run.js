export function classify(message){
 const text=message.replace(/\s+/g,'').replace(/^(?:提示|系統提示|兌換失敗)[：:，,！!。]?/,'').replace(/(?:確定|確認|關閉)$/,'').replace(/[。！!，,]+$/,'')
 if(/^您輸入的角色編號或者角色名稱錯誤[，,]請重試$/.test(text))return '角色資料錯誤'
 if(text==='當前禮包碼類型未生效或您不滿足禮包碼的兌換條件')return '未生效或不符條件'
 if(/^(?:(?:此|該|本|這組|您輸入的)?(?:禮包兌換碼|禮包碼|兌換碼|序號|禮包))?(?:已經|已)過期$/.test(text))return '已過期'
 if(/^(?:您|你|該角色|此角色|本角色|該帳號|此帳號)?(?:此禮包碼|該禮包碼|此禮包|該禮包|此兌換碼|該兌換碼)?(?:已經|已)(?:兌換|領取)過?(?:此禮包碼|該禮包碼|此禮包|該禮包|此兌換碼|該兌換碼)?(?:了)?(?:[，,]請勿重複(?:兌換|領取))?$/.test(text)||/^(?:請勿|不可|不能)?重複(?:兌換|領取)$/.test(text))return '已領取'
 if(/^(恭喜您[，！]?)?(禮包)?兌換成功$/.test(text))return '成功'
 if(/角色不存在|角色名稱錯誤/.test(text)||/^兌換失敗[！!。]?$/.test(message.trim()))return '失敗'
 return null
}
const target='https://game-notice.qookkagames.com/64103079d26d1f0ace5fb304/index'
const challenge=/人機驗證|請輸入驗證碼|安全驗證|滑動驗證|captcha|操作頻繁|請稍後再試/i
const lines=x=>x.split(/\r?\n/).map(t=>t.trim()).filter(Boolean)
export async function run(launch,env,item){
 const t=Date.now()
 const result={status:'CHECK',outcome:'待核對',clickAttempted:false,submitted:false,step:'啟動瀏覽器',timingMs:{}}
 let browser
 try{
 browser=await launch(env.BROWSER)
 const opened=Date.now()
 result.timingMs.launch=opened-t
 result.step='載入官方頁面'
 const p=await browser.newPage()
 p.setDefaultTimeout(10000)
 const verify=async()=>{if(!p.url().startsWith(target)||await p.locator('iframe:visible').count()||challenge.test(await p.locator('body').innerText()))throw Error('guard')}
 await p.goto('https://welfare.qookkagames.com/convert#/',{waitUntil:'domcontentloaded',timeout:20000})
 await p.waitForURL(target+'*',{waitUntil:'domcontentloaded',timeout:15000})
 await p.locator('#player_name').waitFor({state:'visible'})
 await verify()
 result.timingMs.page=Date.now()-opened
 result.step='核對欄位'
 const fields=[['player_name',item.name],['player_id',item.id],['code',item.code]]
 for(const [id,value] of fields){
 if(!p.url().startsWith(target))throw Error('guard')
 await p.locator('#'+id).fill(value)
 }
 for(const [id,value] of fields)if(await p.locator('#'+id).inputValue()!==value)throw Error('field')
 const button=p.getByRole('button',{name:/^\s*兌換\s*$/})
 if(await button.count()!==1||!await button.isVisible()||!await button.isEnabled())throw Error('field')
 const before=lines(await p.locator('body').innerText())
 let dialog=''
 p.on('dialog',async d=>{dialog=d.type()==='alert'?d.message():'需額外確認';await d.dismiss().catch(()=>{})})
 await verify()
 const sent=Date.now()
 result.timingMs.fill=sent-opened-result.timingMs.page
 result.step='點擊與等待回覆'
 result.clickAttempted=true
 result.submitted=null
 await button.click()
 for(let i=0;i<60;i++){
 await p.waitForTimeout(200)
 await verify()
 const previous=before.slice()
 const added=lines(await p.locator('body').innerText()).filter(x=>{
 const j=previous.indexOf(x)
 if(j<0)return true
 previous.splice(j,1)
 return false
 }).join(' ')
 if(challenge.test(dialog))throw Error('guard')
 const outcome=classify(dialog||added)
 if(outcome){
 result.status='PASS'
 result.outcome=outcome
 result.step='已辨識回覆'
 result.submitted=true
 break
 }
 if(dialog)break
 }
 result.timingMs.response=Date.now()-sent
 if(result.status!=='PASS')result.reason='未辨識到明確回覆，請核對遊戲內紀錄，勿重送'
 }catch(e){
 result.reason=e.message==='guard'?'頁面、驗證或頻率提示需人工確認':e.message==='field'?'欄位或按鈕不符合預期':/429|quota|rate limit/i.test(String(e))?'瀏覽器額度或頻率限制':/timeout/i.test(String(e))?'逾時':'連線或瀏覽器異常'
 }finally{
 const end=Date.now()
 if(browser)await browser.close().catch(()=>{result.closeWarning=true})
 result.timingMs.close=Date.now()-end
 result.elapsedMs=Date.now()-t
 }
 return result
}
