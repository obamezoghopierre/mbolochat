import { Module } from '@nestjs/common';

import { MediaModule } from '../media/media.module.js';
import { SoundsController } from './sounds.controller.js';
import { SoundsService } from './sounds.service.js';

/**
 * Bibliothèque musicale : lecture, recherche, dépôt, favoris et page d'une
 * piste. La création d'un « Son original » se fait à la publication d'une
 * vidéo (voir `PublicationsService`) ; le client ne touche jamais `usageCount`.
 */
@Module({
  // Les URLs de piste (pochette, audio) sont signées comme tout média servi.
  imports: [MediaModule],
  controllers: [SoundsController],
  providers: [SoundsService],
  exports: [SoundsService],
})
export class SoundsModule {}
