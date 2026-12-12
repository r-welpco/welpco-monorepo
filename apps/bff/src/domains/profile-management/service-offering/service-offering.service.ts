import {
  Injectable,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { ServiceOffering } from '../entities/service-offering.entity';
import { WelperProfile } from '../entities/welper-profile.entity';
import { CreateServiceOfferingDto } from './dto/create-service-offering.dto';
import { UpdateServiceOfferingDto } from './dto/update-service-offering.dto';
import { EventPublisherService } from '../events/event-publisher.service';
import { ServiceCategory } from '../../content-management/entities/service-category.entity';
import { buildOfferingLabel, type OfferingLabelCategory } from './offering-label.util';

@Injectable()
export class ServiceOfferingService {
  constructor(
    @InjectRepository(ServiceOffering)
    private serviceOfferingRepository: Repository<ServiceOffering>,
    @InjectRepository(WelperProfile)
    private welperProfileRepository: Repository<WelperProfile>,
    private eventPublisher: EventPublisherService,
  ) {}

  async findByWelperId(
    welperId: string,
    page: number = 1,
    limit: number = 20,
    active?: boolean,
  ): Promise<{ data: ServiceOffering[]; total: number; page: number; limit: number; totalPages: number }> {
    const where: any = { welperId };
    if (active !== undefined) {
      where.active = active;
    }

    const [data, total] = await this.serviceOfferingRepository.findAndCount({
      where,
      order: { createdAt: 'DESC' },
      skip: (page - 1) * limit,
      take: limit,
    });

    return {
      data,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async findById(serviceId: string): Promise<ServiceOffering> {
    const offering = await this.serviceOfferingRepository.findOne({
      where: { id: serviceId },
    });

    if (!offering) {
      throw new NotFoundException('Service offering not found');
    }

    return offering;
  }

  /**
   * Batch-resolve booking display labels keyed by offering id (see
   * {@link buildOfferingLabel}). Two queries regardless of input size: the
   * offerings (inactive included, since bookings outlive offerings), then
   * their categories with parents. Offerings that no longer exist or whose
   * category is unknown are absent from the map.
   */
  async findCategoryLabelsByIds(offeringIds: string[]): Promise<Map<string, string>> {
    const uniqueIds = [...new Set(offeringIds.filter(Boolean))];
    if (uniqueIds.length === 0) return new Map();

    const offerings = await this.serviceOfferingRepository.find({
      where: { id: In(uniqueIds) },
      select: {
        id: true,
        serviceCategoryId: true,
        subcategoryIds: true
      },
    });
    if (offerings.length === 0) return new Map();

    const categoryIds = new Set<string>();
    for (const offering of offerings) {
      categoryIds.add(offering.serviceCategoryId);
      if (Array.isArray(offering.subcategoryIds) && offering.subcategoryIds.length === 1) {
        categoryIds.add(offering.subcategoryIds[0]);
      }
    }

    const categories = await this.serviceOfferingRepository.manager
      .getRepository(ServiceCategory)
      .find({
        where: { id: In([...categoryIds]) },
        relations: { parent: true },
      });
    const categoriesById = new Map<string, OfferingLabelCategory>(
      categories.map((c) => [c.id, { name: c.name, parentName: c.parent?.name ?? null }]),
    );

    const labels = new Map<string, string>();
    for (const offering of offerings) {
      const label = buildOfferingLabel(offering, categoriesById);
      if (label) labels.set(offering.id, label);
    }
    return labels;
  }

  async create(
    welperId: string,
    createDto: CreateServiceOfferingDto,
    userId: string,
  ): Promise<ServiceOffering> {
    // Verify ownership
    if (welperId !== userId) {
      throw new ForbiddenException('You can only add services to your own profile');
    }

    // Verify welper profile exists
    const profile = await this.welperProfileRepository.findOne({
      where: { welperId },
    });

    if (!profile) {
      throw new NotFoundException('Welper profile not found');
    }

    // Create offering - ensure active is explicitly set
    const offering = this.serviceOfferingRepository.create({
      serviceCategoryId: createDto.serviceCategoryId,
      serviceDescription: createDto.serviceDescription,
      hourlyRate: createDto.hourlyRate,
      experienceYears: createDto.experienceYears ?? 1,
      serviceArea: createDto.serviceArea,
      subcategoryIds: createDto.subcategoryIds,
      welperId,
      active: createDto.active !== undefined ? createDto.active : true,
    });

    const saved = await this.serviceOfferingRepository.save(offering);

    // Publish event
    await this.eventPublisher.publishServiceOfferingAdded({
      serviceOfferingId: saved.id,
      welperId: saved.welperId,
      serviceCategoryId: saved.serviceCategoryId,
      timestamp: new Date().toISOString(),
    });

    return saved;
  }

  async update(
    welperId: string,
    serviceId: string,
    updateDto: UpdateServiceOfferingDto,
    userId: string,
  ): Promise<ServiceOffering> {
    // Verify ownership
    if (welperId !== userId) {
      throw new ForbiddenException('You can only update your own services');
    }

    const offering = await this.findById(serviceId);

    if (offering.welperId !== welperId) {
      throw new ForbiddenException('Service offering does not belong to this welper');
    }

    // Update fields
    if (updateDto.serviceCategoryId !== undefined) {
      offering.serviceCategoryId = updateDto.serviceCategoryId;
    }
    if (updateDto.serviceDescription !== undefined) {
      offering.serviceDescription = updateDto.serviceDescription;
    }
    if (updateDto.hourlyRate !== undefined) {
      offering.hourlyRate = updateDto.hourlyRate;
    }
    if (updateDto.experienceYears !== undefined) {
      offering.experienceYears = updateDto.experienceYears;
    }
    if (updateDto.serviceArea !== undefined) {
      offering.serviceArea = updateDto.serviceArea;
    }
    if (updateDto.subcategoryIds !== undefined) {
      offering.subcategoryIds = updateDto.subcategoryIds;
    }
    if (updateDto.active !== undefined) {
      offering.active = updateDto.active;
    }

    return this.serviceOfferingRepository.save(offering);
  }

  async delete(
    welperId: string,
    serviceId: string,
    userId: string,
  ): Promise<void> {
    // Verify ownership
    if (welperId !== userId) {
      throw new ForbiddenException('You can only delete your own services');
    }

    const offering = await this.findById(serviceId);

    if (offering.welperId !== welperId) {
      throw new ForbiddenException('Service offering does not belong to this welper');
    }

    await this.serviceOfferingRepository.remove(offering);
  }
}

