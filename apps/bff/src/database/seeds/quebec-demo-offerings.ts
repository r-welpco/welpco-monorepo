// Each row is one Welper. Services in a group share a rate, separate groups
// give the same person different prices for different kinds of work.
const SERVICES = [
  [['Babysitter'], ['French Tutoring', 'English Tutoring']],
  [['Elderly Care'], ['Meal Preparation']],
  [['Babysitter', 'Elderly Care'], ['Housekeeping', 'Organizing']],
  [['Dog Walks', 'Pet Sitting'], ['Pet Grooming', 'Dog Training']],
  [['Math Tutoring', 'Spanish Tutoring'], ['Music Lessons']],
  [['Gardening', 'Tree Planting', 'Lawn Mowing'], ['Snow Removal', 'Summer/Winter Preparation']],
  [['Moving Help', 'Heavy Lifting'], ['Furniture Assembly', 'Small Repairs']],
  [['Catering Help', 'Serving', 'Party Assistance'], ['Bartending']],
  [['Window Cleaning', 'Exterior Property Cleaning'], ['Car Washing', 'Pool Opening/Closing']],
  [['TV & Shelf Mounting', 'Smart Home Setup'], ['Appliance Installation']],
];

const EXTRA_SERVICES: Record<string, Record<number, string[]>> = {
  quebec: { 1: ['Special Needs'], 5: ['Cooking Lessons'], 7: ['Painting Touch-Ups', 'Picture Hanging'] },
  montreal: { 2: ['Wellness Support', 'Nutritionist'], 4: ['Aquarium and Terrarium Cleaning/Maintenance'], 8: ['Entertainer'] },
  brossard: { 3: ['Personal Trainer'], 5: ['Swimming Lessons', 'Basketball Lessons'] },
};

export function quebecDemoOfferings(
  city: string,
  number: number,
  categories: Map<string, { id: string; parentId?: string | null }>,
) {
  const extra = EXTRA_SERVICES[city]?.[number];
  const groups = [...SERVICES[number - 1], ...(extra ? [extra] : [])];
  return groups.flatMap((names, index) => {
    const types = names.flatMap(name => {
      const category = categories.get(name);
      return category?.parentId ? [{ ...category, name }] : [];
    });
    if (!types.length) return [];
    if (types.some(type => type.parentId !== types[0].parentId)) {
      throw new Error('Demo service types must belong to the same category');
    }
    return [{
      serviceCategoryId: types[0].id,
      subcategoryIds: types.map(type => type.id),
      serviceDescription: 'Demo · ' + types.map(type => type.name).join(' · '),
      hourlyRate: 18 + number + index * 7,
      experienceYears: 1 + (number % 5),
      active: true,
    }];
  });
}
