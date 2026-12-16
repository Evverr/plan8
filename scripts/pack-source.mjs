// Export the working files, including edits that have not been committed.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';

const root=fileURLToPath(new URL('../',import.meta.url));
const files=['AI_INTEGRATION.md','README.md','AGENTS.md','Dockerfile','.dockerignore','.gitignore',
  'package.json','package-lock.json','tsconfig.json','index.html','vite.config.ts','vite.ai.config.ts'];
const extensions=/\.(ts|tsx|js|mjs|css|json|html|md|py|png|svg|webp|jpe?g|ico|ttf|woff2?)$/i;
const fontLicense=/^public\/fonts\/(?:print\/)?[\w-]+-OFL\.txt$/;
function collect(dir) {
  if(!fs.lstatSync(path.join(root,dir)).isDirectory()) throw new Error(dir);
  for(const item of fs.readdirSync(path.join(root,dir),{withFileTypes:true})) {
    if(item.name.startsWith('.') || /[\r\n]/.test(item.name) ||
       /^(data|dist|node_modules|coverage|auth|credentials|secrets?|tokens?|service-account)(\.|$)/i.test(item.name)) continue;
    const name=dir+'/'+item.name;
    if(item.isDirectory()) collect(name);
    else if(item.isFile() && (extensions.test(name) || fontLicense.test(name))) files.push(name);
  }
}
for(const dir of ['src','server','public','assets','scripts','tests','docs','skills/planx-board']) collect(dir);
for(const name of files) if(!fs.lstatSync(path.join(root,name)).isFile()) throw new Error(name);
const list=files.join('\n')+'\n';
if(process.argv[2]==='--list') process.stdout.write(list);
else {
  const out=path.resolve(process.argv[2] ?? path.join(os.homedir(),'Desktop','Plan-source-'+Date.now()+'.zip'));
  if(!out.endsWith('.zip') || fs.existsSync(out)) throw new Error('Укажи новое имя файла с расширением .zip');
  execFileSync('zip',['-q','-X',out,'-@'],{cwd:root,input:list});
  console.log(out);
}
