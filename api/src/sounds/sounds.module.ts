import { Module } from '@nestjs/common';

import { SoundsController } from './sounds.controller.js';
import { SoundsService } from './sounds.service.js';

/** Bibliothèque de sons (lecture ; écriture via la publication d'une vidéo). */
@Module({
  controllers: [SoundsController],
  providers: [SoundsService],
  exports: [SoundsService],
})
export class SoundsModule {}
