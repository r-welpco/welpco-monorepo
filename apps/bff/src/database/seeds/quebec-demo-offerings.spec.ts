import { quebecDemoOfferings } from './quebec-demo-offerings';

describe('Quebec search fixtures', () => {
  const categories = new Map([
    ['Babysitter', { id: 'baby', parentId: 'care' }],
    ['Elderly Care', { id: 'elder', parentId: 'care' }],
    ['Housekeeping', { id: 'clean', parentId: 'home' }],
  ]);

  it('supports individual and combined services at different rates', () => {
    expect(quebecDemoOfferings('quebec', 1, categories)).toMatchObject([{ subcategoryIds: ['baby'] }]);
    expect(quebecDemoOfferings('quebec', 2, categories)).toMatchObject([{ subcategoryIds: ['elder'] }]);
    expect(quebecDemoOfferings('quebec', 3, categories)).toMatchObject([
      { subcategoryIds: ['baby', 'elder'], hourlyRate: 21 },
      { subcategoryIds: ['clean'], hourlyRate: 28 },
    ]);
  });

  it('does not assign a fallback service for a missing category', () => {
    expect(quebecDemoOfferings('montreal', 4, categories)).toEqual([]);
  });
});
