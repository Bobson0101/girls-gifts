import {launch} from '@cloudflare/playwright'
import {run} from './run.js'
import {create} from './core.js'
import assets from './assets.js'
export default create(assets,(env,item)=>run(launch,env,item))
