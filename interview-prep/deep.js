export const rounds = [
	{
		title: '技术选型',
		file: 'src/services/api/openai/streamAdapter.ts:5',
		symbol: 'adaptOpenAIStream',
		ask: '如果把 adaptOpenAIStream 改成收齐整条回复后返回事件数组，终端用户会感受到什么变化？',
		checks: [
			[
				'事件交付',
				/yield|逐|增量|分片|边收|流式输出/i,
				'对照 for await 和第一次 yield，第一段文字何时能交给调用方？'
			],
			[
				'用户等待',
				/首字|首包|首个|首段|首屏|延迟|等待|等到|响应时间|更早/,
				'假设生成耗时 30 秒，两种实现的第一屏何时可见？'
			]
		],
		deep: '如果终端消费事件很慢，如何验证等待发生在模型端还是渲染端？',
		plan: '回放同一组延时 chunk，分别记录首次收到、首次 yield 和首次绘制的时间。',
		key: '异步生成器可逐段交付。若等收齐再返回，首次展示要等到生成结束。总生成耗时未必改变，SDK 也可能自行缓冲。'
	},
	{
		title: '并发安全',
		file: 'src/services/tools/toolOrchestration.ts:37',
		symbol: 'partitionToolCalls',
		ask: '批处理路径按顺序收到读 A、读 B、写 A、再读 A，只有写操作被判为不安全。为什么不能把三次读放进同一批？',
		risk: /所有读都能并行|三次读可以一起|读操作一定安全/,
		guide: '把写入前的 A 设成 1，写完设成 2，最后一次读取提前执行会观察到什么？',
		checks: [
			[
				'分批依据',
				/相邻|连续|屏障|隔开|串行|分批|上一批|前一批|独立一批/,
				'reduce 处理最后一次读时，累加器末尾是哪一批？'
			],
			[
				'读写依赖',
				/旧值|旧数据|写后|写完|写入后|写之前|写前|新值|过期|读到旧|写.*完成/,
				'让写 A 人为延迟 100 毫秒，合批后最后一次读可能返回哪个版本？'
			]
		],
		deep: '如果工具的 isConcurrencySafe 抛错，怎样用一个可控的延迟测试验证它不会与前一批重叠？',
		plan: '给四个工具记录开始与结束事件，断言写操作两侧没有重叠，再让安全判定抛错重跑。',
		key: '只有连续安全调用能合批。前两次读可并行，写单独执行，最后一次读等待写完成，否则可能读到旧值。安全判定异常按 false 处理。'
	},
	{
		title: '性能瓶颈',
		file: 'src/query.ts:179',
		symbol: 'applyToolResultBudget',
		ask: '同一个长会话的首字越来越慢，如何用对照实验区分 queryLoop 的工具结果预算处理和自动压缩各自的耗时？',
		checks: [
			[
				'分段测量',
				/计时|打点|时间戳|耗时|performance.now|trace/i,
				'围绕 applyToolResultBudget 和 autoCompactIfNeeded，应把时间戳放在哪里？'
			],
			[
				'可比输入',
				/同一|相同|固定|回放|控制变量|同样|快照/,
				'两次执行之间消息历史仍在增长，怎样保证两组样本可比？'
			]
		],
		deep: '若压缩只在少数请求触发，你会怎样分组统计，避免平均值掩盖慢请求？',
		plan: '固定消息快照，分段计时并记录是否触发压缩，按组比较 P50 和 P95。',
		key: '预算处理会改变下游输入。固定原始会话和模型配置，分别记录两段调用耗时与输入规模，按压缩是否触发分组，并单列网络等待。'
	},
	{
		title: '故障处理',
		file: 'src/utils/sessionStorage.ts:211',
		symbol: 'queue.splice',
		ask: '同一文件的写队列已有 1000 项，第 1001 项入队时，最早那条消息的调用方能凭 await 成功确认落盘吗？',
		risk: /一定落盘|肯定写入|保证不丢|^能[，。]|^可以[，。]/,
		guide: '暂停消费，只跟踪最早那条 entry，它在 splice 之后还会进入哪一次写文件调用？',
		checks: [
			[
				'队列淘汰',
				/移除|丢|淘汰|删除|剔除|移出|挤掉|splice/i,
				'执行 queue.splice(0, queue.length - 999) 后，原队首在哪个数组里？'
			],
			[
				'完成语义',
				/resolve|兑现|成功返回|假成功|正常完成|仍会成功|提前完成/i,
				'沿 dropped 循环跟踪原队首的 Promise，调用方会观察到什么状态？'
			]
		],
		deep: '如果要让调用方识别消息丢失，又不能让输入无限等待，你会怎样调整写入接口？',
		plan: '暂停 drain，连续入队 1001 项，对照最早任务的 Promise 状态与最终 JSONL 内容。',
		key: '队首被移出后仍调用 resolve，等待成功无法证明持久化。可用显式结果区分已写入与被淘汰，并监控丢弃量。'
	},
	{
		title: '系统扩展性',
		file: 'src/services/api/efrex.ts:93',
		symbol: 'queryModelWithStreaming',
		ask: '非订阅路径要接入一个工具参数分片格式不同的 Provider，怎样划分 queryModelWithStreaming 和新适配器的职责，才能让 queryLoop 保持不变？',
		checks: [
			[
				'选择入口',
				/路由|分发|分支|switch|选择|派发/i,
				'从 process.env.Provider 往下跟，现有 OpenAI 实现是在哪里被选中的？'
			],
			[
				'事件契约',
				/统一|转换|映射|标准化|归一|内部事件|相同.*事件|协议适配/,
				'对照 adaptOpenAIStream 的输出，新增服务的分片应该在哪一层变成上层能消费的事件？'
			]
		],
		deep: '现有 OpenAI 分支分别把 messagesForAPI 和 messages 传给不同函数，怎样测试新适配器真正收到的消息已完成工具配对修复？',
		plan: '用缺失 tool_result 的历史做夹具，在适配器入口和最终出站请求分别断言消息配对。',
		key: '路由选择实现，适配器负责协议转换并维持统一事件契约。当前分支给 withStreamingVCR 的是 messagesForAPI，给 queryModelOpenAI 的是 messages，需继续核实实际出站内容。'
	},
	{
		title: 'AI 代码审查',
		file: 'src/services/api/openai/streamAdapter.ts:112',
		symbol: 'toolBlocks.get(tcIndex)',
		ask: 'AI 建议把 input_json_delta 的目标索引改成 currentContentIndex。工具分片按 0、1、0 到达时，哪一条事件最能证明这次修改是否可靠？',
		risk: /完全等价|没有区别|可以直接替换/,
		guide: '在第二个工具创建后暂停执行，第三个分片到来时 currentContentIndex 最后一次是为谁递增的？',
		checks: [
			[
				'交错反例',
				/第三|最后|第3|末尾|再次|第二个0/,
				'给三个分片依次标上 A、B、C，哪个分片重新访问了已有工具？'
			],
			[
				'索引归属',
				/错发|串|错位|错配|错误地|发给|归到|错投|第二个工具|工具1|工具 1|contentIndex.*映射/i,
				'分别列出最后一帧的 tc.index 和两个工具的 contentIndex，改动后它会写入哪个块？'
			]
		],
		deep: '如果工具前面先出现一个文本块，用哪条事件断言还可以拦住 AI 直接用 tc.index 替代 contentIndex 的改法？',
		plan: '构造文本加 0、1、0 分片流，断言首尾参数增量都指向第一个工具的 start.index，并在两种错误改法上验证测试会失败。',
		key: '第三帧属于工具 0，但最新块属于工具 1。应按 tc.index 查回对应的 contentIndex。先有文本时，工具序号与输出块编号也不再相等。'
	}
];

export function assess(round, answer) {
	const missing = round.checks.filter(([, pattern]) => !pattern.test(answer));
	const risk = round.risk?.test(answer);
	return {
		missing,
		risk,
		question: risk ? round.guide : (missing[0]?.[2] ?? round.deep)
	};
}
export function createInterview(esc) {
	let history = [],
		draft = '',
		warning = '';
	function submit() {
		const answer = draft.trim();
		if (!answer) {
			warning = '请先回答，也可以写下暂时卡住的地方。';
			return;
		}
		const round = rounds[Math.floor(history.length / 2)];
		if (!round) return;
		const prompt = history.length % 2 ? history.at(-1).next : round.ask;
		history.push({ prompt, answer, next: assess(round, answer).question });
		draft = warning = '';
	}
	function report() {
		const rows = rounds.map((round, index) => {
			const pair = history.slice(index * 2, index * 2 + 2);
			const [first, second] = pair.map(x => x.answer);
			const revised = assess(round, second);
			const result = assess(round, first + ' ' + second);
			const gaps = result.missing.map(x => x[0]);
			if (
				revised.risk ||
				(assess(round, first).risk && revised.missing.length)
			)
				gaps.push('反例仍需核对');
			if (
				first === second ||
				!/因为|导致|如果|假设|所以|因此|断言|验证|记录|检查|比较|对比|观察|测量|会把|从而|则|使得|才能|否则|预期/.test(
					second
				)
			)
				gaps.push('追问中的推理或验证');
			return { round, pair, gaps, points: Math.max(0, 3 - gaps.length) };
		});
		const score = Math.round(
			(rows.reduce((sum, r) => sum + r.points, 0) * 100) / 18
		);
		const weak = rows
			.filter(x => x.gaps.length)
			.sort((a, b) => a.points - b.points);
		return `<section class="panel mock"><span class="eyebrow">校招模拟 · 12 次作答</span><h2>能力参考分 · ${score} / 100</h2>
<p>离线规则只统计表达覆盖度，无法判定语义对错或代码归属。每项 3 分，两个知识点和追问推理各 1 分，疑似矛盾扣 1 分，合计折算百分制。请对照源码复核。</p>
<h3>待核实的知识盲区</h3>${weak.map(x => `<p>${x.round.title} · ${x.gaps.join('、')}</p>`).join('') || '<p>规则未发现遗漏，请逐题检查推理是否成立。</p>'}
<h3>改进计划</h3>${(weak.length ? weak : rows).map(({ round }, i) => `<p>第 ${i + 1} 天 · ${round.plan}</p>`).join('')}
<h3>逐题复盘</h3>${rows.map(({ round, pair, points }) => `<details><summary>${round.title} · ${points} / 3</summary>${pair.map(x => `<h3>${x.prompt}</h3><p style="white-space:pre-wrap;overflow-wrap:anywhere">${esc(x.answer)}</p>`).join('')}<strong>参考分析</strong><p>${round.key}</p><small>${round.file}</small></details>`).join('')}
<div class="next"><button id="again">重新面试</button></div></section>`;
	}
	function view() {
		const i = Math.floor(history.length / 2),
			round = rounds[i],
			follow = history.length % 2;
		return `<header class="pagehead"><span class="eyebrow">EFREX CODE · 研究生校招</span><h1>项目深挖面试</h1><p>六轮，每轮一道主问题和一次追问。离线规则根据回答选题，结束后统一复盘。回答仅保留在本页，刷新会重置。</p></header>
<div class="controls"><label>模式 <select id="mode"><option selected>校招深挖</option><option>基础</option><option>深入</option><option>压力</option><option>项目对话</option></select></label></div>
${
	round
		? `<section class="panel mock"><span class="eyebrow">第 ${i + 1} / 6 轮 · ${round.title} · ${follow ? '追问' : '主问题'}</span>
<h2>${follow ? history.at(-1).next : round.ask}</h2><p class="muted" style="overflow-wrap:anywhere">${round.file} · ${round.symbol}</p>
${follow ? `<details><summary>回看上次回答</summary><p style="overflow-wrap:anywhere">${esc(history.at(-1).answer)}</p></details>` : ''}
<textarea id="deepAnswer" aria-label="面试回答" placeholder="请用自己的话推演，指出你依据的代码和仍需验证的假设。">${esc(draft)}</textarea>
<p role="alert">${warning}</p><div class="next"><span>已回答 ${history.length} / 12</span><button id="submitDeep" class="primary">${history.length === 11 ? '提交并查看报告' : '提交回答 →'}</button></div></section>`
		: report()
}`;
	}
	return {
		view,
		write(value) {
			draft = value;
		},
		submit,
		reset() {
			history = [];
			draft = warning = '';
		}
	};
}
