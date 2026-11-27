const fs=require('node:fs');
const path=require('node:path');
const assets={};
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.jpg':'image/jpeg'};
for(const root of ['dist','dist/images']){
  for(const item of fs.readdirSync(root,{withFileTypes:true})){
    if(!item.isFile())continue;
    const file=path.join(root,item.name);
    const type=mime[path.extname(file)];
    if(type)assets['/'+path.relative('dist',file).split(path.sep).join('/')]=[type,fs.readFileSync(file).toString('base64')];
  }
}
fs.mkdirSync('dist/server',{recursive:true});
fs.writeFileSync('dist/server/index.js','const assets = '+JSON.stringify(assets)+';\n'+fs.readFileSync('worker.mjs','utf8'));
