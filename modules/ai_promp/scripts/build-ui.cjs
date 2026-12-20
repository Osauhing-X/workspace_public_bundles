const fs=require('node:fs');
const path=require('node:path');
const dir=path.join(__dirname,'..','ui');
const read=name=>fs.readFileSync(path.join(dir,name),'utf8');
const html=read('template.html').replace(/<script src="(generator\.js|app\.js)"><\/script>/g,(_,name)=>'<script>\n'+read(name).replace(/<\/script/gi,'<\\/script')+'</script>');
if(process.argv.includes('--check')){
  if(read('index.html')!==html)throw new Error('Generated HTML is out of date');
}else fs.writeFileSync(path.join(dir,'index.html'),html);
