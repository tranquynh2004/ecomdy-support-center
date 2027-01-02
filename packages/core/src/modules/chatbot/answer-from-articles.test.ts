import { describe, expect, it } from 'vitest';
import { createBotAnswersService } from './application';

const service = createBotAnswersService({} as never);
const articles = [
  { title: 'How long does a top-up take?', summary: 'TOP_UP_TIME' },
  { title: 'My top-up is missing', summary: 'TOP_UP_MISSING' },
  { title: 'Why was my ad account blocked?', summary: 'BLOCKED' },
];

describe('answerFromArticles', () => {
  it('answers each clear question with its own article', () => {
    expect(service.answerFromArticles('How long does a top up take?', articles)).toBe(
      'TOP_UP_TIME',
    );
    expect(service.answerFromArticles('my top up is missing', articles)).toBe('TOP_UP_MISSING');
    expect(service.answerFromArticles('Why was my ad account suspended?', articles)).toBe(
      'BLOCKED',
    );
  });

  it('stays silent when nothing matches well', () => {
    expect(service.answerFromArticles('zzz qqq unknown thing', articles)).toBeNull();
    expect(service.answerFromArticles('top', articles)).toBeNull();
  });
});
