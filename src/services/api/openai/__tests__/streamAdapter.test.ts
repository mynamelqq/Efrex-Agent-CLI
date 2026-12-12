import { expect, test } from 'bun:test';
import { adaptOpenAIStream } from '../streamAdapter.js';

test('keeps text deltas in text blocks when reasoning resumes between them', async () => {
    async function* chunks() {
        yield { choices: [{ delta: { content: 'It' } }] } as any;
        yield { choices: [{ delta: { reasoning_content: 'thinking' } }] } as any;
        yield { choices: [{ delta: { content: ' looks like you' } }] } as any;
        yield { choices: [{ delta: {}, finish_reason: 'stop' }] } as any;
    }

    const events = [];
    for await (const event of adaptOpenAIStream(chunks(), 'test-model')) {
        events.push(event);
    }

    const blocks = new Map<number, { type: string; text: string }>();
    for (const event of events) {
        if (event.type === 'content_block_start') {
            blocks.set(event.index, {
                type: event.content_block.type,
                text: ''
            });
        } else if (
            event.type === 'content_block_delta' &&
            event.delta.type === 'text_delta'
        ) {
            const block = blocks.get(event.index);
            expect(block?.type).toBe('text');
            block!.text += event.delta.text;
        }
    }

    const textBlocks = [...blocks.values()].filter(block => block.type === 'text');
    expect(textBlocks).toHaveLength(1);
    expect(textBlocks[0]?.text).toBe('It looks like you');
});
