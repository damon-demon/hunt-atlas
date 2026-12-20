import { describe, expect, it } from 'vitest';
import { plainText } from './format';

describe('plainText', () => {
  it('drops **bold** markers and keeps the words', () => {
    expect(plainText('每年最多 **2 头有角鹿**，其中 **1 头**在 CWD 区')).toBe('每年最多 2 头有角鹿，其中 1 头在 CWD 区');
  });
  it('leaves text without markers alone', () => {
    expect(plainText('a * b')).toBe('a * b');
  });
});
