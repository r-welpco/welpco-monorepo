import { validate } from 'class-validator';
import { CalendarPaletteDto } from './dto/calendar-palette.dto';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { WelperProfileService, buildServiceAreaInfo } from './welper-profile.service';
import { WelperProfile } from '../entities/welper-profile.entity';
import { ServiceOffering } from '../entities/service-offering.entity';
import { EventPublisherService } from '../events/event-publisher.service';
import { ProfileCompletionStatus } from '../entities/profile-completion-status.enum';
import { ProfileVisibility } from '../entities/profile-visibility.enum';
import { GEOCODE_SERVICE } from '../../geocode/geocode.interface';
import { WelperProfileAggregatesService } from './welper-profile-aggregates.service';

describe('WelperProfileService', () => {
  let service: WelperProfileService;

  const mockWelperProfileRepository = {
    update: jest.fn(),
    find: jest.fn(),
    findOne: jest.fn(),
    create: jest.fn(),
    save: jest.fn(),
  };

  const mockServiceOfferingRepository = {
    find: jest.fn(),
  };

  const mockEventPublisher = {
    publishProfileCreated: jest.fn(),
    publishProfileUpdated: jest.fn(),
  };

  const mockGeocodeService = {
    reverse: jest.fn(),
    forward: jest.fn(),
  };

  const mockAggregatesService = {
    getAggregates: jest.fn().mockResolvedValue({
      averageRating: null,
      reviewCount: 0,
      responseTimeMinutes: null,
    }),
  };

  it('restricts palette changes to the preference on the authenticated profile', async () => {
    mockWelperProfileRepository.findOne.mockResolvedValueOnce({ calendarPalette: null });
    expect(await service.getCalendarPalette('owner')).toEqual({ palette: 'classic' });
    mockWelperProfileRepository.update.mockResolvedValueOnce({ affected: 1 });
    await service.setCalendarPalette('owner', 'ocean');
    expect(mockWelperProfileRepository.update).toHaveBeenCalledWith({ welperId: 'owner' }, { calendarPalette: 'ocean' });
    expect(mockWelperProfileRepository.save).not.toHaveBeenCalled();
    expect(mockEventPublisher.publishProfileUpdated).not.toHaveBeenCalled();
  });

  it('only accepts known palette names', async () => {
    const errors = (palette: unknown) => validate(Object.assign(new CalendarPaletteDto(), { palette }));
    expect(await errors('lavender')).toHaveLength(0);
    expect(await errors('#ffffff')).toHaveLength(1);
    expect(await errors(null)).toHaveLength(1);
  });

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        WelperProfileService,
        {
          provide: getRepositoryToken(WelperProfile),
          useValue: mockWelperProfileRepository,
        },
        {
          provide: getRepositoryToken(ServiceOffering),
          useValue: mockServiceOfferingRepository,
        },
        {
          provide: EventPublisherService,
          useValue: mockEventPublisher,
        },
        { provide: GEOCODE_SERVICE, useValue: mockGeocodeService },
        { provide: WelperProfileAggregatesService, useValue: mockAggregatesService },
      ],
    }).compile();

    service = module.get<WelperProfileService>(WelperProfileService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('create', () => {
    it('should create a welper profile', async () => {
      const createDto = {
        welperId: 'welper-1',
        bio: 'Experienced service provider',
        profilePhotoUrl: 'https://example.com/photo.jpg',
        serviceArea: {
          type: 'Polygon',
          coordinates: [[[-122.4, 37.8], [-122.3, 37.8], [-122.3, 37.9], [-122.4, 37.9], [-122.4, 37.8]]],
        },
        profileVisibility: ProfileVisibility.PUBLIC,
      };

      const savedProfile = {
        id: 'profile-1',
        ...createDto,
        profileCompletionStatus: ProfileCompletionStatus.INCOMPLETE,
        onboardingCompleted: false,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      mockWelperProfileRepository.findOne.mockResolvedValue(null);
      mockWelperProfileRepository.create.mockReturnValue(savedProfile);
      mockWelperProfileRepository.save.mockResolvedValue(savedProfile);
      mockEventPublisher.publishProfileCreated.mockResolvedValue(undefined);

      const result = await service.create(createDto as any);

      expect(result).toEqual(savedProfile);
      expect(mockWelperProfileRepository.create).toHaveBeenCalled();
      expect(mockWelperProfileRepository.save).toHaveBeenCalled();
      expect(mockEventPublisher.publishProfileCreated).toHaveBeenCalled();
    });

    it('should throw ForbiddenException if profile already exists', async () => {
      const createDto = {
        welperId: 'welper-1',
        bio: 'Test bio',
      };

      mockWelperProfileRepository.findOne.mockResolvedValue({ id: 'existing-profile' });

      await expect(service.create(createDto)).rejects.toThrow('Welper profile already exists');
    });
  });

  describe('findByWelperId', () => {
    it('should return welper profile with service offerings', async () => {
      const welperId = 'welper-1';
      const profile = {
        id: 'profile-1',
        welperId,
        bio: 'Experienced service provider',
        serviceArea: {
          type: 'Point',
          coordinates: [-122.4, 37.8],
        },
        profileCompletionStatus: ProfileCompletionStatus.COMPLETE,
        onboardingCompleted: false,
      };

      mockWelperProfileRepository.findOne.mockResolvedValue(profile);

      const result = await service.findByWelperId(welperId);

      expect(result).toEqual(profile);
      expect(mockWelperProfileRepository.findOne).toHaveBeenCalledWith({
        where: { welperId },
      });
    });

    it('should throw NotFoundException if profile not found', async () => {
      mockWelperProfileRepository.findOne.mockResolvedValue(null);

      await expect(service.findByWelperId('non-existent')).rejects.toThrow('Welper profile not found');
    });
  });

  describe('update', () => {
    it.each([ProfileVisibility.PRIVATE, ProfileVisibility.PUBLIC])('records the owner’s %s choice', async (choice) => {
      mockWelperProfileRepository.findOne.mockResolvedValue({ id: 'p', welperId: 'w', profileVisibility: ProfileVisibility.PRIVATE });
      mockServiceOfferingRepository.find.mockResolvedValue([]);
      mockWelperProfileRepository.save.mockImplementation(async (profile) => profile);
      const saved = await service.update('w', { profileVisibility: choice }, 'w');
      expect(saved.hiddenByOwner).toBe(choice === ProfileVisibility.PRIVATE);
      // Asking for Public never publishes on its own: the setup check does that.
      expect(saved.profileVisibility).toBe(ProfileVisibility.PRIVATE);
    });

    it('hides a public profile at once when the owner chooses Private', async () => {
      mockWelperProfileRepository.findOne.mockResolvedValue({ id: 'p', welperId: 'w', profileVisibility: ProfileVisibility.PUBLIC });
      mockServiceOfferingRepository.find.mockResolvedValue([]);
      mockWelperProfileRepository.save.mockImplementation(async (profile) => profile);
      const saved = await service.update('w', { profileVisibility: ProfileVisibility.PRIVATE }, 'w');
      expect(saved.profileVisibility).toBe(ProfileVisibility.PRIVATE);
    });

    it('should update welper profile', async () => {
      const welperId = 'welper-1';
      const userId = 'welper-1';
      const existingProfile = {
        id: 'profile-1',
        welperId,
        bio: 'Old bio',
        profilePhotoUrl: null,
        serviceArea: null,
        profileCompletionStatus: ProfileCompletionStatus.INCOMPLETE,
        onboardingCompleted: false,
      };

      const updateDto = {
        bio: 'Updated bio',
        serviceArea: {
          type: 'Point',
          coordinates: [-122.4, 37.8],
        },
      };

      const updatedProfile = {
        ...existingProfile,
        ...updateDto,
        profileCompletionStatus: ProfileCompletionStatus.INCOMPLETE,
      };

      mockWelperProfileRepository.findOne
        .mockResolvedValueOnce(existingProfile) // First call for findByWelperId
        .mockResolvedValueOnce(existingProfile); // Second call for calculateCompletionStatus
      mockServiceOfferingRepository.find.mockResolvedValue([]); // Query for service offerings
      mockWelperProfileRepository.save.mockResolvedValue(updatedProfile);
      mockEventPublisher.publishProfileUpdated.mockResolvedValue(undefined);

      const result = await service.update(welperId, updateDto as any, userId);

      expect(result.bio).toBe('Updated bio');
      expect(mockWelperProfileRepository.save).toHaveBeenCalled();
      expect(mockEventPublisher.publishProfileUpdated).toHaveBeenCalled();
    });

    it('should throw ForbiddenException if updating another user profile', async () => {
      const welperId = 'welper-1';
      const userId = 'different-user';

      mockWelperProfileRepository.findOne.mockResolvedValue({ id: 'profile-1', welperId });

      await expect(service.update(welperId, { bio: 'Updated' }, userId)).rejects.toThrow(
        'You can only update your own profile',
      );
    });
  });

  describe('hydrate', () => {
    it('merges trust aggregates and serviceAreaInfo onto the profile', async () => {
      const profile = {
        id: 'p1',
        welperId: 'w1',
        serviceAreaCity: 'Toronto',
        provinceCode: 'ON',
        countryCode: 'CA',
        serviceAreaPostalCodes: ['M5V', 'M5W'],
        verified: false,
      } as any;
      mockAggregatesService.getAggregates.mockResolvedValueOnce({
        averageRating: 4.92,
        reviewCount: 12,
        responseTimeMinutes: 23,
      });

      const hydrated = await service.hydrate(profile);

      expect(hydrated.averageRating).toBe(4.92);
      expect(hydrated.reviewCount).toBe(12);
      expect(hydrated.responseTimeMinutes).toBe(23);
      expect(hydrated.serviceAreaInfo).toEqual({
        city: 'Toronto',
        province: 'ON',
        country: 'CA',
        postalCodes: ['M5V', 'M5W'],
      });
    });
  });

  describe('markOnboardingComplete', () => {
    it('should mark onboarding as complete', async () => {
      const welperId = 'welper-1';
      const userId = 'welper-1';
      const profile = {
        id: 'profile-1',
        welperId,
        bio: 'Experienced service provider',
        onboardingCompleted: false,
      };

      const updatedProfile = { ...profile, onboardingCompleted: true };

      mockWelperProfileRepository.findOne.mockResolvedValue(profile);
      mockWelperProfileRepository.save.mockResolvedValue(updatedProfile);

      const result = await service.markOnboardingComplete(welperId, userId);

      expect(result.onboardingCompleted).toBe(true);
      expect(mockWelperProfileRepository.save).toHaveBeenCalled();
    });

    it('should throw ForbiddenException if marking another user onboarding complete', async () => {
      const welperId = 'welper-1';
      const userId = 'different-user';

      mockWelperProfileRepository.findOne.mockResolvedValue({ id: 'profile-1', welperId });

      await expect(service.markOnboardingComplete(welperId, userId)).rejects.toThrow(
        'You can only mark your own onboarding as complete',
      );
    });
  });

  describe('findDisplayInfoByWelperIds', () => {
    it('returns an empty map without querying when no ids are given', async () => {
      const result = await service.findDisplayInfoByWelperIds([]);

      expect(result.size).toBe(0);
      expect(mockWelperProfileRepository.find).not.toHaveBeenCalled();
    });

    it('loads profiles in one query and formats first name + last initial', async () => {
      mockWelperProfileRepository.find.mockResolvedValue([
        { welperId: 'w1', firstName: 'Jane', lastName: 'doe', profilePhotoUrl: 'https://cdn/jane.jpg' },
        { welperId: 'w2', firstName: null, lastName: null, profilePhotoUrl: null },
      ]);

      const result = await service.findDisplayInfoByWelperIds(['w1', 'w2', 'w1']);

      expect(mockWelperProfileRepository.find).toHaveBeenCalledTimes(1);
      expect(result.get('w1')).toEqual({ displayName: 'Jane D.', photoUrl: 'https://cdn/jane.jpg' });
      expect(result.get('w2')).toEqual({ displayName: 'Welper', photoUrl: null });
    });
  });
});

describe('buildServiceAreaInfo', () => {
  it('returns null when no country code is set (no fabricated location)', () => {
    expect(
      buildServiceAreaInfo({
        serviceAreaCity: 'Toronto',
        serviceAreaPostalCodes: ['M5V'],
        countryCode: null,
        provinceCode: 'ON',
      }),
    ).toBeNull();
  });

  it('returns the structured shape when country is present', () => {
    expect(
      buildServiceAreaInfo({
        serviceAreaCity: 'Toronto',
        serviceAreaPostalCodes: ['M5V', 'M5W'],
        countryCode: 'CA',
        provinceCode: 'ON',
      }),
    ).toEqual({
      city: 'Toronto',
      province: 'ON',
      country: 'CA',
      postalCodes: ['M5V', 'M5W'],
    });
  });

  it('treats empty postal codes / city as empty string array', () => {
    expect(
      buildServiceAreaInfo({
        serviceAreaCity: null,
        serviceAreaPostalCodes: null,
        countryCode: 'CA',
        provinceCode: 'ON',
      }),
    ).toEqual({ city: '', province: 'ON', country: 'CA', postalCodes: [] });
  });

  it('filters out non-string entries from postalCodes defensively', () => {
    expect(
      buildServiceAreaInfo({
        serviceAreaCity: 'Toronto',
        // Defensive: real DB rows should never contain non-strings, but guard anyway.
        serviceAreaPostalCodes: ['M5V', '', null as unknown as string, 'M6G'],
        countryCode: 'CA',
        provinceCode: 'ON',
      }),
    ).toEqual({
      city: 'Toronto',
      province: 'ON',
      country: 'CA',
      postalCodes: ['M5V', 'M6G'],
    });
  });
});

