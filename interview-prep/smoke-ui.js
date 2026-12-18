const handlers = [];
const app = {
	innerHTML: '',
	addEventListener(type, fn, capture = false) {
		handlers.push({ type, fn, capture });
	},
	querySelector() {
		return null;
	}
};
globalThis.document = {
	querySelector(selector) {
		return selector === '#app' ? app : null;
	},
	addEventListener() {},
	documentElement: { classList: { add() {} } }
};
globalThis.localStorage = {
	getItem() {
		return null;
	},
	setItem() {}
};
globalThis.window = { addEventListener() {}, scrollTo() {} };
await import('./app.js');
function click(button) {
	let stopped = false;
	const event = {
		target: {
			closest() {
				return button;
			}
		},
		stopImmediatePropagation() {
			stopped = true;
		}
	};
	for (const h of handlers.filter(h => h.type === 'click' && h.capture))
		h.fn(event);
	if (!stopped)
		for (const h of handlers.filter(h => h.type === 'click' && !h.capture))
			h.fn(event);
}
function change(id, value) {
	for (const h of handlers.filter(h => h.type === 'change'))
		h.fn({ target: { id, value } });
}
click({ dataset: { page: 'questions' } });
if (
	!app.innerHTML.includes('为什么项目使用 Bun') ||
	!app.innerHTML.includes('模型生成了一个自信但错误的修改方案')
)
	throw Error('人本题库未接入页面');
click({ dataset: { page: 'mock' } });
if (!app.innerHTML.includes('项目对话'))
	throw Error('模拟面试缺少项目对话模式');
change('mode', '项目对话');
if (!app.innerHTML.includes('项目对话模拟'))
	throw Error('无法切换到项目对话模式');
click({ dataset: {}, id: 'showanswer' });
if (
	!app.innerHTML.includes('参考回答') ||
	!app.innerHTML.includes('进一步追问')
)
	throw Error('项目对话答案没有展开');
console.log('页面接线通过：题库、项目对话模式、答案展开。');
change('mode', '校招深挖');
const submit = () => click({ dataset: {}, id: 'submitDeep' });
function expectText(value) {
	if (!app.innerHTML.includes(value)) throw Error(value);
}
function reply(value) {
	for (const h of handlers.filter(h => h.type === 'input'))
		h.fn({ target: { id: 'deepAnswer', value } });
	submit();
}
submit();
expectText('请先回答');
reply('使用 yield 逐段返回，能让首字更早出现');
expectText('终端消费事件很慢');
reply('记录增量到达和终端渲染时间');
reply('三次读可以一起');
expectText('把写入前的 A');
reply('否则读到旧值，应该用串行屏障');
reply('不知道');
expectText('时间戳放在哪里');
reply('固定输入并记录耗时');
reply('一定落盘');
expectText('暂停消费');
reply('被移除却仍然 resolve，因此不能确认');
reply('通过路由分发');
expectText('变成上层能消费的事件');
reply('适配器转换成内部事件');
reply('完全等价');
expectText('最后一次是为谁递增');
if (app.innerHTML.includes('参考分析')) throw Error('提前显示答案');
reply('第三帧会错发给第二个工具，所以不能改 <script>');
expectText('能力参考分');
expectText('改进计划');
expectText('知识盲区');
expectText('&lt;script&gt;');
click({ dataset: {}, id: 'again' });
expectText('已回答 0 / 12');
console.log('校招面试全流程通过');
