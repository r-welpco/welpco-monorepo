import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateJobPostingDto } from './create-job-posting.dto';

const base = {
  categoryId: '7c1f0a52-5f0e-4f0b-9d55-0f6c2a1b3c4d',
  subcategoryId: '8d2f0a52-5f0e-4f0b-9d55-0f6c2a1b3c4e',
  answers: {},
  title: 'Dog walk',
  description: 'One hour around the park',
  scheduledDate: '2027-01-15',
  scheduledStartTime: '09:00',
  scheduledEndTime: '10:00',
  durationMinutes: 60,
  locationAddress: '1 Main St',
};

async function budgetErrors(extra: Record<string, unknown>): Promise<string[]> {
  const errors = await validate(plainToInstance(CreateJobPostingDto, { ...base, ...extra }));
  return errors.map((error) => error.property).filter((property) => property.startsWith('budget'));
}

describe('CreateJobPostingDto budget', () => {
  it('is optional', async () => {
    expect(await budgetErrors({})).toEqual([]);
  });

  it('accepts an amount with a unit', async () => {
    expect(await budgetErrors({ budgetCents: 2500, budgetUnit: 'hourly' })).toEqual([]);
    expect(await budgetErrors({ budgetCents: 8000, budgetUnit: 'total' })).toEqual([]);
  });

  it('needs a unit when an amount is given', async () => {
    expect(await budgetErrors({ budgetCents: 2500 })).toEqual(['budgetUnit']);
  });

  it('rejects amounts outside $5 to $10,000 and unknown units', async () => {
    expect(await budgetErrors({ budgetCents: 100, budgetUnit: 'hourly' })).toEqual(['budgetCents']);
    expect(await budgetErrors({ budgetCents: 2_000_000, budgetUnit: 'total' })).toEqual(['budgetCents']);
    expect(await budgetErrors({ budgetCents: 2500, budgetUnit: 'weekly' })).toEqual(['budgetUnit']);
  });
});
