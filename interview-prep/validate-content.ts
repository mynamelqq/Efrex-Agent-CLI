import { existsSync } from 'node:fs';
import { humanGroups } from './humanInterview.js';
import { evidence, topics, trees } from './data.js';
import './foundations.js';
import { answerDetails } from './answerDetails.js';

const evidenceIds = new Set(evidence.map(item => item.id));
if (evidenceIds.size !== evidence.length) throw new Error('重复的源码证据 ID');
for (const topic of topics) {
	for (const id of topic.e) {
		if (!evidenceIds.has(id))
			throw new Error(`课程 ${topic.id} 引用了未知证据 ${id}`);
	}
}
for (const tree of trees) {
	if (!topics.some(topic => topic.id === tree.topic))
		throw new Error(`追问链 ${tree.id} 没有关联课程`);
	if (answerDetails[tree.id]?.length !== tree.levels.length)
		throw new Error(`追问链 ${tree.id} 的答案层数不匹配`);
}
let humanQuestionCount = 0;
for (const group of humanGroups) {
	for (const item of group.questions) {
		humanQuestionCount++;
		if (item.answer.length < 85 || item.extend.length < 30)
			throw new Error(`问题回答过短：${item.q}`);
		for (const source of item.sources) {
			if (!existsSync(`../${source}`))
				throw new Error(`源码路径不存在：${source}`);
		}
	}
}
console.log(
	`内容引用通过：${humanGroups.length} 个面试阶段、${humanQuestionCount} 道项目问题、${trees.length} 条追问链。`
);
import { rounds } from './deep.js';
for (const round of rounds) {
	const [file, line] = round.file.split(':');
	const source = Bun.file('../' + file);
	if (await source.exists()) {
		const lines = (await source.text()).split('\n');
		if (
			!lines
				.slice(Number(line) - 1, Number(line) + 50)
				.some(row => row.includes(round.symbol))
		)
			throw Error(round.file);
	} else throw Error(file);
}
