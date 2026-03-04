import { calculateComplexity } from '../src/parsers/complexity';

describe('calculateComplexity', () => {
  test('counts lines of code excluding blanks and comments', () => {
    const content = `
// This is a comment
function hello() {
  // another comment
  return 'world';
}

const x = 1;
`;
    const metrics = calculateComplexity(content, 'typescript');
    expect(metrics.loc).toBeGreaterThan(0);
    expect(metrics.totalLines).toBeGreaterThan(metrics.loc);
  });

  test('estimates cyclomatic complexity', () => {
    const content = `
function process(x: number): string {
  if (x > 0) {
    return 'positive';
  } else if (x < 0) {
    return 'negative';
  } else {
    return 'zero';
  }
}
`;
    const metrics = calculateComplexity(content, 'typescript');
    expect(metrics.branchCount).toBeGreaterThanOrEqual(2);
    expect(metrics.cyclomaticComplexity).toBeGreaterThanOrEqual(3);
  });

  test('calculates max nesting depth', () => {
    const content = `
function deep() {
  if (true) {
    for (let i = 0; i < 10; i++) {
      if (i > 5) {
        console.log(i);
      }
    }
  }
}
`;
    const metrics = calculateComplexity(content, 'typescript');
    expect(metrics.maxNestingDepth).toBeGreaterThanOrEqual(4);
  });

  test('handles empty content', () => {
    const metrics = calculateComplexity('', 'typescript');
    expect(metrics.loc).toBe(0);
    expect(metrics.functionCount).toBe(0);
    expect(metrics.branchCount).toBe(0);
    expect(metrics.cyclomaticComplexity).toBe(1);
  });

  test('counts Python functions', () => {
    const content = `
def foo():
    pass

async def bar():
    return 1

def baz(x, y):
    return x + y
`;
    const metrics = calculateComplexity(content, 'python');
    expect(metrics.functionCount).toBeGreaterThanOrEqual(3);
  });

  test('counts Python nesting via indentation', () => {
    const content = `
def outer():
    if True:
        for x in range(10):
            print(x)
`;
    const metrics = calculateComplexity(content, 'python');
    expect(metrics.maxNestingDepth).toBeGreaterThanOrEqual(3);
  });
});
