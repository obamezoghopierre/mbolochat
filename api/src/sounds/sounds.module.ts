import { Module } from '@nestjs/common';

import { MediaModule } from '../media/media.module.js';
import { AdminGuard } from '../moderation/admin.guard.js';
import { SocialMediaModule } from '../social-media/social-media.module.js';
import { AdminSoundsController, SoundsController } from './sounds.controller.js';
import { SoundsService } from './sounds.service.js';

/**
 * Bibliothèque musicale : lecture, recherche, dépôt, favoris et page d'une
 * piste. La création d'un « Son original » se fait à la publication d'une
 * vidéo (voir `PublicationsService`) ; le client ne touche jamais `usageCount`.
 */
@Module({
  // `MediaModule` signe les chemins locaux (pochettes, dépôts manuels) ;
  // `SocialMediaModule` fournit le stockage objet où le worker écrit les
  // pistes extraites des vidéos.
  imports: [MediaModule, SocialMediaModule],
  controllers: [SoundsController, AdminSoundsController],
  providers: [SoundsService, AdminGuard],
  exports: [SoundsService],
})
export class SoundsModule {}
