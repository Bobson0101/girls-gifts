import {readFileSync,writeFileSync} from 'node:fs'
const assets={}
for(const [file,type] of [['index.html','text/html'],['script.js','text/javascript'],['style.css','text/css']])assets[file==='index.html'?'/':'/'+file]=[type,readFileSync(file,'utf8')]
writeFileSync('assets.js','export default '+JSON.stringify(assets))
