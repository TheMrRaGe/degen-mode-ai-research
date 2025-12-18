import { RecursiveCharacterTextSplitter } from './text-splitter';

describe('RecursiveCharacterTextSplitter', () => {
  let splitter: RecursiveCharacterTextSplitter;

  beforeEach(() => {
    splitter = new RecursiveCharacterTextSplitter({
      chunkSize: 50,
      chunkOverlap: 10,
    });
  });

  it('Should correctly split text by separators', () => {
    const text = 'Hello world, this is a test of the recursive text splitter.';

    // Test with initial chunkSize - the splitter should split by comma first, then space
    const result1 = splitter.splitText(text);
    expect(result1).toEqual([
      'Hello world',
      'this is a test of the recursive text splitter'
    ]);

    // Test with updated chunkSize
    splitter.chunkSize = 100;
    const result2 = splitter.splitText(
      'Hello world, this is a test of the recursive text splitter. If I have a period, it should split along the period.'
    );
    expect(result2).toEqual([
      'Hello world, this is a test of the recursive text splitter',
      'If I have a period, it should split along the period.',
    ]);

    // Test with another updated chunkSize
    splitter.chunkSize = 110;
    const result3 = splitter.splitText(
      'Hello world, this is a test of the recursive text splitter. If I have a period, it should split along the period.\nOr, if there is a new line, it should prioritize splitting on new lines instead.'
    );
    expect(result3).toEqual([
      'Hello world, this is a test of the recursive text splitter',
      'If I have a period, it should split along the period.',
      'Or, if there is a new line, it should prioritize splitting on new lines instead.',
    ]);
  });

  it('Should handle empty string', () => {
    expect(splitter.splitText('')).toEqual([]);
  });

  it('Should handle special characters and large texts', () => {
    const largeText = 'A'.repeat(1000);
    splitter.chunkSize = 200;
    const result = splitter.splitText(largeText);
    expect(result.length).toBeGreaterThan(1);
    result.forEach(chunk => {
      expect(chunk.length).toBeLessThanOrEqual(200);
    });
    
    // Test with special characters
    const specialText = 'Hello@#$%^&*()world!?.,;:"[]{}|\\+=_-~`';
    splitter.chunkSize = 20;
    const specialResult = splitter.splitText(specialText);
    expect(specialResult.length).toBeGreaterThan(0);
  });

  it('Should handle chunkSize equal to chunkOverlap', () => {
    expect(() => {
      new RecursiveCharacterTextSplitter({
        chunkSize: 50,
        chunkOverlap: 50,
      });
    }).toThrow('Cannot have chunkOverlap >= chunkSize');
  });
});
