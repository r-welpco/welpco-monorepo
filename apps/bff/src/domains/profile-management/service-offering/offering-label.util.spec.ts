import { buildOfferingLabel, type OfferingLabelCategory } from './offering-label.util';

describe('buildOfferingLabel', () => {
  const categories = new Map<string, OfferingLabelCategory>([
    ['care', { name: 'Care', parentName: null }],
    ['babysitter', { name: 'Babysitter', parentName: 'Care' }],
    ['tutoring', { name: 'Tutoring', parentName: 'Care' }],
    ['blank', { name: '  ', parentName: null }],
  ]);

  it('returns "Parent · Category" when the offering category is a subcategory', () => {
    expect(buildOfferingLabel({ serviceCategoryId: 'babysitter', subcategoryIds: [] }, categories)).toBe(
      'Care · Babysitter',
    );
  });

  it('appends the only subcategory of a top-level offering', () => {
    expect(
      buildOfferingLabel({ serviceCategoryId: 'care', subcategoryIds: ['babysitter'] }, categories),
    ).toBe('Care · Babysitter');
  });

  it('uses the category alone when the offering lists several subcategories', () => {
    expect(
      buildOfferingLabel(
        { serviceCategoryId: 'care', subcategoryIds: ['babysitter', 'tutoring'] },
        categories,
      ),
    ).toBe('Care');
  });

  it('uses the category alone when the single subcategory is unknown or subcategoryIds is null', () => {
    expect(buildOfferingLabel({ serviceCategoryId: 'care', subcategoryIds: ['gone'] }, categories)).toBe(
      'Care',
    );
    expect(buildOfferingLabel({ serviceCategoryId: 'care', subcategoryIds: null }, categories)).toBe('Care');
  });

  it('returns null when the category is unknown or blank', () => {
    expect(buildOfferingLabel({ serviceCategoryId: 'missing' }, categories)).toBeNull();
    expect(buildOfferingLabel({ serviceCategoryId: 'blank' }, categories)).toBeNull();
  });
});
