import { Module } from '@nestjs/common';
import { AuthModule } from '../../common/auth';
import { GeocodeController } from './geocode.controller';
import { GEOCODE_SERVICE } from './geocode.interface';
import { GoogleMapsGeocodeService } from './google-maps-geocode.service';
import { RateLimiterService } from './rate-limiter.service';
import { ServiceAreaMapService } from './service-area-map.service';

@Module({
  imports: [AuthModule],
  controllers: [GeocodeController],
  providers: [
    { provide: GEOCODE_SERVICE, useClass: GoogleMapsGeocodeService },
    GoogleMapsGeocodeService,
    RateLimiterService,
    ServiceAreaMapService,
  ],
  exports: [GEOCODE_SERVICE, GoogleMapsGeocodeService],
})
export class GeocodeModule {}
