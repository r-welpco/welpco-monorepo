import { Controller, Get, Query, Inject, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../common/auth';
import { ApiBearerAuth, ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { Public } from '../../common/auth/decorators/public.decorator';
import { GEOCODE_SERVICE } from './geocode.interface';
import type { IGeocodeService } from './geocode.interface';
import { ReverseGeocodeQueryDto } from './dto/reverse-query.dto';
import { ForwardGeocodeQueryDto } from './dto/forward-query.dto';
import { GeocodeResultDto } from './dto/geocode-result.dto';
import { ServiceAreaMapDto, ServiceAreaMapQueryDto } from './dto/service-area-map-query.dto';
import { ServiceAreaMapService } from './service-area-map.service';

@ApiTags('Geocode')
@Controller('geocode')
export class GeocodeController {
  constructor(
    @Inject(GEOCODE_SERVICE) private readonly geocodeService: IGeocodeService,
    private readonly serviceAreaMap: ServiceAreaMapService,
  ) {}

  @Get('reverse')
  @Public()
  @ApiOperation({ summary: 'Reverse geocode coordinates to address (country, province, postal code)' })
  @ApiResponse({ status: 200, description: 'Address components', type: GeocodeResultDto })
  @ApiResponse({ status: 400, description: 'Invalid coordinates or geocoding failed' })
  async reverse(@Query() query: ReverseGeocodeQueryDto): Promise<GeocodeResultDto> {
    return this.geocodeService.reverse(query.latitude, query.longitude);
  }

  @Get('forward')
  @Public()
  @ApiOperation({ summary: 'Forward geocode postal code to coordinates (and address components)' })
  @ApiResponse({ status: 200, description: 'Coordinates and address', type: GeocodeResultDto })
  @ApiResponse({ status: 400, description: 'Invalid postal code or geocoding failed' })
  async forward(@Query() query: ForwardGeocodeQueryDto): Promise<GeocodeResultDto> {
    return this.geocodeService.forward(query.postalCode, query.countryCode);
  }

  @Get('service-area-map')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Picture of a travel circle around a point (signed-in users)' })
  @ApiResponse({ status: 200, description: 'Map as a data URL', type: ServiceAreaMapDto })
  @ApiResponse({ status: 503, description: 'Map provider unavailable or not enabled' })
  async serviceAreaMapImage(@Query() query: ServiceAreaMapQueryDto): Promise<ServiceAreaMapDto> {
    return {
      image: await this.serviceAreaMap.render(
        query.latitude,
        query.longitude,
        query.radiusKm,
        query.dark === true,
      ),
    };
  }
}
