import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  detectChatGPTSlashTrigger,
  findBestMatchingBlock,
  insertPromptIntoChatGPTInput,
  locateMessageTurn,
  seekAndScrollToTimelineNode,
} from '../chatgptAdapter';

describe('chatgptAdapter', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    window.history.pushState({}, '', '/c/test-conv-1');
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: new URL('https://chatgpt.com/c/test-conv-1'),
    });
  });

  it('locates exact data-message-id inside multi-message assistant turn (thinking + reply)', () => {
    document.body.innerHTML = `
      <main>
        <article data-testid="conversation-turn-2" data-turn-id="turn-2">
          <div data-message-id="thought-id-1" data-message-author-role="tool">Thinking...</div>
          <div data-message-id="reply-id-2" data-message-author-role="assistant">
            <div class="markdown"><p>Here is the exact final answer.</p></div>
          </div>
        </article>
      </main>
    `;

    const result = locateMessageTurn(
      {
        role: 'assistant',
        messageId: 'reply-id-2',
      },
      [],
      true,
    );

    expect(result.ok).toBe(true);
    expect(result.method).toBe('messageId');
    expect(result.targetElement?.getAttribute('data-message-id')).toBe('reply-id-2');
  });

  it('never false-matches a wrong message by ordinal roleIndex when earlier turns are virtualized', () => {
    document.body.innerHTML = `
      <main>
        <article data-testid="conversation-turn-21">
          <div data-message-id="msg-21" data-message-author-role="user">Twenty-first question</div>
        </article>
        <article data-testid="conversation-turn-22">
          <div data-message-id="msg-22" data-message-author-role="user">Twenty-second question</div>
        </article>
      </main>
    `;

    const result = locateMessageTurn(
      {
        role: 'user',
        messageId: 'msg-1-unmounted',
        turnId: 'turn-1-unmounted',
        snippet: 'Very first question at top of long chat',
        index: 1,
      },
      [],
      true,
    );

    expect(result.ok).toBe(false);
    expect(result.targetElement).toBeUndefined();
  });

  it('indexes IDs within each message of the current ChatGPT transcript', () => {
    document.body.innerHTML = `
      <main>
        <div data-content-search-turn-key="question-id">
          <div data-chatgpt-search-unit-key="question-id:0:user"
            data-chatgpt-search-message-ids="question-id">My question</div>
          <div id="reply" data-chatgpt-search-unit-key="question-id:2:assistant"
            data-chatgpt-search-message-ids="reply-id tool-id reply-id">
            <div data-response-body="reply-id"><p>Shared answer wording</p></div>
          </div>
        </div>
      </main>
    `;

    expect(locateMessageTurn({ role: 'user', messageId: 'question-id' }, [], true).method).toBe(
      'messageId',
    );
    expect(
      locateMessageTurn({ role: 'assistant', messageId: 'reply-id' }, [], true).targetElement?.id,
    ).toBe('reply');
    expect(
      locateMessageTurn({ role: 'assistant', messageId: 'tool-id' }, [], true).targetElement?.id,
    ).toBe('reply');
    expect(
      locateMessageTurn({ role: 'assistant', turnId: 'question-id' }, [], true).targetElement?.id,
    ).toBe('reply');
    expect(
      locateMessageTurn(
        {
          role: 'assistant',
          messageId: 'previous-unmounted-reply',
          snippet: 'Shared answer wording',
        },
        [],
        true,
      ).ok,
    ).toBe(false);
  });

  it('seeks an unmounted reply in the visible transcript and highlights the matching paragraph', async () => {
    document.body.innerHTML = `
      <main hidden>
        <div data-app-action-timeline-scroll>
          <div data-chatgpt-search-unit-key="question:2:assistant"
            data-chatgpt-search-message-ids="reply-id">Hidden copy of the answer</div>
        </div>
      </main>
      <main>
        <div id="transcript" data-app-action-timeline-scroll style="overflow-y: auto"></div>
      </main>
    `;
    const transcript = document.getElementById('transcript')!;
    Object.defineProperties(transcript, {
      clientHeight: { value: 400 },
      scrollHeight: { value: 1800 },
    });
    transcript.scrollTop = 700;
    const scroll = vi.fn((options?: ScrollToOptions | number, y?: number) => {
      transcript.scrollTop = (typeof options === 'number' ? y : options?.top) ?? 0;
      if (transcript.firstElementChild) return;
      transcript.innerHTML = `
        <div data-chatgpt-search-unit-key="question:2:assistant"
          data-chatgpt-search-message-ids="reply-id">
          <p>Introduction</p>
          <p id="match">The target phrase is in this paragraph.</p>
        </div>
      `;
      vi.spyOn(document.getElementById('match')!, 'getBoundingClientRect').mockReturnValue(
        new DOMRect(0, 84, 100, 40),
      );
    });
    transcript.scrollTo = scroll;

    const result = await seekAndScrollToTimelineNode(
      { role: 'assistant', messageId: 'reply-id' },
      [],
      { highlightQuery: 'target phrase' },
    );

    expect(result).toBe(true);
    expect(scroll).toHaveBeenNthCalledWith(1, { top: expect.any(Number), behavior: 'instant' });
    expect(transcript.scrollTop).toBeLessThan(700);
    expect(document.querySelector('.ce-target-highlight')?.id).toBe('match');
  });

  it('keeps seeking upward across successive delayed loads at the transcript boundary', async () => {
    vi.useFakeTimers();
    try {
      document.body.innerHTML = `
        <main data-app-action-timeline-scroll style="overflow-y: auto">
          <div data-chatgpt-search-unit-key="newer:0:user"
            data-chatgpt-search-message-ids="newer">Newer prompt</div>
        </main>
      `;
      const transcript = document.querySelector('main')!;
      let height = 800;
      let loadedPages = 0;
      let loading = false;
      Object.defineProperties(transcript, {
        clientHeight: { value: 400 },
        scrollHeight: { get: () => height },
      });
      transcript.scrollTop = 60;
      transcript.scrollTo = (options?: ScrollToOptions | number, y?: number) => {
        transcript.scrollTop = (typeof options === 'number' ? y : options?.top) ?? 0;
        if (transcript.scrollTop !== 0 || loading || loadedPages === 2) return;
        loading = true;
        window.setTimeout(() => {
          loading = false;
          if (transcript.scrollTop > 2) return;
          loadedPages += 1;
          if (loadedPages === 1) {
            height += 650;
            transcript.scrollTop += 650;
            return;
          }
          transcript.insertAdjacentHTML(
            'afterbegin',
            `
            <div id="oldest-turn" data-chatgpt-search-unit-key="oldest:0:user"
              data-chatgpt-search-message-ids="oldest">Oldest prompt</div>
          `,
          );
          vi.spyOn(
            document.getElementById('oldest-turn')!,
            'getBoundingClientRect',
          ).mockReturnValue(new DOMRect(0, 84, 100, 40));
        }, 600);
      };

      const target = {
        role: 'user' as const,
        messageId: 'oldest',
        messageAnchor: 'oldest',
        index: 1,
        summary: 'Oldest prompt',
      };
      const onProgress = vi.fn();
      const result = seekAndScrollToTimelineNode(
        target,
        [target, { ...target, messageId: 'newer', messageAnchor: 'newer', index: 20 }],
        { onProgress },
      );
      await vi.runAllTimersAsync();

      expect(await result).toBe(true);
      expect(loadedPages).toBe(2);
      expect(onProgress.mock.calls.map(([direction]) => direction)).not.toContain('down');
    } finally {
      vi.useRealTimers();
    }
  });

  it('stops waiting without scrolling away when an older page never arrives', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
    try {
      document.body.innerHTML = `
        <main data-app-action-timeline-scroll>
          <div data-chatgpt-search-unit-key="current:0:user"
            data-chatgpt-search-message-ids="current">Current prompt</div>
        </main>
      `;
      const transcript = document.querySelector('main')!;
      Object.defineProperties(transcript, {
        clientHeight: { value: 400 },
        scrollHeight: { value: 800 },
      });
      const scroll = vi.fn();
      transcript.scrollTo = scroll;

      const result = seekAndScrollToTimelineNode({ role: 'user', index: 1, messageId: 'old' }, [
        {
          role: 'user',
          index: 2,
          messageId: 'current',
          messageAnchor: 'current',
          summary: 'Current',
        },
      ]);
      await vi.runAllTimersAsync();

      expect(await result).toBe(false);
      expect(scroll).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('targets the specific matching paragraph inside a long assistant response', () => {
    document.body.innerHTML = `
      <div id="answer">
        <p id="p1">Introductory overview paragraph.</p>
        <p id="p2">Details about WebSocket reconnection backoff and jitter.</p>
        <p id="p3">Closing summary paragraph.</p>
      </div>
    `;
    const container = document.getElementById('answer') as HTMLElement;
    const match = findBestMatchingBlock(container, 'reconnection backoff');
    expect(match.id).toBe('p2');
  });

  it('detects leading / and mid-text // triggers while ignoring URLs like https://', () => {
    const textarea = document.createElement('textarea');
    textarea.id = 'prompt-textarea';
    document.body.appendChild(textarea);

    // Leading slash
    textarea.value = '/code';
    textarea.selectionStart = textarea.value.length;
    textarea.selectionEnd = textarea.value.length;
    expect(detectChatGPTSlashTrigger(textarea)).toEqual({
      query: 'code',
      triggerLength: 5,
      mode: 'leading',
    });

    // Mid-text double slash
    textarea.value = 'Please review this //sum';
    textarea.selectionStart = textarea.value.length;
    textarea.selectionEnd = textarea.value.length;
    expect(detectChatGPTSlashTrigger(textarea)).toEqual({
      query: 'sum',
      triggerLength: 5,
      mode: 'double-slash',
    });

    // URL must NOT trigger
    textarea.value = 'Check https://chatgpt.com';
    textarea.selectionStart = textarea.value.length;
    textarea.selectionEnd = textarea.value.length;
    expect(detectChatGPTSlashTrigger(textarea)).toBeNull();
  });

  it('inserts prompts without wiping existing draft text and supports replace-slash mode', () => {
    const textarea = document.createElement('textarea');
    textarea.id = 'prompt-textarea';
    document.body.appendChild(textarea);

    // Existing draft should be preserved (appended when unfocused)
    textarea.value = 'Here is my draft context.';
    const appended = insertPromptIntoChatGPTInput('Summarize in 3 bullets.', {
      mode: 'append-or-cursor',
    });
    expect(appended.ok).toBe(true);
    expect(textarea.value).toBe('Here is my draft context.\n\nSummarize in 3 bullets.');

    // replace-slash replaces only the //trigger while preserving preceding text
    textarea.value = 'Context //rev';
    textarea.focus();
    textarea.selectionStart = textarea.value.length;
    textarea.selectionEnd = textarea.value.length;
    const replaced = insertPromptIntoChatGPTInput('Review for bugs:', {
      mode: 'replace-slash',
      slashTriggerLength: 5,
    });
    expect(replaced.ok).toBe(true);
    expect(textarea.value).toBe('Context Review for bugs:');
  });
});
