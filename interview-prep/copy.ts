import {copyFileSync, mkdirSync} from 'node:fs';
mkdirSync('dist', {recursive:true});
for (const name of ['index.html','style.css','answers.css','foundations.css','humanInterview.css']) copyFileSync(name, `dist/${name}`);
