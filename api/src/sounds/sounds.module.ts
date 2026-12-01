import { Module } from '@nestjs/common';
import { MediaModule } from '../media/media.module.js';
import { SoundsController } from './sounds.controller.js';
import { SoundsService } from './sounds.service.js';

@Module({
  // Les URLs de piste (pochette, audio) sont signées comme tout média servi.
  imports: [MediaModule],
  controllers: [SoundsController],
  providers: [SoundsService],
  exports: [SoundsService],
})
export class SoundsModule {}
