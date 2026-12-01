import { Module } from '@nestjs/common';
import { FollowsModule } from '../follows/follows.module.js';
import { ModerationModule } from '../moderation/moderation.module.js';
import { SocialMediaModule } from '../social-media/social-media.module.js';
import { SocialNotificationsModule } from '../social-notifications/social-notifications.module.js';
import { SoundsModule } from '../sounds/sounds.module.js';
import { CommentsController, PublicationsController } from './publications.controller.js';
import { CommentsGateway } from './comments.gateway.js';
import { PublicationEvents } from './publication-events.js';
import { PublicLinksController } from './public-links.controller.js';
import { PublicationsService } from './publications.service.js';

@Module({
  // `SoundsModule` : la création d'une publication valide la piste choisie et
  // tient son compteur d'usages.
  imports: [
    FollowsModule,
    ModerationModule,
    SocialMediaModule,
    SocialNotificationsModule,
    SoundsModule,
  ],
  controllers: [PublicationsController, CommentsController, PublicLinksController],
  providers: [PublicationsService, PublicationEvents, CommentsGateway],
  exports: [PublicationsService],
})
export class PublicationsModule {}
