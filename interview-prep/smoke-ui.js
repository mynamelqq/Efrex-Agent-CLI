const handlers=[];
const app={innerHTML:'',addEventListener(type,fn,capture=false){handlers.push({type,fn,capture})},querySelector(){return null}};
globalThis.document={querySelector(selector){return selector==='#app'?app:null},addEventListener(){},documentElement:{classList:{add(){}}}};
globalThis.localStorage={getItem(){return null},setItem(){}};
globalThis.window={addEventListener(){},scrollTo(){}};
await import('./app.js');
function click(button){let stopped=false;const event={target:{closest(){return button}},stopImmediatePropagation(){stopped=true}};for(const h of handlers.filter(h=>h.type==='click'&&h.capture))h.fn(event);if(!stopped)for(const h of handlers.filter(h=>h.type==='click'&&!h.capture))h.fn(event)}
function change(id,value){for(const h of handlers.filter(h=>h.type==='change'))h.fn({target:{id,value}})}
click({dataset:{page:'questions'}});
if(!app.innerHTML.includes('为什么项目使用 Bun')||!app.innerHTML.includes('模型生成了一个自信但错误的修改方案'))throw Error('人本题库未接入页面');
click({dataset:{page:'mock'}});
if(!app.innerHTML.includes('项目对话'))throw Error('模拟面试缺少项目对话模式');
change('mode','项目对话');
if(!app.innerHTML.includes('项目对话模拟'))throw Error('无法切换到项目对话模式');
click({dataset:{},id:'showanswer'});
if(!app.innerHTML.includes('参考回答')||!app.innerHTML.includes('进一步追问'))throw Error('项目对话答案没有展开');
console.log('页面接线通过：题库、项目对话模式、答案展开。');
