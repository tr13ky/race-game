// Portable Playwright loader: rl/node_modules first, then the old Linux path.
const path=require('path'),fs=require('fs');
const cands=[path.join(__dirname,'..','rl','node_modules','playwright'),'/opt/node22/lib/node_modules/playwright'];
for(const c of cands){try{if(fs.existsSync(c))module.exports=require(c)}catch(e){}if(module.exports.chromium)break}
if(!module.exports.chromium)module.exports=require('playwright');
// Link a directory (junction on Windows, symlink elsewhere).
module.exports.link=(target,dest)=>fs.symlinkSync(target,dest,'junction');
